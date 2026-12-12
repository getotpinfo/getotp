import { timingSafeEqual } from 'node:crypto';

/** Constant-time comparison for cron bearer credentials after a length check. */
export function isValidCronAuthorization(header: string | null, secret: string | undefined): boolean {
  if (!secret || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(header);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
