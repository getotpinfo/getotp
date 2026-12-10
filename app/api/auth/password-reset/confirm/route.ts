import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getPool } from '@/lib/db/pool';
import { hashPassword, hashToken } from '@/lib/auth';
import { consumeAuthAttempt, requestIp } from '@/lib/auth/rate-limit';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const schema = z.object({ token: z.string().min(32).max(256), password: z.string().min(12).max(128) });
export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Use a valid reset token and a password of at least 12 characters.' }, { status: 400 });
  try {
    const limit = await consumeAuthAttempt(`password-reset-confirm:${requestIp(request)}`, 10, 900, 900);
    if (!limit.allowed) return NextResponse.json({ error: 'Too many reset attempts. Please wait and try again.' }, { status: 429, headers: { 'Retry-After': '900' } });
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      const found = await client.query<{id:string;user_id:string}>('SELECT id,user_id FROM password_reset_tokens WHERE token_hash=$1 AND expires_at>now() AND consumed_at IS NULL FOR UPDATE', [hashToken(parsed.data.token)]);
      if (!found.rows[0]) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'This reset link is invalid or has expired.' }, { status: 400 }); }
      const passwordHash = await hashPassword(parsed.data.password);
      await client.query('UPDATE users SET password_hash=$2,updated_at=now() WHERE id=$1', [found.rows[0].user_id, passwordHash]);
      await client.query('UPDATE password_reset_tokens SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL', [found.rows[0].user_id]);
      await client.query('UPDATE auth_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [found.rows[0].user_id]);
      await client.query('INSERT INTO audit_logs(actor_user_id,action,target_type,target_id,metadata) VALUES($1,\'auth.password_reset\',\'user\',$1,$2::jsonb)', [found.rows[0].user_id, JSON.stringify({ sessionsRevoked: true })]);
      await client.query('COMMIT');
      return NextResponse.json({ ok: true, message: 'Password reset. Please sign in with your new password.' }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; }
    finally { client.release(); }
  } catch { return NextResponse.json({ error: 'Password reset is temporarily unavailable.' }, { status: 503 }); }
}
