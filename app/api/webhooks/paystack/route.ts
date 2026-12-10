import { createHmac, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/db/pool';
import { creditVerifiedPayment } from '@/lib/payments/credit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type PaystackEvent = { event?: string; data?: { id?: number|string; reference?: string; status?: string; amount?: number; currency?: string } };
function validSignature(rawBody: string, signature: string, secret: string) {
  const expected = createHmac('sha512', secret).update(rawBody).digest();
  let actual: Buffer;
  try { actual = Buffer.from(signature, 'hex'); } catch { return false; }
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function POST(request: NextRequest) {
  const contentLength = Number(request.headers.get('content-length') || '0');
  if (contentLength > 1_000_000) return NextResponse.json({ error: 'Webhook payload is too large.' }, { status: 413 });
  const secret = process.env.PAYSTACK_SECRET_KEY;
  const signature = request.headers.get('x-paystack-signature') || '';
  if (!secret || !signature) return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 });
  const rawBody = await request.text();
  if (!validSignature(rawBody, signature, secret)) return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 });
  let event: PaystackEvent;
  try { event = JSON.parse(rawBody) as PaystackEvent; } catch { return NextResponse.json({ error: 'Invalid event payload.' }, { status: 400 }); }
  if (event.event !== 'charge.success' || !event.data?.reference) return NextResponse.json({ received: true });

  try {
    // Independently verify the reference with Paystack before crediting any wallet.
    const verification = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(event.data.reference)}`, {
      headers: { Authorization: `Bearer ${secret}` }, cache: 'no-store', signal: AbortSignal.timeout(10000),
    });
    const verifiedPayload = await verification.json().catch(() => null) as {status?:boolean;data?:{status?:string;reference?:string;amount?:number;currency?:string;id?:number|string}} | null;
    const verified = verifiedPayload?.data;
    if (!verification.ok || verifiedPayload?.status !== true || verified?.status !== 'success' || verified.reference !== event.data.reference) {
      return NextResponse.json({ error: 'Payment verification is pending.' }, { status: 503 });
    }
    if (Number(event.data.amount) !== Number(verified.amount) || String(event.data.currency).toUpperCase() !== String(verified.currency).toUpperCase()) {
      return NextResponse.json({ error: 'Webhook and verified transaction details do not match.' }, { status: 400 });
    }

    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      const paymentResult = await client.query<{id:string;user_id:string;amount_minor:string;currency:string;status:string;provider_reference:string|null}>(
        `SELECT id,user_id,amount_minor,currency,status,provider_reference FROM payments
          WHERE provider='paystack' AND provider_reference=$1 FOR UPDATE`, [verified.reference]);
      const payment = paymentResult.rows[0];
      if (!payment) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'Payment reference not found.' }, { status: 404 }); }
      if (Number(payment.amount_minor) !== Number(verified.amount) || payment.currency.trim() !== String(verified.currency).toUpperCase() || payment.currency.trim() !== 'USD') {
        await client.query('ROLLBACK'); return NextResponse.json({ error: 'Payment amount or currency mismatch.' }, { status: 400 });
      }
      // Paid retries must still prove the matching wallet transaction and ledger entry.
      if (!['pending', 'paid'].includes(payment.status)) {
        await client.query('ROLLBACK');
        return NextResponse.json({ error: 'Payment is not eligible for credit.' }, { status: 409 });
      }

      const eventId = `charge.success:${String(verified.id ?? event.data?.id ?? verified.reference)}`;
      const insertedEvent = await client.query<{id:string}>(
        `INSERT INTO webhook_events (provider,external_event_id,event_type,processing_status)
         VALUES ('paystack',$1,'charge.success','received') ON CONFLICT (provider,external_event_id) DO NOTHING RETURNING id`, [eventId]);
      if (!insertedEvent.rows[0]) { await client.query('COMMIT'); return NextResponse.json({ received: true, duplicate: true }); }

      const credit = await creditVerifiedPayment(client, payment, 'paystack', verified.reference, String(verified.id ?? event.data?.id ?? verified.reference), 'Paystack wallet deposit');
      await client.query("UPDATE webhook_events SET processing_status='processed',processed_at=now() WHERE id=$1", [insertedEvent.rows[0].id]);
      await client.query('COMMIT');
      return NextResponse.json({ received: true, duplicate: credit.duplicate });
    } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; }
    finally { client.release(); }
  } catch {
    return NextResponse.json({ error: 'Webhook processing is temporarily unavailable.' }, { status: 503 });
  }
}
