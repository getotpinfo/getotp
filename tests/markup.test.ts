import test from 'node:test';
import assert from 'node:assert/strict';
import { applyMarkup } from '../lib/markup.ts';

test('no markup configured sells at the provider price', () => assert.equal(applyMarkup(100, {}), 100));
test('percentage markup', () => assert.equal(applyMarkup(100, { PRICE_MARKUP_PERCENT: '40' }), 140));
test('percentage then fixed markup', () => assert.equal(applyMarkup(50, { PRICE_MARKUP_PERCENT: '20', PRICE_MARKUP_FIXED_MINOR: '5' }), 65));
test('invalid or negative values are ignored', () => {
  assert.equal(applyMarkup(100, { PRICE_MARKUP_PERCENT: 'abc', PRICE_MARKUP_FIXED_MINOR: '-5' }), 100);
});
test('markup is capped and price never drops below one minor unit', () => {
  assert.equal(applyMarkup(100, { PRICE_MARKUP_PERCENT: '9999' }), 600);
  assert.equal(applyMarkup(0, {}), 1);
});
test('a 40% markup keeps the Business plan (10% off) profitable', () => {
  const customer = Math.round(applyMarkup(100, { PRICE_MARKUP_PERCENT: '40' }) * 0.9);
  assert.ok(customer > 100);
});
