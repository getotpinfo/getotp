import { NextRequest, NextResponse } from 'next/server';
import { verifyStripeSignature } from '@/lib/payments/stripe-signature';
import { getPool } from '@/lib/db/pool';
import { creditVerifiedPayment } from '@/lib/payments/credit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type StripeEvent = {
  id?: string;
  type?: string;
  data?: { object?: {
    id?: string; object?: string; payment_status?: string; status?: string;
    amount_total?: number; currency?: string; payment_intent?: string | { id?: string } | null;
    metadata?: { getotp_payment_id?: string };
  } };
};

export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = request.headers.get('stripe-signature') || '';
  if (!secret || !signature) return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 });
  const rawBody = await request.text();
  if (!verifyStripeSignature(rawBody, signature, secret)) return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 });
  let event: StripeEvent;
  try { event = JSON.parse(rawBody) as StripeEvent; } catch { return NextResponse.json({ error: 'Invalid event payload.' }, { status: 400 }); }
  if (!event.id || !event.type) return NextResponse.json({ error: 'Invalid event payload.' }, { status: 400 });
  const session = event.data?.object;
  if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) return NextResponse.json({ received: true });
  if (!session || session.object !== 'checkout.session' || session.payment_status !== 'paid' || !session.id || !session.metadata?.getotp_payment_id || !Number.isSafeInteger(session.amount_total) || !session.currency) {
    return NextResponse.json({ error: 'Checkout session is not a valid completed payment.' }, { status: 400 });
  }
  const paymentIntentId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
  try {
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      const eventInsert = await client.query<{id:string}>(
        `INSERT INTO webhook_events (provider,external_event_id,event_type,processing_status)
         VALUES ('stripe',$1,$2,'received') ON CONFLICT (provider,external_event_id) DO NOTHING RETURNING id`, [event.id, event.type]);
      if (!eventInsert.rows[0]) { await client.query('COMMIT'); return NextResponse.json({ received: true, duplicate: true }); }

      const result = await client.query<{id:string;user_id:string;amount_minor:string;currency:string;status:string;provider_reference:string|null}>(
        `SELECT id,user_id,amount_minor,currency,status,provider_reference FROM payments
         WHERE id=$1 AND provider='stripe' FOR UPDATE`, [session.metadata.getotp_payment_id]);
      const payment = result.rows[0];
      if (!payment) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'Payment record not found.' }, { status: 404 }); }
      if (payment.provider_reference && payment.provider_reference !== session.id) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'Checkout session does not match payment record.' }, { status: 400 }); }
      if (Number(payment.amount_minor) !== session.amount_total || payment.currency.trim().toLowerCase() !== session.currency.toLowerCase() || payment.currency.trim() !== 'USD') {
        await client.query('ROLLBACK'); return NextResponse.json({ error: 'Payment amount or currency mismatch.' }, { status: 400 });
      }
      // Route paid retries through the shared credit verifier. A `paid` status alone
      // is not proof that the wallet ledger contains the matching credit.
      if (payment.status !== 'pending' && payment.status !== 'paid') {
        await client.query('ROLLBACK');
        return NextResponse.json({ error: 'Payment is not eligible for credit.' }, { status: 409 });
      }

      const credit = await creditVerifiedPayment(client, payment, 'stripe', session.id, paymentIntentId || session.id, 'Stripe wallet deposit');
      await client.query("UPDATE webhook_events SET processing_status='processed',processed_at=now() WHERE id=$1", [eventInsert.rows[0].id]);
      await client.query('COMMIT');
      return NextResponse.json({ received: true, duplicate: credit.duplicate });
    } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; }
    finally { client.release(); }
  } catch { return NextResponse.json({ error: 'Webhook processing is temporarily unavailable.' }, { status: 503 }); }
}
