import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBulkServices } from '../lib/catalog-bulk.ts';
import { POPULAR_SERVICES, padServiceNames } from '../lib/popular-services.ts';

test('bulk parser accepts lines, default price, comments and blank lines', () => {
  const r = parseBulkServices('# header\nwa, WhatsApp, 0.50\n\ntg; Telegram\n', 0.4);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.items, [{ serviceId: 'wa', serviceName: 'WhatsApp', priceMinor: 50 }, { serviceId: 'tg', serviceName: 'Telegram', priceMinor: 40 }]);
});
test('bulk parser reports bad ids, missing names, missing prices and duplicates', () => {
  const r = parseBulkServices('bad id, X, 1\nwa,,1\nwa, WhatsApp\ntg, T, 1\ntg, T2, 1');
  assert.equal(r.items.length, 1);
  assert.equal(r.errors.length, 4);
});
test('bulk parser rejects zero, negative and absurd prices and caps the batch size', () => {
  assert.equal(parseBulkServices('a, A, 0').items.length, 0);
  assert.equal(parseBulkServices('a, A, -1').items.length, 0);
  const many = Array.from({ length: 101 }, (_, i) => `s${i}, S${i}, 1`).join('\n');
  assert.ok(parseBulkServices(many).errors.some(e => /at most/.test(e)));
});
test('popular services have unique ids and names; padding keeps live names first and dedupes', () => {
  assert.equal(new Set(POPULAR_SERVICES.map(p => p.id)).size, POPULAR_SERVICES.length);
  assert.equal(new Set(POPULAR_SERVICES.map(p => p.name.toLowerCase())).size, POPULAR_SERVICES.length);
  const out = padServiceNames(['Zed', 'whatsapp', 'WhatsApp'], 5);
  assert.equal(out[0], 'Zed'); assert.equal(out.length, 5);
  assert.equal(out.filter(n => n.toLowerCase() === 'whatsapp').length, 1);
  assert.equal(padServiceNames(Array.from({ length: 20 }, (_, i) => `S${i}`), 16).length, 20);
});
