import { getPool } from '@/lib/db/pool';
import { encryptField, decryptField } from '@/lib/security/field-encryption';
import type { ProviderOrder, SmsMessage } from '@/lib/providers/types';
import { dispatchSmsWebhook } from '@/lib/orders/webhook-delivery';
import { extractCode } from '@/lib/orders/code';

export type DurableOrder = {
  id: string; user_id: string; service_name: string; country_code: string; phone_number_ciphertext: string | null;
  status: string; price_minor: string | number; currency: string; created_at: Date | string;
  provider_key?: string | null; provider_order_id?: string | null; idempotency_key?: string; expires_at?: Date | string | null;
};

export function publicOrder(row: DurableOrder, messages: Array<{id:string;sender?:string;body:string;code?:string;receivedAt:string}> = []) {
  let phoneNumber: string | null = null;
  if (row.phone_number_ciphertext) {
    try { phoneNumber = decryptField(row.phone_number_ciphertext); } catch { phoneNumber = null; }
  }
  return { id: row.id, serviceName: row.service_name, countryCode: row.country_code.trim(), phoneNumber,
    priceMinor: Number(row.price_minor), currency: row.currency.trim(), status: row.status,
    createdAt: new Date(row.created_at).toISOString(),
    expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null, messages };
}

export async function readWalletBalance(userId: string, currency = 'USD') {
  const pool = getPool();
  const wallet = await pool.query<{id:string}>('SELECT id FROM wallets WHERE user_id=$1 AND currency=$2', [userId, currency]);
  if (!wallet.rows[0]) return { currency, balanceMinor: 0 };
  const balance = await pool.query<{balance:string}>(
    `SELECT COALESCE(SUM(CASE WHEN le.entry_type='credit' THEN le.amount_minor ELSE -le.amount_minor END),0)::text AS balance
       FROM ledger_entries le JOIN wallet_transactions wt ON wt.id=le.transaction_id
      WHERE le.wallet_id=$1 AND le.currency=$2 AND wt.status='posted'`, [wallet.rows[0].id, currency]);
  const raw = Number(balance.rows[0]?.balance || 0);
  if (!Number.isSafeInteger(raw)) throw new Error('wallet_balance_invalid');
  if (raw < 0) {
    console.error(`[wallet] negative ledger balance detected for user ${userId}: ${raw} minor units — financial operations blocked.`);
    throw new Error('wallet_ledger_negative_balance');
  }
  return { currency, balanceMinor: raw };
}

/** Sum only settled deposits. Referral rewards, admin adjustments and demo balances never satisfy the deposit gate. */
export async function readVerifiedDepositTotal(userId: string, currency = 'USD') {
  const result = await getPool().query<{ total: string }>(
    `SELECT COALESCE(SUM(wt.amount_minor),0)::text AS total
       FROM wallet_transactions wt JOIN wallets w ON w.id=wt.wallet_id
      WHERE w.user_id=$1 AND trim(wt.currency)=$2 AND wt.status='posted' AND wt.type='deposit'
        AND (
          (wt.reference_type='payment' AND EXISTS (
            SELECT 1 FROM payments p WHERE p.id::text=wt.reference_id AND p.user_id=w.user_id
              AND p.status='paid' AND p.amount_minor=wt.amount_minor AND trim(p.currency)=trim(wt.currency)
          )) OR
          (wt.reference_type='manual_deposit' AND EXISTS (
            SELECT 1 FROM deposit_submissions d WHERE d.id::text=wt.reference_id AND d.user_id=w.user_id
              AND d.status='confirmed' AND d.verified_transaction_id IS NOT NULL AND d.verification_source IS NOT NULL
              AND d.amount_minor=wt.amount_minor AND trim(d.currency)=trim(wt.currency)
          ))
        )`,
    [userId, currency],
  );
  const total = Number(result.rows[0]?.total ?? 0);
  if (!Number.isSafeInteger(total) || total < 0) throw new Error('verified_deposit_total_invalid');
  return total;
}

export async function getOwnedOrder(userId: string, orderId: string) {
  const result = await getPool().query<DurableOrder & {provider_key:string|null;provider_order_id:string|null}>(
    `SELECT o.*, p.internal_key AS provider_key FROM orders o LEFT JOIN providers p ON p.id=o.provider_id WHERE o.id=$1 AND o.user_id=$2`, [orderId, userId]);
  return result.rows[0] ?? null;
}

export async function insertAllocatingOrder(input: { userId: string; idempotencyKey: string; serviceId: string; serviceName: string; countryCode: string; priceMinor: number; dailyLimit?: number | null; }) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query("INSERT INTO wallets (user_id,currency) VALUES ($1,'USD') ON CONFLICT (user_id) DO NOTHING", [input.userId]);
    const wallet = await client.query<{id:string;currency:string}>('SELECT id,currency FROM wallets WHERE user_id=$1 FOR UPDATE', [input.userId]);
    if (!wallet.rows[0] || wallet.rows[0].currency.trim() !== 'USD') throw new Error('wallet_currency_unsupported');
    const existing = await client.query<DurableOrder>(`SELECT * FROM orders WHERE user_id=$1 AND idempotency_key=$2 FOR UPDATE`, [input.userId, input.idempotencyKey]);
    if (existing.rows[0]) { await client.query('COMMIT'); return { order: existing.rows[0], created: false }; }
    // A previous allocation with an uncertain outcome must be reconciled before another rental
    // for the same service/country can be created, even if the browser generates a new key.
    const unresolved = await client.query<DurableOrder>(
      `SELECT * FROM orders WHERE user_id=$1 AND service_id=$2 AND country_code=$3 AND status='allocating' FOR UPDATE`,
      [input.userId, input.serviceId, input.countryCode.toUpperCase()]);
    if (unresolved.rows[0]) { await client.query('COMMIT'); return { order: unresolved.rows[0], created: false }; }
    // The wallet row lock serializes this count with every other purchase by the same user.
    // Enforce the limit here, inside the debit transaction, to close parallel-request races.
    if (input.dailyLimit !== null && input.dailyLimit !== undefined) {
      const daily = await client.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM orders WHERE user_id=$1 AND created_at > now() - interval '24 hours'`, [input.userId]);
      if (Number(daily.rows[0]?.count || 0) >= input.dailyLimit) throw new Error('daily_order_limit_reached');
    }
    if (!Number.isSafeInteger(input.priceMinor) || input.priceMinor <= 0) throw new Error('purchase_amount_invalid');
    const balance = await client.query<{balance:string}>(
      `SELECT COALESCE(SUM(CASE WHEN le.entry_type='credit' THEN le.amount_minor ELSE -le.amount_minor END),0)::text AS balance
         FROM ledger_entries le JOIN wallet_transactions wt ON wt.id=le.transaction_id
        WHERE le.wallet_id=$1 AND le.currency='USD' AND wt.status='posted'`, [wallet.rows[0].id]);
    let balanceMinor: bigint;
    try { balanceMinor = BigInt(balance.rows[0]?.balance || '0'); } catch { throw new Error('wallet_balance_invalid'); }
    if (balanceMinor < 0n) throw new Error('wallet_ledger_negative_balance');
    if (balanceMinor > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('wallet_balance_invalid');
    if (balanceMinor < BigInt(input.priceMinor)) throw new Error('insufficient_funds');
    const transaction = await client.query<{id:string}>(
      `INSERT INTO wallet_transactions (wallet_id,type,amount_minor,currency,status,idempotency_key,description,reference_type,reference_id)
       VALUES ($1,'purchase',$2,'USD','posted',$3,$4,'order_request',$5) RETURNING id`,
      [wallet.rows[0].id, input.priceMinor, `purchase:${input.userId}:${input.idempotencyKey}`, `SMS verification: ${input.serviceName}`, input.idempotencyKey]);
    const order = await client.query<DurableOrder>(
      `INSERT INTO orders (user_id,service_id,country_code,service_code,service_name,status,price_minor,customer_price_minor,currency,idempotency_key)
       VALUES ($1,$2,$3,$2,$4,'allocating',$5,$5,'USD',$6) RETURNING *`,
      [input.userId, input.serviceId, input.countryCode.toUpperCase(), input.serviceName, input.priceMinor, input.idempotencyKey]);
    await client.query(`INSERT INTO ledger_entries (wallet_id,transaction_id,entry_type,amount_minor,currency) VALUES ($1,$2,'debit',$3,'USD')`,
      [wallet.rows[0].id, transaction.rows[0].id, input.priceMinor]);
    await client.query('COMMIT');
    return { order: order.rows[0], created: true };
  } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; }
  finally { client.release(); }
}

export async function markProviderAllocation(orderId: string, providerOrder: ProviderOrder) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const provider = await client.query<{id:string}>('SELECT id FROM providers WHERE internal_key=$1', [providerOrder.provider]);
    if (!provider.rows[0]) throw new Error('provider_not_registered');
    await client.query(
      `UPDATE orders SET provider_id=$2, provider_order_id=$3, phone_number_ciphertext=$4, status=$5,
         expires_at=$6, provider_cost_minor=$7, provider_cost_currency=$8, updated_at=now() WHERE id=$1`,
      [orderId, provider.rows[0].id, providerOrder.providerOrderId, encryptField(providerOrder.phoneNumber), providerOrder.status,
       providerOrder.expiresAt ?? null, providerOrder.priceMinor, providerOrder.currency.toUpperCase()]);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; }
  finally { client.release(); }
}

export async function addReconciliationTask(orderId: string, reason: string, providerOrder?: ProviderOrder) {
  await getPool().query(`INSERT INTO provider_reconciliation_tasks (order_id,reason,provider_key,provider_order_id,phone_number_ciphertext)
    VALUES ($1,$2,$3,$4,$5) ON CONFLICT (order_id) DO UPDATE SET reason=EXCLUDED.reason,status='pending',
    provider_key=COALESCE(EXCLUDED.provider_key,provider_reconciliation_tasks.provider_key),
    provider_order_id=COALESCE(EXCLUDED.provider_order_id,provider_reconciliation_tasks.provider_order_id),
    phone_number_ciphertext=COALESCE(EXCLUDED.phone_number_ciphertext,provider_reconciliation_tasks.phone_number_ciphertext),updated_at=now()`,
    [orderId, reason.slice(0,240), providerOrder?.provider ?? null, providerOrder?.providerOrderId ?? null, providerOrder ? encryptField(providerOrder.phoneNumber) : null]);
}

export async function refundOrder(userId: string, orderId: string, idempotencyKey: string, reason: string) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const orderResult = await client.query<{id:string;price_minor:string;currency:string;status:string}>(
      'SELECT id,price_minor,currency,status FROM orders WHERE id=$1 AND user_id=$2 FOR UPDATE', [orderId,userId]);
    const order = orderResult.rows[0]; if (!order) throw new Error('order_not_found');
    // A number that already received its SMS has been delivered: never refund it automatically.
    if (['sms_received', 'completed'].includes(order.status)) throw new Error('order_not_refundable');
    const wallet = await client.query<{id:string}>('SELECT id FROM wallets WHERE user_id=$1 AND currency=$2 FOR UPDATE', [userId,order.currency.trim()]);
    if (!wallet.rows[0]) throw new Error('wallet_not_found');
    const refundKey = `refund:${userId}:${idempotencyKey}`;
    const existing = await client.query<{id:string;wallet_id:string;type:string;amount_minor:string;currency:string;status:string;reference_type:string|null;reference_id:string|null}>(
      `SELECT id,wallet_id,type,amount_minor,currency,status,reference_type,reference_id
         FROM wallet_transactions
        WHERE idempotency_key=$1 OR (type='refund' AND reference_type='order' AND reference_id=$2)
        ORDER BY created_at ASC LIMIT 2 FOR UPDATE`, [refundKey, orderId]);
    if (order.status === 'refunded' || existing.rows.length) {
      const tx = existing.rows[0];
      if (!tx || existing.rows.length !== 1 || tx.wallet_id !== wallet.rows[0].id || tx.type !== 'refund' ||
          Number(tx.amount_minor) !== Number(order.price_minor) || tx.currency.trim() !== order.currency.trim() ||
          tx.status !== 'posted' || tx.reference_type !== 'order' || tx.reference_id !== orderId) {
        throw new Error('refund_ledger_mismatch');
      }
      const entries = await client.query<{wallet_id:string;entry_type:string;amount_minor:string;currency:string}>(
        'SELECT wallet_id,entry_type,amount_minor,currency FROM ledger_entries WHERE transaction_id=$1', [tx.id]);
      if (entries.rows.length !== 1 || entries.rows[0].wallet_id !== wallet.rows[0].id || entries.rows[0].entry_type !== 'credit' ||
          Number(entries.rows[0].amount_minor) !== Number(order.price_minor) || entries.rows[0].currency.trim() !== order.currency.trim()) {
        throw new Error('refund_ledger_entry_mismatch');
      }
      if (order.status !== 'refunded') await client.query("UPDATE orders SET status='refunded',updated_at=now() WHERE id=$1", [orderId]);
      await client.query('COMMIT');
      return;
    }
    const tx = await client.query<{id:string}>(
      `INSERT INTO wallet_transactions (wallet_id,type,amount_minor,currency,status,idempotency_key,description,reference_type,reference_id)
       VALUES ($1,'refund',$2,$3,'posted',$4,$5,'order',$6) RETURNING id`,
      [wallet.rows[0].id, Number(order.price_minor), order.currency.trim(), refundKey, reason.slice(0,200), orderId]);
    await client.query(`INSERT INTO ledger_entries (wallet_id,transaction_id,entry_type,amount_minor,currency) VALUES ($1,$2,'credit',$3,$4)`,
      [wallet.rows[0].id, tx.rows[0].id, Number(order.price_minor), order.currency.trim()]);
    await client.query("UPDATE orders SET status='refunded',updated_at=now() WHERE id=$1", [orderId]);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; }
  finally { client.release(); }
}

/** Stores provider messages (idempotent) and pushes any genuinely new ones to the customer's webhook. */
export async function persistMessages(orderId: string, messages: SmsMessage[]) {
  const fresh: SmsMessage[] = [];
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    for (const message of messages) {
      const inserted = await client.query(
        `INSERT INTO sms_messages (order_id,provider_message_id,sender,message_body_ciphertext,received_at)
         VALUES ($1,$2,$3,$4,$5) ON CONFLICT (order_id,provider_message_id) DO NOTHING RETURNING id`,
        [orderId, message.id || null, message.sender || null, encryptField(message.body), new Date(message.receivedAt)]);
      if (inserted.rowCount) fresh.push(message);
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; }
  finally { client.release(); }
  if (fresh.length) await dispatchSmsWebhook(orderId, fresh).catch(() => undefined);
  return fresh.length;
}

export async function readMessages(orderId: string) {
  const result = await getPool().query<{id:string;sender:string|null;message_body_ciphertext:string;received_at:Date}>(
    'SELECT id, sender, message_body_ciphertext, received_at FROM sms_messages WHERE order_id=$1 ORDER BY received_at ASC', [orderId]);
  return result.rows.map(row => {
    let body = ''; try { body = decryptField(row.message_body_ciphertext); } catch { body = ''; }
    const code = extractCode(body);
    return { id: row.id, sender: row.sender || undefined, body, code, receivedAt: new Date(row.received_at).toISOString() };
  });
}
