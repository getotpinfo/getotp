'use client';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, LoaderCircle, Save } from 'lucide-react';

export default function DepositPolicyPage() {
  const [amount, setAmount] = useState('10.00');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/admin/deposit-policy', { credentials: 'same-origin', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to load deposit policy.');
      setAmount((data.minimumDepositMinor / 100).toFixed(2));
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load deposit policy.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function save() {
    const value = Number(amount);
    if (!Number.isFinite(value) || value < 0 || value > 10000 || !/^\d+(\.\d{1,2})?$/.test(amount.trim())) { setError('Enter an amount between $0.00 and $10,000.00.'); return; }
    setSaving(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/admin/deposit-policy', { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ minimumDepositMinor: Math.round(value * 100) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not save deposit policy.');
      setAmount((data.minimumDepositMinor / 100).toFixed(2));
      setMessage('Minimum deposit policy saved. New service purchases will enforce verified deposit history immediately.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save deposit policy.'); }
    finally { setSaving(false); }
  }

  return <section className="admin-card card wide">
    <div className="admin-card-head"><div><h2>Minimum deposit policy</h2><p>Set the cumulative amount a customer must have deposited and had verified before they can initiate a service.</p></div></div>
    {message && <div role="status" className="alert alert-success"><CheckCircle2 size={16}/>{message}</div>}
    {error && <div role="alert" className="alert alert-error"><AlertTriangle size={16}/>{error}</div>}
    {loading ? <p className="muted-note"><LoaderCircle className="spin" size={14}/> Loading…</p> : <>
      <label className="field-label" htmlFor="minimum-deposit">Minimum cumulative verified deposits (USD)</label>
      <div className="row" style={{ alignItems: 'center', maxWidth: 520 }}>
        <span className="muted-note">$</span>
        <input id="minimum-deposit" className="input" type="number" min="0" max="10000" step="0.01" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} />
        <button className="btn btn-primary" onClick={() => void save()} disabled={saving}>{saving ? <LoaderCircle className="spin" size={16}/> : <Save size={16}/>} Save policy</button>
      </div>
      <p className="muted-note" style={{ marginTop: 14 }}>Customers must have at least this much in cumulative verified deposits before starting a service. Referral rewards and demo balances do not count. Set $0.00 to remove the amount threshold, but a customer must still make at least one verified deposit. Available wallet funds are checked separately at purchase time. Existing orders are not affected.</p>
    </>}
  </section>;
}
