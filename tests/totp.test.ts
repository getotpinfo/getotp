import test from 'node:test';
import assert from 'node:assert/strict';
import { base32Decode, base32Encode, generateBackupCodes, generateTotpSecret, otpauthUrl, totpAt, verifyTotp } from '../lib/totp.ts';

// RFC 6238 Appendix B test vectors (SHA-1, secret "12345678901234567890"), truncated to 6 digits.
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'));
test('TOTP matches RFC 6238 vectors', () => {
  assert.equal(totpAt(RFC_SECRET, 59_000), '287082');
  assert.equal(totpAt(RFC_SECRET, 1_111_111_109_000), '081804');
  assert.equal(totpAt(RFC_SECRET, 1_234_567_890_000), '005924');
  assert.equal(totpAt(RFC_SECRET, 2_000_000_000_000), '279037');
});
test('base32 round-trips', () => {
  const s = generateTotpSecret();
  assert.equal(base32Encode(base32Decode(s)), s);
  assert.equal(base32Decode(s).length, 20);
});
test('verifyTotp allows one step of drift but not more, and rejects malformed codes', () => {
  const now = 1_700_000_000_000;
  const code = totpAt(RFC_SECRET, now);
  assert.equal(verifyTotp(RFC_SECRET, code, now), true);
  assert.equal(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, now - 30_000), now), true);
  assert.equal(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, now + 90_000), now), false);
  assert.equal(verifyTotp(RFC_SECRET, '12345', now), false);
  assert.equal(verifyTotp(RFC_SECRET, 'abcdef', now), false);
  assert.equal(verifyTotp(RFC_SECRET, `${code.slice(0, 3)} ${code.slice(3)}`, now), true);
});
test('otpauth url and backup codes', () => {
  assert.match(otpauthUrl('ABC', 'a@b.co'), /^otpauth:\/\/totp\/getotp:a%40b\.co\?secret=ABC&issuer=getotp/);
  const codes = generateBackupCodes();
  assert.equal(codes.length, 8);
  assert.equal(new Set(codes).size, 8);
  assert.match(codes[0], /^[0-9a-f]{5}-[0-9a-f]{5}$/);
});
