import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserWithPermission, hasTrustedOrigin } from '@/lib/auth/admin';
import { getPool } from '@/lib/db/pool';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const reviewSchema = z.object({
  depositId: z.string().uuid(),
  decision: z.literal('reject'),
  reason: z.string().trim().min(3).max(500),
});

export async function GET(request: NextRequest) {
  const admin = await getUserWithPermission(request, 'deposits:read');
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const status = request.nextUrl.searchParams.get('status') || 'awaiting_review';
    if (!['pending', 'awaiting_review', 'confirmed', 'rejected', 'expired', 'refunded'].includes(status)) {
      return NextResponse.json({ error: 'Invalid status filter' }, { status: 400 });
    }
    const result = await getPool().query(
      `SELECT d.id, d.user_id, u.email, d.method_id, d.amount_minor, d.currency, d.status,
              d.provider_reference, d.transaction_hash, d.verified_transaction_id, d.verification_source, d.customer_note, d.created_at
         FROM deposit_submissions d JOIN users u ON u.id=d.user_id
        WHERE d.status=$1 ORDER BY d.created_at ASC LIMIT 100`, [status]);
    return NextResponse.json({ deposits: result.rows }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Deposit review is temporarily unavailable' }, { status: 503 });
  }
}

export async function PATCH(request: NextRequest) {
  const admin = await getUserWithPermission(request, 'deposits:review');
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Untrusted request origin' }, { status: 403 });
  const parsed = reviewSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid review request' }, { status: 400 });
  const { depositId, reason } = parsed.data;
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query(
      `SELECT id, user_id, amount_minor, currency, status, method_id FROM deposit_submissions WHERE id=$1 FOR UPDATE`, [depositId]);
    const deposit = found.rows[0];
    if (!deposit) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'Deposit not found' }, { status: 404 }); }
    if (!['pending', 'awaiting_review'].includes(deposit.status)) {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: 'Deposit has already been reviewed' }, { status: 409 });
    }
    await client.query(`UPDATE deposit_submissions SET status='rejected', reviewed_by=$2, reviewed_at=now(), customer_note=concat_ws(E'\\n', customer_note, 'Review: ' || $3), updated_at=now() WHERE id=$1`, [depositId, admin.id, reason]);
    await client.query(
      `INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, reason, metadata)
       VALUES ($1,$2,'deposit_submission',$3,$4,$5::jsonb)`,
      [admin.id, 'deposit.rejected', depositId, reason, JSON.stringify({ methodId: deposit.method_id, amountMinor: deposit.amount_minor, currency: deposit.currency })]);
    await client.query('COMMIT');
    return NextResponse.json({ ok: true, status: 'rejected', walletCredited: false });
  } catch {
    await client.query('ROLLBACK').catch(() => undefined);
    return NextResponse.json({ error: 'Could not process deposit review' }, { status: 503 });
  } finally { client.release(); }
}
