import pg from 'pg';
const { Pool } = pg;
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required. This audit is read-only and does not change balances.');
  process.exit(1);
}
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'disable' ? false : { rejectUnauthorized: true },
  max: 2,
  connectionTimeoutMillis: 5000,
});
const checks = [
  ['posted_transactions_without_exactly_one_ledger_entry', `
    SELECT wt.id, wt.type, wt.status, count(le.id)::int AS ledger_entries
      FROM wallet_transactions wt LEFT JOIN ledger_entries le ON le.transaction_id=wt.id
     WHERE wt.status='posted' GROUP BY wt.id HAVING count(le.id)<>1 LIMIT 100`],
  ['ledger_entries_not_matching_transaction', `
    SELECT le.id AS ledger_entry_id, wt.id AS transaction_id
      FROM ledger_entries le JOIN wallet_transactions wt ON wt.id=le.transaction_id
     WHERE le.wallet_id<>wt.wallet_id OR le.amount_minor<>wt.amount_minor OR trim(le.currency)<>trim(wt.currency)
        OR (wt.type IN ('deposit','refund','referral') AND le.entry_type<>'credit')
        OR (wt.type='purchase' AND le.entry_type<>'debit') OR wt.status<>'posted' LIMIT 100`],
  ['negative_wallet_balances', `
    SELECT w.id AS wallet_id, w.user_id, trim(w.currency) AS currency,
           COALESCE(sum(CASE WHEN le.entry_type='credit' THEN le.amount_minor ELSE -le.amount_minor END),0)::text AS balance_minor
      FROM wallets w LEFT JOIN ledger_entries le ON le.wallet_id=w.id
      LEFT JOIN wallet_transactions wt ON wt.id=le.transaction_id AND wt.status='posted'
     GROUP BY w.id HAVING COALESCE(sum(CASE WHEN wt.id IS NULL THEN 0 WHEN le.entry_type='credit' THEN le.amount_minor ELSE -le.amount_minor END),0)<0 LIMIT 100`],
  ['posted_deposits_without_verified_source', `
    SELECT wt.id,wt.wallet_id,wt.amount_minor,wt.reference_type,wt.reference_id FROM wallet_transactions wt
      JOIN wallets w ON w.id=wt.wallet_id WHERE wt.type='deposit' AND wt.status='posted' AND NOT (
       (wt.reference_type='payment' AND EXISTS (SELECT 1 FROM payments p WHERE p.id::text=wt.reference_id AND p.user_id=w.user_id AND p.status='paid' AND p.amount_minor=wt.amount_minor AND trim(p.currency)=trim(wt.currency))) OR
       (wt.reference_type='manual_deposit' AND EXISTS (SELECT 1 FROM deposit_submissions d WHERE d.id::text=wt.reference_id AND d.user_id=w.user_id AND d.status='confirmed' AND d.verified_transaction_id IS NOT NULL AND d.verification_source IS NOT NULL AND d.amount_minor=wt.amount_minor AND trim(d.currency)=trim(wt.currency)))) LIMIT 100`],
  ['paid_payments_without_wallet_credit', `
    SELECT p.id,p.provider,p.provider_reference,p.amount_minor,p.currency FROM payments p
     WHERE p.status='paid' AND NOT EXISTS (
       SELECT 1 FROM wallet_transactions wt JOIN wallets w ON w.id=wt.wallet_id
        WHERE wt.type='deposit' AND wt.reference_type='payment' AND wt.reference_id=p.id::text
          AND wt.status='posted' AND w.user_id=p.user_id AND wt.amount_minor=p.amount_minor AND trim(wt.currency)=trim(p.currency)) LIMIT 100`],
  ['unpaid_payments_with_wallet_credit', `
    SELECT p.id,p.provider,p.status FROM payments p WHERE p.status<>'paid' AND EXISTS (
      SELECT 1 FROM wallet_transactions wt WHERE wt.type='deposit' AND wt.reference_type='payment'
        AND wt.reference_id=p.id::text AND wt.status='posted') LIMIT 100`],
  ['confirmed_manual_deposits_without_verified_credit', `
    SELECT d.id,d.user_id,d.method_id,d.amount_minor,d.status,d.verified_transaction_id,d.verification_source
      FROM deposit_submissions d WHERE d.status='confirmed' AND (
       d.verified_transaction_id IS NULL OR d.verification_source IS NULL OR NOT EXISTS (
        SELECT 1 FROM wallet_transactions wt JOIN wallets w ON w.id=wt.wallet_id
         WHERE wt.type='deposit' AND wt.reference_type='manual_deposit' AND wt.reference_id=d.id::text
           AND wt.status='posted' AND w.user_id=d.user_id AND wt.amount_minor=d.amount_minor AND trim(wt.currency)=trim(d.currency))) LIMIT 100`],
  ['manual_credits_without_verified_submission', `
    SELECT wt.id,wt.reference_id,wt.amount_minor FROM wallet_transactions wt
     WHERE wt.type='deposit' AND wt.reference_type='manual_deposit' AND wt.status='posted' AND NOT EXISTS (
       SELECT 1 FROM deposit_submissions d WHERE d.id::text=wt.reference_id AND d.status='confirmed'
        AND d.verified_transaction_id IS NOT NULL AND d.verification_source IS NOT NULL) LIMIT 100`],
  ['stale_pending_payment_reconciliation', `
    SELECT t.id,t.payment_id,t.reason,t.created_at FROM payment_reconciliation_tasks t
     WHERE t.status='pending' AND t.created_at < now()-interval '15 minutes' ORDER BY t.created_at LIMIT 100`],
];
try {
  const migration = await pool.query(`SELECT to_regclass('public.getotp_schema_migrations') IS NOT NULL AS exists`);
  if (!migration.rows[0]?.exists) throw new Error('Database migrations have not been applied.');
  const results = [];
  let blockers = 0;
  for (const [name, sql] of checks) {
    const result = await pool.query(sql);
    results.push({ check: name, count: result.rowCount, rows: result.rows });
    if (name !== 'stale_pending_payment_reconciliation' && result.rowCount) blockers += result.rowCount;
  }
  console.log(JSON.stringify({ readOnly: true, blockers, checks: results }, null, 2));
  if (blockers) process.exitCode = 2;
} catch (error) {
  console.error('Financial audit could not complete:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
