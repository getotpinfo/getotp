import test from 'node:test';
import assert from 'node:assert/strict';
import { assertSafeWebhookUrl, signWebhook, verifyWebhookSignature } from '../lib/webhooks.ts';

test('webhook signatures verify, and reject tampering and stale timestamps', () => {
  const body = JSON.stringify({ type: 'sms.received', code: '123456' });
  const header = signWebhook('s3cret', body, 1_000);
  assert.equal(verifyWebhookSignature('s3cret', body, header, 1_100), true);
  assert.equal(verifyWebhookSignature('s3cret', body + ' ', header, 1_100), false);
  assert.equal(verifyWebhookSignature('other', body, header, 1_100), false);
  assert.equal(verifyWebhookSignature('s3cret', body, header, 1_000 + 301), false);
  assert.equal(verifyWebhookSignature('s3cret', body, 'garbage', 1_100), false);
});
test('SSRF guard accepts public https and rejects internal targets', () => {
  assert.equal(assertSafeWebhookUrl('https://hooks.example.com/getotp').hostname, 'hooks.example.com');
  for (const bad of [
    'http://example.com/x', 'https://localhost/x', 'https://127.0.0.1/x', 'https://10.0.0.5/x', 'https://192.168.1.1/x',
    'https://172.16.0.1/x', 'https://169.254.169.254/latest', 'https://[::1]/x', 'https://[fd00::1]/x', 'https://user:pw@example.com/x',
    'https://intranet/x', 'https://svc.internal/x', 'https://example.com:22/x', 'not a url', 'https://[::ffff:127.0.0.1]/x',
  ]) assert.throws(() => assertSafeWebhookUrl(bad), undefined, bad);
});
