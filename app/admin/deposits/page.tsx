'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, AlertTriangle, CheckCircle2, Clock3, LoaderCircle, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';

type Deposit = {
  id: string;
  user_id: string;
  email: string;
  method_id: 'bank_transfer' | 'manual_crypto' | string;
  amount_minor: number | string;
  currency: string;
  status: string;
  provider_reference: string | null;
  transaction_hash: string | null;
  customer_note: string | null;
  created_at: string;
};

type Filter = 'awaiting_review' | 'pending' | 'confirmed' | 'rejected';
const filters: { value: Filter; label: string }[] = [
  { value: 'awaiting_review', label: 'Awaiting review' },
  { value: 'pending', label: 'Pending' },
  { value: 'confirmed', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];
const methodName = (id: string) => id === 'bank_transfer' ? 'Bank transfer' : id === 'manual_crypto' ? 'Manual crypto' : id.replaceAll('_', ' ');
const money = (minor: number | string, currency: string) => `${currency} ${(Number(minor) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dateTime = (value: string) => new Date(value).toLocaleString();

export default function AdminDepositsPage() {
  const [filter, setFilter] = useState<Filter>('awaiting_review');
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await fetch(`/api/admin/deposits?status=${encodeURIComponent(filter)}`, { credentials: 'same-origin', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not load deposit submissions');
      setDeposits(Array.isArray(data.deposits) ? data.deposits : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load deposit submissions');
      setDeposits([]);
    } finally { setLoading(false); }
  }, [filter]);

  useEffect(() => { void load(); }, [load]);

  async function review(deposit: Deposit) {
    const reviewReason = (reason[deposit.id] || '').trim();
    if (reviewReason.length < 3) { setError('Add a review note of at least 3 characters before taking action.'); return; }
    const prompt = 'Confirm you want to reject this deposit submission. Only signed settlement notifications can credit a wallet.';
    if (!window.confirm(prompt)) return;
    setBusyId(deposit.id); setError(''); setMessage('');
    try {
      const response = await fetch('/api/admin/deposits', {
        method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ depositId: deposit.id, decision: 'reject', reason: reviewReason }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Review action failed');
      setMessage('Deposit rejected. No wallet credit was made.');
      setDeposits(current => current.filter(item => item.id !== deposit.id));
      setReason(current => { const next = { ...current }; delete next[deposit.id]; return next; });
    } catch (e) { setError(e instanceof Error ? e.message : 'Review action failed'); }
    finally { setBusyId(null); }
  }

  return <>
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-10">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end"><div><p className="text-sm font-semibold text-slate-400">WALLET OPERATIONS</p><h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">Deposit review</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">Review customer-submitted bank transfers and crypto transactions. This screen can reject submissions; wallet credits require independently verified signed settlement events.</p></div><button onClick={() => void load()} disabled={loading || busyId !== null} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#f92b46] px-5 py-3 font-semibold text-white shadow-lg shadow-rose-200 disabled:opacity-50">{loading ? <LoaderCircle className="animate-spin" size={17}/> : <RefreshCw size={17}/>} Refresh submissions</button></div>

      <section className="mt-7 rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-6"><div className="flex items-start gap-3"><AlertTriangle className="mt-0.5 shrink-0 text-amber-700" size={21}/><div><h2 className="font-bold text-amber-950">No manual wallet credits</h2><p className="mt-1 text-sm leading-6 text-amber-900">A reference, transaction hash, screenshot, or customer note is not proof of settlement. Deposits are credited only by signed bank-settlement or blockchain-finality webhooks after matching the amount, currency, destination and unique transaction ID. Use this screen to reject invalid submissions; never manually credit a wallet.</p></div></div></section>

      {message && <div role="status" className="mt-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800"><CheckCircle2 size={18}/>{message}</div>}
      {error && <div role="alert" className="mt-5 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800"><AlertTriangle size={18}/>{error}</div>}

      <div className="mt-7 flex flex-wrap gap-2" role="tablist" aria-label="Deposit status filter">{filters.map(item => <button key={item.value} role="tab" aria-selected={filter === item.value} onClick={() => setFilter(item.value)} className={`rounded-xl px-4 py-2.5 text-sm font-bold transition ${filter === item.value ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}>{item.label}</button>)}</div>

      <div className="mt-5 space-y-4">
        {loading && deposits.length === 0 && <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500"><LoaderCircle className="mx-auto mb-3 animate-spin" size={24}/>Loading deposit submissions…</div>}
        {!loading && deposits.length === 0 && !error && <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center"><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-500"><Clock3 size={22}/></div><h2 className="mt-4 font-bold">No submissions in this view</h2><p className="mt-1 text-sm text-slate-500">New deposit submissions matching this status will appear here.</p></div>}
        {deposits.map(deposit => <article key={deposit.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-5 sm:flex-row sm:items-start"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-extrabold">{money(deposit.amount_minor, deposit.currency)}</h2><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${deposit.status === 'confirmed' ? 'bg-emerald-50 text-emerald-700' : deposit.status === 'rejected' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-800'}`}>{deposit.status.replaceAll('_', ' ')}</span></div><p className="mt-1 break-all text-sm text-slate-500">{deposit.email}</p><p className="mt-1 text-xs text-slate-400">Submitted {dateTime(deposit.created_at)}</p></div><div className="rounded-xl bg-slate-50 px-3 py-2 text-sm font-bold text-slate-700">{methodName(deposit.method_id)}</div></div>
          <dl className="mt-5 grid gap-4 sm:grid-cols-2"><Info label="Submission ID" value={deposit.id}/><Info label="Customer ID" value={deposit.user_id}/><Info label="Bank transfer reference" value={deposit.provider_reference}/><Info label="Transaction hash" value={deposit.transaction_hash}/><div className="sm:col-span-2"><dt className="text-xs font-bold uppercase tracking-wide text-slate-400">Customer note</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700">{deposit.customer_note || 'No note supplied'}</dd></div></dl>
          {['pending', 'awaiting_review'].includes(deposit.status) && <div className="mt-5 border-t border-slate-100 pt-5"><label htmlFor={`reason-${deposit.id}`} className="block text-sm font-bold text-slate-700">Review note <span className="font-normal text-slate-400">(required for audit log)</span></label><textarea id={`reason-${deposit.id}`} value={reason[deposit.id] || ''} onChange={event => setReason(current => ({ ...current, [deposit.id]: event.target.value }))} maxLength={500} rows={2} placeholder="Explain why this submission should be rejected." className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none transition focus:border-rose-300 focus:ring-2 focus:ring-rose-100"/><div className="mt-3 flex flex-col gap-3 sm:flex-row sm:justify-end"><button onClick={() => void review(deposit)} disabled={busyId !== null} className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 px-4 py-3 text-sm font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50">{busyId === deposit.id ? <LoaderCircle className="animate-spin" size={16}/> : <XCircle size={16}/>} Reject submission</button></div></div>}
        </article>)}
      </div>
      <p className="mt-7 text-xs leading-5 text-slate-400">Access is enforced by the admin API, not by this page. Every review action requires an authenticated administrator, an audit reason, and a single-use status transition.</p>
    </div>
  </>;
}

function Info({ label, value }: { label: string; value: string | null }) {
  return <div className="min-w-0"><dt className="text-xs font-bold uppercase tracking-wide text-slate-400">{label}</dt><dd className="mt-1 break-all text-sm text-slate-700">{value || '—'}</dd></div>;
}
