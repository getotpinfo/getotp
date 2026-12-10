import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createSession, setSessionCookie } from '@/lib/auth';
import { consumeAuthAttempt, requestIp } from '@/lib/auth/rate-limit';
import { deviceFromRequest } from '@/lib/auth/device';
import { verifyPendingLogin } from '@/lib/auth/pending-login';
import { pendingLoginSecret, verifySecondFactor } from '@/lib/auth/mfa';
import { getPool } from '@/lib/db/pool';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const schema = z.object({ pendingToken: z.string().min(10).max(500), code: z.string().trim().min(6).max(20) });

/** Second step of sign-in for accounts with two-factor authentication enabled. */
export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Enter your 6-digit code.' }, { status: 400 });
  try {
    const userId = verifyPendingLogin(parsed.data.pendingToken, pendingLoginSecret());
    if (!userId) return NextResponse.json({ error: 'Your sign-in expired. Please start again.', expired: true }, { status: 401 });
    const limit = await consumeAuthAttempt(`mfa:${userId}`, 8, 900, 900);
    const ipLimit = await consumeAuthAttempt(`mfa-ip:${requestIp(request)}`, 30, 900, 900);
    if (!limit.allowed || !ipLimit.allowed) return NextResponse.json({ error: 'Too many attempts. Please wait 15 minutes.' }, { status: 429, headers: { 'Retry-After': '900' } });
    const active = await getPool().query("SELECT 1 FROM users WHERE id=$1 AND status='active' AND email_verified_at IS NOT NULL", [userId]);
    if (!active.rowCount || !(await verifySecondFactor(userId, parsed.data.code))) return NextResponse.json({ error: 'That code is not correct.' }, { status: 401 });
    const session = await createSession(userId, deviceFromRequest(request));
    const response = NextResponse.json({ ok: true }); setSessionCookie(response, session.token, session.expiresAt); return response;
  } catch { return NextResponse.json({ error: 'Sign-in is temporarily unavailable.' }, { status: 503 }); }
}
