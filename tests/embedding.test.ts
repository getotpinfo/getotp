import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../next.config.ts';

const rules = await config.headers!();
const all = rules.flatMap(r => r.headers.map(h => ({ source: r.source, ...h })));

test('X-Frame-Options is not sent on any route', () => {
  assert.equal(all.some(h => h.key.toLowerCase() === 'x-frame-options'), false);
});
test('CSP allows embedding only by https://estoremart.com', () => {
  const csp = all.filter(h => h.key === 'Content-Security-Policy');
  assert.equal(csp.length, 1);
  assert.equal(csp[0].value, 'frame-ancestors https://estoremart.com');
  assert.ok(!csp[0].value.includes('*'));
});
test('the policy applies to every route, including the root page', () => {
  assert.equal(rules.length, 1);
  assert.equal(rules[0].source, '/:path*');
});
test('the other security headers are preserved', () => {
  const keys = all.map(h => h.key);
  for (const k of ['X-Content-Type-Options', 'Referrer-Policy', 'Permissions-Policy']) assert.ok(keys.includes(k), k);
});
