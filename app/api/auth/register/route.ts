import { NextRequest, NextResponse } from 'next/server';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import { getPool } from '@/lib/db/pool';
import { hashPassword, hashToken, sendVerificationEmail } from '@/lib/auth';
import { consumeAuthAttempt, requestIp } from '@/lib/auth/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const schema = z.object({ name: z.string().trim().min(2).max(80), email: z.string().trim().email().max(254).transform(v => v.toLowerCase()), password: z.string().min(12).max(128), ref: z.string().trim().regex(/^[a-z0-9]{4,16}$/).optional().catch(undefined) });

export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Enter a name, valid email, and password with at least 12 characters.' }, { status: 400 });
  // The customer only ever sees a generic message; the real reason goes to the server logs (Vercel → Logs).
  try { const limit = await consumeAuthAttempt(`register:${requestIp(request)}`, 5, 3600, 3600); if (!limit.allowed) return NextResponse.json({ error: 'Too many registration attempts. Please try again later.' }, { status: 429, headers: { 'Retry-After': '3600' } }); } catch (error) { console.error('[register] database/rate-limit check failed (are migrations applied? is DATABASE_URL set?):', error instanceof Error ? error.message : error); return NextResponse.json({ error: 'Account registration is temporarily unavailable.' }, { status: 503 }); }
  if (!process.env.RESEND_API_KEY || !process.env.AUTH_FROM_EMAIL) { console.error('[register] RESEND_API_KEY or AUTH_FROM_EMAIL is missing in this deployment (add it for Production and redeploy).'); return NextResponse.json({ error: 'Account registration is temporarily unavailable.' }, { status: 503 }); }
  let client: PoolClient | undefined;
  try {
    client = await getPool().connect();
    await client.query('BEGIN');
    const passwordHash = await hashPassword(parsed.data.password);
    const inserted = await client.query<{id:string}>(`INSERT INTO users (name,email,password_hash,status,referred_by) VALUES ($1,$2,$3,'pending_verification',(SELECT id FROM users WHERE referral_code=$4::text)) RETURNING id`, [parsed.data.name, parsed.data.email, passwordHash, parsed.data.ref ?? null]);
    const token = randomBytes(32).toString('base64url');
    await client.query('INSERT INTO email_verification_tokens (user_id, token_hash, expires_at) VALUES ($1,$2,now()+interval \'30 minutes\')', [inserted.rows[0].id, hashToken(token)]);
    await sendVerificationEmail(parsed.data.email, parsed.data.name, token);
    await client.query('COMMIT');
    return NextResponse.json({ ok: true, message: 'Check your email for a verification link before signing in.' }, { status: 201 });
  } catch (error) {
    await client?.query('ROLLBACK').catch(() => undefined);
    const code = (error as {code?:string})?.code;
    if (code !== '23505') console.error('[register] could not create account or send verification email:', error instanceof Error ? error.message : error);
    if (code === '23505') return NextResponse.json({ error: 'An account with that email already exists.' }, { status: 409 });
    return NextResponse.json({ error: 'We could not create the account. Check your details and try again.' }, { status: 503 });
  } finally { client?.release(); }
}
