import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { badOrigin, getSignedInUser, hasTrustedOrigin, NO_STORE, unauthorized, unavailable } from '@/lib/auth/user';
import { getPool } from '@/lib/db/pool';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const schema = z.object({ kind: z.enum(['country', 'service']), value: z.string().trim().min(1).max(100) });
const MAX = 60;

export async function GET(request: NextRequest) {
  const user = await getSignedInUser(request); if (!user) return unauthorized();
  try {
    const r = await getPool().query<{ kind: string; value: string }>('SELECT kind,value FROM user_favorites WHERE user_id=$1 ORDER BY created_at DESC', [user.id]);
    return NextResponse.json({ countries: r.rows.filter(x => x.kind === 'country').map(x => x.value), services: r.rows.filter(x => x.kind === 'service').map(x => x.value) }, { headers: NO_STORE });
  } catch { return unavailable('Favourites are'); }
}
export async function POST(request: NextRequest) {
  const user = await getSignedInUser(request); if (!user) return unauthorized();
  if (!hasTrustedOrigin(request)) return badOrigin();
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid favourite.' }, { status: 400, headers: NO_STORE });
  try {
    const count = await getPool().query<{ n: string }>('SELECT count(*) n FROM user_favorites WHERE user_id=$1', [user.id]);
    if (Number(count.rows[0].n) >= MAX) return NextResponse.json({ error: `You can save up to ${MAX} favourites.` }, { status: 409, headers: NO_STORE });
    const value = parsed.data.kind === 'country' ? parsed.data.value.toUpperCase() : parsed.data.value;
    await getPool().query('INSERT INTO user_favorites (user_id,kind,value) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [user.id, parsed.data.kind, value]);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch { return unavailable('Favourites are'); }
}
export async function DELETE(request: NextRequest) {
  const user = await getSignedInUser(request); if (!user) return unauthorized();
  if (!hasTrustedOrigin(request)) return badOrigin();
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid favourite.' }, { status: 400, headers: NO_STORE });
  try {
    const value = parsed.data.kind === 'country' ? parsed.data.value.toUpperCase() : parsed.data.value;
    await getPool().query('DELETE FROM user_favorites WHERE user_id=$1 AND kind=$2 AND value=$3', [user.id, parsed.data.kind, value]);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch { return unavailable('Favourites are'); }
}
