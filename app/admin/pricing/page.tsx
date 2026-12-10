'use client';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, LoaderCircle } from 'lucide-react';
import { Toggle } from '@/components/ui';

type Plan = { id: string; name: string; tagline: string; priceMinor: number; features: string[]; featured: boolean; active: boolean };

export default function AdminPricingPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [price, setPrice] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const r = await fetch('/api/admin/plans', { credentials: 'same-origin', cache: 'no-store' }); const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Unable to load plans.');
      setPlans(d.plans); setPrice(Object.fromEntries(d.plans.map((p: Plan) => [p.id, (p.priceMinor / 100).toFixed(2)])));
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load plans.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const patch = (id: string, change: Partial<Plan>) => setPlans(list => list.map(p => (p.id === id ? { ...p, ...change } : p)));

  async function save(plan: Plan) {
    const dollars = Number(price[plan.id]);
    if (!Number.isFinite(dollars) || dollars < 0) { setError('Enter a valid price.'); return; }
    setBusy(plan.id); setError(''); setMessage('');
    try {
      const r = await fetch('/api/admin/plans', { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...plan, priceMinor: Math.round(dollars * 100) }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || 'The plan could not be saved.');
      setMessage(`${plan.name} saved. The landing page updates within a few minutes.`); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'The plan could not be saved.'); }
    finally { setBusy(''); }
  }

  return (
    <div className="admin-card card wide">
      <div className="admin-card-head"><div><h2>Pricing plans</h2><p>These plans are shown on the public landing page. Prices are per number, in USD.</p></div></div>
      {message && <div role="status" className="alert alert-success"><CheckCircle2 size={16} /> {message}</div>}
      {error && <div role="alert" className="alert alert-error"><AlertTriangle size={16} /> {error}</div>}
      {loading && <p className="muted-note"><LoaderCircle className="spin" size={14} /> Loading…</p>}
      {plans.map(p => (
        <div className="plan-edit" key={p.id}>
          <div className="plan-grid">
            <label className="field-label">Name<input className="input" value={p.name} maxLength={40} onChange={e => patch(p.id, { name: e.target.value })} /></label>
            <label className="field-label">Tagline<input className="input" value={p.tagline} maxLength={80} onChange={e => patch(p.id, { tagline: e.target.value })} /></label>
            <label className="field-label">Price per number (USD)<input className="input" inputMode="decimal" value={price[p.id] ?? ''} onChange={e => setPrice(v => ({ ...v, [p.id]: e.target.value }))} /></label>
          </div>
          <label className="field-label">Features (one per line)<textarea value={p.features.join('\n')} onChange={e => patch(p.id, { features: e.target.value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 8) })} /></label>
          <div className="row">
            <label><Toggle on={p.featured} label={`Mark ${p.name} as most popular`} onChange={v => patch(p.id, { featured: v })} /> Most popular</label>
            <label><Toggle on={p.active} label={`Show ${p.name} on the landing page`} onChange={v => patch(p.id, { active: v })} /> Visible</label>
            <button className="btn btn-primary btn-sm" style={{ marginLeft: 'auto' }} disabled={busy === p.id} onClick={() => void save(p)}>{busy === p.id ? 'Saving…' : 'Save plan'}</button>
          </div>
        </div>
      ))}
    </div>
  );
}
