import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verifyStripeSignature } from '../lib/payments/stripe-signature.ts';

const secret = 'whsec_test_secret';
const now = 1_800_000_000;
const body = JSON.stringify({ id: 'evt_test', type: 'checkout.session.completed' });
function signature(payload: string, timestamp = now) {
  const digest = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
  return `t=${timestamp},v1=${digest}`;
}

test('accepts a valid Stripe signature', () => {
  assert.equal(verifyStripeSignature(body, signature(body), secret, now), true);
});

test('rejects a modified body', () => {
  assert.equal(verifyStripeSignature(`${body} `, signature(body), secret, now), false);
});

test('rejects stale timestamps', () => {
  assert.equal(verifyStripeSignature(body, signature(body, now - 301), secret, now), false);
});

test('accepts any valid v1 signature when header contains a rotated signature', () => {
  assert.equal(verifyStripeSignature(body, `t=${now},v1=${'0'.repeat(64)},v1=${signature(body).split('v1=')[1]}`, secret, now), true);
});

test('rejects missing secret, malformed signature, and oversized payload', () => {
  assert.equal(verifyStripeSignature(body, signature(body), '', now), false);
  assert.equal(verifyStripeSignature(body, 'nonsense', secret, now), false);
  assert.equal(verifyStripeSignature('x'.repeat(1_000_001), signature(body), secret, now), false);
});

import { verifyHmacHex, verifyNowPaymentsSignature, canonicalizeNowPaymentsPayload } from '../lib/payments/webhook-signatures.ts';

test('verifies Coinbase Commerce HMAC signatures against the raw body', () => {
  const raw = '{"id":"evt_1","type":"charge:confirmed"}';
  const digest = createHmac('sha256', secret).update(raw).digest('hex');
  assert.equal(verifyHmacHex(raw, digest, secret, 'sha256'), true);
  assert.equal(verifyHmacHex(`${raw} `, digest, secret, 'sha256'), false);
});

test('canonicalizes NOWPayments payload keys recursively before HMAC validation', () => {
  const payload = { z: 1, nested: { b: 2, a: 3 }, a: 'value' };
  assert.equal(canonicalizeNowPaymentsPayload(payload), '{"a":"value","nested":{"a":3,"b":2},"z":1}');
  const canonical = canonicalizeNowPaymentsPayload(payload);
  const digest = createHmac('sha512', secret).update(canonical).digest('hex');
  assert.equal(verifyNowPaymentsSignature(payload, digest, secret), true);
  assert.equal(verifyNowPaymentsSignature({ ...payload, z: 2 }, digest, secret), false);
});
