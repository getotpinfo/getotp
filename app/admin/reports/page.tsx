'use client';
import { useCallback, useEffect, useState } from 'react';
import { Download, LoaderCircle, RefreshCw } from 'lucide-react';
import { money } from '@/lib/ui/format';

type Row = { date: string; orders: number; delivered: number; refunded: number; revenueMinor: number; refundsMinor: number; providerCostMinor: number; marginMinor: number; depositsMinor: number; uncostedDelivered: number };
type Totals = Omit<Row, 'date'>;
const RANGES = [7, 30, 90, 365];

export default function AdminReportsPage() {
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState<Row[]>([]);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const r = await fetch(`/api/admin/reports?days=${days}`, { credentials: 'same-origin', cache: 'no-store' }); const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Reports are unavailable.');
      setRows(d.rows); setTotals(d.totals);
    } catch (e) { setError(e instanceof Error ? e.message : 'Reports are unavailable.'); } finally { setLoading(false); }
  }, [days]);
  useEffect(() => { void load(); }, [load]);

  const max = Math.max(1, ...rows.map(r => r.revenueMinor));
  const tiles: [string, string][] = totals ? [
    ['Revenue', money(totals.revenueMinor)], ['Provider cost', money(totals.providerCostMinor)], ['Margin', money(totals.marginMinor)],
    ['Refunds', money(totals.refundsMinor)], ['Deposits', money(totals.depositsMinor)], ['Orders delivered', `${totals.delivered} / ${totals.orders}`],
  ] : [];

  return (
    <div className="admin-card card wide">
      <div className="admin-card-head"><div><h2>Reports</h2><p>Revenue = orders that received an SMS. Margin = revenue minus provider cost reported in USD.</p></div>
        <div className="btn-row"><a className="btn btn-outline btn-sm" href={`/api/admin/reports?days=${days}&format=csv`}><Download size={14} /> Export CSV</a>
          <button className="btn btn-outline btn-sm" onClick={() => void load()} disabled={loading}>{loading ? <LoaderCircle className="spin" size={14} /> : <RefreshCw size={14} />} Refresh</button></div></div>
      <div className="tabs-row" role="tablist" aria-label="Date range">{RANGES.map(d => <button key={d} role="tab" aria-selected={days === d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>{d === 365 ? '1 year' : `${d} days`}</button>)}</div>
      {error && <div role="alert" className="alert alert-error">{error}</div>}
      {totals && (
        <>
          <div className="report-tiles">{tiles.map(([l, v]) => <div key={l} className="report-tile"><small>{l}</small><b>{v}</b></div>)}</div>
          {totals.uncostedDelivered > 0 && <div className="alert alert-warn" role="note">{totals.uncostedDelivered} delivered order(s) have no USD provider cost (for example EUR-priced fallback orders), so margin is overstated for them.</div>}
          <div className="bars" role="img" aria-label={`Daily revenue for the last ${days} days`}>{rows.map(r => <i key={r.date} title={`${r.date}: ${money(r.revenueMinor)}`} style={{ height: `${Math.max(2, (r.revenueMinor / max) * 100)}%` }} />)}</div>
          <div className="table-wrap"><table className="table roomy">
            <thead><tr><th>Date</th><th>Orders</th><th>Delivered</th><th>Refunded</th><th>Revenue</th><th>Cost</th><th>Margin</th><th>Deposits</th></tr></thead>
            <tbody>{[...rows].reverse().map(r => <tr key={r.date}><td>{r.date}</td><td>{r.orders}</td><td>{r.delivered}</td><td>{r.refunded}</td><td>{money(r.revenueMinor)}</td><td>{money(r.providerCostMinor)}</td><td>{money(r.marginMinor)}</td><td>{money(r.depositsMinor)}</td></tr>)}</tbody>
          </table></div>
        </>
      )}
    </div>
  );
}
