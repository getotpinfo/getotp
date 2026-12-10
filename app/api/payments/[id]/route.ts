import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserForSessionToken, SESSION_COOKIE } from '@/lib/auth';
import { getPool } from '@/lib/db/pool';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const uuid = z.string().uuid();
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUserForSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: 'Please sign in to view this payment.' }, { status: 401 });
  const { id } = await params;
  if (!uuid.safeParse(id).success) return NextResponse.json({ error: 'Payment not found.' }, { status: 404 });
  try {
    const result = await getPool().query<{id:string;amount_minor:string;currency:string;status:string;created_at:Date;updated_at:Date}>(
      'SELECT id,amount_minor,currency,status,created_at,updated_at FROM payments WHERE id=$1 AND user_id=$2', [id,user.id]);
    const payment = result.rows[0];
    if (!payment) return NextResponse.json({ error: 'Payment not found.' }, { status: 404 });
    return NextResponse.json({ payment: { id: payment.id, amountMinor: Number(payment.amount_minor), currency: payment.currency.trim(), status: payment.status, createdAt: payment.created_at.toISOString(), updatedAt: payment.updated_at.toISOString() } }, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ error: 'Payment status is temporarily unavailable.' }, { status: 503 }); }
}
