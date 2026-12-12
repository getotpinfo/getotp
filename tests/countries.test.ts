import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  COUNTRY_LIST, DEMO_NUMBER_RECORDS, countryDial, countryName, formatPhoneNumber, getCountry,
  normalizeCountryCode, resolveDemoRecord, resolveNumberCountry,
} from '../lib/countries.ts';

const REQUIRED: [string, string, string][] = [
  ['United States', 'US', '+1'], ['Canada', 'CA', '+1'], ['United Arab Emirates', 'AE', '+971'],
  ['Saudi Arabia', 'SA', '+966'], ['Switzerland', 'CH', '+41'], ['South Korea', 'KR', '+82'],
  ['Mexico', 'MX', '+52'], ['India', 'IN', '+91'], ['China', 'CN', '+86'], ['Indonesia', 'ID', '+62'],
  ['Philippines', 'PH', '+63'], ['United Kingdom', 'GB', '+44'], ['Netherlands', 'NL', '+31'],
];

test('required countries have the correct name, ISO code and dial code', () => {
  for (const [name, iso, dial] of REQUIRED) {
    const rec = getCountry(iso);
    assert.ok(rec, iso);
    assert.equal(rec.name, name);
    assert.equal(rec.dial, dial);
    assert.equal(rec.flag, iso.toLowerCase());
    assert.equal(rec.supported, true);
  }
});

test('country table has unique, well-formed ISO codes', () => {
  const seen = new Set<string>();
  for (const r of COUNTRY_LIST) {
    assert.match(r.iso, /^[A-Z]{2}$/);
    assert.match(r.dial, /^\+[0-9]{1,4}$/);
    assert.ok(!seen.has(r.iso), `duplicate ${r.iso}`);
    seen.add(r.iso);
  }
});

test('every country has dedicated flag artwork in components/Flag.tsx', () => {
  const src = readFileSync(new URL('../components/Flag.tsx', import.meta.url), 'utf8');
  const art = new Set([...src.matchAll(/^\s{2}([A-Z]{2}):/gm)].map(m => m[1]));
  const missing = COUNTRY_LIST.filter(r => !art.has(r.iso)).map(r => r.iso);
  assert.deepEqual(missing, []);
});

test('US and Canada share +1 but stay distinct countries', () => {
  assert.equal(countryDial('US'), countryDial('CA'));
  assert.notEqual(getCountry('US')?.iso, getCountry('CA')?.iso);
  assert.equal(countryName('CA'), 'Canada');
  assert.equal(countryName('US'), 'United States');
});

test('normalizeCountryCode handles case, aliases and names but never a phone prefix', () => {
  assert.equal(normalizeCountryCode('us'), 'US');
  assert.equal(normalizeCountryCode('UK'), 'GB');
  assert.equal(normalizeCountryCode('Netherlands'), 'NL');
  assert.equal(normalizeCountryCode('+1'), null);
  assert.equal(normalizeCountryCode(''), null);
  assert.equal(normalizeCountryCode(null), null);
});

test('stored country always wins; shared dial codes are never guessed', () => {
  assert.deepEqual(resolveNumberCountry('+14165550176', 'CA'), { iso: 'CA', mismatch: false });
  assert.deepEqual(resolveNumberCountry('+12025550142', 'US'), { iso: 'US', mismatch: false });
  assert.deepEqual(resolveNumberCountry('+12025550142', null), { iso: null, mismatch: false });
  assert.deepEqual(resolveNumberCountry('+31612345678', null), { iso: 'NL', mismatch: false });
  assert.deepEqual(resolveNumberCountry('+971501234567', null), { iso: 'AE', mismatch: false });
  assert.equal(resolveNumberCountry('+31612345678', 'US').iso, 'US');
  assert.equal(resolveNumberCountry('+31612345678', 'US').mismatch, true);
  assert.equal(resolveNumberCountry(null, 'GB').iso, 'GB');
});

test('phone-number formatting uses the number\'s own country', () => {
  assert.equal(formatPhoneNumber('+12025550142', 'US'), '+1 (202) 555-0142');
  assert.equal(formatPhoneNumber('14165550176', 'CA'), '+1 (416) 555-0176');
  assert.equal(formatPhoneNumber('+31612345678', 'NL'), '+31 61 234 5678');
  assert.equal(formatPhoneNumber('', 'US'), '');
  assert.equal(formatPhoneNumber(null, 'US'), '');
  // Unknown country or mismatching prefix: digits preserved, no invented grouping.
  assert.equal(formatPhoneNumber('+31612345678', 'US'), '+31612345678');
  assert.equal(formatPhoneNumber('+31612345678', null), '+31612345678');
  // The digits never change.
  for (const [, iso] of REQUIRED) {
    const dial = countryDial(iso).slice(1);
    const raw = `+${dial}${'5551234567'.slice(0, 10)}`;
    assert.equal(formatPhoneNumber(raw, iso).replace(/\D/g, ''), raw.replace(/\D/g, ''));
  }
});

test('every demo record is internally consistent (flag, name, dial code and number agree)', () => {
  assert.ok(DEMO_NUMBER_RECORDS.length >= 10);
  const isos = new Set<string>();
  for (const rec of DEMO_NUMBER_RECORDS) {
    const r = resolveDemoRecord(rec);
    const country = getCountry(rec.iso);
    assert.ok(country, rec.iso);
    assert.equal(r.name, country.name);
    assert.equal(r.dial, country.dial);
    assert.ok(rec.number.replace(/\s/g, '').startsWith(country.dial), `${rec.iso}: ${rec.number} must start with ${country.dial}`);
    assert.match(rec.code, /^\d{6}$/);
    isos.add(rec.iso);
  }
  for (const [, iso] of REQUIRED) assert.ok(isos.has(iso), `demo set covers ${iso}`);
});

test('US and Netherlands demo numbers can never be mixed up', () => {
  for (const rec of DEMO_NUMBER_RECORDS) {
    const dial = countryDial(rec.iso);
    for (const other of COUNTRY_LIST) {
      const od = other.dial;
      if (other.iso === rec.iso || od === dial) continue;
      if (od.length > dial.length && rec.number.replace(/\s/g, '').startsWith(od)) assert.fail(`${rec.iso} number matches ${other.iso}`);
    }
  }
});

test('HeroMock does not randomise country or number and respects reduced motion', () => {
  const src = readFileSync(new URL('../components/landing/HeroMock.tsx', import.meta.url), 'utf8');
  assert.ok(!/Math\.random/.test(src), 'no Math.random in the showcase');
  assert.ok(/prefers-reduced-motion/.test(src));
  assert.ok(/resolveDemoRecord/.test(src));
  assert.ok(!/🇺🇸|🇳🇱|🇬🇧|🇨🇦/.test(src), 'no hard-coded emoji flags');
});
