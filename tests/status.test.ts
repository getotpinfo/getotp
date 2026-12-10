import test from 'node:test';
import assert from 'node:assert/strict';
import { statusTone, money } from '../lib/ui/format.ts';

test('a delivered order (sms_received) counts as success, not pending', () => {
  assert.equal(statusTone('sms_received'), 'done');
  assert.equal(statusTone('completed'), 'done');
});
test('refunded, failed, expired and cancelled orders are not spend or success', () => {
  for (const s of ['refunded', 'failed', 'expired', 'cancelled']) assert.equal(statusTone(s), 'expired');
});
test('in-flight orders are active or waiting', () => {
  assert.equal(statusTone('active'), 'active');
  assert.equal(statusTone('allocating'), 'wait');
});
test('money formats minor units as USD', () => {
  assert.equal(money(2850, 'USD'), '$28.50');
  assert.equal(money(0, 'USD'), '$0.00');
});
