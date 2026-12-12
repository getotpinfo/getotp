import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserWithPermission, hasTrustedOrigin } from '@/lib/auth/admin';
import { getPool } from '@/lib/db/pool';
import { getPayPalAccessToken, paypalApiBase } from '@/lib/payments/paypal';
import { verifiedAmountMatches } from '@/lib/payments/verification';
import { creditVerifiedPayment } from '@/lib/payments/credit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const schema = z.object({ taskId: z.string().uuid(), action: z.enum(['reconcile', 'dismiss']), note: z.string().trim().min(5).max(500) });

export async function GET(request: NextRequest) {
  const admin = await getUserWithPermission(request, 'payments:reconcile');
  if (!admin) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401 });
  try {
    const status = request.nextUrl.searchParams.get('status') || 'pending';
    if (!['pending', 'resolved', 'failed', 'dismissed'].includes(status)) return NextResponse.json({ error: 'Invalid status filter.' }, { status: 400 });
    // Diagnose schema readiness before querying the queue so the admin sees the
    // exact missing migration/table rather than a misleading generic empty state.
    const readiness = await getPool().query<{ tasks: string | null; attempts: string | null; payments: string | null; users: string | null; migration_table: string | null }>(
      `SELECT to_regclass('public.payment_reconciliation_tasks')::text AS tasks,
              to_regclass('public.payment_reconciliation_attempts')::text AS attempts,
              to_regclass('public.payments')::text AS payments,
              to_regclass('public.users')::text AS users,
              to_regclass('public.getotp_schema_migrations')::text AS migration_table`
    );
    const schema = readiness.rows[0];
    let migrationApplied = false;
    if (schema?.migration_table) {
      const migration = await getPool().query<{ applied: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM getotp_schema_migrations WHERE name='0008_payment_reconciliation.sql') AS applied`
      );
      migrationApplied = Boolean(migration.rows[0]?.applied);
    }
    if (!schema?.tasks || !schema?.attempts || !schema?.payments || !schema?.users || !migrationApplied) {
      const missing = [!schema?.migration_table && 'getotp_schema_migrations tracking table', !migrationApplied && '0008_payment_reconciliation.sql migration record', !schema?.tasks && 'payment_reconciliation_tasks table', !schema?.attempts && 'payment_reconciliation_attempts table', !schema?.payments && 'payments table', !schema?.users && 'users table'].filter(Boolean);
      return NextResponse.json({ error: `Reconciliation database is not ready. Missing: ${missing.join(', ')}. Run npm run db:migrate using the production DATABASE_URL configured for this Vercel project, then refresh.` }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    const result = await getPool().query(
      `SELECT t.id AS task_id,t.reason,t.status AS task_status,t.attempts,t.last_attempt_at,t.resolution_note,t.created_at,
              p.id AS payment_id,p.provider,p.provider_reference,p.amount_minor,p.currency,p.status AS payment_status,u.email
         FROM payment_reconciliation_tasks t JOIN payments p ON p.id=t.payment_id JOIN users u ON u.id=p.user_id
        WHERE t.status=$1 ORDER BY t.created_at ASC LIMIT 100`, [status]);
    return NextResponse.json({ tasks: result.rows, count: result.rowCount ?? result.rows.length }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[admin/reconciliation] queue load failed:', error);
    return NextResponse.json({ error: 'Reconciliation queue could not be queried. Check database connectivity and the payments/user schema, then inspect the server log for the SQL error.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export async function PATCH(request: NextRequest) {
  const admin = await getUserWithPermission(request, 'payments:reconcile');
  if (!admin) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401 });
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Provide a valid task, action and review note.' }, { status: 400 });
  const { taskId, action, note } = parsed.data;
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query<{id:string;payment_id:string;status:string;provider:string;provider_reference:string|null;amount_minor:string;currency:string;payment_status:string;user_id:string}>(
      `SELECT t.id,t.payment_id,t.status,p.provider,p.provider_reference,p.amount_minor,p.currency,p.status AS payment_status,p.user_id
         FROM payment_reconciliation_tasks t JOIN payments p ON p.id=t.payment_id WHERE t.id=$1 FOR UPDATE OF t,p`, [taskId]);
    const task = found.rows[0];
    if (!task) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'Reconciliation task not found.' }, { status: 404 }); }
    if (!['pending', 'failed'].includes(task.status)) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'Task has already been resolved.' }, { status: 409 }); }

    let nextStatus: 'resolved' | 'failed' | 'dismissed' = 'dismissed';
    let resultLabel = 'dismissed_without_credit';
    if (action === 'reconcile') {
      if (!task.provider_reference) {
        await client.query('ROLLBACK');
        return NextResponse.json({ error: 'This payment has no provider reference yet. Do not manually credit it; keep it pending until a signed provider event or reference is available.' }, { status: 409 });
      }
      let verifiedStatus: 'paid' | 'expired' | 'pending' = 'pending';
      let verifiedAmountMinor = 0;
      let verifiedCurrency = '';
      let verifiedPaymentId = task.provider_reference;
      if (task.provider === 'stripe' && process.env.STRIPE_SECRET_KEY) {
        const response = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(task.provider_reference)}`, {
          headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` }, cache: 'no-store', signal: AbortSignal.timeout(10000),
        });
        const payload = await response.json().catch(() => null) as {id?:string;status?:string;payment_status?:string;amount_total?:number;currency?:string;metadata?:{getotp_payment_id?:string};payment_intent?:string|{id?:string}|null}|null;
        if (!response.ok || !payload?.id || payload.id !== task.provider_reference || payload.metadata?.getotp_payment_id !== task.payment_id) {
          await client.query('ROLLBACK');
          return NextResponse.json({ error: 'Stripe could not independently verify this payment. The task remains pending.' }, { status: 503 });
        }
        verifiedAmountMinor = Number(payload.amount_total);
        verifiedCurrency = String(payload.currency || '').toUpperCase();
        verifiedPaymentId = typeof payload.payment_intent === 'string' ? payload.payment_intent : payload.payment_intent?.id || payload.id;
        if (payload.payment_status === 'paid') verifiedStatus = 'paid';
        else if (payload.status === 'expired') verifiedStatus = 'expired';
      } else if (task.provider === 'paypal' && process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET) {
        const token = await getPayPalAccessToken();
        const response = await fetch(`${paypalApiBase()}/v2/checkout/orders/${encodeURIComponent(task.provider_reference)}`, {
          headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(10000),
        });
        const payload = await response.json().catch(() => null) as {id?:string;status?:string;purchase_units?:{custom_id?:string;payments?:{captures?:{id?:string;status?:string;amount?:{currency_code?:string;value?:string}}[]}}[]}|null;
        const unit = payload?.purchase_units?.[0];
        const capture = unit?.payments?.captures?.find(item => item.status === 'COMPLETED');
        if (!response.ok || payload?.id !== task.provider_reference || unit?.custom_id !== task.payment_id) {
          await client.query('ROLLBACK');
          return NextResponse.json({ error: 'PayPal could not independently verify this payment. The task remains pending.' }, { status: 503 });
        }
        if (capture?.id && capture.amount?.currency_code && capture.amount.value) {
          verifiedAmountMinor = Math.round(Number(capture.amount.value) * 100);
          verifiedCurrency = capture.amount.currency_code.toUpperCase();
          verifiedPaymentId = capture.id;
          if (payload?.status === 'COMPLETED') verifiedStatus = 'paid';
        } else if (payload?.status === 'VOIDED') verifiedStatus = 'expired';
      } else if (task.provider === 'paystack' && process.env.PAYSTACK_SECRET_KEY) {
        const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(task.provider_reference)}`, {
          headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` }, cache: 'no-store', signal: AbortSignal.timeout(10000),
        });
        const payload = await response.json().catch(() => null) as { status?: boolean; data?: { id?: string | number; status?: string; reference?: string; amount?: number; currency?: string } } | null;
        const verified = payload?.data;
        if (!response.ok || payload?.status !== true || verified?.reference !== task.provider_reference) {
          await client.query('ROLLBACK');
          return NextResponse.json({ error: 'Paystack could not independently verify this payment. The task remains open.' }, { status: 503 });
        }
        verifiedAmountMinor = Number(verified.amount);
        verifiedCurrency = String(verified.currency || '').toUpperCase();
        verifiedPaymentId = String(verified.id || task.provider_reference);
        if (verified.status === 'success') verifiedStatus = 'paid';
      } else if (task.provider === 'nowpayments' && process.env.NOWPAYMENTS_API_KEY) {
        const response = await fetch(`https://api.nowpayments.io/v1/invoice/${encodeURIComponent(task.provider_reference)}`, {
          headers: { 'x-api-key': process.env.NOWPAYMENTS_API_KEY }, cache: 'no-store', signal: AbortSignal.timeout(10000),
        });
        const payload = await response.json().catch(() => null) as { id?: string | number; invoice_status?: string; status?: string; order_id?: string; price_amount?: number | string; price_currency?: string; payment_id?: string | number } | null;
        if (!response.ok || String(payload?.id) !== task.provider_reference || payload?.order_id !== task.payment_id) {
          await client.query('ROLLBACK');
          return NextResponse.json({ error: 'NOWPayments could not independently verify this invoice. The task remains open.' }, { status: 503 });
        }
        const status = String(payload.invoice_status || payload.status || '').toLowerCase();
        if (['finished', 'paid', 'confirmed'].includes(status)) verifiedStatus = 'paid';
        else if (['expired', 'cancelled'].includes(status)) verifiedStatus = 'expired';
        if (payload.price_amount !== undefined) verifiedAmountMinor = Math.round(Number(payload.price_amount) * 100);
        verifiedCurrency = String(payload.price_currency || '').toUpperCase();
        verifiedPaymentId = String(payload.payment_id || payload.id);
      } else if (task.provider === 'coinbase_commerce' && process.env.COINBASE_COMMERCE_API_KEY) {
        const response = await fetch(`https://api.commerce.coinbase.com/charges/${encodeURIComponent(task.provider_reference)}`, {
          headers: { 'X-CC-Api-Key': process.env.COINBASE_COMMERCE_API_KEY, 'X-CC-Version': '2018-03-22' }, cache: 'no-store', signal: AbortSignal.timeout(10000),
        });
        const body = await response.json().catch(() => null) as {data?:{id?:string;code?:string;status?:string;metadata?:{getotp_payment_id?:string};pricing?:{local?:{amount?:string;currency?:string}};timeline?:{status?:string}[]}}|null;
        const charge = body?.data;
        const completed = charge?.status?.toUpperCase() === 'COMPLETED' || charge?.timeline?.some(item => item.status?.toUpperCase() === 'COMPLETED');
        if (!response.ok || !charge || charge.id !== task.provider_reference || charge.metadata?.getotp_payment_id !== task.payment_id) {
          await client.query('ROLLBACK');
          return NextResponse.json({ error: 'Coinbase Commerce could not independently verify this payment. The task remains pending.' }, { status: 503 });
        }
        if (completed && charge.pricing?.local?.amount && charge.pricing.local.currency) {
          verifiedAmountMinor = Math.round(Number(charge.pricing.local.amount) * 100);
          verifiedCurrency = charge.pricing.local.currency.toUpperCase();
          verifiedPaymentId = charge.code || charge.id;
          verifiedStatus = 'paid';
        } else if (charge.status?.toUpperCase() === 'EXPIRED') verifiedStatus = 'expired';
      } else {
        await client.query('ROLLBACK');
        return NextResponse.json({ error: 'This provider does not yet support automated reconciliation.' }, { status: 409 });
      }

      if (verifiedStatus === 'paid') {
        if (task.payment_status === 'failed' || task.payment_status === 'cancelled' || task.payment_status === 'refunded') {
          await client.query('ROLLBACK');
          return NextResponse.json({ error: 'Payment is already in a terminal state. Escalate for manual investigation; no automated credit was made.' }, { status: 409 });
        }
        if (!verifiedAmountMatches(task.amount_minor, task.currency, verifiedAmountMinor, verifiedCurrency) || task.currency.trim() !== 'USD') {
          await client.query('ROLLBACK');
          return NextResponse.json({ error: 'Verified provider amount or currency does not match the stored payment. Escalate for manual investigation; no credit was made.' }, { status: 409 });
        }
        if (task.payment_status !== 'paid') {
          await creditVerifiedPayment(client, { id: task.payment_id, user_id: task.user_id, amount_minor: task.amount_minor, currency: task.currency, status: task.payment_status }, task.provider, task.provider_reference, verifiedPaymentId, `${task.provider} deposit reconciled by admin`);
        }
        nextStatus = 'resolved'; resultLabel = 'verified_paid_and_credited';
      } else if (verifiedStatus === 'expired') {
        await client.query("UPDATE payments SET status='failed',updated_at=now() WHERE id=$1 AND status='pending'", [task.payment_id]);
        nextStatus = 'failed'; resultLabel = 'verified_expired_unpaid';
      } else {
        await client.query('ROLLBACK');
        return NextResponse.json({ error: 'Provider reports the payment is still pending or incomplete. The task remains pending.' }, { status: 409 });
      }
    }

    await client.query(`UPDATE payment_reconciliation_tasks SET status=$2,resolution_note=$3,resolved_by=$4,resolved_at=now(),attempts=attempts+1,last_attempt_at=now(),updated_at=now() WHERE id=$1`, [task.id, nextStatus, note, admin.id]);
    await client.query(`INSERT INTO payment_reconciliation_attempts (task_id,actor_user_id,action,result,note) VALUES ($1,$2,$3,$4,$5)`, [task.id, admin.id, action, resultLabel, note]);
    await client.query(`INSERT INTO audit_logs (actor_user_id,action,target_type,target_id,reason,metadata) VALUES ($1,'payment.reconciliation.reviewed','payment_reconciliation_task',$2,$3,$4::jsonb)`, [admin.id, task.id, note, JSON.stringify({ action, result: resultLabel, paymentId: task.payment_id })]);
    await client.query('COMMIT');
    return NextResponse.json({ ok: true, status: nextStatus, result: resultLabel });
  } catch {
    await client.query('ROLLBACK').catch(() => undefined);
    return NextResponse.json({ error: 'Could not resolve reconciliation task.' }, { status: 503 });
  } finally { client.release(); }
}
