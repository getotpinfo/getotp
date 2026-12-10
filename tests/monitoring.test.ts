import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEnvelope, parseDsn } from '../lib/monitoring.ts';

test('parseDsn builds the envelope endpoint and rejects bad DSNs', () => {
  const p = parseDsn('https://abc123@o1.ingest.sentry.io/4501');
  assert.equal(p?.url, 'https://o1.ingest.sentry.io/api/4501/envelope/?sentry_key=abc123&sentry_version=7');
  assert.equal(parseDsn('not a dsn'), null);
  assert.equal(parseDsn('https://o1.ingest.sentry.io/4501'), null);
});
test('envelope contains the error and route but strips query strings', () => {
  const env = buildEnvelope('https://k@h.io/1', new Error('boom'), { method: 'GET', path: '/api/orders?token=secret' }, 'production', 'e'.repeat(32));
  const lines = env.split('\n');
  assert.equal(lines.length, 3);
  const event = JSON.parse(lines[2]);
  assert.equal(event.exception.values[0].value, 'boom');
  assert.equal(event.request.url, '/api/orders');
  assert.ok(!env.includes('secret'));
});
