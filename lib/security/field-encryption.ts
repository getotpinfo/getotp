import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

function decodeKey(raw: string | undefined, label: string): Buffer {
  if (!raw) throw new Error(`${label} is not configured.`);
  const key = /^[a-f0-9]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  if (key.length !== 32) throw new Error(`${label} must encode exactly 32 bytes.`);
  return key;
}
function activeKey() { return decodeKey(process.env.ENCRYPTION_KEY, 'ENCRYPTION_KEY'); }
function keyForVersion(version: string) {
  if (version === 'v3') return activeKey();
  if (version === 'v2' || version === 'v1') return decodeKey(process.env.ENCRYPTION_KEY_PREVIOUS || process.env.ENCRYPTION_KEY, process.env.ENCRYPTION_KEY_PREVIOUS ? 'ENCRYPTION_KEY_PREVIOUS' : 'ENCRYPTION_KEY');
  throw new Error('Encrypted field format is unsupported.');
}
export function encryptField(plainText: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', activeKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  return `v3:${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${ciphertext.toString('base64url')}`;
}
export function decryptField(value: string): string {
  const [version, ivText, tagText, ciphertextText] = value.split(':');
  if (!ivText || !tagText || !ciphertextText) throw new Error('Encrypted field format is invalid.');
  const decipher = createDecipheriv('aes-256-gcm', keyForVersion(version), Buffer.from(ivText, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagText, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertextText, 'base64url')), decipher.final()]).toString('utf8');
}
