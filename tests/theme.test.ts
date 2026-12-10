import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTheme, resolveTheme } from '../lib/ui/theme.ts';

test('light is the default for missing or unknown values', () => {
  assert.equal(parseTheme(null), 'light');
  assert.equal(parseTheme(undefined), 'light');
  assert.equal(parseTheme('banana'), 'light');
});
test('saved choices are kept', () => {
  assert.equal(parseTheme('dark'), 'dark');
  assert.equal(parseTheme('system'), 'system');
});
test('system follows the device; explicit choices ignore it', () => {
  assert.equal(resolveTheme('system', true), 'dark');
  assert.equal(resolveTheme('system', false), 'light');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
});
