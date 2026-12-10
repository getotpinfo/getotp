import type { PoolClient } from 'pg';

/**
 * Credit a bank/blockchain deposit only once. If an idempotency-key collision exists,
 * prove that it is the exact same already-posted transaction before treating it as a retry.
 */
export async function creditVerifiedManualDeposit(
  client: PoolClient,
  input: { walletId: string; depositId: string; amountMinor: number; idempotencyKey: string; description: string },
) {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0 || !input.idempotencyKey.trim()) {
    throw new Error('manual_deposit_amount_invalid');
  }
  const inserted = await client.query<{ id: string }>(
    `INSERT INTO wallet_transactions
       (wallet_id,type,amount_minor,currency,status,idempotency_key,description,reference_type,reference_id)
     VALUES ($1,'deposit',$2,'USD','posted',$3,$4,'manual_deposit',$5)
     ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`,
    [input.walletId, input.amountMinor, input.idempotencyKey, input.description, input.depositId],
  );
  if (inserted.rows[0]) {
    await client.query(
      `INSERT INTO ledger_entries(wallet_id,transaction_id,entry_type,amount_minor,currency)
       VALUES($1,$2,'credit',$3,'USD')`,
      [input.walletId, inserted.rows[0].id, input.amountMinor],
    );
    return { credited: true, duplicate: false };
  }

  const existing = await client.query<{
    id: string; wallet_id: string; type: string; amount_minor: string; currency: string;
    status: string; reference_type: string | null; reference_id: string | null;
  }>(
    `SELECT id,wallet_id,type,amount_minor,currency,status,reference_type,reference_id
       FROM wallet_transactions WHERE idempotency_key=$1 FOR UPDATE`,
    [input.idempotencyKey],
  );
  const row = existing.rows[0];
  if (!row || row.wallet_id !== input.walletId || row.type !== 'deposit' ||
      Number(row.amount_minor) !== input.amountMinor || row.currency.trim() !== 'USD' ||
      row.status !== 'posted' || row.reference_type !== 'manual_deposit' || row.reference_id !== input.depositId) {
    throw new Error('manual_deposit_idempotency_conflict');
  }
  const entries = await client.query<{ wallet_id: string; entry_type: string; amount_minor: string; currency: string }>(
    `SELECT wallet_id,entry_type,amount_minor,currency FROM ledger_entries WHERE transaction_id=$1`, [row.id],
  );
  if (entries.rows.length !== 1 || entries.rows[0].wallet_id !== input.walletId ||
      entries.rows[0].entry_type !== 'credit' || Number(entries.rows[0].amount_minor) !== input.amountMinor ||
      entries.rows[0].currency.trim() !== 'USD') {
    throw new Error('manual_deposit_ledger_mismatch');
  }
  return { credited: false, duplicate: true };
}
