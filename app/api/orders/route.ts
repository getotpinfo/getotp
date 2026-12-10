import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { purchaseWithFallback, ProviderError } from '@/lib/providers';
import { store, storeProviderOrder, toPublicOrder } from '@/lib/demo-store';
import { getUserForSessionToken, SESSION_COOKIE } from '@/lib/auth';
import { hasTrustedOrigin } from '@/lib/auth/admin';
import { getPool } from '@/lib/db/pool';
import { publicOrder, readWalletBalance } from '@/lib/orders/persistence';
import { executePurchase } from '@/lib/orders/purchase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const purchaseSchema = z.object({ serviceId: z.string().trim().min(1).max(100), serviceName: z.string().trim().min(1).max(100), countryCode: z.string().trim().regex(/^[A-Za-z]{2,3}$/), maxPriceMinor: z.number().int().positive().max(100000) });
function demoOnly() { return process.env.NODE_ENV !== 'production' && process.env.GETOTP_DEMO_MODE === 'true'; }
async function currentUser(request: NextRequest) { return getUserForSessionToken(request.cookies.get(SESSION_COOKIE)?.value); }

export async function GET(request: NextRequest) {
  if (demoOnly()) return NextResponse.json({ orders: store.orders.map(toPublicOrder), balanceMinor: store.balanceMinor, currency: 'USD' }, { headers: { 'Cache-Control': 'no-store' } });
  try {
    const user = await currentUser(request);
    if (!user) return NextResponse.json({ error: 'Please sign in to view your orders.' }, { status: 401 });
    const result = await getPool().query(
      `SELECT o.*, p.internal_key AS provider_key FROM orders o LEFT JOIN providers p ON p.id=o.provider_id
       WHERE o.user_id=$1 ORDER BY o.created_at DESC LIMIT 100`, [user.id]);
    const balance = await readWalletBalance(user.id, 'USD');
    return NextResponse.json({ orders: result.rows.map(row => publicOrder(row)), ...balance }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Orders are temporarily unavailable.' }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 }); }
  const parsed = purchaseSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Please check the selected service and price.' }, { status: 400 });

  if (demoOnly()) {
    try {
      const allocated = await purchaseWithFallback({
        serviceId: parsed.data.serviceId,
        serviceName: parsed.data.serviceName,
        countryCode: parsed.data.countryCode.toUpperCase(),
        maxPriceUsdMinor: parsed.data.maxPriceMinor,
        preferredProvider: 'demo',
      });
      const order = storeProviderOrder(allocated); store.orders.unshift(order);
      return NextResponse.json({ order: toPublicOrder(order), balanceMinor: store.balanceMinor }, { status: 201 });
    } catch (error) {
      const status = error instanceof ProviderError && error.ambiguous ? 409 : error instanceof ProviderError && error.retryable ? 503 : 400;
      return NextResponse.json({ error: 'We could not complete this order. Please try again later.' }, { status });
    }
  }

  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 });
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: 'Please sign in before purchasing a number.' }, { status: 401 });
  const idempotencyKey = request.headers.get('idempotency-key')?.trim();
  if (!idempotencyKey || idempotencyKey.length < 16 || idempotencyKey.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(idempotencyKey)) {
    return NextResponse.json({ error: 'A valid Idempotency-Key header is required for purchases.' }, { status: 400 });
  }

  const result = await executePurchase(user.id, { serviceId: parsed.data.serviceId, countryCode: parsed.data.countryCode, maxPriceMinor: parsed.data.maxPriceMinor }, idempotencyKey);
  return NextResponse.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
}
