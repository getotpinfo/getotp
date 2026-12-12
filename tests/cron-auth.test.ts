import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isValidCronAuthorization } from '../lib/security/cron.ts';

test('cron authorization accepts only the exact configured bearer secret', () => {
  assert.equal(isValidCronAuthorization('Bearer secret-value', 'secret-value'), true);
  assert.equal(isValidCronAuthorization('bearer secret-value', 'secret-value'), false);
  assert.equal(isValidCronAuthorization('Bearer secret-value ', 'secret-value'), false);
  assert.equal(isValidCronAuthorization('Bearer other-value', 'secret-value'), false);
  assert.equal(isValidCronAuthorization(null, 'secret-value'), false);
  assert.equal(isValidCronAuthorization('Bearer secret-value', undefined), false);
});

test('every scheduled job uses the constant-time cron authorization helper', async () => {
  for (const route of ['reconcile-orders', 'reconcile-payments', 'expire-orders', 'notifications']) {
    const source = await readFile(new URL(`../app/api/cron/${route}/route.ts`, import.meta.url), 'utf8');
    assert.match(source, /isValidCronAuthorization\(request\.headers\.get\('authorization'\), secret\)/, route);
    assert.doesNotMatch(source, /authorization !== `Bearer \$\{secret\}`/);
  }
});
