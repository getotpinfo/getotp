'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, LoaderCircle, RefreshCw } from 'lucide-react';
import { PAYMENT_METHODS, type PaymentMethodId } from '@/lib/payments/types';
import { Toggle } from '@/components/ui';

type Method = { id: PaymentMethodId; name: string; category: string; description: string; enabled: boolean; configuration_status: string; credentialsConfigured: boolean; requiresWebhook: boolean; requiresManualReview: boolean; updated_at?: string; fee_label?: string };

/** Display-only brand tiles and published fee labels shown beside each method. */
const BRAND: Record<PaymentMethodId, { letter: string; bg: string; fg: string; label: string }> = {
  paystack: { letter: 'P', bg: '#0b2a6f', fg: '#35c4f0', label: 'Paystack' },
  paypal: { letter: 'P', bg: '#ff8a1f', fg: '#ffffff', label: 'PayPal' },
  bank_transfer: { letter: 'B', bg: '#dcecff', fg: '#2e6bd1', label: 'Direct Bank Transfer' },
  stripe: { letter: 'S', bg: '#635bff', fg: '#ffffff', label: 'Stripe' },
  coinbase_commerce: { letter: 'C', bg: '#0e1e46', fg: '#ffffff', label: 'Coinbase Commerce' },
  nowpayments: { letter: 'N', bg: '#1f4fd8', fg: '#ffffff', label: 'NOWPayments' },
  manual_crypto: { letter: 'M', bg: '#ff4d2e', fg: '#ffffff', label: 'Manual Crypto Deposits' },
};

export default function AdminPaymentsPage() {
  const [methods, setMethods] = useState<Method[]>([]);
  const [draft, setDraft] = useState<Partial<Record<PaymentMethodId, boolean>>>({});
  const [fees, setFees] = useState<Partial<Record<PaymentMethodId, string>>>({});
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<'load' | 'save' | null>('load');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setBusy('load'); setError('');
    try {
      const response = await fetch('/api/admin/payment-methods', { credentials: 'same-origin', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to load settings');
      setMethods(data.methods); setDraft({}); setFees({}); setLoaded(true);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load settings'); setLoaded(false); }
    finally { setBusy(null); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const current = (id: PaymentMethodId) => draft[id] ?? methods.find(m => m.id === id)?.enabled ?? false;
  const dirty = useMemo(() => methods.filter(m => (draft[m.id] !== undefined && draft[m.id] !== m.enabled) || (fees[m.id] !== undefined && fees[m.id] !== (m.fee_label ?? ''))), [methods, draft, fees]);

  function stage(id: PaymentMethodId, next: boolean) {
    setMessage('');
    setDraft(prev => ({ ...prev, [id]: next }));
  }

  async function save() {
    setBusy('save'); setError(''); setMessage('');
    const saved: string[] = [];
    try {
      for (const method of dirty) {
        const body: { id: PaymentMethodId; enabled?: boolean; feeLabel?: string } = { id: method.id };
        if (draft[method.id] !== undefined && draft[method.id] !== method.enabled) body.enabled = draft[method.id];
        if (fees[method.id] !== undefined && fees[method.id] !== (method.fee_label ?? '')) body.feeLabel = fees[method.id];
        const response = await fetch('/api/admin/payment-methods', { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const data = await response.json();
        if (!response.ok) throw new Error(`${method.name}: ${data.error || 'could not be updated'}`);
        saved.push(method.name);
        setMethods(list => list.map(item => item.id === method.id ? { ...item, ...data.method, fee_label: body.feeLabel ?? item.fee_label } : item));
        setDraft(prev => { const next = { ...prev }; delete next[method.id]; return next; });
        setFees(prev => { const next = { ...prev }; delete next[method.id]; return next; });
      }
      setMessage(saved.length ? `Saved: ${saved.join(', ')}.` : 'No changes to save.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save changes');
      if (saved.length) setMessage(`Saved before the error: ${saved.join(', ')}.`);
    } finally { setBusy(null); }
  }

  return (
    <div className="admin-card card">
      <div className="admin-card-head">
        <div><h2>Payment Methods</h2><p>Manage and configure your payment providers.</p></div>
        <button className="btn btn-outline btn-sm" onClick={() => void load()} disabled={busy !== null}>{busy === 'load' ? <LoaderCircle className="spin" size={14} /> : <RefreshCw size={14} />} Reload</button>
      </div>

      {message && <div role="status" className="alert alert-success"><CheckCircle2 size={16} /> {message}</div>}
      {error && <div role="alert" className="alert alert-error"><AlertTriangle size={16} /> {error}</div>}

      <div className="pm-table" role="table" aria-label="Payment methods">
        <div className="pm-row pm-head" role="row"><span role="columnheader">Method</span><span role="columnheader">Status</span><span role="columnheader">Transaction Fee</span><span role="columnheader">Credentials</span></div>
        {PAYMENT_METHODS.map(def => {
          const brand = BRAND[def.id];
          const method = methods.find(m => m.id === def.id);
          return (
            <div className="pm-row" role="row" key={def.id}>
              <span className="pm-method" role="cell">
                <i className="pm-tile" style={{ background: brand.bg, color: brand.fg }}>{brand.letter}</i>
                <span><b>{brand.label}</b>{def.requiresManualReview && <small>Manual review</small>}</span>
              </span>
              <span role="cell"><Toggle on={current(def.id)} disabled={!loaded || busy !== null} label={`${current(def.id) ? 'Disable' : 'Enable'} ${brand.label}`} onChange={next => stage(def.id, next)} /></span>
              <span className="pm-fee" role="cell"><input className="fee-input" aria-label={`${brand.label} transaction fee`} maxLength={40} disabled={!loaded || busy !== null} value={fees[def.id] ?? method?.fee_label ?? ''} onChange={e => setFees(prev => ({ ...prev, [def.id]: e.target.value }))} /></span>
              <span role="cell"><Toggle on={Boolean(method?.credentialsConfigured)} disabled label={`${brand.label} credentials ${method?.credentialsConfigured ? 'configured' : 'not configured'}`} /></span>
            </div>
          );
        })}
      </div>

      <button className="btn btn-primary btn-block btn-lg" onClick={() => void save()} disabled={!loaded || busy !== null || dirty.length === 0}>
        {busy === 'save' ? <><LoaderCircle className="spin" size={16} /> Saving…</> : `Save Changes${dirty.length ? ` (${dirty.length})` : ''}`}
      </button>

      <div className="alert alert-warn pm-note"><AlertTriangle size={16} /><p>A method can only be enabled once its server credentials are configured. Keep methods disabled until staging checkout, webhook, idempotency and duplicate-credit tests pass. Manual bank-transfer and crypto submissions require independent human verification in Deposits before approval. Fee labels are display text only and are not used for billing.</p></div>
    </div>
  );
}
