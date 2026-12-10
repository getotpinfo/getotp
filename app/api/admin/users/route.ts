import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminUser, hasTrustedOrigin } from '@/lib/auth/admin';
import { getPool } from '@/lib/db/pool';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const H = { 'Cache-Control': 'no-store' };
const schema = z.object({ id: z.string().uuid(), status: z.enum(['active', 'suspended']), reason: z.string().trim().min(5).max(300) });
const planSchema = z.object({ id: z.string().uuid(), planId: z.string().regex(/^[a-z0-9_-]{2,32}$/) });

export async function PATCH(request: NextRequest) {
  const admin = await getAdminUser(request);
  if (!admin) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401, headers: H });
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403, headers: H });
  const body = await request.json().catch(() => null);
  if (body && typeof body === 'object' && 'planId' in body) {
    const plan = planSchema.safeParse(body);
    if (!plan.success) return NextResponse.json({ error: 'Choose a valid plan.' }, { status: 400, headers: H });
    try {
      const r = await getPool().query("UPDATE users SET plan_id=$2,updated_at=now() WHERE id=$1 AND role='customer' AND EXISTS (SELECT 1 FROM pricing_plans WHERE id=$2 AND active) RETURNING id", [plan.data.id, plan.data.planId]);
      if (!r.rowCount) return NextResponse.json({ error: 'Customer or plan not found.' }, { status: 404, headers: H });
      await getPool().query(`INSERT INTO audit_logs (actor_user_id,action,target_type,target_id,reason) VALUES ($1,'user.plan','user',$2,$3)`, [admin.id, plan.data.id, `plan=${plan.data.planId}`]);
      return NextResponse.json({ ok: true }, { headers: H });
    } catch { return NextResponse.json({ error: 'The plan could not be changed.' }, { status: 503, headers: H }); }
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Provide a user, a status and a reason of at least 5 characters.' }, { status: 400, headers: H });
  if (parsed.data.id === admin.id) return NextResponse.json({ error: 'You cannot change your own account status.' }, { status: 409, headers: H });
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    // Reactivating only applies to accounts that already verified their email.
    const r = await client.query(
      `UPDATE users SET status=$2::account_status, updated_at=now() WHERE id=$1 AND role='customer' AND ($2::text='suspended' OR email_verified_at IS NOT NULL) RETURNING id`, [parsed.data.id, parsed.data.status]);
    if (!r.rowCount) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'Only verified customer accounts can be changed here.' }, { status: 404, headers: H }); }
    if (parsed.data.status === 'suspended') await client.query('UPDATE auth_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [parsed.data.id]);
    await client.query(`INSERT INTO audit_logs (actor_user_id,action,target_type,target_id,reason) VALUES ($1,$2,'user',$3,$4)`, [admin.id, `user.${parsed.data.status}`, parsed.data.id, parsed.data.reason]);
    await client.query('COMMIT');
    return NextResponse.json({ ok: true }, { headers: H });
  } catch { await client.query('ROLLBACK').catch(() => undefined); return NextResponse.json({ error: 'The account could not be updated.' }, { status: 503, headers: H }); }
  finally { client.release(); }
}
