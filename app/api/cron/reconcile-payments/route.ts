import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/db/pool';
import { isValidCronAuthorization } from '@/lib/security/cron';
import { creditVerifiedPayment } from '@/lib/payments/credit';
import { nowPaymentsAmountSufficient, verifiedAmountMatches } from '@/lib/payments/verification';
import { getPayPalAccessToken, paypalApiBase } from '@/lib/payments/paypal';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ProviderResult = { status: 'paid' | 'expired' | 'pending'; amountMinor?: number; currency?: string; providerPaymentId?: string };
type Task = { id: string; payment_id: string; provider: string; provider_reference: string | null; amount_minor: string; currency: string; payment_status: string };

async function verifyProvider(task: Task): Promise<ProviderResult> {
  const ref = task.provider_reference;
  if (!ref) return { status: 'pending' };
  if (task.provider === 'stripe' && process.env.STRIPE_SECRET_KEY) {
    const r = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(ref)}`, { headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` }, cache: 'no-store', signal: AbortSignal.timeout(10000) });
    const p = await r.json().catch(() => null) as { id?: string; status?: string; payment_status?: string; amount_total?: number; currency?: string; metadata?: { getotp_payment_id?: string }; payment_intent?: string | { id?: string } | null } | null;
    if (!r.ok || p?.id !== ref || p.metadata?.getotp_payment_id !== task.payment_id) throw new Error('stripe_verification_unavailable');
    return { status: p.payment_status === 'paid' ? 'paid' : p.status === 'expired' ? 'expired' : 'pending', amountMinor: p.amount_total, currency: p.currency?.toUpperCase(), providerPaymentId: typeof p.payment_intent === 'string' ? p.payment_intent : p.payment_intent?.id || p.id };
  }
  if (task.provider === 'paypal' && process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET) {
    const token = await getPayPalAccessToken();
    const r = await fetch(`${paypalApiBase()}/v2/checkout/orders/${encodeURIComponent(ref)}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(10000) });
    const p = await r.json().catch(() => null) as { id?: string; status?: string; purchase_units?: Array<{ custom_id?: string; payments?: { captures?: Array<{ id?: string; status?: string; amount?: { currency_code?: string; value?: string } }> } }> } | null;
    const unit = p?.purchase_units?.[0]; const capture = unit?.payments?.captures?.find(c => c.status === 'COMPLETED');
    if (!r.ok || p?.id !== ref || unit?.custom_id !== task.payment_id) throw new Error('paypal_verification_unavailable');
    if (capture?.amount?.value && capture.amount.currency_code) return { status: p.status === 'COMPLETED' && capture ? 'paid' : 'pending', amountMinor: Math.round(Number(capture.amount.value) * 100), currency: capture.amount.currency_code.toUpperCase(), providerPaymentId: capture.id || ref };
    return { status: p.status === 'VOIDED' ? 'expired' : 'pending' };
  }
  if (task.provider === 'paystack' && process.env.PAYSTACK_SECRET_KEY) {
    const r = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(ref)}`, { headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` }, cache: 'no-store', signal: AbortSignal.timeout(10000) });
    const p = await r.json().catch(() => null) as { status?: boolean; data?: { id?: string | number; status?: string; reference?: string; amount?: number; currency?: string } } | null;
    if (!r.ok || p?.status !== true || p.data?.reference !== ref) throw new Error('paystack_verification_unavailable');
    return { status: p.data.status === 'success' ? 'paid' : 'pending', amountMinor: p.data.amount, currency: p.data.currency?.toUpperCase(), providerPaymentId: String(p.data.id || ref) };
  }
  if (task.provider === 'coinbase_commerce' && process.env.COINBASE_COMMERCE_API_KEY) {
    const r = await fetch(`https://api.commerce.coinbase.com/charges/${encodeURIComponent(ref)}`, { headers: { 'X-CC-Api-Key': process.env.COINBASE_COMMERCE_API_KEY, 'X-CC-Version': '2018-03-22' }, cache: 'no-store', signal: AbortSignal.timeout(10000) });
    const body = await r.json().catch(() => null) as { data?: { id?: string; code?: string; status?: string; metadata?: { getotp_payment_id?: string }; pricing?: { local?: { amount?: string; currency?: string } }; timeline?: { status?: string }[] } } | null;
    const c = body?.data; if (!r.ok || c?.id !== ref || c.metadata?.getotp_payment_id !== task.payment_id) throw new Error('coinbase_verification_unavailable');
    const paid = c.status?.toUpperCase() === 'COMPLETED' || c.timeline?.some(x => x.status?.toUpperCase() === 'COMPLETED');
    return { status: paid ? 'paid' : c.status?.toUpperCase() === 'EXPIRED' ? 'expired' : 'pending', amountMinor: c.pricing?.local?.amount ? Math.round(Number(c.pricing.local.amount) * 100) : undefined, currency: c.pricing?.local?.currency?.toUpperCase(), providerPaymentId: c.code || ref };
  }
  if (task.provider === 'nowpayments' && process.env.NOWPAYMENTS_API_KEY) {
    const r = await fetch(`https://api.nowpayments.io/v1/invoice/${encodeURIComponent(ref)}`, { headers: { 'x-api-key': process.env.NOWPAYMENTS_API_KEY }, cache: 'no-store', signal: AbortSignal.timeout(10000) });
    const p = await r.json().catch(() => null) as { id?: string | number; invoice_status?: string; status?: string; order_id?: string; price_amount?: number | string; price_currency?: string; payment_id?: string | number } | null;
    if (!r.ok || String(p?.id) !== ref || p?.order_id !== task.payment_id) throw new Error('nowpayments_verification_unavailable');
    const status = String(p.invoice_status || p.status || '').toLowerCase();
    if (['expired', 'cancelled'].includes(status)) return { status: 'expired' };
    if (!['finished', 'paid', 'confirmed'].includes(status) || !p.payment_id) return { status: 'pending' };
    // Invoice completion alone is not proof of full crypto settlement. Recheck the underlying payment.
    const paymentResponse = await fetch(`https://api.nowpayments.io/v1/payment/${encodeURIComponent(String(p.payment_id))}`, { headers: { 'x-api-key': process.env.NOWPAYMENTS_API_KEY }, cache: 'no-store', signal: AbortSignal.timeout(10000) });
    const payment = await paymentResponse.json().catch(() => null) as { payment_id?: string | number; payment_status?: string; order_id?: string; invoice_id?: string | number; price_amount?: number | string; price_currency?: string; pay_amount?: number | string; actually_paid?: number | string; pay_currency?: string } | null;
    if (!paymentResponse.ok || !payment || String(payment.payment_id) !== String(p.payment_id) || String(payment.payment_status).toLowerCase() !== 'finished' || payment.order_id !== task.payment_id || String(payment.invoice_id) !== ref) return { status: 'pending' };
    if (!payment.pay_currency || !nowPaymentsAmountSufficient(payment.pay_amount, payment.actually_paid)) return { status: 'pending' };
    return { status: 'paid', amountMinor: payment.price_amount !== undefined ? Math.round(Number(payment.price_amount) * 100) : undefined, currency: payment.price_currency?.toUpperCase(), providerPaymentId: String(payment.payment_id) };
  }
  throw new Error('provider_not_configured');
}

export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!isValidCronAuthorization(request.headers.get('authorization'), secret)) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  const pool = getPool();
  const tasks = await pool.query<Task>(
    `SELECT t.id,t.payment_id,p.provider,p.provider_reference,p.amount_minor,p.currency,p.status AS payment_status
       FROM payment_reconciliation_tasks t JOIN payments p ON p.id=t.payment_id
      WHERE t.status='pending' AND t.attempts < 20 AND (t.last_attempt_at IS NULL OR t.last_attempt_at < now() - interval '2 minutes')
      ORDER BY t.created_at ASC LIMIT 25`);
  const results: { taskId: string; result: string }[] = [];
  for (const task of tasks.rows) {
    let verification: ProviderResult;
    try { verification = await verifyProvider(task); }
    catch {
      await pool.query(`UPDATE payment_reconciliation_tasks SET attempts=attempts+1,last_attempt_at=now(),updated_at=now(),status=CASE WHEN attempts+1>=20 THEN 'failed' ELSE status END,resolution_note=CASE WHEN attempts+1>=20 THEN 'Automated attempts exhausted; manual intervention required' ELSE resolution_note END,reason=left(reason,350) WHERE id=$1`, [task.id]);
      results.push({ taskId: task.id, result: 'verification_unavailable' });
      continue;
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const locked = await client.query<Task & { user_id: string; task_status: string }>(
        `SELECT t.id,t.payment_id,t.status AS task_status,p.provider,p.provider_reference,p.amount_minor,p.currency,p.status AS payment_status,p.user_id
           FROM payment_reconciliation_tasks t JOIN payments p ON p.id=t.payment_id WHERE t.id=$1 FOR UPDATE OF t,p`, [task.id]);
      const current = locked.rows[0];
      if (!current || current.task_status !== 'pending') { await client.query('ROLLBACK'); results.push({ taskId: task.id, result: 'already_resolved' }); continue; }
      if (verification.status === 'paid') {
        if (!verifiedAmountMatches(current.amount_minor, current.currency, verification.amountMinor, verification.currency) || current.currency.trim() !== 'USD') {
          await client.query(`UPDATE payment_reconciliation_tasks SET attempts=attempts+1,last_attempt_at=now(),status=CASE WHEN attempts+1>=20 THEN 'failed' ELSE status END,resolution_note='Verified provider amount/currency mismatch; manual investigation required',reason='Verified provider amount/currency mismatch; manual investigation required',updated_at=now() WHERE id=$1`, [task.id]);
          await client.query(`INSERT INTO payment_reconciliation_attempts(task_id,action,result,note) VALUES($1,'automated_reconcile','amount_mismatch','No wallet credit made')`, [task.id]);
          await client.query('COMMIT'); results.push({ taskId: task.id, result: 'amount_mismatch' }); continue;
        }
        if (current.payment_status !== 'paid') {
          await creditVerifiedPayment(client, { id: current.payment_id, user_id: current.user_id, amount_minor: current.amount_minor, currency: current.currency, status: current.payment_status }, current.provider, current.provider_reference || '', verification.providerPaymentId || current.provider_reference || '', `${current.provider} deposit reconciled by worker`);
        }
        await client.query(`UPDATE payment_reconciliation_tasks SET status='resolved',resolution_note='Confirmed by provider API reconciliation worker',resolved_at=now(),attempts=attempts+1,last_attempt_at=now(),updated_at=now() WHERE id=$1`, [task.id]);
        await client.query(`INSERT INTO payment_reconciliation_attempts(task_id,action,result,note) VALUES($1,'automated_reconcile','verified_paid_and_credited','Provider API confirmed final paid status and exact USD amount')`, [task.id]);
        await client.query('COMMIT'); results.push({ taskId: task.id, result: 'verified_paid_and_credited' });
      } else if (verification.status === 'expired') {
        await client.query("UPDATE payments SET status='failed',updated_at=now() WHERE id=$1 AND status='pending'", [current.payment_id]);
        await client.query(`UPDATE payment_reconciliation_tasks SET status='failed',resolution_note='Provider API confirmed expired or cancelled payment',resolved_at=now(),attempts=attempts+1,last_attempt_at=now(),updated_at=now() WHERE id=$1`, [task.id]);
        await client.query(`INSERT INTO payment_reconciliation_attempts(task_id,action,result,note) VALUES($1,'automated_reconcile','verified_expired_unpaid','No wallet credit made')`, [task.id]);
        await client.query('COMMIT'); results.push({ taskId: task.id, result: 'verified_expired_unpaid' });
      } else {
        await client.query(`UPDATE payment_reconciliation_tasks SET attempts=attempts+1,last_attempt_at=now(),updated_at=now(),status=CASE WHEN attempts+1>=20 THEN 'failed' ELSE status END,resolution_note=CASE WHEN attempts+1>=20 THEN 'Automated attempts exhausted; manual intervention required' ELSE resolution_note END WHERE id=$1`, [task.id]);
        await client.query(`INSERT INTO payment_reconciliation_attempts(task_id,action,result,note) VALUES($1,'automated_reconcile','still_pending','Provider has not confirmed a final payment state')`, [task.id]);
        await client.query('COMMIT'); results.push({ taskId: task.id, result: 'still_pending' });
      }
    } catch {
      await client.query('ROLLBACK').catch(() => undefined);
      results.push({ taskId: task.id, result: 'processing_error' });
    } finally { client.release(); }
  }
  return NextResponse.json({ processed: results.length, results }, { headers: { 'Cache-Control': 'no-store' } });
}

/** Vercel Cron invokes GET with Authorization: Bearer CRON_SECRET. */
export async function GET(request: NextRequest) { return POST(request); }
