import { NextRequest, NextResponse } from 'next/server';
import { getUserWithPermission } from '@/lib/auth/admin';
import { getPool } from '@/lib/db/pool';
import { toCsv } from '@/lib/csv';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const H = { 'Cache-Control': 'no-store' };

type Day = { day: string; orders: number; delivered: number; refunded: number; revenue_minor: string; refunds_minor: string; cost_minor: string; costed: number; deposits_minor: string };

/**
 * Daily revenue/margin report (USD). Revenue = price of orders that received an SMS; refunds = price of refunded orders.
 * Provider cost is summed only where the provider reported its cost in USD — `uncostedDelivered` counts delivered orders
 * whose cost was not USD, so margin is never silently overstated.
 */
export async function GET(request: NextRequest) {
  if (!(await getUserWithPermission(request, 'reports:read'))) return NextResponse.json({ error: 'You do not have access to reports.' }, { status: 403, headers: H });
  const days = Math.min(365, Math.max(1, Number(request.nextUrl.searchParams.get('days')) || 30));
  try {
    const r = await getPool().query<Day>(
      `WITH d AS (SELECT generate_series((now() - make_interval(days => $1 - 1))::date, now()::date, '1 day')::date AS day)
       SELECT to_char(d.day,'YYYY-MM-DD') AS day,
         count(o.id)::int AS orders,
         count(o.id) FILTER (WHERE o.status IN ('sms_received','completed'))::int AS delivered,
         count(o.id) FILTER (WHERE o.status='refunded')::int AS refunded,
         COALESCE(sum(o.price_minor) FILTER (WHERE o.status IN ('sms_received','completed')),0)::text AS revenue_minor,
         COALESCE(sum(o.price_minor) FILTER (WHERE o.status='refunded'),0)::text AS refunds_minor,
         COALESCE(sum(o.provider_cost_minor) FILTER (WHERE o.status IN ('sms_received','completed') AND trim(o.provider_cost_currency)='USD'),0)::text AS cost_minor,
         count(o.id) FILTER (WHERE o.status IN ('sms_received','completed') AND (o.provider_cost_currency IS NULL OR trim(o.provider_cost_currency)<>'USD'))::int AS costed,
         (SELECT COALESCE(sum(wt.amount_minor),0) FROM wallet_transactions wt JOIN wallets w ON w.id=wt.wallet_id WHERE wt.type='deposit' AND wt.status='posted' AND trim(wt.currency)='USD' AND wt.created_at::date=d.day AND ((wt.reference_type='payment' AND EXISTS (SELECT 1 FROM payments p WHERE p.id::text=wt.reference_id AND p.user_id=w.user_id AND p.status='paid' AND p.amount_minor=wt.amount_minor AND trim(p.currency)='USD')) OR (wt.reference_type='manual_deposit' AND EXISTS (SELECT 1 FROM deposit_submissions ds WHERE ds.id::text=wt.reference_id AND ds.user_id=w.user_id AND ds.status='confirmed' AND ds.verified_transaction_id IS NOT NULL AND ds.verification_source IS NOT NULL AND ds.amount_minor=wt.amount_minor AND trim(ds.currency)='USD'))))::text AS deposits_minor
       FROM d LEFT JOIN orders o ON o.created_at::date=d.day GROUP BY d.day ORDER BY d.day`, [days]);
    const rows = r.rows.map(x => ({ date: x.day, orders: x.orders, delivered: x.delivered, refunded: x.refunded, revenueMinor: Number(x.revenue_minor), refundsMinor: Number(x.refunds_minor), providerCostMinor: Number(x.cost_minor), marginMinor: Number(x.revenue_minor) - Number(x.cost_minor), depositsMinor: Number(x.deposits_minor), uncostedDelivered: x.costed }));
    if (request.nextUrl.searchParams.get('format') === 'csv') {
      const csv = toCsv(['date', 'orders', 'delivered', 'refunded', 'revenue_usd', 'refunds_usd', 'provider_cost_usd', 'margin_usd', 'deposits_usd', 'delivered_without_usd_cost'],
        rows.map(x => [x.date, x.orders, x.delivered, x.refunded, (x.revenueMinor / 100).toFixed(2), (x.refundsMinor / 100).toFixed(2), (x.providerCostMinor / 100).toFixed(2), (x.marginMinor / 100).toFixed(2), (x.depositsMinor / 100).toFixed(2), x.uncostedDelivered]));
      return new NextResponse(csv, { headers: { ...H, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="getotp-report-${days}d.csv"` } });
    }
    const sum = (k: 'orders' | 'delivered' | 'refunded' | 'revenueMinor' | 'refundsMinor' | 'providerCostMinor' | 'marginMinor' | 'depositsMinor' | 'uncostedDelivered') => rows.reduce((a, x) => a + x[k], 0);
    return NextResponse.json({ days, rows, totals: { orders: sum('orders'), delivered: sum('delivered'), refunded: sum('refunded'), revenueMinor: sum('revenueMinor'), refundsMinor: sum('refundsMinor'), providerCostMinor: sum('providerCostMinor'), marginMinor: sum('marginMinor'), depositsMinor: sum('depositsMinor'), uncostedDelivered: sum('uncostedDelivered') } }, { headers: H });
  } catch { return NextResponse.json({ error: 'Reports are temporarily unavailable.' }, { status: 503, headers: H }); }
}
