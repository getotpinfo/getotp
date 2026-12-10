import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getPool } from '@/lib/db/pool';
import { createSession, setSessionCookie, verifyPassword } from '@/lib/auth';
import { consumeAuthAttempt, requestIp } from '@/lib/auth/rate-limit';
import { deviceFromRequest } from '@/lib/auth/device';
import { signPendingLogin } from '@/lib/auth/pending-login';
import { pendingLoginSecret } from '@/lib/auth/mfa';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const schema = z.object({ email: z.string().trim().email().max(254).transform(v=>v.toLowerCase()), password: z.string().min(1).max(128) });
export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(()=>null));
  if (!parsed.success) return NextResponse.json({error:'Enter your email and password.'},{status:400});
  try {
    const ipLimit = await consumeAuthAttempt(`login-ip:${requestIp(request)}`, 30, 900, 900);
    const accountLimit = await consumeAuthAttempt(`login-email:${parsed.data.email}`, 12, 900, 900);
    if (!ipLimit.allowed || !accountLimit.allowed) return NextResponse.json({ error: 'Too many sign-in attempts. Please wait before trying again.' }, { status: 429, headers: { 'Retry-After': '900' } });
    const result = await getPool().query<{id:string;password_hash:string|null;status:string;email_verified_at:Date|null;totp_enabled_at:Date|null}>(`SELECT id,password_hash,status,email_verified_at,totp_enabled_at FROM users WHERE email=$1 LIMIT 1`,[parsed.data.email]);
    const user=result.rows[0];
    if (!user?.password_hash || !(await verifyPassword(parsed.data.password,user.password_hash))) return NextResponse.json({error:'Email or password is incorrect.'},{status:401});
    if (user.status!=='active' || !user.email_verified_at) return NextResponse.json({error:'Verify your email address before signing in.'},{status:403});
    // Two-factor: the password alone never creates a session for an account with 2FA enabled.
    if (user.totp_enabled_at) return NextResponse.json({ mfaRequired: true, pendingToken: signPendingLogin(user.id, pendingLoginSecret()) });
    const session=await createSession(user.id, deviceFromRequest(request)); const response=NextResponse.json({ok:true}); setSessionCookie(response,session.token,session.expiresAt); return response;
  } catch { return NextResponse.json({error:'Sign-in is temporarily unavailable.'},{status:503}); }
}
