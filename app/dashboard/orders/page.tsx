'use client';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, Plus, RefreshCw, Repeat, Smartphone, Timer, XCircle } from 'lucide-react';
import { Flag } from '@/components/Flag';
import { PhoneNumber } from '@/components/PhoneNumber';
import { EmptyState, PageHead, StatusPill } from '@/components/ui';
import { useWorkspace } from '@/components/workspace';
import { countryName, formatCountdown, LIVE_STATUSES, money, orderRef, timeAgo, type OrderRecord } from '@/lib/ui/format';

const FILTERS = [['all', 'All'], ['active', 'Active'], ['completed', 'Completed'], ['expired', 'Expired']] as const;
const POLL_MS = 5000;
const MAX_POLLED = 5;

export default function OrdersPage() {
  const { orders, loaded, refresh } = useWorkspace();
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [live, setLive] = useState<Record<string, OrderRecord>>({});
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState('');
  const [cancelling, setCancelling] = useState('');
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const openRef = useRef(open); openRef.current = open;

  // Merge freshly polled order detail (messages, status) over the list from the workspace.
  const merged = useMemo(() => orders.map(o => (live[o.id] ? { ...o, ...live[o.id] } : o)), [orders, live]);
  const mergedRef = useRef(merged); mergedRef.current = merged;

  useEffect(() => {
    const flag = new URLSearchParams(window.location.search).get('notice');
    if (flag === 'created') setNotice('Order created. Your number and any incoming SMS will appear below automatically.');
    if (flag === 'reconciling') setNotice('Your order request is being reconciled. Please do not submit another purchase for this service until it is resolved.');
    void refresh();
  }, [refresh]);

  // Auto-open the newest live order right after a purchase.
  useEffect(() => {
    if (open || !orders.length) return;
    if (new URLSearchParams(window.location.search).get('notice') === 'created') setOpen(orders[0].id);
  }, [orders, open]);

  const poll = useCallback(async () => {
    if (document.visibilityState !== 'visible') return;
    const targets = mergedRef.current.filter(o => LIVE_STATUSES.includes(o.status.toLowerCase()) && o.phoneNumber)
      .sort((a, b) => (a.id === openRef.current ? -1 : b.id === openRef.current ? 1 : 0)).slice(0, MAX_POLLED);
    if (!targets.length) return;
    const results = await Promise.all(targets.map(async t => {
      try { const r = await fetch(`/api/orders/${encodeURIComponent(t.id)}`, { cache: 'no-store', credentials: 'same-origin' }); const d = await r.json(); return r.ok && d.order ? (d.order as OrderRecord) : null; } catch { return null; }
    }));
    const fresh = results.filter((x): x is OrderRecord => Boolean(x));
    if (fresh.length) { setLive(prev => ({ ...prev, ...Object.fromEntries(fresh.map(o => [o.id, o])) })); setUpdatedAt(Date.now()); }
    if (fresh.some(o => !LIVE_STATUSES.includes(o.status.toLowerCase()))) void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!loaded) return;
    void poll();
    const id = window.setInterval(() => { void poll(); }, POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') void poll(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
  }, [loaded, poll]);

  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(id); }, []);

  async function copy(text: string, key: string) {
    try { await navigator.clipboard.writeText(text); setCopied(key); window.setTimeout(() => setCopied(c => (c === key ? '' : c)), 1800); } catch { /* clipboard unavailable */ }
  }

  async function cancel(o: OrderRecord) {
    if (!window.confirm(`Cancel this ${o.serviceName} number? If no SMS has arrived, ${money(o.priceMinor, o.currency)} is refunded to your wallet.`)) return;
    setCancelling(o.id); setError('');
    try {
      const r = await fetch(`/api/orders/${encodeURIComponent(o.id)}`, { method: 'DELETE', credentials: 'same-origin' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'The order could not be cancelled.');
      setLive(prev => ({ ...prev, [o.id]: d.order })); setNotice('Order cancelled and refunded to your wallet.'); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'The order could not be cancelled.'); }
    finally { setCancelling(''); }
  }

  const rows = merged.filter(o => filter === 'all' || o.status.toLowerCase() === filter);

  return (
    <>
      <PageHead title="My Orders" desc="Every verification number you have purchased, with incoming messages that update automatically.">
        <Link href="/dashboard/buy" className="btn btn-primary"><Plus size={15} /> Buy Number</Link>
      </PageHead>
      {notice && <div className="alert alert-info" role="status">{notice}</div>}
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="card flush">
        <div className="tabs-row" role="tablist" aria-label="Order filters">
          {FILTERS.map(([id, label]) => <button key={id} role="tab" aria-selected={filter === id} className={filter === id ? 'on' : ''} onClick={() => setFilter(id)}>{label}</button>)}
          <span className="live-note" aria-live="polite"><RefreshCw size={12} /> {updatedAt ? `Live · updated ${Math.max(0, Math.round((now - updatedAt) / 1000))}s ago` : 'Live updates on'}</span>
        </div>
        {rows.length === 0 ? (
          <EmptyState icon={<Smartphone size={22} />} title={loaded ? 'No orders to show' : 'Loading orders…'} desc={orders.length ? 'No orders match this filter.' : 'Buy your first number to start receiving SMS verification codes.'} action={!orders.length && loaded ? <Link href="/dashboard/buy" className="btn btn-primary btn-sm">Buy Number</Link> : undefined} />
        ) : (
          <div className="table-wrap">
            <table className="table roomy orders-table">
              <thead><tr><th>ID</th><th>Country</th><th>Service</th><th>Number</th><th>Status</th><th>Price</th><th>Created</th></tr></thead>
              <tbody>
                {rows.map(o => {
                  const isLive = LIVE_STATUSES.includes(o.status.toLowerCase());
                  const left = isLive ? formatCountdown(o.expiresAt, now) : null;
                  const hasSms = Boolean(o.messages && o.messages.length);
                  const toggle = () => setOpen(open === o.id ? null : o.id);
                  return (
                    <Fragment key={o.id}>
                      <tr className="clickable" onClick={toggle} tabIndex={0} aria-expanded={open === o.id} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }}>
                        <td>{orderRef(o.id)}</td>
                        <td><span className="cell-flag"><Flag code={o.countryCode} size={18} />{countryName(o.countryCode)}</span></td>
                        <td>{o.serviceName}</td>
                        <td><PhoneNumber number={o.phoneNumber} country={o.countryCode} size={16} /></td>
                        <td><StatusPill status={o.status} />{left && !hasSms && <span className="countdown" title="Time left to receive an SMS"><Timer size={11} /> {left}</span>}</td>
                        <td>{money(o.priceMinor, o.currency)}</td>
                        <td className="faint">{timeAgo(o.createdAt, now)}</td>
                      </tr>
                      {open === o.id && (
                        <tr className="detail"><td colSpan={7}>
                          <p className="detail-meta">{orderRef(o.id)} · {o.serviceName} · {money(o.priceMinor, o.currency)} · {timeAgo(o.createdAt, now)}</p>
                          {o.phoneNumber && <p className="detail-number"><PhoneNumber number={o.phoneNumber} country={o.countryCode} size={20} bold /><button className="btn btn-outline btn-xs" onClick={() => void copy(o.phoneNumber ?? '', `n-${o.id}`)}>{copied === `n-${o.id}` ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy number</>}</button></p>}
                          {hasSms ? (
                            <ul className="sms-list">{o.messages!.map(m => (
                              <li key={m.id}>
                                {m.code && <div className="sms-code"><b aria-label={`Verification code ${m.code}`}>{m.code}</b><button className="btn btn-primary btn-xs" onClick={() => void copy(m.code ?? '', `c-${m.id}`)}>{copied === `c-${m.id}` ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy code</>}</button></div>}
                                <p>{m.body}</p><small>{timeAgo(m.receivedAt, now)}</small>
                              </li>
                            ))}</ul>
                          ) : <p className="muted-note">{isLive ? 'Waiting for the SMS… this page checks every few seconds, so you can leave it open.' : 'No SMS arrived for this order.'}</p>}
                          <div className="detail-actions">
                            {isLive && !hasSms && o.phoneNumber && <button className="btn btn-outline btn-sm" disabled={cancelling === o.id} onClick={() => void cancel(o)}><XCircle size={14} /> {cancelling === o.id ? 'Cancelling…' : 'Cancel & refund'}</button>}
                            <Link className="btn btn-outline btn-sm" href={`/dashboard/buy?country=${encodeURIComponent(o.countryCode)}&service=${encodeURIComponent(o.serviceName)}`}><Repeat size={14} /> Buy again</Link>
                          </div>
                        </td></tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
