import test from 'node:test';
import assert from 'node:assert/strict';
import { nowPaymentsAmountSufficient, verifiedAmountMatches } from '../lib/payments/verification.ts';

test('matches exact minor-unit amount and normalized currency', () => {
  assert.equal(verifiedAmountMatches('1250', 'USD', 1250, 'usd'), true);
  assert.equal(verifiedAmountMatches(1250, 'USD', 1250, 'USD'), true);
});
test('rejects amount/currency mismatch and unsafe values', () => {
  assert.equal(verifiedAmountMatches(1250, 'USD', 1249, 'USD'), false);
  assert.equal(verifiedAmountMatches(1250, 'USD', 1250, 'EUR'), false);
  assert.equal(verifiedAmountMatches(0, 'USD', 0, 'USD'), false);
  assert.equal(verifiedAmountMatches(Number.MAX_SAFE_INTEGER + 1, 'USD', Number.MAX_SAFE_INTEGER + 1, 'USD'), false);
  assert.equal(verifiedAmountMatches(1250, '', 1250, ''), false);
});

test('NOWPayments crypto settlement must cover the quoted amount', () => {
  assert.equal(nowPaymentsAmountSufficient('0.0123', '0.0123'), true);
  assert.equal(nowPaymentsAmountSufficient('0.0123', '0.013'), true);
  assert.equal(nowPaymentsAmountSufficient('0.0123', '0.011'), false);
  assert.equal(nowPaymentsAmountSufficient('0.0123', undefined), false);
  assert.equal(nowPaymentsAmountSufficient('1.0000000000000001', '1.0000000000000000'), false);
  assert.equal(nowPaymentsAmountSufficient('0', '1'), false);
});
