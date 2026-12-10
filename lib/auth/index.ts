import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { getPool } from '@/lib/db/pool';

const scrypt = promisify(scryptCallback);
const SESSION_COOKIE = 'getotp_session';
const SESSION_TTL_DAYS = 14;

export type AuthUser = { id: string; email: string; name: string; role: string; status: string };
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const key = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt$${salt}$${key.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [scheme, salt, expectedHex] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const actual = (await scrypt(password, salt, expected.length)) as Buffer;
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function createSession(userId: string, device?: { userAgent?: string | null; ip?: string | null }) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  await getPool().query('INSERT INTO auth_sessions (user_id, token_hash, expires_at, user_agent, ip_label) VALUES ($1,$2,$3,$4,$5)', [userId, hashToken(token), expiresAt, device?.userAgent?.slice(0, 300) ?? null, device?.ip?.slice(0, 64) ?? null]);
  return { token, expiresAt };
}

export async function getUserForSessionToken(token?: string | null): Promise<AuthUser | null> {
  if (!token || token.length > 256) return null;
  const result = await getPool().query<AuthUser>(
    `SELECT u.id, u.email, u.name, u.role, u.status
       FROM auth_sessions s JOIN users u ON u.id=s.user_id
      WHERE s.token_hash=$1 AND s.expires_at > now() AND s.revoked_at IS NULL
        AND u.status='active' AND u.email_verified_at IS NOT NULL
      LIMIT 1`, [hashToken(token)]);
  return result.rows[0] ?? null;
}

export function setSessionCookie(response: import('next/server').NextResponse, token: string, expiresAt: Date) {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax',
    path: '/', expires: expiresAt, priority: 'high',
  });
}

export function clearSessionCookie(response: import('next/server').NextResponse) {
  response.cookies.set(SESSION_COOKIE, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', expires: new Date(0) });
}

export async function sendVerificationEmail(email: string, name: string, token: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.AUTH_FROM_EMAIL;
  if (!apiKey || !from) throw new Error('Email verification is not configured.');
  const base = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
  const verifyUrl = `${base}/api/auth/verify?token=${encodeURIComponent(token)}`;
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [email], subject: 'Verify your getotp account', html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#101a31"><h1>Welcome to getotp</h1><p>Hello ${escapeHtml(name)},</p><p>Confirm your email address to activate your getotp account.</p><p><a href="${verifyUrl}" style="display:inline-block;background:#f53646;color:white;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Verify email address</a></p><p>If you did not create this account, you can ignore this message.</p><p style="color:#64748b;font-size:12px">This link expires in 30 minutes.</p></div>` }),
  });
  if (!response.ok) throw new Error('Could not send verification email.');
}

function escapeHtml(value: string) { return value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)); }
export { SESSION_COOKIE };


export async function sendPasswordResetEmail(email: string, name: string, token: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.AUTH_FROM_EMAIL;
  if (!apiKey || !from) throw new Error('Password reset email is not configured.');
  const base = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
  const resetUrl = `${base}/reset-password?token=${encodeURIComponent(token)}`;
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [email], subject: 'Reset your getotp password', html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#101a31"><h1>Reset your password</h1><p>Hello ${escapeHtml(name)},</p><p>Use the link below to choose a new password.</p><p><a href="${resetUrl}" style="display:inline-block;background:#f53646;color:white;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Reset password</a></p><p>If you did not request this, you can ignore this message.</p><p style="color:#64748b;font-size:12px">This link expires in 30 minutes and can only be used once.</p></div>` }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Could not send password reset email.');
}
