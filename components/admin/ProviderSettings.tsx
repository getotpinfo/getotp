'use client';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, LoaderCircle, RefreshCw, Save, Server, ArrowUp, ArrowDown, Wifi } from 'lucide-react';

type Provider = { key: 'smspool'|'juicysms'|'fivesim'; label: string; configured: boolean; credentialsConfigured?: boolean; credentials: string; allowedServices?: string[]; resellerApproved?: boolean; priceUnitConfigured?: boolean };
type Routing = { primary: Provider['key']; fallbacks: Provider['key'][] };

export function ProviderSettings() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [routing, setRouting] = useState<Routing>({ primary: 'smspool', fallbacks: ['juicysms'] });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/admin/providers', { credentials: 'same-origin', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to load provider settings.');
      setProviders(data.providers || []); setRouting(data.routing || { primary: 'smspool', fallbacks: ['juicysms'] });
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load provider settings.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  function toggleFallback(key: Provider['key']) {
    setRouting(current => ({ ...current, fallbacks: current.fallbacks.includes(key) ? current.fallbacks.filter(v => v !== key) : [...current.fallbacks, key].filter(v => v !== current.primary).slice(0, 2) }));
  }
  function moveFallback(index: number, direction: -1|1) {
    setRouting(current => { const next = [...current.fallbacks]; const target = index + direction; if (target < 0 || target >= next.length) return current; [next[index], next[target]] = [next[target], next[index]]; return { ...current, fallbacks: next }; });
  }
  async function save() {
    setSaving(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/admin/providers', { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(routing) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Could not save provider routing.');
      setMessage('Provider routing saved. New catalog requests and purchases will use this order.'); setRouting(data.routing);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save provider routing.'); }
    finally { setSaving(false); }
  }
  async function test(key: Provider['key']) {
    setTesting(key); setError(''); setMessage('');
    try {
      const response = await fetch('/api/admin/providers', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider: key }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Connection test failed.');
      setMessage(`${data.message}${data.account ? ` 5SIM balance: ${data.account.balance}; rating: ${data.account.rating}.` : ''}`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Connection test failed.'); }
    finally { setTesting(''); }
  }
  const selected = providers.find(p => p.key === routing.primary);

  return <section className="admin-card card wide">
    <div className="admin-card-head"><div><h2>SMS Provider Routing</h2><p>Choose the default supplier and the order in which approved backup suppliers are tried.</p></div><button className="btn btn-outline btn-sm" onClick={() => void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
    {message && <div role="status" className="alert alert-success"><CheckCircle2 size={16}/>{message}</div>}
    {error && <div role="alert" className="alert alert-error"><AlertTriangle size={16}/>{error}</div>}
    {loading ? <div className="sys-list"><LoaderCircle className="spin" size={18}/> Loading provider settings…</div> : <>
      <div className="form-grid" style={{ marginBottom: 22 }}>
        <label className="field"><span>Default provider</span><select className="input" value={routing.primary} onChange={e => setRouting(current => ({ ...current, primary: e.target.value as Provider['key'], fallbacks: current.fallbacks.filter(v => v !== e.target.value) }))}>{providers.map(p => <option key={p.key} value={p.key} disabled={!p.configured}>{p.label}{p.configured ? '' : ' — not configured'}</option>)}</select><small>The first provider queried for catalog availability and new allocations.</small></label>
      </div>
      <div className="admin-section-title"><h3>Fallback priority</h3><p>Select up to two configured providers. They are attempted in the order shown, only after a definite retryable failure.</p></div>
      <div className="provider-option-list">
        {providers.filter(p => p.key !== routing.primary).map(p => <label className="provider-option" key={p.key}>
          <input type="checkbox" checked={routing.fallbacks.includes(p.key)} disabled={(!p.configured && !routing.fallbacks.includes(p.key)) || (!routing.fallbacks.includes(p.key) && routing.fallbacks.length >= 2)} onChange={() => toggleFallback(p.key)}/>
          <span className="provider-option-main"><b>{p.label}</b><small>{p.configured ? 'Credentials configured' : `Not configured · ${p.credentials}`}{p.key === 'fivesim' ? ` · reseller approval ${p.resellerApproved ? 'recorded' : 'required'} · ${p.allowedServices?.length || 0} allowlisted service code(s) · price conversion ${p.priceUnitConfigured ? 'set' : 'required'}` : ''}</small></span>
          <span className={`pill pill-${p.configured ? 'active' : 'wait'}`}>{p.configured ? 'Ready' : 'Setup required'}</span>
        </label>)}
      </div>
      {routing.fallbacks.length > 0 && <div className="fallback-order"><b>Fallback order</b>{routing.fallbacks.map((key, index) => <div className="fallback-row" key={key}><span>{index + 1}. {providers.find(p => p.key === key)?.label || key}</span><span><button className="btn btn-outline btn-xs" aria-label="Move fallback up" disabled={index === 0} onClick={() => moveFallback(index, -1)}><ArrowUp size={13}/></button><button className="btn btn-outline btn-xs" aria-label="Move fallback down" disabled={index === routing.fallbacks.length - 1} onClick={() => moveFallback(index, 1)}><ArrowDown size={13}/></button></span></div>)}</div>}
      <div className="admin-section-title" style={{ marginTop: 28 }}><h3>Provider connections</h3><p>API keys are server-side environment secrets and are never displayed here.</p></div>
      <div className="provider-connection-list">{providers.map(p => <div className="provider-connection" key={p.key}><div><b>{p.label}</b><small>{p.credentials}: {p.credentialsConfigured ? 'present' : 'missing'}</small>{p.key === 'fivesim' && <small>Requires written reseller approval, FIVESIM_ALLOWED_SERVICE_CODES, and a verified FIVESIM_COINS_PER_USD conversion. Only allowlisted products are exposed.</small>}</div><div className="provider-connection-actions"><span className={`pill pill-${p.configured ? 'active' : 'wait'}`}>{p.configured ? 'Configured' : 'Not configured'}</span><button className="btn btn-outline btn-xs" disabled={!p.configured || testing !== ''} onClick={() => void test(p.key)}>{testing === p.key ? <LoaderCircle size={13} className="spin"/> : <Wifi size={13}/>} Test</button></div></div>)}</div>
      {selected && !selected.configured && <div className="alert alert-error" style={{ marginTop: 16 }}>The selected default provider has no API credentials configured. Configure its secret before enabling production purchases.</div>}
      <div className="admin-actions" style={{ marginTop: 22 }}><button className="btn btn-primary" onClick={() => void save()} disabled={saving || !providers.find(p => p.key === routing.primary)?.configured}>{saving ? <LoaderCircle className="spin" size={15}/> : <Save size={15}/>} Save provider routing</button></div>
      <p className="faint" style={{ marginTop: 14 }}>Safety: ambiguous allocation timeouts are never retried against another provider, preventing duplicate supplier purchases. 5SIM remains unavailable unless its API key and explicit approved-service allowlist are configured.</p>
    </>}
  </section>;
}
