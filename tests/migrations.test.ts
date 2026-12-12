import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

const migrations = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(name => /^\d{4}_[a-z0-9_-]+\.sql$/i.test(name)).sort();

test('migration runner discovers every numbered SQL migration dynamically', async () => {
  const runner = await readFile(new URL('../scripts/migrate.mjs', import.meta.url), 'utf8');
  assert.match(runner, /readdir\(resolve\('db\/migrations'\)\)/);
  assert.ok(migrations.includes('0008_payment_reconciliation.sql'));
  assert.ok(migrations.includes('0009_automated_manual_deposit_verification.sql'));
  assert.ok(migrations.includes('0011_growth_and_operations.sql'));
  assert.ok(migrations.includes('0013_sms_provider_routing.sql'));
  assert.ok(migrations.includes('0015_financial_integrity.sql'));
  assert.ok(migrations.includes('0016_financial_consistency.sql'));
  assert.ok(migrations.includes('0018_crypto_sender_binding.sql'));
  assert.equal(new Set(migrations).size, migrations.length);
});

test('expanded catalogue migration seeds broad countries and priced common services', async () => {
  assert.ok(migrations.includes('0019_catalog_expansion.sql'));
  const sql = await readFile(new URL('../db/migrations/0019_catalog_expansion.sql', import.meta.url), 'utf8');
  for (const code of ['US','CA','GB','DE','AU','IN','AE','BR','MX','JP']) assert.match(sql, new RegExp(`\\('${code}'`));
  for (const service of ['WhatsApp','Telegram','Google','Facebook','Instagram','TikTok','Discord','PayPal','OpenAI']) assert.match(sql, new RegExp(service));
  assert.match(sql, /ON CONFLICT\(country_code,service_id\) DO NOTHING/);
  assert.match(sql, /exact country\/service pair as available/);
});
