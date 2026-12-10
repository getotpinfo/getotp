'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { BookOpen, Check, Copy, KeyRound, LoaderCircle, Plus, ShieldCheck, Trash2, Webhook } from 'lucide-react';
import { EmptyState, PageHead } from '@/components/ui';
import { timeAgo } from '@/lib/ui/format';

type Key = { id: string; label: string; scopes: string[]; last_used_at: string | null; created_at: string };

export default function ApiPage() {
  const [keys, setKeys] = useState<Key[]>([]);
  const [limit, setLimit] = useState(5);
  const [label, setLabel] = useState('');
  const [secret, setSecret] = useState('');
  const [copied, setCopied] = useState(false);
  const ALL_SCOPES = [['catalog:read', 'Read catalog'], ['balance:read', 'Read balance'], ['orders:read', 'Read orders & SMS'], ['orders:write', 'Buy & cancel numbers']] as const;
  const [scopes, setScopes] = useState<string[]>(['catalog:read', 'balance:read', 'orders:read']);
  const [hook, setHook] = useState<{ url: string; active: boolean; lastStatus: number | null; lastDeliveryAt: string | null } | null>(null);
  const [hookUrl, setHookUrl] = useState('');
  const [hookSecret, setHookSecret] = useState('');
  const [hookMsg, setHookMsg] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/api-keys', { cache: 'no-store', credentials: 'same-origin' }); const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'API keys are temporarily unavailable.');
      setKeys(d.keys); setLimit(d.limit); setError('');
    } catch (e) { setError(e instanceof Error ? e.message : 'API keys are temporarily unavailable.'); }
    finally { setLoading(false); }
  }, []);
  const loadHook = useCallback(async () => {
    try { const r = await fetch('/api/webhook-endpoint', { cache: 'no-store', credentials: 'same-origin' }); const d = await r.json(); if (r.ok) { setHook(d.endpoint); setHookUrl(d.endpoint?.url ?? ''); } } catch { /* optional */ }
  }, []);
  useEffect(() => { void load(); void loadHook(); }, [load, loadHook]);

  async function saveHook(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setHookMsg(''); setHookSecret('');
    try {
      const r = await fetch('/api/webhook-endpoint', { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: hookUrl }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || 'The webhook could not be saved.');
      setHookSecret(d.secret); setHookMsg('Webhook saved. Copy the signing secret now — it is shown only once.'); await loadHook();
    } catch (x) { setError(x instanceof Error ? x.message : 'The webhook could not be saved.'); } finally { setBusy(false); }
  }
  async function removeHook() {
    if (!window.confirm('Remove your webhook endpoint? SMS messages will no longer be pushed to it.')) return;
    try { await fetch('/api/webhook-endpoint', { method: 'DELETE', credentials: 'same-origin' }); setHook(null); setHookUrl(''); setHookSecret(''); setHookMsg('Webhook removed.'); } catch { setError('The webhook could not be removed.'); }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setSecret('');
    try {
      const r = await fetch('/api/api-keys', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label, scopes }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || 'The key could not be created.');
      setSecret(d.secret); setLabel(''); await load();
    } catch (x) { setError(x instanceof Error ? x.message : 'The key could not be created.'); }
    finally { setBusy(false); }
  }
  async function revoke(k: Key) {
    if (!window.confirm(`Revoke “${k.label}”? Anything using it will stop working.`)) return;
    setError('');
    try {
      const r = await fetch('/api/api-keys', { method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: k.id }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || 'The key could not be revoked.');
      await load();
    } catch (x) { setError(x instanceof Error ? x.message : 'The key could not be revoked.'); }
  }
  async function copy() { try { await navigator.clipboard.writeText(secret); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { /* clipboard unavailable */ } }

  return (
    <>
      <PageHead title="API & Developer" desc="Create keys to integrate getotp into your own apps and workflows." />
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {secret && (
        <div className="card" style={{ marginBottom: 16 }}>
          <h2 className="settings-title">Copy your new key now</h2>
          <p className="fine-note" style={{ marginBottom: 10 }}>This is the only time the full key is shown. Store it somewhere safe.</p>
          <div className="key-secret"><span style={{ flex: 1 }}>{secret}</span><button className="btn btn-outline btn-xs" onClick={copy}>{copied ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy</>}</button></div>
        </div>
      )}
      <section className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><div><h2>API keys</h2><p>{keys.length} of {limit} active keys</p></div></div>
        <fieldset className="scope-picker"><legend>Permissions for the new key</legend>
          {ALL_SCOPES.map(([id, text]) => <label key={id}><input type="checkbox" checked={scopes.includes(id)} onChange={e => setScopes(prev => (e.target.checked ? [...prev, id] : prev.filter(x => x !== id)))} /> {text}</label>)}
        </fieldset>
        <form className="inline-form" onSubmit={create}>
          <input className="input" required maxLength={60} placeholder="Key name, e.g. Production server" value={label} onChange={e => setLabel(e.target.value)} aria-label="Key name" />
          <button className="btn btn-primary" disabled={busy || keys.length >= limit || scopes.length === 0}>{busy ? <LoaderCircle className="spin" size={15} /> : <Plus size={15} />} Create key</button>
        </form>
        {loading ? <p className="muted-note">Loading…</p> : keys.length === 0 ? (
          <EmptyState icon={<KeyRound size={22} />} title="No API keys yet" desc="Create a key to start building. Keys are stored hashed, so we can’t show them again." />
        ) : (
          <ul className="tx-list">
            {keys.map(k => (
              <li key={k.id}>
                <span className="activity-icon blue"><KeyRound size={16} /></span>
                <div><b>{k.label}</b><small>Created {timeAgo(k.created_at)} · {k.last_used_at ? `last used ${timeAgo(k.last_used_at)}` : 'never used'} · scope: {k.scopes.join(', ') || 'none'}</small></div>
                <button className="btn btn-outline btn-xs" onClick={() => void revoke(k)}><Trash2 size={12} /> Revoke</button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><div><h2>SMS webhook</h2><p>We POST each incoming SMS to your server, signed with HMAC-SHA256.</p></div></div>
        {hookMsg && <div className="alert alert-success" role="status">{hookMsg}</div>}
        {hookSecret && <div className="key-secret" style={{ marginBottom: 12 }}><span style={{ flex: 1 }}>{hookSecret}</span><button className="btn btn-outline btn-xs" onClick={() => void navigator.clipboard?.writeText(hookSecret)}><Copy size={12} /> Copy</button></div>}
        <form className="inline-form" onSubmit={saveHook}>
          <input className="input" type="url" required placeholder="https://example.com/hooks/getotp" value={hookUrl} onChange={e => setHookUrl(e.target.value)} aria-label="Webhook URL" />
          <button className="btn btn-primary" disabled={busy}><Webhook size={15} /> {hook ? 'Replace & new secret' : 'Save webhook'}</button>
          {hook && <button type="button" className="btn btn-outline" onClick={() => void removeHook()}>Remove</button>}
        </form>
        {hook && <p className="fine-note">Last delivery: {hook.lastDeliveryAt ? `${timeAgo(hook.lastDeliveryAt)} (HTTP ${hook.lastStatus || 'failed'})` : 'none yet'}. Saving again issues a new signing secret.</p>}
      </section>
      <section className="card info-card"><span className="stat-icon green"><ShieldCheck size={20} /></span><h3>Build with the API</h3><p>Keys are hashed at rest, scoped, rate limited to 120 requests a minute and can be revoked at any time. Only grant the permissions an integration needs.</p><Link href="/docs/api" className="btn btn-outline btn-sm"><BookOpen size={14} /> Read the API docs</Link></section>
    </>
  );
}
