import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserForSessionToken, SESSION_COOKIE } from '@/lib/auth';
import { hasTrustedOrigin } from '@/lib/auth/admin';
import { getPool } from '@/lib/db/pool';
import { consumeAuthAttempt, requestIp } from '@/lib/auth/rate-limit';
import { readPublicEnabledMethods } from '@/lib/payments/persistence';
import { readMinimumDepositMinor } from '@/lib/payments/minimum-deposit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const schema = z.object({ amountMinor: z.number().int().min(1).max(1_000_000) });

export async function POST(request: NextRequest) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 });
  const user = await getUserForSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: 'Please sign in before adding funds.' }, { status: 401 });
  try {
    const userLimit = await consumeAuthAttempt(`paystack-user:${user.id}`, 10, 900, 900);
    const ipLimit = await consumeAuthAttempt(`paystack-ip:${requestIp(request)}`, 20, 900, 900);
    if (!userLimit.allowed || !ipLimit.allowed) return NextResponse.json({ error: 'Too many checkout attempts. Please wait before trying again.' }, { status: 429, headers: { 'Retry-After': '900' } });
  } catch { return NextResponse.json({ error: 'Checkout is temporarily unavailable.' }, { status: 503 }); }
  const key = request.headers.get('idempotency-key')?.trim();
  if (!key || key.length < 16 || key.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(key)) {
    return NextResponse.json({ error: 'A valid Idempotency-Key header is required.' }, { status: 400 });
  }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Choose a deposit amount between $10 and $10,000.' }, { status: 400 });
  let minimumDepositMinor: number;
  try { minimumDepositMinor = await readMinimumDepositMinor(); } catch { return NextResponse.json({ error: 'Deposit policy is temporarily unavailable.' }, { status: 503 }); }
  if (parsed.data.amountMinor < minimumDepositMinor) return NextResponse.json({ error: `The minimum deposit is $${(minimumDepositMinor / 100).toFixed(2)} USD.`, minimumDepositMinor }, { status: 400 });
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) return NextResponse.json({ error: 'This payment method is unavailable.' }, { status: 503 });
  try {
    const enabled = await readPublicEnabledMethods();
    if (!enabled.some(method => method.id === 'paystack')) return NextResponse.json({ error: 'This payment method is unavailable.' }, { status: 503 });

    const idempotencyKey = `paystack:${user.id}:${key}`;
    const existing = await getPool().query<{id:string;status:string;amount_minor:string;provider_reference:string|null;provider_checkout_url:string|null}>(
      'SELECT id,status,amount_minor,provider_reference,provider_checkout_url FROM payments WHERE idempotency_key=$1 LIMIT 1', [idempotencyKey]);
    if (existing.rows[0]) {
      const payment = existing.rows[0];
      if (Number(payment.amount_minor) !== parsed.data.amountMinor) return NextResponse.json({ error: 'This idempotency key was already used for a different amount.' }, { status: 409 });
      if (payment.status === 'paid') return NextResponse.json({ paymentId: payment.id, status: 'paid' }, { headers: { 'Cache-Control': 'no-store' } });
      if (payment.status === 'failed') return NextResponse.json({ paymentId: payment.id, status: 'failed', message: 'This checkout failed. Start a new checkout request.' }, { status: 409, headers: { 'Cache-Control': 'no-store' } });
      if (payment.provider_checkout_url) return NextResponse.json({ paymentId: payment.id, checkoutUrl: payment.provider_checkout_url, status: payment.status }, { headers: { 'Cache-Control': 'no-store' } });
      return NextResponse.json({ paymentId: payment.id, status: payment.status, message: 'This checkout request is already being processed. Do not submit it again.' }, { status: 202, headers: { 'Cache-Control': 'no-store' } });
    }

    const reference = `getotp_${randomUUID().replace(/-/g, '')}`;
    const inserted = await getPool().query<{id:string}>(
      `INSERT INTO payments (user_id,provider,provider_reference,amount_minor,currency,status,idempotency_key)
       VALUES ($1,'paystack',$2,$3,'USD','pending',$4) RETURNING id`,
      [user.id, reference, parsed.data.amountMinor, idempotencyKey]);
    const paymentId = inserted.rows[0].id;
    let response: Response;
    try {
      response = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: user.email, amount: parsed.data.amountMinor, currency: 'USD', reference,
          callback_url: `${(process.env.APP_URL || request.nextUrl.origin).replace(/\/$/, '')}/dashboard/top-up?payment=${encodeURIComponent(paymentId)}`,
          metadata: { getotp_payment_id: paymentId } }),
        cache: 'no-store', signal: AbortSignal.timeout(12000),
      });
    } catch {
      // A timeout is ambiguous: keep the reference pending and never initialize a second checkout for this key.
      await getPool().query(`INSERT INTO payment_reconciliation_tasks(payment_id,reason) VALUES($1,'Paystack checkout initialization outcome is unknown') ON CONFLICT(payment_id) DO NOTHING`, [paymentId]);
      return NextResponse.json({ paymentId, status: 'pending', message: 'Checkout initialization is being reconciled. You can safely refresh this page.' }, { status: 202, headers: { 'Cache-Control': 'no-store' } });
    }
    const payload = await response.json().catch(() => null) as { status?:boolean; message?:string; data?:{authorization_url?:string;reference?:string} } | null;
    if (!response.ok || payload?.status !== true || !payload.data?.authorization_url || payload.data.reference !== reference) {
      await getPool().query("UPDATE payments SET status='failed',updated_at=now() WHERE id=$1 AND status='pending'", [paymentId]);
      return NextResponse.json({ error: 'Checkout could not be initialized. No payment has been confirmed.' }, { status: 503 });
    }
    let checkout: URL;
    try { checkout = new URL(payload.data.authorization_url); } catch { checkout = new URL('https://invalid.local'); }
    if (checkout.protocol !== 'https:' || checkout.hostname !== 'checkout.paystack.com') {
      await getPool().query("UPDATE payments SET status='failed',updated_at=now() WHERE id=$1 AND status='pending'", [paymentId]);
      return NextResponse.json({ error: 'Checkout provider returned an invalid destination.' }, { status: 503 });
    }
    await getPool().query('UPDATE payments SET provider_checkout_url=$2,updated_at=now() WHERE id=$1', [paymentId, checkout.toString()]);
    await getPool().query(`INSERT INTO payment_reconciliation_tasks(payment_id,reason) VALUES($1,'Awaiting Paystack webhook; periodic provider verification enabled') ON CONFLICT(payment_id) DO NOTHING`, [paymentId]);
    return NextResponse.json({ paymentId, checkoutUrl: checkout.toString(), status: 'pending' }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Checkout is temporarily unavailable.' }, { status: 503 });
  }
}
