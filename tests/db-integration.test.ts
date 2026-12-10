import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const databaseUrl = process.env.GETOTP_TEST_DATABASE_URL;
const allow = process.env.GETOTP_ALLOW_DATABASE_TESTS === 'true';

test('PostgreSQL migrations and idempotent wallet credit invariants', { skip: !databaseUrl || !allow }, async () => {
  const parsed = new URL(databaseUrl!);
  if (!/(test|staging|ci)/i.test(parsed.pathname)) throw new Error('Refusing database integration test unless database name includes test, staging, or ci.');
  const migrate = spawnSync(process.execPath, ['scripts/migrate.mjs'], { encoding: 'utf8', env: { ...process.env, DATABASE_URL: databaseUrl, DATABASE_SSL: process.env.GETOTP_TEST_DATABASE_SSL || 'verify-full' } });
  assert.equal(migrate.status, 0, `${migrate.stdout}\n${migrate.stderr}`);
  const { Pool } = await import('pg');
  const pool = new Pool({ connectionString: databaseUrl, ssl: process.env.GETOTP_TEST_DATABASE_SSL === 'disable' ? false : { rejectUnauthorized: true } });
  const email = `integration-${randomUUID()}@example.invalid`;
  try {
    const migrations = await pool.query<{ name: string }>('SELECT name FROM getotp_schema_migrations ORDER BY name');
    assert.ok(migrations.rows.some(row => row.name === '0008_payment_reconciliation.sql'));
    assert.ok(migrations.rows.some(row => row.name === '0009_automated_manual_deposit_verification.sql'));
    const user = await pool.query<{ id: string }>("INSERT INTO users(name,email,role,status,email_verified_at) VALUES('Integration Test',$1,'customer','active',now()) RETURNING id", [email]);
    const userId = user.rows[0].id;
    await pool.query("INSERT INTO wallets(user_id,currency) VALUES($1,'USD') ON CONFLICT(user_id) DO NOTHING", [userId]);
    const wallet = await pool.query<{ id: string }>('SELECT id FROM wallets WHERE user_id=$1', [userId]);
    const key = `integration-deposit:${randomUUID()}`;
    for (let i = 0; i < 2; i++) {
      const credit = await pool.query<{ id: string }>(`INSERT INTO wallet_transactions(wallet_id,type,amount_minor,currency,status,idempotency_key,description)
        VALUES($1,'deposit',2500,'USD','posted',$2,'Integration idempotency test') ON CONFLICT(idempotency_key) DO NOTHING RETURNING id`, [wallet.rows[0].id, key]);
      if (credit.rows[0]) await pool.query("INSERT INTO ledger_entries(wallet_id,transaction_id,entry_type,amount_minor,currency) VALUES($1,$2,'credit',2500,'USD')", [wallet.rows[0].id, credit.rows[0].id]);
    }
    const ledger = await pool.query<{ count: string; total: string }>(`SELECT count(*)::text AS count,COALESCE(sum(le.amount_minor),0)::text AS total
      FROM ledger_entries le JOIN wallet_transactions wt ON wt.id=le.transaction_id WHERE wt.idempotency_key=$1`, [key]);
    assert.equal(ledger.rows[0].count, '1');
    assert.equal(ledger.rows[0].total, '2500');
    await pool.query('DELETE FROM ledger_entries WHERE wallet_id=$1', [wallet.rows[0].id]);
    await pool.query('DELETE FROM wallet_transactions WHERE wallet_id=$1', [wallet.rows[0].id]);
    await pool.query('DELETE FROM wallets WHERE id=$1', [wallet.rows[0].id]);
    await pool.query('DELETE FROM users WHERE id=$1', [userId]);
  } finally { await pool.end(); }
});
