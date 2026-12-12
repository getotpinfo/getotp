import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/db/pool';
import { isCheckoutImplemented } from '@/lib/payments/config';
import { verifyWebhookHmac, validAmount, type ManualTransferEvent } from '@/lib/payments/manual-deposit-verification';
import { creditVerifiedManualDeposit } from '@/lib/payments/manual-credit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isCheckoutImplemented('bank_transfer')) return NextResponse.json({ error: 'This settlement method is disabled pending payer-bound verification.' }, { status: 410 });
  const secret = process.env.BANK_TRANSFER_WEBHOOK_SECRET;
  const signature = request.headers.get('x-getotp-signature') || '';
  if (!secret || !signature) return NextResponse.json({ error: 'Bank transfer verification is not configured.' }, { status: 503 });
  const raw = await request.text();
  if (raw.length > 1_000_000) return NextResponse.json({ error: 'Payload too large.' }, { status: 413 });
  if (!verifyWebhookHmac(raw, signature, secret)) return NextResponse.json({ error: 'Invalid signature.' }, { status: 401 });
  let event: ManualTransferEvent;
  try { event = JSON.parse(raw) as ManualTransferEvent; } catch { return NextResponse.json({ error: 'Invalid event payload.' }, { status: 400 }); }
  if (!event.id || !event.transaction_id || !event.reference || !validAmount(event.amount_minor) || event.currency?.toUpperCase() !== 'USD') return NextResponse.json({ error: 'Invalid transfer fields.' }, { status: 400 });
  if (!['completed', 'settled', 'posted'].includes(String(event.status).toLowerCase())) return NextResponse.json({ received: true, ignored: true });

  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const eventInsert = await client.query<{ id: string }>(
      `INSERT INTO webhook_events(provider,external_event_id,event_type,processing_status)
       VALUES ('bank_transfer',$1,'transfer.settled','received')
       ON CONFLICT(provider,external_event_id) DO NOTHING RETURNING id`, [event.id]);
    if (!eventInsert.rows[0]) { await client.query('COMMIT'); return NextResponse.json({ received: true, duplicate: true }); }
    const found = await client.query<{ id: string; user_id: string; amount_minor: string; currency: string; status: string; verified_transaction_id: string | null }>(
      `SELECT id,user_id,amount_minor,currency,status,verified_transaction_id FROM deposit_submissions
        WHERE method_id='bank_transfer' AND lower(provider_reference)=lower($1) FOR UPDATE`, [event.reference]);
    if (found.rows.length !== 1) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'Transfer reference did not match exactly one deposit.' }, { status: 409 }); }
    const deposit = found.rows[0];
    if (Number(deposit.amount_minor) !== event.amount_minor || deposit.currency.trim() !== 'USD' || event.currency.toUpperCase() !== deposit.currency.trim()) {
      await client.query('ROLLBACK'); return NextResponse.json({ error: 'Transfer amount or currency mismatch; no credit was made.' }, { status: 409 });
    }
    const priorTx = await client.query<{ id: string }>("SELECT id FROM deposit_submissions WHERE method_id='bank_transfer' AND lower(verified_transaction_id)=lower($1) AND id<>$2 LIMIT 1", [event.transaction_id, deposit.id]);
    if (priorTx.rows[0]) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'This bank transaction was already applied to another deposit.' }, { status: 409 }); }
    if (deposit.status === 'confirmed' && deposit.verified_transaction_id?.toLowerCase() !== event.transaction_id.toLowerCase()) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'Confirmed deposit is linked to a different bank transaction.' }, { status: 409 }); }
    if (!['pending', 'awaiting_review', 'confirmed'].includes(deposit.status)) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'Deposit is not eligible for credit.' }, { status: 409 }); }
    await client.query("INSERT INTO wallets(user_id,currency) VALUES($1,'USD') ON CONFLICT(user_id) DO NOTHING", [deposit.user_id]);
    const wallet = await client.query<{ id: string }>("SELECT id FROM wallets WHERE user_id=$1 AND currency='USD' FOR UPDATE", [deposit.user_id]);
    if (!wallet.rows[0]) throw new Error('wallet_unavailable');
    await creditVerifiedManualDeposit(client, {
      walletId: wallet.rows[0].id, depositId: deposit.id, amountMinor: event.amount_minor,
      idempotencyKey: `bank-transfer:${event.transaction_id}`, description: 'Verified bank transfer deposit',
    });
    if (deposit.status !== 'confirmed') await client.query("UPDATE deposit_submissions SET status='confirmed',verified_transaction_id=$2,verification_source='signed_bank_webhook',reviewed_at=now(),updated_at=now() WHERE id=$1", [deposit.id, event.transaction_id]);
    await client.query("UPDATE webhook_events SET processing_status='processed',processed_at=now() WHERE id=$1", [eventInsert.rows[0].id]);
    await client.query(`INSERT INTO audit_logs(actor_user_id,action,target_type,target_id,reason,metadata) VALUES(NULL,'deposit.verified_automatically','deposit_submission',$1,'Signed bank settlement event verified',$2::jsonb)`, [deposit.id, JSON.stringify({ provider: 'bank_transfer', transactionId: event.transaction_id, amountMinor: event.amount_minor, currency: event.currency })]);
    await client.query('COMMIT');
    return NextResponse.json({ received: true, status: 'confirmed' });
  } catch {
    await client.query('ROLLBACK').catch(() => undefined);
    return NextResponse.json({ error: 'Bank transfer event could not be processed.' }, { status: 503 });
  } finally { client.release(); }
}
