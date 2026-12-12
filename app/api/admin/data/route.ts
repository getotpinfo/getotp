import { NextRequest, NextResponse } from 'next/server';
import { getAdminUser, getUserWithPermission } from '@/lib/auth/admin';
import type { AdminPermission } from '@/lib/auth/permissions';
import { getPool } from '@/lib/db/pool';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const H = { 'Cache-Control': 'no-store' };

/** Read-only admin listings. Every query is fixed (no user-supplied SQL) and capped at 200 rows. */
const QUERIES: Record<string, { columns: { key: string; label: string }[]; sql: string }> = {
  users: {
    columns: [{ key: 'name', label: 'Name' }, { key: 'email', label: 'Email' }, { key: 'role', label: 'Role' }, { key: 'plan', label: 'Plan' }, { key: 'status', label: 'Status' }, { key: 'orders', label: 'Orders' }, { key: 'created_at', label: 'Joined' }],
    sql: `SELECT u.id, u.name, u.email, u.role::text AS role, COALESCE(u.plan_id,'basic') AS plan, u.status::text AS status, (SELECT count(*) FROM orders o WHERE o.user_id=u.id)::int AS orders, u.created_at FROM users u ORDER BY u.created_at DESC LIMIT 200`,
  },
  orders: {
    columns: [{ key: 'ref', label: 'Order' }, { key: 'email', label: 'User' }, { key: 'country_code', label: 'Country' }, { key: 'service_name', label: 'Service' }, { key: 'status', label: 'Status' }, { key: 'price', label: 'Price' }, { key: 'created_at', label: 'Created' }],
    sql: `SELECT o.id, left(o.id::text, 8) AS ref, u.email, trim(o.country_code) AS country_code, o.service_name, o.status::text AS status, (o.price_minor::numeric/100)::text || ' ' || trim(o.currency) AS price, o.created_at FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.created_at DESC LIMIT 200`,
  },
  providers: {
    columns: [{ key: 'internal_key', label: 'Provider' }, { key: 'status', label: 'Status' }, { key: 'orders', label: 'Orders' }, { key: 'created_at', label: 'Added' }],
    sql: `SELECT p.id, p.internal_key, p.status, (SELECT count(*) FROM orders o WHERE o.provider_id=p.id)::int AS orders, p.created_at FROM providers p ORDER BY p.internal_key LIMIT 200`,
  },
  wallets: {
    columns: [{ key: 'email', label: 'User' }, { key: 'currency', label: 'Currency' }, { key: 'balance', label: 'Balance' }, { key: 'created_at', label: 'Created' }],
    sql: `SELECT w.id, u.email, trim(w.currency) AS currency,
            (COALESCE((SELECT SUM(CASE WHEN le.entry_type='credit' THEN le.amount_minor ELSE -le.amount_minor END) FROM ledger_entries le JOIN wallet_transactions wt ON wt.id=le.transaction_id WHERE le.wallet_id=w.id AND wt.status='posted'),0)::numeric/100)::text AS balance,
            w.created_at FROM wallets w JOIN users u ON u.id=w.user_id ORDER BY w.created_at DESC LIMIT 200`,
  },
  referrals: {
    columns: [{ key: 'referrer', label: 'Referrer' }, { key: 'referral_code', label: 'Code' }, { key: 'referred', label: 'Referred users' }, { key: 'verified', label: 'Verified' }],
    sql: `SELECT r.id, r.email AS referrer, r.referral_code, count(c.id)::int AS referred, count(c.id) FILTER (WHERE c.status='active')::int AS verified
            FROM users r JOIN users c ON c.referred_by=r.id GROUP BY r.id ORDER BY referred DESC LIMIT 200`,
  },
  'provider-health': {
    columns: [{ key: 'provider', label: 'Provider' }, { key: 'status', label: 'Status' }, { key: 'orders_7d', label: 'Orders (7d)' }, { key: 'delivered', label: 'Delivered' }, { key: 'failed', label: 'Failed / refunded' }, { key: 'success_rate', label: 'Success rate' }, { key: 'open_tasks', label: 'Open reconciliations' }],
    sql: `SELECT p.id, p.internal_key AS provider, p.status,
            count(o.id)::int AS orders_7d,
            count(o.id) FILTER (WHERE o.status IN ('sms_received','completed'))::int AS delivered,
            count(o.id) FILTER (WHERE o.status IN ('refunded','expired','failed','cancelled'))::int AS failed,
            COALESCE(round(100.0 * count(o.id) FILTER (WHERE o.status IN ('sms_received','completed')) / NULLIF(count(o.id) FILTER (WHERE o.status NOT IN ('allocating','active','pending')),0),1)::text || '%', 'n/a') AS success_rate,
            (SELECT count(*) FROM provider_reconciliation_tasks t WHERE t.provider_key=p.internal_key AND t.status='pending')::int AS open_tasks
          FROM providers p LEFT JOIN orders o ON o.provider_id=p.id AND o.created_at > now() - interval '7 days'
          GROUP BY p.id ORDER BY p.internal_key LIMIT 50`,
  },
  risk: {
    columns: [{ key: 'email', label: 'User' }, { key: 'orders_24h', label: 'Orders (24h)' }, { key: 'orders_7d', label: 'Orders (7d)' }, { key: 'refunds_7d', label: 'Refunds (7d)' }, { key: 'order_limit', label: '24h limit' }, { key: 'status', label: 'Status' }],
    sql: `SELECT u.id, u.email,
            count(o.id) FILTER (WHERE o.created_at > now() - interval '24 hours')::int AS orders_24h,
            count(o.id)::int AS orders_7d,
            count(o.id) FILTER (WHERE o.status='refunded')::int AS refunds_7d,
            COALESCE(u.daily_order_limit::text, 'default') AS order_limit, u.status::text AS status
          FROM users u JOIN orders o ON o.user_id=u.id AND o.created_at > now() - interval '7 days'
          GROUP BY u.id
         HAVING count(o.id) FILTER (WHERE o.created_at > now() - interval '24 hours') >= 10
             OR (count(o.id) >= 5 AND count(o.id) FILTER (WHERE o.status='refunded') * 2 > count(o.id))
          ORDER BY orders_24h DESC, refunds_7d DESC LIMIT 100`,
  },
  audit: {
    columns: [{ key: 'created_at', label: 'When' }, { key: 'actor', label: 'Actor' }, { key: 'action', label: 'Action' }, { key: 'target', label: 'Target' }, { key: 'reason', label: 'Reason' }],
    sql: `SELECT a.id, a.created_at, u.email AS actor, a.action, COALESCE(a.target_type,'') || CASE WHEN a.target_id IS NULL THEN '' ELSE ' ' || left(a.target_id, 12) END AS target, COALESCE(a.reason,'') AS reason FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_user_id ORDER BY a.created_at DESC LIMIT 200`,
  },
};

/** Which permission each listing needs. Roles map to permissions in lib/auth/permissions.ts. */
const REQUIRED: Record<string, AdminPermission> = {
  users: 'users:read', orders: 'users:read', providers: 'providers:read', 'provider-health': 'providers:read',
  wallets: 'reports:read', referrals: 'reports:read', risk: 'risk:read', audit: 'risk:manage',
};
const flag = (name: string) => Boolean(process.env[name]);

export async function GET(request: NextRequest) {
  const requestedResource = request.nextUrl.searchParams.get('resource') ?? '';
  // The UI route is /admin/settings; accept that canonical key as an alias for the
  // configuration-health endpoint. Keep `system` for backwards compatibility.
  const resource = requestedResource === 'settings' ? 'system' : requestedResource;
  const needed: AdminPermission = REQUIRED[resource] ?? 'risk:manage';
  const allowed = resource === 'system' ? await getAdminUser(request) : await getUserWithPermission(request, needed);
  if (!allowed) return NextResponse.json({ error: 'You do not have access to this page.' }, { status: 403, headers: H });
  if (resource === 'system') {
    // Presence checks only; secret values are never returned.
    return NextResponse.json({ system: [
      { label: 'Database', ok: flag('DATABASE_URL') }, { label: 'Field encryption key', ok: flag('ENCRYPTION_KEY') },
      { label: 'Email delivery (Resend)', ok: flag('RESEND_API_KEY') && flag('AUTH_FROM_EMAIL') }, { label: 'SMSPool provider', ok: flag('SMSPOOL_API_KEY') },
      { label: 'JuicySMS fallback provider', ok: flag('JUICYSMS_API_KEY') }, { label: '5SIM provider', ok: flag('FIVESIM_API_KEY') && process.env.FIVESIM_RESELLER_APPROVED === 'true' && Boolean((process.env.FIVESIM_ALLOWED_SERVICE_CODES || '').trim()) && Number.isFinite(Number(process.env.FIVESIM_COINS_PER_USD)) && Number(process.env.FIVESIM_COINS_PER_USD) > 0 }, { label: 'Cron secret', ok: flag('CRON_SECRET') },
      { label: 'Demo mode', ok: process.env.GETOTP_DEMO_MODE !== 'true', note: process.env.GETOTP_DEMO_MODE === 'true' ? 'ON — must be off in production' : 'Off' },
    ] }, { headers: H });
  }
  const q = QUERIES[resource];
  if (!q) return NextResponse.json({ error: 'Unknown resource.' }, { status: 404, headers: H });
  try {
    const r = await getPool().query(q.sql);
    return NextResponse.json({ columns: q.columns, rows: r.rows }, { headers: H });
  } catch { return NextResponse.json({ error: 'This listing is temporarily unavailable.' }, { status: 503, headers: H }); }
}
