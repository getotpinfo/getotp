import { createHmac, timingSafeEqual } from 'node:crypto';

/** Short-lived HMAC-signed token proving the password step succeeded; exchanged with a TOTP code for a session. */
export function signPendingLogin(userId: string, secret: string, ttlSeconds = 300, nowMs = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ u: userId, e: Math.floor(nowMs / 1000) + ttlSeconds })).toString('base64url');
  const mac = createHmac('sha256', secret).update(`pending-login.${payload}`).digest('base64url');
  return `${payload}.${mac}`;
}

export function verifyPendingLogin(token: string, secret: string, nowMs = Date.now()): string | null {
  const [payload, mac] = token.split('.');
  if (!payload || !mac) return null;
  const expected = createHmac('sha256', secret).update(`pending-login.${payload}`).digest('base64url');
  const a = Buffer.from(mac), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const { u, e } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof u === 'string' && typeof e === 'number' && e >= Math.floor(nowMs / 1000) ? u : null;
  } catch { return null; }
}
