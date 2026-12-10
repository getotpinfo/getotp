import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserWithPermission, hasTrustedOrigin } from '@/lib/auth/admin';
import { getPool } from '@/lib/db/pool';
import { COUNTRIES } from '@/lib/ui/format';
import { FAQS } from '@/lib/ui/faqs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const H = { 'Cache-Control': 'no-store' };
const bodySchema = z.object({
  faqs: z.array(z.object({ question: z.string().trim().min(3).max(160), answer: z.string().trim().min(3).max(1200), active: z.boolean() })).max(20),
  countries: z.array(z.object({ code: z.string().regex(/^[A-Z]{2}$/), active: z.boolean() })).max(12),
});

export async function GET(request: NextRequest) {
  if (!(await getUserWithPermission(request, 'payments:settings'))) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401, headers: H });
  try {
    const pool = getPool();
    const f = await pool.query('SELECT question,answer,active FROM landing_faqs ORDER BY sort_order,id');
    const c = await pool.query('SELECT code,active FROM landing_countries ORDER BY sort_order,code');
    const faqs = f.rows.length ? f.rows : FAQS.map(x => ({ question: x.q, answer: x.a, active: true }));
    return NextResponse.json({ faqs, countries: c.rows, available: Object.entries(COUNTRIES).map(([code, v]) => ({ code, name: v.name })) }, { headers: H });
  } catch { return NextResponse.json({ error: 'Landing content is temporarily unavailable.' }, { status: 503, headers: H }); }
}

export async function PUT(request: NextRequest) {
  const admin = await getUserWithPermission(request, 'payments:settings');
  if (!admin) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401, headers: H });
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403, headers: H });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Check the questions, answers and countries.' }, { status: 400, headers: H });
  const { faqs, countries } = parsed.data;
  if (countries.some(c => !COUNTRIES[c.code]) || new Set(countries.map(c => c.code)).size !== countries.length) return NextResponse.json({ error: 'Each country can be added once, from the list.' }, { status: 400, headers: H });
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM landing_faqs');
    for (const [i, f] of faqs.entries()) await client.query('INSERT INTO landing_faqs (question,answer,sort_order,active) VALUES ($1,$2,$3,$4)', [f.question, f.answer, i, f.active]);
    await client.query('DELETE FROM landing_countries');
    for (const [i, c] of countries.entries()) await client.query('INSERT INTO landing_countries (code,sort_order,active) VALUES ($1,$2,$3)', [c.code, i, c.active]);
    await client.query(`INSERT INTO audit_logs (actor_user_id,action,target_type,target_id,metadata) VALUES ($1,'landing_content.updated','landing','content',$2::jsonb)`, [admin.id, JSON.stringify({ faqs: faqs.length, countries: countries.length })]);
    await client.query('COMMIT');
    return NextResponse.json({ ok: true }, { headers: H });
  } catch { await client.query('ROLLBACK').catch(() => undefined); return NextResponse.json({ error: 'The content could not be saved.' }, { status: 503, headers: H }); }
  finally { client.release(); }
}
