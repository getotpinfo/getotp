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
const STRIPE_API = 'https://api.stripe.com/v1';

export async function POST(request: NextRequest) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 });
  const user = await getUserForSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: 'Please sign in before adding funds.' }, { status: 401 });
  try {
    const userLimit = await consumeAuthAttempt(`stripe-user:${user.id}`, 10, 900, 900);
    const ipLimit = await consumeAuthAttempt(`stripe-ip:${requestIp(request)}`, 20, 900, 900);
    if (!userLimit.allowed || !ipLimit.allowed) return NextResponse.json({ error: 'Too many checkout attempts. Please wait before trying again.' }, { status: 429, headers: { 'Retry-After': '900' } });
  } catch { return NextResponse.json({ error: 'Checkout is temporarily unavailable.' }, { status: 503 }); }

  const key = request.headers.get('idempotency-key')?.trim();
  if (!key || key.length < 16 || key.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(key)) return NextResponse.json({ error: 'A valid Idempotency-Key header is required.' }, { status: 400 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Choose a deposit amount between $10 and $10,000.' }, { status: 400 });
  let minimumDepositMinor: number;
  try { minimumDepositMinor = await readMinimumDepositMinor(); } catch { return NextResponse.json({ error: 'Deposit policy is temporarily unavailable.' }, { status: 503 }); }
  if (parsed.data.amountMinor < minimumDepositMinor) return NextResponse.json({ error: `The minimum deposit is $${(minimumDepositMinor / 100).toFixed(2)} USD.`, minimumDepositMinor }, { status: 400 });
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) return NextResponse.json({ error: 'This payment method is unavailable.' }, { status: 503 });

  try {
    const enabled = await readPublicEnabledMethods();
    if (!enabled.some(method => method.id === 'stripe')) return NextResponse.json({ error: 'This payment method is unavailable.' }, { status: 503 });
    const idempotencyKey = `stripe:${user.id}:${key}`;
    const pool = getPool();
    const existing = await pool.query<{id:string;status:string;amount_minor:string;provider_checkout_url:string|null}>(
      'SELECT id,status,amount_minor,provider_checkout_url FROM payments WHERE idempotency_key=$1 LIMIT 1', [idempotencyKey]);
    if (existing.rows[0]) {
      const payment = existing.rows[0];
      if (Number(payment.amount_minor) !== parsed.data.amountMinor) return NextResponse.json({ error: 'This idempotency key was already used for a different amount.' }, { status: 409 });
      if (payment.status === 'paid') return NextResponse.json({ paymentId: payment.id, status: 'paid' }, { headers: { 'Cache-Control': 'no-store' } });
      if (payment.status === 'failed' || payment.status === 'cancelled') return NextResponse.json({ paymentId: payment.id, status: payment.status }, { status: 409, headers: { 'Cache-Control': 'no-store' } });
      if (payment.provider_checkout_url) return NextResponse.json({ paymentId: payment.id, checkoutUrl: payment.provider_checkout_url, status: payment.status }, { headers: { 'Cache-Control': 'no-store' } });
      return NextResponse.json({ paymentId: payment.id, status: payment.status, message: 'Checkout initialization is already being reconciled. Refresh later.' }, { status: 202, headers: { 'Cache-Control': 'no-store' } });
    }

    const inserted = await pool.query<{id:string}>(
      `INSERT INTO payments (user_id,provider,amount_minor,currency,status,idempotency_key)
       VALUES ($1,'stripe',$2,'USD','pending',$3) RETURNING id`, [user.id, parsed.data.amountMinor, idempotencyKey]);
    const paymentId = inserted.rows[0].id;
    const baseUrl = (process.env.APP_URL || request.nextUrl.origin).replace(/\/$/, '');
    const form = new URLSearchParams({
      mode: 'payment',
      customer_email: user.email,
      success_url: `${baseUrl}/dashboard/top-up?payment=${encodeURIComponent(paymentId)}&checkout=success`,
      cancel_url: `${baseUrl}/dashboard/top-up?payment=${encodeURIComponent(paymentId)}&checkout=cancelled`,
      'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][product_data][name]': 'getotp wallet deposit',
      'line_items[0][price_data][unit_amount]': String(parsed.data.amountMinor),
      'line_items[0][quantity]': '1',
      'metadata[getotp_payment_id]': paymentId,
      'payment_intent_data[metadata][getotp_payment_id]': paymentId,
    });
    let response: Response;
    try {
      response = await fetch(`${STRIPE_API}/checkout/sessions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': idempotencyKey },
        body: form.toString(), cache: 'no-store', signal: AbortSignal.timeout(12000),
      });
    } catch {
      await pool.query(`INSERT INTO payment_reconciliation_tasks (payment_id,reason) VALUES ($1,'Stripe checkout initialization outcome is unknown') ON CONFLICT (payment_id) DO NOTHING`, [paymentId]);
      return NextResponse.json({ paymentId, status: 'pending', message: 'Checkout initialization is being reconciled. Do not create another deposit with a new key yet.' }, { status: 202, headers: { 'Cache-Control': 'no-store' } });
    }
    const payload = await response.json().catch(() => null) as {id?:string;url?:string;error?:{message?:string}} | null;
    if (!response.ok || !payload?.id || !payload.url) {
      await pool.query("UPDATE payments SET status='failed',updated_at=now() WHERE id=$1 AND status='pending'", [paymentId]);
      return NextResponse.json({ error: 'Checkout could not be initialized. No payment has been confirmed.' }, { status: 503 });
    }
    let checkout: URL;
    try { checkout = new URL(payload.url); } catch { checkout = new URL('https://invalid.local'); }
    if (checkout.protocol !== 'https:' || checkout.hostname !== 'checkout.stripe.com') {
      await pool.query("UPDATE payments SET status='failed',updated_at=now() WHERE id=$1 AND status='pending'", [paymentId]);
      return NextResponse.json({ error: 'Checkout provider returned an invalid destination.' }, { status: 503 });
    }
    await pool.query('UPDATE payments SET provider_reference=$2,provider_checkout_url=$3,updated_at=now() WHERE id=$1', [paymentId, payload.id, checkout.toString()]);
    await pool.query(`INSERT INTO payment_reconciliation_tasks(payment_id,reason) VALUES($1,'Awaiting Stripe webhook; periodic provider verification enabled') ON CONFLICT(payment_id) DO NOTHING`, [paymentId]);
    return NextResponse.json({ paymentId, checkoutUrl: checkout.toString(), status: 'pending' }, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ error: 'Checkout is temporarily unavailable.' }, { status: 503 }); }
}
