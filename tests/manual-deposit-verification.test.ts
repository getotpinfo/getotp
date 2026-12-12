import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { matchesReceivingAddress, parseWalletMap, validAmount, verifyWebhookHmac } from '../lib/payments/manual-deposit-verification.ts';

const secret = 'test-webhook-secret';
const raw = JSON.stringify({ id: 'evt_1', status: 'settled' });
const sign = (body: string) => createHmac('sha256', secret).update(body).digest('hex');

test('accepts a valid signed transfer payload', () => assert.equal(verifyWebhookHmac(raw, sign(raw), secret), true));
test('rejects tampered payload, wrong signature, missing secret and oversized payload', () => {
  assert.equal(verifyWebhookHmac(`${raw} `, sign(raw), secret), false);
  assert.equal(verifyWebhookHmac(raw, '0'.repeat(64), secret), false);
  assert.equal(verifyWebhookHmac(raw, sign(raw), ''), false);
  assert.equal(verifyWebhookHmac('x'.repeat(1_000_001), sign(raw), secret), false);
});
test('validates bounded USD minor-unit amounts', () => {
  assert.equal(validAmount(1000), true);
  assert.equal(validAmount(1_000_000), true);
  assert.equal(validAmount(999), false);
  assert.equal(validAmount(1_000_001), false);
  assert.equal(validAmount(1.1), false);
  assert.equal(validAmount('1000'), false);
});
test('parses a bounded receiving-wallet map and normalizes network keys', () => {
  assert.deepEqual(parseWalletMap('{"Ethereum":"0x12345678"}'), { ethereum: '0x12345678' });
  assert.equal(parseWalletMap('not-json'), null);
  assert.equal(parseWalletMap('{"ethereum":4}'), null);
  assert.equal(parseWalletMap('{}'), null);
});

test('compares EVM addresses case-insensitively but preserves case-sensitive non-EVM addresses', () => {
  assert.equal(matchesReceivingAddress('ethereum', '0xAbCd000000000000000000000000000000000000', '0xabcd000000000000000000000000000000000000'), true);
  assert.equal(matchesReceivingAddress('solana', 'AbCdEF1234567890', 'abcdef1234567890'), false);
  assert.equal(matchesReceivingAddress('solana', 'AbCdEF1234567890', 'AbCdEF1234567890'), true);
});

test('crypto sender addresses must match exactly under the network address rules', () => {
  assert.equal(matchesReceivingAddress('ethereum', '0xAbCd000000000000000000000000000000000000', '0xabcd000000000000000000000000000000000000'), true);
  assert.equal(matchesReceivingAddress('solana', 'AbCdEF1234567890', 'abcdef1234567890'), false);
});
