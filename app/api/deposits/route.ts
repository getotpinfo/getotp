import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserForSessionToken, SESSION_COOKIE } from '@/lib/auth';
import { getPool } from '@/lib/db/pool';
import { readMinimumDepositMinor } from '@/lib/payments/minimum-deposit';
import { isCheckoutImplemented } from '@/lib/payments/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const schema = z.object({
  methodId: z.enum(['bank_transfer', 'manual_crypto']),
  amountMinor: z.number().int().min(1).max(1_000_000),
  currency: z.literal('USD'),
  reference: z.string().trim().max(180).optional(),
  transactionHash: z.string().trim().max(180).optional(),
  sourceAddress: z.string().trim().min(8).max(180).optional(),
  note: z.string().trim().max(500).optional(),
}).superRefine((v, ctx) => {
  if (v.methodId === 'bank_transfer' && !v.reference) ctx.addIssue({ code: 'custom', path: ['reference'], message: 'Bank transfer reference is required' });
  if (v.methodId === 'manual_crypto' && !v.transactionHash) ctx.addIssue({ code: 'custom', path: ['transactionHash'], message: 'Transaction hash is required' });
  if (v.methodId === 'manual_crypto' && !v.sourceAddress) ctx.addIssue({ code: 'custom', path: ['sourceAddress'], message: 'Sending wallet address is required' });
});

export async function GET(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const user = await getUserForSessionToken(token).catch(() => null);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const result = await getPool().query(
      `SELECT id, method_id, amount_minor, currency, status, provider_reference, transaction_hash, source_address, verified_transaction_id, verification_source, customer_note, created_at, reviewed_at
         FROM deposit_submissions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50`, [user.id]);
    return NextResponse.json({ deposits: result.rows }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Deposit history is temporarily unavailable' }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const user = await getUserForSessionToken(token).catch(() => null);
  if (!user) return NextResponse.json({ error: 'Sign in with a verified account first' }, { status: 401 });
  const origin = request.headers.get('origin');
  try { if (!origin || new URL(origin).origin !== new URL(process.env.APP_URL || request.nextUrl.origin).origin) return NextResponse.json({ error: 'Untrusted request origin' }, { status: 403 }); }
  catch { return NextResponse.json({ error: 'Untrusted request origin' }, { status: 403 }); }
  const key = request.headers.get('idempotency-key');
  if (!key || key.length < 8 || key.length > 128) return NextResponse.json({ error: 'A valid Idempotency-Key header is required' }, { status: 400 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid deposit details', fields: parsed.error.flatten().fieldErrors }, { status: 400 });
  const v = parsed.data;
  if (!isCheckoutImplemented(v.methodId)) return NextResponse.json({ error: 'This deposit method is unavailable pending payer-bound settlement verification.' }, { status: 409 });
  try {
    const minimumDepositMinor = await readMinimumDepositMinor();
    if (v.amountMinor < minimumDepositMinor) return NextResponse.json({ error: `The minimum deposit is $${(minimumDepositMinor / 100).toFixed(2)} USD.`, minimumDepositMinor }, { status: 400 });
    const pool = getPool();
    const setting = await pool.query(`SELECT enabled, configuration_status, requires_manual_review FROM payment_method_settings WHERE method_id=$1`, [v.methodId]);
    const config = setting.rows[0];
    if (!config?.enabled || config.configuration_status !== 'ready' || !config.requires_manual_review) return NextResponse.json({ error: 'This deposit method is currently unavailable' }, { status: 409 });
    const result = await pool.query(
      `INSERT INTO deposit_submissions (user_id, method_id, amount_minor, currency, status, provider_reference, transaction_hash, source_address, customer_note, idempotency_key)
       VALUES ($1,$2,$3,'USD','awaiting_review',$4,$5,$6,$7,$8)
       ON CONFLICT (user_id, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
       RETURNING id, amount_minor, currency, status, created_at`,
      [user.id, v.methodId, v.amountMinor, v.reference || null, v.transactionHash || null, v.sourceAddress || null, v.note || null, key]);
    if (result.rows[0]) return NextResponse.json({ deposit: result.rows[0] }, { status: 201 });
    const existing = await pool.query(
      `SELECT id, method_id, amount_minor, currency, status, provider_reference, transaction_hash, source_address, customer_note, created_at
         FROM deposit_submissions WHERE user_id=$1 AND idempotency_key=$2`, [user.id, key]);
    const prior = existing.rows[0];
    if (!prior) return NextResponse.json({ error: 'Could not resolve idempotent deposit submission' }, { status: 503 });
    const samePayload = prior.method_id === v.methodId
      && Number(prior.amount_minor) === v.amountMinor
      && prior.currency === v.currency
      && (prior.provider_reference || '') === (v.reference || '')
      && (prior.transaction_hash || '') === (v.transactionHash || '')
      && (prior.source_address || '') === (v.sourceAddress || '')
      && (prior.customer_note || '') === (v.note || '');
    if (!samePayload) return NextResponse.json({ error: 'This Idempotency-Key was already used for different deposit details. Start a new submission.' }, { status: 409 });
    const { method_id: _methodId, ...safeDeposit } = prior;
    return NextResponse.json({ deposit: safeDeposit, duplicate: true }, { status: 200 },);
  } catch {
    return NextResponse.json({ error: 'Deposit submission is temporarily unavailable' }, { status: 503 });
  }
}
