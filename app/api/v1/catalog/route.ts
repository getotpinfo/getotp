import { NextRequest, NextResponse } from 'next/server';
import { catalog, ProviderError } from '@/lib/providers';
import { authenticateApiKey, isResponse } from '@/lib/api/auth';
import { readPurchasePolicy } from '@/lib/orders/purchase';
import { applyPlanDiscount } from '@/lib/plans';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await authenticateApiKey(request, 'catalog:read');
  if (isResponse(auth)) return auth;
  const country = request.nextUrl.searchParams.get('country')?.toUpperCase() || undefined;
  if (country && !/^[A-Z]{2,3}$/.test(country)) return NextResponse.json({ error: 'country must be a 2–3 letter code.' }, { status: 400 });
  try {
    const [services, policy] = await Promise.all([catalog(country), readPurchasePolicy(auth.userId)]);
    return NextResponse.json({ services: services.map(s => ({ ...s, yourPriceMinor: applyPlanDiscount(s.priceMinor, policy.discountPercent) })), discountPercent: policy.discountPercent }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return NextResponse.json({ error: 'Service catalog is temporarily unavailable.', code: e instanceof ProviderError ? e.code : 'catalog_unavailable' }, { status: 503 }); }
}
