import { createHmac, timingSafeEqual } from 'node:crypto';

export function verifyHmacHex(raw: string, signature: string, secret: string, algorithm: 'sha256' | 'sha512' = 'sha256'): boolean {
  if (!signature || !secret || raw.length > 1_000_000 || !/^[a-f0-9]+$/i.test(signature)) return false;
  const expected = createHmac(algorithm, secret).update(raw).digest();
  let actual: Buffer;
  try { actual = Buffer.from(signature, 'hex'); } catch { return false; }
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function canonicalizeNowPaymentsPayload(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalizeNowPaymentsPayload).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalizeNowPaymentsPayload(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function verifyNowPaymentsSignature(payload: unknown, signature: string, secret: string): boolean {
  return verifyHmacHex(canonicalizeNowPaymentsPayload(payload), signature, secret, 'sha512');
}
