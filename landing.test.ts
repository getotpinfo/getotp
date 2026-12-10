import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeCatalog } from '../lib/landing-stats.ts';

test('summarizeCatalog counts available services and lowest price per country', () => {
  const m = summarizeCatalog([
    { countryCode: 'us', priceMinor: 30, available: true },
    { countryCode: 'US', priceMinor: 20, available: true },
    { countryCode: 'US', priceMinor: 5, available: false },
    { countryCode: 'GB', priceMinor: 0, available: true },
    { countryCode: 'DE', priceMinor: 26, available: true },
  ]);
  assert.deepEqual(m.get('US'), { services: 2, from: 20 });
  assert.equal(m.has('GB'), false);
  assert.equal(m.size, 2);
});
