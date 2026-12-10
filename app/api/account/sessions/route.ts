import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { hashToken, SESSION_COOKIE } from '@/lib/auth';
import { badOrigin, getSignedInUser, hasTrustedOrigin, NO_STORE, unauthorized, unavailable } from '@/lib/auth/user';
import { describeDevice } from '@/lib/auth/device-label';
import { getPool } from '@/lib/db/pool';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const deleteSchema = z.union([z.object({ id: z.string().uuid() }), z.object({ all: z.literal(true) })]);

export async function GET(request: NextRequest) {
  const user = await getSignedInUser(request); if (!user) return unauthorized();
  const current = request.cookies.get(SESSION_COOKIE)?.value;
  try {
    const r = await getPool().query<{ id: string; token_hash: string; user_agent: string | null; ip_label: string | null; created_at: Date; last_seen_at: Date | null; expires_at: Date }>(
      'SELECT id,token_hash,user_agent,ip_label,created_at,last_seen_at,expires_at FROM auth_sessions WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>now() ORDER BY created_at DESC LIMIT 50', [user.id]);
    const currentHash = current ? hashToken(current) : '';
    return NextResponse.json({ sessions: r.rows.map(s => ({ id: s.id, device: describeDevice(s.user_agent), ip: s.ip_label, createdAt: s.created_at, lastSeenAt: s.last_seen_at, current: s.token_hash.trim() === currentHash })) }, { headers: NO_STORE });
  } catch { return unavailable('Sessions are'); }
}

/** Revoke one session, or `{ all: true }` to sign out every other device (the current session is kept). */
export async function DELETE(request: NextRequest) {
  const user = await getSignedInUser(request); if (!user) return unauthorized();
  if (!hasTrustedOrigin(request)) return badOrigin();
  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request.' }, { status: 400, headers: NO_STORE });
  const current = request.cookies.get(SESSION_COOKIE)?.value;
  try {
    const keep = current ? hashToken(current) : '';
    const r = 'all' in parsed.data
      ? await getPool().query('UPDATE auth_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL AND token_hash<>$2', [user.id, keep])
      : await getPool().query('UPDATE auth_sessions SET revoked_at=now() WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL AND token_hash<>$3', [parsed.data.id, user.id, keep]);
    return NextResponse.json({ revoked: r.rowCount }, { headers: NO_STORE });
  } catch { return unavailable('Sessions are'); }
}
