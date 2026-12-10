import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserWithPermission, hasTrustedOrigin } from '@/lib/auth/admin';
import { getPool } from '@/lib/db/pool';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const H = { 'Cache-Control': 'no-store' };
const schema = z.object({ id: z.string().uuid(), dailyOrderLimit: z.number().int().min(0).max(10000).nullable(), reason: z.string().trim().min(5).max(300) });

/** Set (or clear, with null) a per-user 24h order limit. Audited. */
export async function PATCH(request: NextRequest) {
  const admin = await getUserWithPermission(request, 'risk:manage');
  if (!admin) return NextResponse.json({ error: 'Administrator access required.' }, { status: 403, headers: H });
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403, headers: H });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Provide a user, a limit (or null) and a reason of at least 5 characters.' }, { status: 400, headers: H });
  try {
    const r = await getPool().query("UPDATE users SET daily_order_limit=$2,updated_at=now() WHERE id=$1 AND role='customer' RETURNING id", [parsed.data.id, parsed.data.dailyOrderLimit]);
    if (!r.rowCount) return NextResponse.json({ error: 'Customer not found.' }, { status: 404, headers: H });
    await getPool().query(`INSERT INTO audit_logs (actor_user_id,action,target_type,target_id,reason,metadata) VALUES ($1,'user.order_limit','user',$2,$3,$4)`, [admin.id, parsed.data.id, parsed.data.reason, JSON.stringify({ dailyOrderLimit: parsed.data.dailyOrderLimit })]);
    return NextResponse.json({ ok: true }, { headers: H });
  } catch { return NextResponse.json({ error: 'The limit could not be saved.' }, { status: 503, headers: H }); }
}
