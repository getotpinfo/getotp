'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, LoaderCircle, RefreshCw, XCircle } from 'lucide-react';
import { countryName } from '@/lib/ui/format';
import { Flag } from '@/components/Flag';

const META: Record<string, { title: string; desc: string }> = {
  users: { title: 'Users', desc: 'Customer and staff accounts. Suspending revokes all active sessions.' },
  orders: { title: 'Orders', desc: 'The 200 most recent number orders across all users.' },
  providers: { title: 'Providers', desc: 'SMS providers recorded in the database.' },
  services: { title: 'Services', desc: 'Live catalog from the configured providers, grouped by service.' },
  countries: { title: 'Countries', desc: 'Live catalog from the configured providers, grouped by country.' },
  wallets: { title: 'Wallets', desc: 'Wallet balances computed from posted ledger entries.' },
  referrals: { title: 'Referrals', desc: 'Users who have referred at least one account.' },
  audit: { title: 'Audit Logs', desc: 'The 200 most recent administrative and security events.' },
  'provider-health': { title: 'Provider Health', desc: 'Delivery success over the last 7 days. Orders automatically fall back to the backup provider when the primary fails.' },
  risk: { title: 'Risk & Limits', desc: 'Accounts with unusual activity: 10+ orders in 24h, or mostly refunded orders this week. Set a custom 24h order limit per account.' },
  settings: { title: 'System Settings', desc: 'Configuration health. Only whether a value is set is shown, never the value.' },
};
type Row = Record<string, string | number | null> & { id?: string };
type Col = { key: string; label: string };
const fmtDate = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? new Date(v).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : String(v ?? '—'));

export function AdminResource({ resource }: { resource: string }) {
  const meta = META[resource];
  const [columns, setColumns] = useState<Col[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [system, setSystem] = useState<{ label: string; ok: boolean; note?: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const [filter, setFilter] = useState('');
  const [perms, setPerms] = useState<string[]>([]);
  const [plans, setPlans] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    fetch('/api/auth/me', { cache: 'no-store', credentials: 'same-origin' }).then(r => r.json()).then(d => setPerms(d.user?.permissions ?? [])).catch(() => undefined);
    if (resource === 'users') fetch('/api/admin/plans', { cache: 'no-store', credentials: 'same-origin' }).then(r => (r.ok ? r.json() : null)).then(d => { if (d?.plans) setPlans(d.plans.filter((p: { active: boolean }) => p.active)); }).catch(() => undefined);
  }, [resource]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      if (resource === 'services' || resource === 'countries') {
        const r = await fetch('/api/catalog', { cache: 'no-store' }); const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'The catalog is unavailable.');
        const list: { name: string; countryCode: string; priceMinor: number; currency: string; available: boolean }[] = d.services ?? [];
        const map = new Map<string, { code: string; name: string; count: number; from: number; available: number; currency: string }>();
        for (const s of list) {
          const code = s.countryCode.toUpperCase();
          const key = resource === 'services' ? s.name : code;
          const e = map.get(key) ?? { code, name: resource === 'services' ? s.name : countryName(code), count: 0, from: Infinity, available: 0, currency: s.currency };
          e.count += 1; e.from = Math.min(e.from, s.priceMinor); if (s.available) e.available += 1; map.set(key, e);
        }
        // Include admin-configured countries even when no service has been added yet.
        if (resource === 'countries') {
          for (const c of (d.countries ?? []) as { code: string; name: string }[]) {
            const code = c.code.toUpperCase();
            if (!map.has(code)) map.set(code, { code, name: c.name || countryName(code), count: 0, from: Infinity, available: 0, currency: 'USD' });
          }
        }
        setColumns([{ key: 'name', label: resource === 'services' ? 'Service' : 'Country' }, { key: 'count', label: resource === 'services' ? 'Countries' : 'Services' }, { key: 'available', label: 'Available' }, { key: 'from', label: 'From' }]);
        setRows([...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).map(e => ({ code: resource === 'countries' ? e.code : null, name: e.name, count: e.count, available: e.available, from: Number.isFinite(e.from) ? `${(e.from / 100).toFixed(2)} ${e.currency}` : '—' })));
      } else {
        const r = await fetch(`/api/admin/data?resource=${resource}`, { credentials: 'same-origin', cache: 'no-store' }); const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Unable to load this listing.');
        if (resource === 'settings') setSystem(d.system ?? []); else { setColumns(d.columns ?? []); setRows(d.rows ?? []); }
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load this listing.'); }
    finally { setLoading(false); }
  }, [resource]);
  useEffect(() => { void load(); }, [load]);

  async function setStatus(row: Row, status: 'active' | 'suspended') {
    const reason = window.prompt(`Reason for ${status === 'suspended' ? 'suspending' : 'reactivating'} ${row.email} (min 5 characters)`);
    if (!reason) return;
    setBusy(String(row.id)); setError(''); setMessage('');
    try {
      const r = await fetch('/api/admin/users', { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: row.id, status, reason }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Could not update the account.');
      setMessage(`${row.email} is now ${status}.`); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not update the account.'); }
    finally { setBusy(''); }
  }

  async function setPlan(row: Row, planId: string) {
    setBusy(String(row.id)); setError(''); setMessage('');
    try {
      const r = await fetch('/api/admin/users', { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: row.id, planId }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Could not change the plan.');
      setMessage(`${row.email} is now on the ${planId} plan.`); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not change the plan.'); }
    finally { setBusy(''); }
  }

  async function setLimit(row: Row) {
    const raw = window.prompt(`New 24h order limit for ${row.email} (a number, or leave empty to use the platform default)`, '');
    if (raw === null) return;
    const limit = raw.trim() === '' ? null : Number(raw);
    if (limit !== null && (!Number.isInteger(limit) || limit < 0)) { setError('Enter a whole number, or leave it empty.'); return; }
    const reason = window.prompt('Reason (min 5 characters)'); if (!reason) return;
    setBusy(String(row.id)); setError(''); setMessage('');
    try {
      const r = await fetch('/api/admin/risk', { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: row.id, dailyOrderLimit: limit, reason }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Could not save the limit.');
      setMessage(`Limit updated for ${row.email}.`); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save the limit.'); }
    finally { setBusy(''); }
  }

  const shown = useMemo(() => { const f = filter.trim().toLowerCase(); return f ? rows.filter(r => Object.values(r).some(v => String(v ?? '').toLowerCase().includes(f))) : rows; }, [rows, filter]);

  return (
    <div className="admin-card card wide">
      <div className="admin-card-head">
        <div><h2>{meta.title}</h2><p>{meta.desc}</p></div>
        <div className="admin-resource-actions">
          {(resource === 'services' || resource === 'countries') && perms.includes('providers:manage') && <Link className="btn btn-primary btn-sm" href="/admin/custom-catalog">Manage {resource === 'services' ? 'services' : 'countries'} <span aria-hidden="true">→</span></Link>}
          <button className="btn btn-outline btn-sm" onClick={() => void load()} disabled={loading}>{loading ? <LoaderCircle className="spin" size={14} /> : <RefreshCw size={14} />} Refresh</button>
        </div>
      </div>
      {message && <div role="status" className="alert alert-success"><CheckCircle2 size={16} /> {message}</div>}
      {error && <div role="alert" className="alert alert-error"><AlertTriangle size={16} /> {error}</div>}

      {resource === 'settings' ? (
        <ul className="sys-list">{system.map(s => <li key={s.label}>{s.ok ? <CheckCircle2 size={17} className="ok" /> : <XCircle size={17} className="bad" />}<b>{s.label}</b><span>{s.note ?? (s.ok ? 'Configured' : 'Not set')}</span></li>)}</ul>
      ) : (
        <>
          <input className="input admin-filter" placeholder={`Filter ${meta.title.toLowerCase()}…`} value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filter rows" />
          <div className="table-wrap"><table className="table roomy">
            <thead><tr>{columns.map(c => <th key={c.key}>{c.label}</th>)}{(resource === 'users' || resource === 'risk') && <th />}</tr></thead>
            <tbody>
              {shown.map((r, i) => (
                <tr key={String(r.id ?? i)}>
                  {columns.map(c => <td key={c.key}>{c.key === 'status' ? <span className={`pill pill-${['active', 'completed', 'enabled'].includes(String(r[c.key])) ? 'active' : ['suspended', 'failed', 'expired', 'cancelled'].includes(String(r[c.key])) ? 'expired' : 'wait'}`}>{String(r[c.key])}</span> : resource === 'countries' && c.key === 'name' && r.code ? <span className="cell-flag"><Flag code={String(r.code)} size={18} />{fmtDate(r[c.key])}</span> : fmtDate(r[c.key])}</td>)}
                  {resource === 'risk' && <td>{perms.includes('risk:manage') && <button className="btn btn-outline btn-xs" disabled={busy === r.id} onClick={() => void setLimit(r)}>Set limit</button>}</td>}
                  {resource === 'users' && <td className="row-actions">{r.role === 'customer' && perms.includes('users:manage') && plans.length > 0 && <select className="mini-select" aria-label={`Plan for ${r.email}`} value={String(r.plan)} disabled={busy === r.id} onChange={e => void setPlan(r, e.target.value)}>{plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}{r.role === 'customer' && perms.includes('users:manage') && (r.status === 'suspended'
                    ? <button className="btn btn-outline btn-xs" disabled={busy === r.id} onClick={() => void setStatus(r, 'active')}>Reactivate</button>
                    : r.status === 'active' ? <button className="btn btn-outline btn-xs" disabled={busy === r.id} onClick={() => void setStatus(r, 'suspended')}>Suspend</button> : null)}</td>}
                </tr>
              ))}
              {!loading && shown.length === 0 && <tr><td colSpan={columns.length + 1} className="faint">No records.</td></tr>}
            </tbody>
          </table></div>
        </>
      )}
    </div>
  );
}
