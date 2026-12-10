import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { getPool } from '@/lib/db/pool';
import { getSignedInUser, NO_STORE, unauthorized, unavailable } from '@/lib/auth/user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const newCode = () => randomBytes(6).toString('base64url').replace(/[-_]/g, 'x').slice(0, 8).toLowerCase();
const mask = (name: string) => { const [first = '', ...rest] = name.trim().split(/\s+/); return rest.length ? `${first} ${rest[rest.length - 1][0]}.` : first; };

export async function GET(request: NextRequest) {
  const user = await getSignedInUser(request);
  if (!user) return unauthorized();
  try {
    const pool = getPool();
    let code: string | null = (await pool.query<{ referral_code: string | null }>('SELECT referral_code FROM users WHERE id=$1', [user.id])).rows[0]?.referral_code ?? null;
    for (let attempt = 0; !code && attempt < 5; attempt++) {
      const candidate = newCode();
      const r = await pool.query<{ referral_code: string }>('UPDATE users SET referral_code=$2 WHERE id=$1 AND referral_code IS NULL AND NOT EXISTS (SELECT 1 FROM users WHERE referral_code=$2) RETURNING referral_code', [user.id, candidate]);
      code = r.rows[0]?.referral_code ?? (await pool.query<{ referral_code: string | null }>('SELECT referral_code FROM users WHERE id=$1', [user.id])).rows[0]?.referral_code ?? null;
    }
    const referred = await pool.query<{ name: string; status: string; created_at: Date }>('SELECT name,status,created_at FROM users WHERE referred_by=$1 ORDER BY created_at DESC LIMIT 100', [user.id]);
    const base = (process.env.APP_URL || request.nextUrl.origin).replace(/\/$/, '');
    return NextResponse.json({
      code, link: code ? `${base}/signup?ref=${code}` : null,
      total: referred.rowCount ?? 0, verified: referred.rows.filter(r => r.status === 'active').length,
      referred: referred.rows.map(r => ({ name: mask(r.name), status: r.status === 'active' ? 'Verified' : 'Pending', joinedAt: r.created_at.toISOString() })),
    }, { headers: NO_STORE });
  } catch { return unavailable('Referrals are'); }
}
