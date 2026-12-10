import { createHmac, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

/** Signature header value: `t=<unix seconds>,v1=<hex hmac of "t.body">`. */
export function signWebhook(secret: string, body: string, timestampSeconds = Math.floor(Date.now() / 1000)): string {
  const mac = createHmac('sha256', secret).update(`${timestampSeconds}.${body}`).digest('hex');
  return `t=${timestampSeconds},v1=${mac}`;
}

export function verifyWebhookSignature(secret: string, body: string, header: string, nowSeconds = Math.floor(Date.now() / 1000), toleranceSeconds = 300): boolean {
  const parts = Object.fromEntries(header.split(',').map(p => p.split('=') as [string, string]));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || !parts.v1 || Math.abs(nowSeconds - t) > toleranceSeconds) return false;
  const expected = Buffer.from(signWebhook(secret, body, t).split('v1=')[1], 'hex');
  const actual = Buffer.from(parts.v1, 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function isPrivateIPv4(host: string) {
  const [a, b] = host.split('.').map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/** SSRF guard for user-supplied webhook URLs: https only, no credentials, no private/loopback/link-local hosts. */
export function assertSafeWebhookUrl(raw: string): URL {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error('Enter a valid URL.'); }
  if (url.protocol !== 'https:') throw new Error('Webhook URLs must use https.');
  if (url.username || url.password) throw new Error('Webhook URLs cannot contain credentials.');
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || !host.includes('.') && !isIP(host)) throw new Error('Webhook host is not allowed.');
  const family = isIP(host);
  if (family === 4 && isPrivateIPv4(host)) throw new Error('Webhook host is not allowed.');
  if (family === 6) {
    const h = host;
    if (h === '::1' || h === '::' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80') || h.startsWith('::ffff:')) throw new Error('Webhook host is not allowed.');
  }
  if (url.port && !['443', '8443'].includes(url.port)) throw new Error('Webhook port is not allowed.');
  return url;
}
