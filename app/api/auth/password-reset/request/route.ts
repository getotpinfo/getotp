import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getPool } from '@/lib/db/pool';
import { hashToken, sendPasswordResetEmail } from '@/lib/auth';
import { consumeAuthAttempt, requestIp } from '@/lib/auth/rate-limit';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const schema = z.object({ email: z.string().trim().email().max(254).transform(v => v.toLowerCase()) });
const generic = { ok: true, message: 'If an eligible account exists, password reset instructions will be sent.' };
export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  try {
    const ip = await consumeAuthAttempt(`password-reset-ip:${requestIp(request)}`, 10, 3600, 3600);
    const account = await consumeAuthAttempt(`password-reset-email:${parsed.data.email}`, 4, 3600, 3600);
    if (!ip.allowed || !account.allowed) return NextResponse.json(generic, { status: 200, headers: { 'Cache-Control': 'no-store' } });
    const result = await getPool().query<{id:string;name:string;email:string}>('SELECT id,name,email FROM users WHERE email=$1 AND status=\'active\' AND email_verified_at IS NOT NULL LIMIT 1', [parsed.data.email]);
    const user = result.rows[0];
    if (user) {
      const token = randomBytes(32).toString('base64url');
      await getPool().query('UPDATE password_reset_tokens SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL', [user.id]);
      await getPool().query("INSERT INTO password_reset_tokens(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '30 minutes')", [user.id, hashToken(token)]);
      await sendPasswordResetEmail(user.email, user.name, token);
    }
    return NextResponse.json(generic, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ error: 'Password reset is temporarily unavailable.' }, { status: 503 }); }
}
