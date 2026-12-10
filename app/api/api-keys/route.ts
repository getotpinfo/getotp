import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { getPool } from '@/lib/db/pool';
import { hashToken } from '@/lib/auth';
import { API_SCOPES } from '@/lib/api/auth';
import { badOrigin, getSignedInUser, hasTrustedOrigin, NO_STORE, unauthorized, unavailable } from '@/lib/auth/user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const MAX_ACTIVE_KEYS = 5;
const createSchema = z.object({ label: z.string().trim().min(1).max(60), scopes: z.array(z.enum(API_SCOPES)).min(1).max(API_SCOPES.length).optional() });
const deleteSchema = z.object({ id: z.string().uuid() });

export async function GET(request: NextRequest) {
  const user = await getSignedInUser(request);
  if (!user) return unauthorized();
  try {
    const r = await getPool().query('SELECT id,label,scopes,last_used_at,created_at FROM api_keys WHERE user_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC', [user.id]);
    return NextResponse.json({ keys: r.rows, limit: MAX_ACTIVE_KEYS, scopes: API_SCOPES }, { headers: NO_STORE });
  } catch { return unavailable('API keys are'); }
}

export async function POST(request: NextRequest) {
  const user = await getSignedInUser(request);
  if (!user) return unauthorized();
  if (!hasTrustedOrigin(request)) return badOrigin();
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Give the key a name of up to 60 characters.' }, { status: 400, headers: NO_STORE });
  try {
    const pool = getPool();
    const count = await pool.query<{ n: string }>('SELECT count(*) n FROM api_keys WHERE user_id=$1 AND revoked_at IS NULL', [user.id]);
    if (Number(count.rows[0].n) >= MAX_ACTIVE_KEYS) return NextResponse.json({ error: `You can have up to ${MAX_ACTIVE_KEYS} active keys. Revoke one first.` }, { status: 409, headers: NO_STORE });
    const secret = `gotp_live_${randomBytes(32).toString('base64url')}`;
    const r = await pool.query('INSERT INTO api_keys (user_id,label,key_hash,scopes) VALUES ($1,$2,$3,$4) RETURNING id,label,scopes,created_at', [user.id, parsed.data.label, hashToken(secret), [...new Set(parsed.data.scopes ?? ['catalog:read', 'balance:read', 'orders:read'])]]);
    await pool.query(`INSERT INTO audit_logs (actor_user_id,action,target_type,target_id) VALUES ($1,'api_key.created','api_key',$2)`, [user.id, r.rows[0].id]);
    // The secret is returned exactly once and only its SHA-256 hash is stored.
    return NextResponse.json({ key: r.rows[0], secret }, { status: 201, headers: NO_STORE });
  } catch { return unavailable('API keys are'); }
}

export async function DELETE(request: NextRequest) {
  const user = await getSignedInUser(request);
  if (!user) return unauthorized();
  if (!hasTrustedOrigin(request)) return badOrigin();
  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid key.' }, { status: 400, headers: NO_STORE });
  try {
    const pool = getPool();
    const r = await pool.query('UPDATE api_keys SET revoked_at=now() WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL RETURNING id', [parsed.data.id, user.id]);
    if (!r.rowCount) return NextResponse.json({ error: 'Key not found.' }, { status: 404, headers: NO_STORE });
    await pool.query(`INSERT INTO audit_logs (actor_user_id,action,target_type,target_id) VALUES ($1,'api_key.revoked','api_key',$2)`, [user.id, parsed.data.id]);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch { return unavailable('API keys are'); }
}
