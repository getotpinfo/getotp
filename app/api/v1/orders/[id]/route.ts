import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateApiKey, isResponse } from '@/lib/api/auth';
import { cancelOwnedOrder, refreshOwnedOrder } from '@/lib/orders/actions';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const idSchema = z.string().uuid();

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateApiKey(request, 'orders:read');
  if (isResponse(auth)) return auth;
  const { id } = await params;
  if (!idSchema.safeParse(id).success) return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
  try {
    const order = await refreshOwnedOrder(auth.userId, id);
    return order ? NextResponse.json({ order }, { headers: { 'Cache-Control': 'no-store' } }) : NextResponse.json({ error: 'Order not found.' }, { status: 404 });
  } catch { return NextResponse.json({ error: 'Order status is temporarily unavailable.' }, { status: 503 }); }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateApiKey(request, 'orders:write');
  if (isResponse(auth)) return auth;
  const { id } = await params;
  if (!idSchema.safeParse(id).success) return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
  const outcome = await cancelOwnedOrder(auth.userId, id);
  return outcome.ok ? NextResponse.json({ order: outcome.order }, { headers: { 'Cache-Control': 'no-store' } }) : NextResponse.json({ error: outcome.error }, { status: outcome.status });
}
