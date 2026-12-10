import test from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, randomBytes } from 'node:crypto';

function encodeLegacyV2(plaintext: string, key: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return `v2:${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${body.toString('base64url')}`;
}

test('field encryption supports safe old-key to new-key rotation', async () => {
  const oldKey = randomBytes(32).toString('hex');
  const newKey = randomBytes(32).toString('hex');
  process.env.ENCRYPTION_KEY = oldKey;
  delete process.env.ENCRYPTION_KEY_PREVIOUS;
  const { encryptField, decryptField } = await import('../lib/security/field-encryption.ts');
  const legacy = encodeLegacyV2('sensitive SMS code 482910', Buffer.from(oldKey, 'hex'));
  process.env.ENCRYPTION_KEY_PREVIOUS = oldKey;
  process.env.ENCRYPTION_KEY = newKey;
  assert.equal(decryptField(legacy), 'sensitive SMS code 482910');
  const rotated = encryptField('sensitive SMS code 482910');
  assert.match(rotated, /^v3:/);
  assert.equal(decryptField(rotated), 'sensitive SMS code 482910');
  const tampered = rotated.split(':');
  tampered[2] = Buffer.alloc(16).toString('base64url');
  assert.throws(() => decryptField(tampered.join(':')));
  delete process.env.ENCRYPTION_KEY_PREVIOUS;
  process.env.ENCRYPTION_KEY = newKey;
  assert.equal(decryptField(rotated), 'sensitive SMS code 482910');
});
