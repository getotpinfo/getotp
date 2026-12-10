import type { PoolClient } from 'pg';

export type VerifiedPayment = {
  id: string;
  user_id: string;
  amount_minor: string | number;
  currency: string;
  status: string;
};

/** Must be called inside a transaction after locking the matching payment row. */
export async function creditVerifiedPayment(client: PoolClient, payment: VerifiedPayment, provider: string, providerReference: string, providerPaymentId: string, description: string) {
  if (!provider.trim() || !providerReference.trim() || !providerPaymentId.trim()) throw new Error('payment_reference_invalid');
  if (payment.currency.trim() !== 'USD' || !Number.isSafeInteger(Number(payment.amount_minor)) || Number(payment.amount_minor) <= 0) {
    throw new Error('payment_amount_invalid');
  }
  if (payment.status === 'paid') {
    // A paid flag alone is not proof that the wallet was credited correctly.
    // Validate the exact immutable transaction and its single ledger entry before
    // acknowledging a webhook/reconciliation retry as a harmless duplicate.
    const wallet = await client.query<{ id: string }>(
      `SELECT id FROM wallets WHERE user_id=$1 AND currency='USD'`, [payment.user_id],
    );
    if (!wallet.rows[0]) throw new Error('paid_payment_wallet_missing');
    const prior = await client.query<{
      id: string; wallet_id: string; type: string; amount_minor: string; currency: string;
      status: string; reference_type: string | null; reference_id: string | null;
    }>(
      `SELECT id,wallet_id,type,amount_minor,currency,status,reference_type,reference_id
         FROM wallet_transactions WHERE idempotency_key=$1 FOR UPDATE`,
      [`deposit:${provider}:${providerReference}`],
    );
    const row = prior.rows[0];
    if (!row || row.wallet_id !== wallet.rows[0].id || row.type !== 'deposit' ||
        Number(row.amount_minor) !== Number(payment.amount_minor) || row.currency.trim() !== 'USD' ||
        row.status !== 'posted' || row.reference_type !== 'payment' || row.reference_id !== payment.id) {
      throw new Error('paid_payment_wallet_credit_missing_or_mismatched');
    }
    const entries = await client.query<{ wallet_id: string; entry_type: string; amount_minor: string; currency: string }>(
      `SELECT wallet_id,entry_type,amount_minor,currency FROM ledger_entries WHERE transaction_id=$1`, [row.id],
    );
    if (entries.rows.length !== 1 || entries.rows[0].wallet_id !== wallet.rows[0].id ||
        entries.rows[0].entry_type !== 'credit' || Number(entries.rows[0].amount_minor) !== Number(payment.amount_minor) ||
        entries.rows[0].currency.trim() !== 'USD') {
      throw new Error('paid_payment_ledger_entry_missing_or_mismatched');
    }
    return { credited: false, duplicate: true };
  }
  if (payment.status !== 'pending') throw new Error('payment_not_eligible');
  await client.query("INSERT INTO wallets (user_id,currency) VALUES ($1,'USD') ON CONFLICT (user_id) DO NOTHING", [payment.user_id]);
  const wallet = await client.query<{id:string}>('SELECT id FROM wallets WHERE user_id=$1 AND currency=$2 FOR UPDATE', [payment.user_id, 'USD']);
  if (!wallet.rows[0]) throw new Error('wallet_unavailable');
  const idempotencyKey = `deposit:${provider}:${providerReference}`;
  const transaction = await client.query<{id:string}>(
    `INSERT INTO wallet_transactions (wallet_id,type,amount_minor,currency,status,idempotency_key,description,reference_type,reference_id)
     VALUES ($1,'deposit',$2,'USD','posted',$3,$4,'payment',$5)
     ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`,
    [wallet.rows[0].id, Number(payment.amount_minor), idempotencyKey, description, payment.id]);
  const ledgerTransactionId = transaction.rows[0]?.id;
  if (ledgerTransactionId) {
    await client.query(`INSERT INTO ledger_entries (wallet_id,transaction_id,entry_type,amount_minor,currency) VALUES ($1,$2,'credit',$3,'USD')`,
      [wallet.rows[0].id, ledgerTransactionId, Number(payment.amount_minor)]);
  } else {
    const existing = await client.query<{id:string;wallet_id:string;type:string;amount_minor:string;currency:string;status:string;reference_type:string|null;reference_id:string|null}> (
      `SELECT id,wallet_id,type,amount_minor,currency,status,reference_type,reference_id FROM wallet_transactions WHERE idempotency_key=$1 FOR UPDATE`, [idempotencyKey]);
    const row = existing.rows[0];
    if (!row || row.wallet_id !== wallet.rows[0].id || row.type !== 'deposit' || Number(row.amount_minor) !== Number(payment.amount_minor) || row.currency.trim() !== 'USD' || row.status !== 'posted' || row.reference_type !== 'payment' || row.reference_id !== payment.id) {
      throw new Error('payment_ledger_idempotency_conflict');
    }
    const entry = await client.query<{wallet_id:string;entry_type:string;amount_minor:string;currency:string}>(
      `SELECT wallet_id,entry_type,amount_minor,currency FROM ledger_entries WHERE transaction_id=$1`, [row.id]);
    if (entry.rows.length !== 1 || entry.rows[0].wallet_id !== wallet.rows[0].id || entry.rows[0].entry_type !== 'credit' || Number(entry.rows[0].amount_minor) !== Number(payment.amount_minor) || entry.rows[0].currency.trim() !== 'USD') {
      throw new Error('payment_ledger_entry_invalid');
    }
  }
  await client.query("UPDATE payments SET status='paid',provider_payment_id=$2,updated_at=now() WHERE id=$1", [payment.id, providerPaymentId]);
  await client.query("UPDATE payment_reconciliation_tasks SET status='resolved',resolution_note='Confirmed by verified provider event',updated_at=now() WHERE payment_id=$1 AND status='pending'", [payment.id]);
  await client.query(
    `INSERT INTO audit_logs(actor_user_id,action,target_type,target_id,reason,metadata)
     VALUES(NULL,'payment.wallet_credit_verified','payment',$1,'Server-side provider verification completed',$2::jsonb)`,
    [payment.id, JSON.stringify({ provider, providerReference, providerPaymentId, amountMinor: Number(payment.amount_minor), currency: 'USD', duplicate: !transaction.rows[0] })],
  );
  return { credited: Boolean(transaction.rows[0]), duplicate: !transaction.rows[0] };
}
