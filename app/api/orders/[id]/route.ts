import { NextRequest, NextResponse } from 'next/server';
import { store, toPublicOrder } from '@/lib/demo-store';
import { getProvider } from '@/lib/providers';
import { getUserForSessionToken, SESSION_COOKIE } from '@/lib/auth';
import { cancelOwnedOrder, refreshOwnedOrder } from '@/lib/orders/actions';
import { hasTrustedOrigin } from '@/lib/auth/admin';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
function demoOnly() { return process.env.NODE_ENV !== 'production' && process.env.GETOTP_DEMO_MODE === 'true'; }

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (demoOnly()) {
    const order = store.orders.find(item => item.id === id);
    if (!order) return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    try { const provider = await getProvider(order.provider); const [messages, status] = await Promise.all([provider.getMessages(order.providerOrderId), provider.getStatus(order.providerOrderId)]); order.messages = messages; order.status = status; return NextResponse.json({ order: toPublicOrder(order) }); }
    catch { return NextResponse.json({ order: toPublicOrder(order) }); }
  }
  const user = await getUserForSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: 'Please sign in to view this order.' }, { status: 401 });
  try {
    const order = await refreshOwnedOrder(user.id, id);
    if (!order) return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    return NextResponse.json({ order }, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ error: 'Order status is temporarily unavailable.' }, { status: 503 }); }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (demoOnly()) {
    const order = store.orders.find(item => item.id === id);
    if (!order) return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    try { const provider = await getProvider(order.provider); const ok = await provider.cancel(order.providerOrderId); if (!ok) return NextResponse.json({ error: 'Cancellation could not be confirmed.' }, { status: 409 }); order.status = 'cancelled'; return NextResponse.json({ order: toPublicOrder(order) }); }
    catch { return NextResponse.json({ error: 'Cancellation could not be confirmed.' }, { status: 503 }); }
  }
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 });
  const user = await getUserForSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: 'Please sign in to manage this order.' }, { status: 401 });
  const outcome = await cancelOwnedOrder(user.id, id);
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  return NextResponse.json({ order: outcome.order }, { headers: { 'Cache-Control': 'no-store' } });
}
