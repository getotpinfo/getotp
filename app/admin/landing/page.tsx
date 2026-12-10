'use client';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, LoaderCircle, Plus, Trash2 } from 'lucide-react';
import { Toggle } from '@/components/ui';

type Faq = { question: string; answer: string; active: boolean };
type Country = { code: string; active: boolean };

function move<T>(list: T[], i: number, d: number): T[] {
  const j = i + d; if (j < 0 || j >= list.length) return list;
  const next = [...list]; [next[i], next[j]] = [next[j], next[i]]; return next;
}

export default function AdminLandingPage() {
  const [faqs, setFaqs] = useState<Faq[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [available, setAvailable] = useState<{ code: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const r = await fetch('/api/admin/landing', { credentials: 'same-origin', cache: 'no-store' }); const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Unable to load landing content.');
      setFaqs(d.faqs); setCountries(d.countries); setAvailable(d.available);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load landing content.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const nameOf = (code: string) => available.find(a => a.code === code)?.name ?? code;
  const unused = available.filter(a => !countries.some(c => c.code === a.code));

  async function save() {
    setBusy(true); setError(''); setMessage('');
    try {
      const r = await fetch('/api/admin/landing', { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ faqs, countries }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || 'The content could not be saved.');
      setMessage('Saved. The landing page updates within a few minutes.');
    } catch (e) { setError(e instanceof Error ? e.message : 'The content could not be saved.'); }
    finally { setBusy(false); }
  }

  return (
    <div className="admin-card card wide">
      <div className="admin-card-head"><div><h2>Landing page content</h2><p>Featured countries and the FAQ shown on the public landing page. Country prices and service counts always come from the live provider catalog.</p></div>
        <button className="btn btn-primary btn-sm" disabled={busy || loading} onClick={() => void save()}>{busy ? 'Saving…' : 'Save changes'}</button></div>
      {message && <div role="status" className="alert alert-success"><CheckCircle2 size={16} /> {message}</div>}
      {error && <div role="alert" className="alert alert-error"><AlertTriangle size={16} /> {error}</div>}
      {loading && <p className="muted-note"><LoaderCircle className="spin" size={14} /> Loading…</p>}

      <h3 className="admin-sub">Popular countries</h3>
      {countries.map((c, i) => (
        <div className="land-row" key={c.code}>
          <b style={{ flex: 1 }}>{nameOf(c.code)} <small className="muted-note">{c.code}</small></b>
          <label><Toggle on={c.active} label={`Show ${nameOf(c.code)}`} onChange={v => setCountries(l => l.map((x, k) => (k === i ? { ...x, active: v } : x)))} /> Visible</label>
          <button className="icon-btn" aria-label="Move up" onClick={() => setCountries(l => move(l, i, -1))}><ArrowUp size={14} /></button>
          <button className="icon-btn" aria-label="Move down" onClick={() => setCountries(l => move(l, i, 1))}><ArrowDown size={14} /></button>
          <button className="icon-btn" aria-label={`Remove ${nameOf(c.code)}`} onClick={() => setCountries(l => l.filter((_, k) => k !== i))}><Trash2 size={14} /></button>
        </div>
      ))}
      {unused.length > 0 && countries.length < 12 && (
        <select className="input" aria-label="Add a country" value="" onChange={e => e.target.value && setCountries(l => [...l, { code: e.target.value, active: true }])}>
          <option value="">+ Add a country…</option>
          {unused.map(a => <option key={a.code} value={a.code}>{a.name}</option>)}
        </select>
      )}

      <h3 className="admin-sub" style={{ marginTop: 24 }}>Frequently asked questions</h3>
      {faqs.map((f, i) => (
        <div className="plan-edit" key={i}>
          <label className="field-label">Question<input className="input" maxLength={160} value={f.question} onChange={e => setFaqs(l => l.map((x, k) => (k === i ? { ...x, question: e.target.value } : x)))} /></label>
          <label className="field-label">Answer<textarea maxLength={1200} value={f.answer} onChange={e => setFaqs(l => l.map((x, k) => (k === i ? { ...x, answer: e.target.value } : x)))} /></label>
          <div className="row" style={{ alignItems: 'center', gap: 10 }}>
            <label><Toggle on={f.active} label="Show this question" onChange={v => setFaqs(l => l.map((x, k) => (k === i ? { ...x, active: v } : x)))} /> Visible</label>
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
              <button className="icon-btn" aria-label="Move up" onClick={() => setFaqs(l => move(l, i, -1))}><ArrowUp size={14} /></button>
              <button className="icon-btn" aria-label="Move down" onClick={() => setFaqs(l => move(l, i, 1))}><ArrowDown size={14} /></button>
              <button className="icon-btn" aria-label="Delete question" onClick={() => setFaqs(l => l.filter((_, k) => k !== i))}><Trash2 size={14} /></button>
            </span>
          </div>
        </div>
      ))}
      {faqs.length < 20 && <button className="btn btn-outline btn-sm" onClick={() => setFaqs(l => [...l, { question: '', answer: '', active: true }])}><Plus size={14} /> Add question</button>}
    </div>
  );
}
