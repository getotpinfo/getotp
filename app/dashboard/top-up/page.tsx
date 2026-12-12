'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Banknote, Bitcoin, CheckCircle2, CircleDollarSign, CreditCard, Info, LoaderCircle, WalletCards } from 'lucide-react';
import type { PaymentMethodId } from '@/lib/payments/types';

type Method = { id: PaymentMethodId; name: string; category: string; description: string; requiresManualReview: boolean };
type DepositSubmission = { id: string; method_id: string; amount_minor: number | string; currency: string; status: string; provider_reference: string | null; transaction_hash: string | null; customer_note: string | null; created_at: string; reviewed_at: string | null };
const icons: Record<PaymentMethodId, typeof CreditCard> = { paystack: CreditCard, paypal: WalletCards, bank_transfer: Banknote, stripe: CreditCard, coinbase_commerce: Bitcoin, nowpayments: CircleDollarSign, manual_crypto: Bitcoin };
const amounts = [10, 20, 50, 100];

export default function TopUpPage() {
  const [methods, setMethods] = useState<Method[]>([]);
  const [amount, setAmount] = useState(20);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethodId | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [error, setError] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [checkoutKey, setCheckoutKey] = useState('');
  const [paymentNotice, setPaymentNotice] = useState('');
  const [depositReference, setDepositReference] = useState('');
  const [transactionHash, setTransactionHash] = useState('');
  const [sourceAddress, setSourceAddress] = useState('');
  const [depositNote, setDepositNote] = useState('');
  const [depositHistory, setDepositHistory] = useState<DepositSubmission[]>([]);
  const [historyError, setHistoryError] = useState('');

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const paymentId = query.get('payment');
    if (paymentId) {
      const refreshStatus = async () => {
        if (query.get('paypal_return') === '1') {
          const orderId = query.get('token');
          if (!orderId) throw new Error('PayPal order reference is missing');
          const capture = await fetch('/api/payments/paypal/capture', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paymentId, orderId }) });
          const captureData = await capture.json();
          if (!capture.ok) throw new Error(captureData.error || 'PayPal capture is pending');
        }
        const response = await fetch(`/api/payments/${encodeURIComponent(paymentId)}`, { cache: 'no-store' });
        const data = await response.json();
        if (!response.ok) throw new Error('Payment status unavailable');
        const status = data.payment?.status;
        setPaymentNotice(status === 'paid' ? 'Deposit confirmed. Your wallet has been credited.' : status === 'failed' ? 'The payment was not completed. You can start a new checkout.' : 'Payment is processing. Your wallet will update after provider confirmation.');
      };
      void refreshStatus().catch(() => setPaymentNotice('Payment status is being updated. Please check your wallet again shortly.'));
    }
    fetch('/api/deposits', { cache: 'no-store' })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load deposit history');
        setDepositHistory(Array.isArray(data.deposits) ? data.deposits : []);
      })
      .catch(() => setHistoryError('Deposit history is temporarily unavailable.'));
    fetch('/api/payment-methods', { cache: 'no-store' })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error('Could not load payment options');
        const available = (data.methods ?? []) as Method[];
        setMethods(available);
        setSelectedMethod(available[0]?.id ?? null);
      })
      .catch(() => setError('Payment options are temporarily unavailable. Please try again later.'))
      .finally(() => setLoading(false));
  }, []);

  async function continueToPayment() {
    if (!selectedMethod) return;
    if (selectedMethod === 'bank_transfer' || selectedMethod === 'manual_crypto') {
      if (selectedMethod === 'bank_transfer' && !depositReference.trim()) { setCheckoutError('Enter the bank transfer reference.'); return; }
      if (selectedMethod === 'manual_crypto' && (!transactionHash.trim() || !sourceAddress.trim())) { setCheckoutError('Enter the transaction hash and sending wallet address.'); return; }
      setCheckoutLoading(true); setCheckoutError('');
      try {
        const key = checkoutKey || crypto.randomUUID(); setCheckoutKey(key);
        const response = await fetch('/api/deposits', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: JSON.stringify({ methodId: selectedMethod, amountMinor: amount * 100, currency: 'USD', reference: depositReference.trim() || undefined, transactionHash: transactionHash.trim() || undefined, sourceAddress: sourceAddress.trim() || undefined, note: depositNote.trim() || undefined }) });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Deposit submission failed');
        setPaymentNotice(`Deposit submission received (${data.deposit?.id || 'reference saved'}). It is awaiting manual review; your wallet is not credited until payment is independently verified.`);
        setCheckoutError(''); setDepositReference(''); setTransactionHash(''); setDepositNote(''); setCheckoutKey('');
        const historyResponse = await fetch('/api/deposits', { cache: 'no-store' });
        const historyData = await historyResponse.json();
        if (historyResponse.ok) setDepositHistory(Array.isArray(historyData.deposits) ? historyData.deposits : []);
      } catch (e) { setCheckoutError(e instanceof Error ? e.message : 'Deposit submission failed. Please retry safely.'); }
      finally { setCheckoutLoading(false); }
      return;
    }
    if (selectedMethod !== 'paystack' && selectedMethod !== 'stripe' && selectedMethod !== 'paypal' && selectedMethod !== 'coinbase_commerce' && selectedMethod !== 'nowpayments') { setCheckoutError('This payment method is not available for checkout yet.'); return; }
    setCheckoutLoading(true);
    setCheckoutError('');
    try {
      const key = checkoutKey || crypto.randomUUID();
      setCheckoutKey(key);
      const checkoutEndpoint = selectedMethod === 'stripe' ? '/api/payments/stripe/checkout' : selectedMethod === 'paypal' ? '/api/payments/paypal/checkout' : selectedMethod === 'coinbase_commerce' ? '/api/payments/coinbase-commerce/checkout' : selectedMethod === 'nowpayments' ? '/api/payments/nowpayments/checkout' : '/api/payments/paystack/checkout';
      const response = await fetch(checkoutEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
        body: JSON.stringify({ amountMinor: amount * 100 }),
      });
      const data = await response.json();
      if (data.checkoutUrl && response.ok) {
        window.location.assign(data.checkoutUrl);
        return;
      }
      setCheckoutError(data.message || data.error || 'Checkout could not be started. Please refresh and check your payment history before retrying.');
      if (response.status !== 202) setCheckoutKey('');
    } catch {
      setCheckoutError('Checkout could not be started. Please refresh and check your payment history before retrying.');
    } finally {
      setCheckoutLoading(false);
    }
  }

  return <>
    <div className="topup">
      <div className="page-head"><div><Link href="/dashboard/wallet" className="back-link">← Wallet</Link><h1>Add funds</h1><p>Choose a deposit amount and an available payment method. Your USD wallet is credited only after the payment is verified or an administrator approves your deposit.</p></div></div>
      {paymentNotice && <div className="mt-5 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-800">{paymentNotice}</div>}
      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <section className="card pad"><h2 className="font-bold">Deposit amount</h2><div className="mt-4 grid grid-cols-2 gap-3">{amounts.map(value => <button key={value} onClick={() => { setAmount(value); setCheckoutKey(''); }} className={`rounded-xl border p-4 text-left transition ${amount === value ? 'border-[#f92b46] bg-rose-50 ring-1 ring-[#f92b46]' : 'border-slate-200 hover:border-slate-300'}`}><span className="text-xs font-semibold text-slate-400">TOP UP</span><span className="mt-1 block text-2xl font-extrabold">${value}</span></button>)}</div><div className="mt-5 rounded-xl bg-slate-50 p-4"><div className="flex items-center justify-between text-sm text-slate-500"><span>Deposit amount</span><span>${amount.toFixed(2)}</span></div><div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-3 font-bold"><span>Total</span><span className="text-xl">${amount.toFixed(2)}</span></div><p className="mt-2 text-xs text-slate-400">Wallet currency: USD. Any provider conversion or fees are shown by the payment provider before confirmation.</p></div></section>
        <section className="card pad"><div className="flex items-center justify-between"><h2 className="font-bold">Payment method</h2>{!loading && <span className="text-xs text-slate-400">{methods.length} available</span>}</div>
          {loading ? <div className="flex items-center gap-2 py-12 text-sm text-slate-500"><LoaderCircle className="animate-spin" size={18}/> Loading available methods…</div> : error ? <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div> : methods.length === 0 ? <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-5"><div className="flex items-start gap-3"><Info className="mt-0.5 shrink-0 text-slate-500" size={19}/><div><p className="font-semibold">No payment methods available yet</p><p className="mt-1 text-sm leading-6 text-slate-500">Deposits are temporarily unavailable while payment options are configured. Please check back later.</p></div></div></div> : <div className="mt-4 space-y-3">{methods.map(method => { const Icon = icons[method.id]; const selected = selectedMethod === method.id; return <button type="button" key={method.id} onClick={() => setSelectedMethod(method.id)} className={`flex w-full items-center gap-3 rounded-xl border p-4 text-left transition ${selected ? 'border-[#f92b46] bg-rose-50 ring-1 ring-[#f92b46]' : 'border-slate-200 hover:border-slate-300'}`}><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-50 text-[#f92b46]"><Icon size={20}/></div><div className="min-w-0 flex-1"><p className="font-semibold">{method.name}</p><p className="mt-0.5 text-xs leading-5 text-slate-500">{method.description}</p></div>{method.requiresManualReview && <span className="rounded-full bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-700">Manual review</span>}{selected ? <CheckCircle2 className="text-emerald-600" size={18}/> : <span className="h-[18px] w-[18px] rounded-full border border-slate-300"/>}</button>})}
            {checkoutError && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{checkoutError}</div>}
            {(selectedMethod === 'bank_transfer' || selectedMethod === 'manual_crypto') && <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"><p className="text-sm font-bold text-slate-800">Payment details for review</p><p className="text-xs leading-5 text-slate-500">Submit details only after sending the payment using the official instructions provided by support. This form does not display or generate a bank account or crypto address.</p>{selectedMethod === 'bank_transfer' ? <label className="block text-sm font-medium">Bank transfer reference<input value={depositReference} onChange={e => setDepositReference(e.target.value)} maxLength={180} required className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5" placeholder="Reference shown by your bank" /></label> : <><label className="block text-sm font-medium">Transaction hash<input value={transactionHash} onChange={e => setTransactionHash(e.target.value)} maxLength={180} required className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5" placeholder="Blockchain transaction hash" /></label><label className="block text-sm font-medium">Sending wallet address<input value={sourceAddress} onChange={e => setSourceAddress(e.target.value)} maxLength={180} required className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5" placeholder="Wallet address used to send the funds" /></label></>}<label className="block text-sm font-medium">Additional note (optional)<textarea value={depositNote} onChange={e => setDepositNote(e.target.value)} maxLength={500} rows={2} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5" placeholder="Any details that help us match the payment" /></label></div>}
            <button onClick={continueToPayment} disabled={!selectedMethod || checkoutLoading} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#f92b46] px-5 py-3.5 font-bold text-white transition hover:bg-rose-600 disabled:cursor-not-allowed disabled:opacity-60">{checkoutLoading ? <><LoaderCircle size={17} className="animate-spin"/> Submitting…</> : <>{selectedMethod === 'bank_transfer' || selectedMethod === 'manual_crypto' ? 'Submit for review' : 'Continue to payment'} <ArrowRight size={17}/></>}</button>
            <p className="text-xs leading-5 text-slate-400">Your wallet is credited only after a signed payment notification and independent transaction verification.</p>
          </div>}
        </section>
      </div>
      <section className="mt-8 card pad">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-extrabold">Manual deposit history</h2><p className="mt-1 text-sm text-slate-500">Track submitted bank transfers and crypto deposits.</p></div><button type="button" onClick={() => fetch('/api/deposits', { cache: 'no-store' }).then(async response => { const data = await response.json(); if (!response.ok) throw new Error(); setDepositHistory(Array.isArray(data.deposits) ? data.deposits : []); setHistoryError(''); }).catch(() => setHistoryError('Could not refresh deposit history.'))} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold hover:bg-slate-50">Refresh history</button></div>
        {historyError && <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{historyError}</p>}
        {!historyError && depositHistory.length === 0 ? <p className="mt-5 rounded-xl bg-slate-50 p-5 text-sm text-slate-500">No manual deposit submissions yet.</p> : <div className="mt-5 space-y-3">{depositHistory.map(item => <article key={item.id} className="flex flex-col justify-between gap-3 rounded-xl border border-slate-100 p-4 sm:flex-row sm:items-center"><div className="min-w-0"><p className="font-bold">{item.currency} {(Number(item.amount_minor) / 100).toFixed(2)} <span className="ml-1 rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-600">{item.status.replaceAll('_', ' ')}</span></p><p className="mt-1 break-all text-xs text-slate-400">{item.id}</p><p className="mt-1 text-xs text-slate-500">{item.method_id === 'bank_transfer' ? 'Bank transfer' : 'Manual crypto'} · {new Date(item.created_at).toLocaleString()}</p>{item.provider_reference && <p className="mt-1 break-all text-xs text-slate-500">Reference: {item.provider_reference}</p>}{item.transaction_hash && <p className="mt-1 break-all text-xs text-slate-500">Transaction: {item.transaction_hash}</p>}</div><span className="text-xs font-medium text-slate-500">{item.status === 'confirmed' ? 'Wallet credited' : item.status === 'rejected' ? 'Review rejected' : item.status === 'expired' ? 'Expired' : 'Awaiting verification'}</span></article>)}</div>}
      </section>
      <div className="mt-6 flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-500"><Info className="mt-0.5 shrink-0" size={18}/>For your protection, never send funds to an address or bank account unless it is shown in an authenticated deposit flow. getotp will never ask you to share your wallet seed phrase or private key.</div>
    </div>
  </>;
}
