import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { applyCostFloor, applyPlanDiscount, dailyLimitReached, memberLabel } from '../lib/plans.ts';
import { referralReward } from '../lib/referrals.ts';
import { signPendingLogin, verifyPendingLogin } from '../lib/auth/pending-login.ts';
import { adminPermissions, hasAdminPermission } from '../lib/auth/permissions.ts';

test('plan discounts round sensibly and are clamped', () => {
  assert.equal(applyPlanDiscount(100, 0), 100);
  assert.equal(applyPlanDiscount(100, 5), 95);
  assert.equal(applyPlanDiscount(150, 10), 135);
  assert.equal(applyPlanDiscount(1, 50), 1);
  assert.equal(applyPlanDiscount(100, 99), 50);
  assert.equal(applyPlanDiscount(100, -5), 100);
  assert.equal(applyPlanDiscount(0, 10), 0);
});
test('member label and daily limit', () => {
  assert.equal(memberLabel('pro'), 'Premium Member');
  assert.equal(memberLabel('basic'), 'Member');
  assert.equal(memberLabel(null), 'Member');
  assert.equal(dailyLimitReached(null, 999), false);
  assert.equal(dailyLimitReached(5, 4), false);
  assert.equal(dailyLimitReached(5, 5), true);
  assert.equal(dailyLimitReached(0, 0), true);
});
test('referral reward is 10% capped at $5 and zero for non-positive deposits', () => {
  assert.equal(referralReward(1000), 100);
  assert.equal(referralReward(10_000), 500);
  assert.equal(referralReward(50_000), 500);
  assert.equal(referralReward(0), 0);
  assert.equal(referralReward(-10), 0);
});
test('referral trigger SQL uses the same defaults and is idempotent', async () => {
  const sql = await readFile(new URL('../db/migrations/0011_growth_and_operations.sql', import.meta.url), 'utf8');
  assert.match(sql, /'referral_reward_percent', '10'/);
  assert.match(sql, /'referral_reward_cap_minor', '500'/);
  assert.match(sql, /ON CONFLICT \(idempotency_key\) DO NOTHING/);
  assert.match(sql, /CREATE TRIGGER wallet_transactions_referral_reward/);
});
test('pending-login token round-trips, expires and detects tampering', () => {
  const t = signPendingLogin('user-1', 'k', 300, 1_000_000);
  assert.equal(verifyPendingLogin(t, 'k', 1_100_000), 'user-1');
  assert.equal(verifyPendingLogin(t, 'k', 1_000_000 + 301_000), null);
  assert.equal(verifyPendingLogin(t, 'wrong', 1_100_000), null);
  assert.equal(verifyPendingLogin(t.replace(/^./, c => (c === 'a' ? 'b' : 'a')), 'k', 1_100_000), null);
  assert.equal(verifyPendingLogin('nope', 'k'), null);
});
test('admin roles: support answers tickets, finance sees reports, only admin manages risk', () => {
  assert.equal(hasAdminPermission('support', 'support:reply'), true);
  assert.equal(hasAdminPermission('support', 'reports:read'), false);
  assert.equal(hasAdminPermission('finance', 'reports:read'), true);
  assert.equal(hasAdminPermission('finance', 'support:reply'), false);
  assert.equal(hasAdminPermission('finance', 'risk:manage'), false);
  assert.equal(hasAdminPermission('admin', 'risk:manage'), true);
  assert.deepEqual(adminPermissions('customer'), []);
});

import { csvCell, toCsv } from '../lib/csv.ts';
import { describeDevice } from '../lib/auth/device-label.ts';
import { extractCode } from '../lib/orders/code.ts';
test('CSV escapes quotes/commas and neutralises spreadsheet formulas but keeps negative numbers', () => {
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell('@cmd'), "'@cmd");
  assert.equal(csvCell('-12.50'), '-12.50');
  assert.equal(csvCell(null), '');
  assert.equal(toCsv(['a', 'b'], [[1, 'x,y']]), 'a,b\r\n1,"x,y"\r\n');
});
test('device label and SMS code extraction', () => {
  assert.equal(describeDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36'), 'Chrome on Windows');
  assert.equal(describeDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit Safari/604'), 'Safari on iOS');
  assert.equal(describeDevice(null), 'Browser on unknown device');
  assert.equal(extractCode('Your code is 123-456. Do not share.'), '123456');
  assert.equal(extractCode('Hello'), undefined);
});

test('cost floor: a plan discount can never push the price below provider cost', () => {
  assert.equal(applyCostFloor(applyPlanDiscount(100, 50), 100), 100);
  assert.equal(applyCostFloor(150, 100), 150);
  assert.equal(applyCostFloor(40, null), 40);
  assert.equal(applyCostFloor(40, 0), 40);
  assert.equal(applyCostFloor(40, Number.NaN), 40);
});
