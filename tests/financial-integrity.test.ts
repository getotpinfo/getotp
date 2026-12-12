import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { creditVerifiedPayment } from '../lib/payments/credit.ts';
import { meetsDepositRequirement } from '../lib/payments/deposit-policy.ts';

test('payment credit rejects missing provider references and unsafe amounts', async () => {
  const client = { query: async () => ({ rows: [] }) } as never;
  await assert.rejects(() => creditVerifiedPayment(client, { id: 'p1', user_id: 'u1', amount_minor: 500, currency: 'USD', status: 'pending' }, 'stripe', '', 'pi_1', 'deposit'), /payment_reference_invalid/);
  await assert.rejects(() => creditVerifiedPayment(client, { id: 'p1', user_id: 'u1', amount_minor: Number.MAX_SAFE_INTEGER + 1, currency: 'USD', status: 'pending' }, 'stripe', 'cs_1', 'pi_1', 'deposit'), /payment_amount_invalid/);
});

test('already-paid payment is duplicate only when the exact wallet ledger credit exists', async () => {
  let n = 0;
  const client = { query: async () => {
    n++;
    if (n === 1) return { rows: [{ id: 'wallet-u1' }] };
    if (n === 2) return { rows: [{ id: 'tx-1', wallet_id: 'wallet-u1', type: 'deposit', amount_minor: '1200', currency: 'USD', status: 'posted', reference_type: 'payment', reference_id: 'p1' }] };
    if (n === 3) return { rows: [{ wallet_id: 'wallet-u1', entry_type: 'credit', amount_minor: '1200', currency: 'USD' }] };
    throw new Error('unexpected query');
  } } as never;
  const result = await creditVerifiedPayment(client, { id: 'p1', user_id: 'u1', amount_minor: 1200, currency: 'USD', status: 'paid' }, 'stripe', 'cs_1', 'pi_1', 'deposit');
  assert.deepEqual(result, { credited: false, duplicate: true });
});

test('already-paid payment with no ledger credit is a financial integrity error', async () => {
  const client = { query: async (sql: string) => sql.includes('SELECT id FROM wallets') ? { rows: [{ id: 'wallet-u1' }] } : { rows: [] } } as never;
  await assert.rejects(() => creditVerifiedPayment(client, { id: 'p1', user_id: 'u1', amount_minor: 1200, currency: 'USD', status: 'paid' }, 'stripe', 'cs_1', 'pi_1', 'deposit'), /paid_payment_wallet_credit_missing_or_mismatched/);
});

test('payment credit refuses an idempotency key collision with another payment', async () => {
  let n = 0;
  const client = { query: async (sql: string) => {
    n++;
    if (n === 1) return { rows: [] }; // ensure wallet exists
    if (n === 2) return { rows: [{ id: 'wallet-u1' }] };
    if (n === 3) return { rows: [] }; // conflicting idempotency key
    if (n === 4) return { rows: [{ id: 'tx-other', wallet_id: 'wallet-u1', type: 'deposit', amount_minor: '1200', currency: 'USD', status: 'posted', reference_type: 'payment', reference_id: 'different-payment' }] };
    throw new Error(`unexpected query: ${sql}`);
  } } as never;
  await assert.rejects(() => creditVerifiedPayment(client, { id: 'p1', user_id: 'u1', amount_minor: 1200, currency: 'USD', status: 'pending' }, 'stripe', 'cs_1', 'pi_1', 'deposit'), /payment_ledger_idempotency_conflict/);
});

test('manual deposit review endpoint cannot approve or credit wallets', async () => {
  const route = await readFile(new URL('../app/api/admin/deposits/route.ts', import.meta.url), 'utf8');
  assert.match(route, /decision:\s*z\.literal\('reject'\)/);
  assert.doesNotMatch(route, /decision === 'approve'/);
  assert.doesNotMatch(route, /INSERT INTO wallet_transactions/);
});

test('financial migration makes ledger rows append-only and validates transaction matching', async () => {
  const sql = await readFile(new URL('../db/migrations/0015_financial_integrity.sql', import.meta.url), 'utf8');
  assert.match(sql, /BEFORE UPDATE OR DELETE ON ledger_entries/);
  assert.match(sql, /ledger_entry_does_not_match_transaction/);
  assert.match(sql, /wallet_transaction_financial_fields_are_immutable/);
});


test('demo provider selection is guarded from production', async () => {
  const source = await readFile(new URL('../lib/providers/index.ts', import.meta.url), 'utf8');
  assert.match(source, /input\.preferredProvider === 'demo'[\s\S]*?NODE_ENV === 'production'[\s\S]*?demo_provider_disabled/);
  assert.match(source, /providerName === 'demo'[\s\S]*?NODE_ENV === 'production'[\s\S]*?demo_provider_disabled/);
});


test('service initiation requires a verified deposit, not a referral/demo balance', () => {
  assert.equal(meetsDepositRequirement(0, 1000), false);
  assert.equal(meetsDepositRequirement(999, 1000), false);
  assert.equal(meetsDepositRequirement(1000, 1000), true);
  assert.equal(meetsDepositRequirement(1, 0), true);
  assert.equal(meetsDepositRequirement(0, 0), false);
  assert.equal(meetsDepositRequirement(-1, 0), false);
});

test('financial consistency migration requires one ledger entry and a verified deposit source', async () => {
  const sql = await readFile(new URL('../db/migrations/0016_financial_consistency.sql', import.meta.url), 'utf8');
  assert.match(sql, /posted_wallet_transaction_requires_exactly_one_ledger_entry/);
  assert.match(sql, /deposit_requires_matching_paid_provider_payment/);
  assert.match(sql, /manual_deposit_requires_verified_settlement_record/);
  assert.match(sql, /wallet_insufficient_funds_at_ledger/);
  assert.match(sql, /ledger_one_entry_per_transaction_unique/);
  assert.match(sql, /DEFERRABLE INITIALLY DEFERRED/);
});

test('verified-deposit gate matches authoritative payment or confirmed settlement records', async () => {
  const source = await readFile(new URL('../lib/orders/persistence.ts', import.meta.url), 'utf8');
  assert.match(source, /p\.status='paid'/);
  assert.match(source, /d\.status='confirmed'/);
  assert.match(source, /d\.verified_transaction_id IS NOT NULL/);
  assert.doesNotMatch(source, /idempotency_key LIKE 'bank-transfer:%'/);
});

test('production payment methods stay locked until the explicit launch switch is enabled', async () => {
  const source = await readFile(new URL('../lib/payments/persistence.ts', import.meta.url), 'utf8');
  assert.match(source, /GETOTP_LIVE_PAYMENTS_ENABLED !== 'true'/);
  assert.match(source, /return \[\]/);
});


test('manual settlement webhooks use collision-checked credit helper', async () => {
  for (const routePath of ['../app/api/webhooks/bank-transfer/route.ts', '../app/api/webhooks/blockchain/route.ts']) {
    const source = await readFile(new URL(routePath, import.meta.url), 'utf8');
    assert.match(source, /creditVerifiedManualDeposit/);
    assert.doesNotMatch(source, /ON CONFLICT\(idempotency_key\) DO NOTHING RETURNING id/);
  }
});


test('Stripe paid webhook retries pass through wallet-ledger integrity verification', async () => {
  const source = await readFile(new URL('../app/api/webhooks/stripe/route.ts', import.meta.url), 'utf8');
  assert.match(source, /payment\.status !== 'pending' && payment\.status !== 'paid'/);
  assert.match(source, /creditVerifiedPayment\(client, payment, 'stripe'/);
  assert.doesNotMatch(source, /if \(payment\.status === 'paid'\)\s*\{/);
});

test('Paystack paid webhook retries pass through wallet-ledger integrity verification', async () => {
  const source = await readFile(new URL('../app/api/webhooks/paystack/route.ts', import.meta.url), 'utf8');
  assert.match(source, /!\['pending', 'paid'\]\.includes\(payment\.status\)/);
  assert.match(source, /creditVerifiedPayment\(client, payment, 'paystack'/);
  assert.doesNotMatch(source, /if \(payment\.status === 'paid'\)/);
});

test('production preflight requires the crypto sender-binding migration', async () => {
  const source = await readFile(new URL('../scripts/production-check.mjs', import.meta.url), 'utf8');
  assert.match(source, /0018_crypto_sender_binding\.sql/);
});

test('order reconciliation does not treat a failed SMS lookup as an empty inbox', async () => {
  for (const path of ['../app/api/cron/reconcile-orders/route.ts', '../app/api/cron/expire-orders/route.ts']) {
    const source = await readFile(new URL(path, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /getMessages\([^)]*\)\.catch\(\(\) => \[\]\)/);
  }
});

test('manual bank transfers stay disabled until claim-resistant references are implemented', async () => {
  const source = await readFile(new URL('../lib/payments/config.ts', import.meta.url), 'utf8');
  assert.match(source, /return id === 'paystack'[\s\S]*?id === 'nowpayments';/);
  assert.doesNotMatch(source, /id === 'bank_transfer' \|\||id === 'manual_crypto' \|\|/);
});

test('manual deposit API and settlement webhooks fail closed while payer binding is unavailable', async () => {
  const deposit = await readFile(new URL('../app/api/deposits/route.ts', import.meta.url), 'utf8');
  assert.match(deposit, /isCheckoutImplemented\(v\.methodId\)/);
  for (const path of ['../app/api/webhooks/bank-transfer/route.ts', '../app/api/webhooks/blockchain/route.ts']) {
    const source = await readFile(new URL(path, import.meta.url), 'utf8');
    assert.match(source, /isCheckoutImplemented\(/);
    assert.match(source, /status: 410/);
  }
});

test('admin payment settings do not report disabled manual deposit methods as enabled', async () => {
  const source = await readFile(new URL('../app/api/admin/payment-methods/route.ts', import.meta.url), 'utf8');
  assert.match(source, /isCheckoutImplemented\(id\) && records\[id\]\.enabled/);
});
