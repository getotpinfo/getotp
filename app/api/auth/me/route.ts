import { NextRequest, NextResponse } from 'next/server';
import { getUserForSessionToken, SESSION_COOKIE } from '@/lib/auth';
import { getPool } from '@/lib/db/pool';
import { adminPermissions } from '@/lib/auth/permissions';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

export async function GET(request: NextRequest) {
  try {
    const user = await getUserForSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
    if (!user) return NextResponse.json({ user: null }, { headers });
    const extra = await getPool().query<{ plan_id: string | null; plan_name: string | null; discount: number | null; totp: boolean }>(
      `SELECT u.plan_id,p.name AS plan_name,p.discount_percent AS discount,(u.totp_enabled_at IS NOT NULL) AS totp
         FROM users u LEFT JOIN pricing_plans p ON p.id=u.plan_id WHERE u.id=$1`, [user.id]).then(r => r.rows[0]).catch(() => undefined);
    return NextResponse.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role, planId: extra?.plan_id ?? null, planName: extra?.plan_name ?? null, discountPercent: Number(extra?.discount ?? 0), twoFactorEnabled: Boolean(extra?.totp), permissions: adminPermissions(user.role) } }, { headers });
  } catch { return NextResponse.json({ user: null }, { headers }); }
}
