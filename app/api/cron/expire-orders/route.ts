import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/db/pool';
import { isValidCronAuthorization } from '@/lib/security/cron';
import { getProvider } from '@/lib/providers';
import { persistMessages, refundOrder } from '@/lib/orders/persistence';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Orders that passed their provider expiry without an SMS are cancelled at the provider and refunded.
 * We only refund once the provider confirms cancellation or reports a terminal status, so a number that
 * is still live (or that received an SMS) is never refunded by mistake. Refunds are idempotent in the ledger.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!isValidCronAuthorization(request.headers.get('authorization'), secret)) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  const due = await getPool().query<{ id: string; user_id: string; provider_order_id: string; provider_key: string }>(
    `SELECT o.id,o.user_id,o.provider_order_id,p.internal_key AS provider_key
       FROM orders o JOIN providers p ON p.id=o.provider_id
      WHERE o.status IN ('active','pending') AND o.provider_order_id IS NOT NULL AND o.expires_at IS NOT NULL AND o.expires_at < now() - interval '30 seconds'
      ORDER BY o.expires_at ASC LIMIT 50`);
  const results: { orderId: string; result: string }[] = [];
  for (const order of due.rows) {
    try {
      const provider = await getProvider(order.provider_key);
      const messages = await provider.getMessages(order.provider_order_id);
      if (messages.length) {
        await persistMessages(order.id, messages);
        await getPool().query("UPDATE orders SET status='completed',updated_at=now() WHERE id=$1 AND status IN ('active','pending')", [order.id]);
        results.push({ orderId: order.id, result: 'completed_sms_received' });
        continue;
      }
      const cancelled = await provider.cancel(order.provider_order_id).catch(() => false);
      const status = cancelled ? 'cancelled' : await provider.getStatus(order.provider_order_id).catch(() => null);
      if (status === 'cancelled' || status === 'expired' || status === 'failed') {
        await refundOrder(order.user_id, order.id, `expire:${order.id}`, 'Order expired without an SMS');
        results.push({ orderId: order.id, result: 'expired_refunded' });
      } else results.push({ orderId: order.id, result: 'provider_still_active' });
    } catch { results.push({ orderId: order.id, result: 'provider_check_unavailable' }); }
  }
  return NextResponse.json({ processed: results.length, results }, { headers: { 'Cache-Control': 'no-store' } });
}
export async function GET(request: NextRequest) { return POST(request); }
