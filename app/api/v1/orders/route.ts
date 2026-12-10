import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateApiKey, isResponse } from '@/lib/api/auth';
import { getPool } from '@/lib/db/pool';
import { publicOrder } from '@/lib/orders/persistence';
import { executePurchase } from '@/lib/orders/purchase';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const schema = z.object({ serviceId: z.string().trim().min(1).max(100), countryCode: z.string().trim().regex(/^[A-Za-z]{2,3}$/), maxPriceMinor: z.number().int().positive().max(100000).default(100000) });

export async function GET(request: NextRequest) {
  const auth = await authenticateApiKey(request, 'orders:read');
  if (isResponse(auth)) return auth;
  try {
    const limit = Math.min(100, Math.max(1, Number(request.nextUrl.searchParams.get('limit')) || 25));
    const r = await getPool().query('SELECT o.*, p.internal_key AS provider_key FROM orders o LEFT JOIN providers p ON p.id=o.provider_id WHERE o.user_id=$1 ORDER BY o.created_at DESC LIMIT $2', [auth.userId, limit]);
    return NextResponse.json({ orders: r.rows.map(row => publicOrder(row)) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ error: 'Orders are temporarily unavailable.' }, { status: 503 }); }
}

/** Buy a number. Requires an `Idempotency-Key` header (16–128 chars) so retries never double-charge. */
export async function POST(request: NextRequest) {
  const auth = await authenticateApiKey(request, 'orders:write');
  if (isResponse(auth)) return auth;
  const key = request.headers.get('idempotency-key')?.trim();
  if (!key || key.length < 16 || key.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(key)) return NextResponse.json({ error: 'A valid Idempotency-Key header (16–128 characters) is required.' }, { status: 400 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Send JSON: { "serviceId": string, "countryCode": string, "maxPriceMinor"?: number }.' }, { status: 400 });
  const result = await executePurchase(auth.userId, parsed.data, key);
  return NextResponse.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
}
