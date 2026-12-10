import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminUser, hasTrustedOrigin } from '@/lib/auth/admin';
import { getPool } from '@/lib/db/pool';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const H = { 'Cache-Control': 'no-store' };
const patchSchema = z.object({
  id: z.string().regex(/^[a-z0-9_-]{2,32}$/),
  name: z.string().trim().min(1).max(40),
  tagline: z.string().trim().max(80),
  priceMinor: z.number().int().min(0).max(100000),
  features: z.array(z.string().trim().min(1).max(60)).max(8),
  featured: z.boolean(),
  active: z.boolean(),
  discountPercent: z.number().int().min(0).max(50).default(0),
});

export async function GET(request: NextRequest) {
  if (!(await getAdminUser(request))) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401, headers: H });
  try {
    const r = await getPool().query('SELECT id,name,tagline,price_minor,features,featured,active,sort_order,discount_percent,updated_at FROM pricing_plans ORDER BY sort_order,id');
    return NextResponse.json({ plans: r.rows.map(p => ({ id: p.id, name: p.name, tagline: p.tagline, priceMinor: p.price_minor, features: p.features, featured: p.featured, active: p.active, discountPercent: p.discount_percent, updatedAt: p.updated_at })) }, { headers: H });
  } catch { return NextResponse.json({ error: 'Pricing is temporarily unavailable.' }, { status: 503, headers: H }); }
}

export async function PATCH(request: NextRequest) {
  const admin = await getAdminUser(request);
  if (!admin) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401, headers: H });
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403, headers: H });
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Check the plan name, price and features.' }, { status: 400, headers: H });
  const d = parsed.data;
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    // Only one plan may be highlighted as "Most Popular".
    if (d.featured) await client.query('UPDATE pricing_plans SET featured=false WHERE id<>$1', [d.id]);
    const r = await client.query('UPDATE pricing_plans SET name=$2,tagline=$3,price_minor=$4,features=$5,featured=$6,active=$7,updated_by=$8,discount_percent=$9,updated_at=now() WHERE id=$1 RETURNING id', [d.id, d.name, d.tagline, d.priceMinor, d.features, d.featured, d.active, admin.id, d.discountPercent]);
    if (!r.rowCount) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'Plan not found.' }, { status: 404, headers: H }); }
    await client.query(`INSERT INTO audit_logs (actor_user_id,action,target_type,target_id,metadata) VALUES ($1,'pricing_plan.updated','pricing_plan',$2,$3::jsonb)`, [admin.id, d.id, JSON.stringify({ priceMinor: d.priceMinor, active: d.active, featured: d.featured })]);
    await client.query('COMMIT');
    return NextResponse.json({ ok: true }, { headers: H });
  } catch { await client.query('ROLLBACK').catch(() => undefined); return NextResponse.json({ error: 'The plan could not be saved.' }, { status: 503, headers: H }); }
  finally { client.release(); }
}
