import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/db/pool';
import { isValidCronAuthorization } from '@/lib/security/cron';
import { getProvider, ProviderError } from '@/lib/providers';
import { persistMessages, refundOrder } from '@/lib/orders/persistence';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Task = { task_id: string; order_id: string; reason: string; attempts: number; provider_key: string | null; provider_order_id: string | null; user_id: string; order_status: string; price_minor: string; currency: string };

export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!isValidCronAuthorization(request.headers.get('authorization'), secret)) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  const pool = getPool();
  const query = await pool.query<Task>(
    `SELECT t.id AS task_id,t.order_id,t.reason,t.attempts,t.provider_key,t.provider_order_id,
            o.user_id,o.status AS order_status,o.price_minor,o.currency
       FROM provider_reconciliation_tasks t JOIN orders o ON o.id=t.order_id
      WHERE t.status='pending' AND t.attempts < 20 AND (t.last_attempt_at IS NULL OR t.last_attempt_at < now() - interval '2 minutes')
      ORDER BY t.created_at ASC LIMIT 25`);
  const results: { orderId: string; result: string }[] = [];
  for (const task of query.rows) {
    if (!task.provider_key || !task.provider_order_id) {
      await pool.query(`UPDATE provider_reconciliation_tasks SET attempts=attempts+1,last_attempt_at=now(),updated_at=now(),status=CASE WHEN attempts+1>=20 THEN 'failed' ELSE status END,resolution_note=CASE WHEN attempts+1>=20 THEN 'Automated attempts exhausted; manual intervention required' ELSE resolution_note END,reason=left(reason,200) WHERE id=$1`, [task.task_id]);
      results.push({ orderId: task.order_id, result: 'provider_outcome_ambiguous_needs_manual_resolution' });
      continue;
    }
    try {
      const provider = await getProvider(task.provider_key);
      const status = await provider.getStatus(task.provider_order_id);
      const messages = await provider.getMessages(task.provider_order_id);
      if (messages.length) await persistMessages(task.order_id, messages);
      if (status === 'failed' || status === 'cancelled' || status === 'expired') {
        await refundOrder(task.user_id, task.order_id, `provider-reconcile:${task.order_id}`, `Provider reconciliation confirmed ${status}`);
        await pool.query(`UPDATE provider_reconciliation_tasks SET status='resolved',attempts=attempts+1,last_attempt_at=now(),resolution_note=$2,updated_at=now() WHERE id=$1`, [task.task_id, `Provider confirmed terminal status: ${status}; refund ledger applied idempotently`]);
        results.push({ orderId: task.order_id, result: `verified_${status}_refunded` });
      } else {
        const nextStatus = messages.length ? 'sms_received' : status === 'completed' ? 'completed' : 'active';
        await pool.query('UPDATE orders SET status=$2,updated_at=now() WHERE id=$1 AND status IN (\'allocating\',\'active\',\'sms_received\')', [task.order_id, nextStatus]);
        await pool.query(`UPDATE provider_reconciliation_tasks SET status='resolved',attempts=attempts+1,last_attempt_at=now(),resolution_note=$2,updated_at=now() WHERE id=$1`, [task.task_id, `Provider status independently checked: ${status}; ${messages.length} message(s) synchronized`]);
        results.push({ orderId: task.order_id, result: `verified_${status}` });
      }
    } catch (error) {
      const reason = error instanceof ProviderError ? `Provider check failed (${error.code})` : 'Provider check failed';
      await pool.query(`UPDATE provider_reconciliation_tasks SET attempts=attempts+1,last_attempt_at=now(),status=CASE WHEN attempts+1>=20 THEN 'failed' ELSE status END,resolution_note=CASE WHEN attempts+1>=20 THEN 'Automated attempts exhausted; manual intervention required' ELSE resolution_note END,reason=$2,updated_at=now() WHERE id=$1`, [task.task_id, reason]);
      results.push({ orderId: task.order_id, result: 'provider_check_unavailable' });
    }
  }
  return NextResponse.json({ processed: results.length, results }, { headers: { 'Cache-Control': 'no-store' } });
}

/** Vercel Cron invokes GET with Authorization: Bearer CRON_SECRET. */
export async function GET(request: NextRequest) { return POST(request); }
