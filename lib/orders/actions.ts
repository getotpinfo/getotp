import { getPool } from '@/lib/db/pool';
import { getProvider } from '@/lib/providers';
import { getOwnedOrder, persistMessages, publicOrder, readMessages, refundOrder } from '@/lib/orders/persistence';

const LIVE = ['active', 'pending', 'sms_received'];

/** Poll the provider for new messages/status (best effort), then return the order as the customer sees it. */
export async function refreshOwnedOrder(userId: string, orderId: string) {
  const order = await getOwnedOrder(userId, orderId);
  if (!order) return null;
  if (order.provider_key && order.provider_order_id && LIVE.includes(order.status)) {
    try {
      const provider = await getProvider(order.provider_key);
      const [messages, status] = await Promise.all([provider.getMessages(order.provider_order_id), provider.getStatus(order.provider_order_id)]);
      await persistMessages(order.id, messages);
      const hasSms = messages.length > 0 || Boolean((await getPool().query('SELECT 1 FROM sms_messages WHERE order_id=$1 LIMIT 1', [order.id])).rowCount);
      // Once an SMS exists the order is delivered, whatever the provider's own status says.
      const next = hasSms && (status === 'active' || status === 'pending') ? 'sms_received' : status;
      // Only live orders may be updated by a poll: a stale read must never overwrite 'refunded'/'cancelled'.
      await getPool().query("UPDATE orders SET status=$2,updated_at=now() WHERE id=$1 AND status IN ('active','pending','sms_received')", [order.id, next]);
      // The provider ended the order without any SMS: release the customer's reservation (idempotent in the ledger).
      if (!hasSms && (next === 'cancelled' || next === 'expired' || next === 'failed')) {
        await refundOrder(userId, order.id, `expire:${order.id}`, 'Order ended without an SMS');
      }
    } catch { /* A polling failure must not erase the last known order state. */ }
  }
  const refreshed = await getOwnedOrder(userId, orderId);
  return publicOrder(refreshed!, await readMessages(orderId));
}

export type CancelOutcome = { ok: true; order: ReturnType<typeof publicOrder> } | { ok: false; status: number; error: string };

/** Cancel at the provider and refund only after the provider explicitly confirms (idempotent in the ledger). */
export async function cancelOwnedOrder(userId: string, orderId: string): Promise<CancelOutcome> {
  try {
    const order = await getOwnedOrder(userId, orderId);
    if (!order) return { ok: false, status: 404, error: 'Order not found.' };
    if (!order.provider_key || !order.provider_order_id || !LIVE.includes(order.status)) return { ok: false, status: 409, error: 'This order cannot be cancelled automatically.' };
    const provider = await getProvider(order.provider_key);
    // An SMS may already have arrived that we have not polled yet. Never cancel/refund a delivered number:
    // if the provider cannot confirm there are no messages, refuse rather than risk code + refund.
    const arrived = await provider.getMessages(order.provider_order_id).catch(() => null);
    if (arrived === null) return { ok: false, status: 503, error: 'We could not confirm the number has no SMS yet. Please try again shortly.' };
    if (arrived.length > 0) {
      await persistMessages(order.id, arrived);
      await getPool().query("UPDATE orders SET status='sms_received',updated_at=now() WHERE id=$1 AND status IN ('active','pending')", [order.id]);
      return { ok: false, status: 409, error: 'An SMS has already been received, so this order can no longer be cancelled.' };
    }
    if (!(await provider.cancel(order.provider_order_id))) return { ok: false, status: 409, error: 'Cancellation could not be confirmed.' };
    await refundOrder(userId, order.id, `cancel:${order.id}`, 'Provider-confirmed order cancellation');
    return { ok: true, order: publicOrder((await getOwnedOrder(userId, orderId))!) };
  } catch { return { ok: false, status: 503, error: 'Cancellation is being reconciled. Please check your order history before retrying.' }; }
}
