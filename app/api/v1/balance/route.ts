import { NextRequest, NextResponse } from 'next/server';
import { authenticateApiKey, isResponse } from '@/lib/api/auth';
import { readWalletBalance } from '@/lib/orders/persistence';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await authenticateApiKey(request, 'balance:read');
  if (isResponse(auth)) return auth;
  try { return NextResponse.json(await readWalletBalance(auth.userId, 'USD'), { headers: { 'Cache-Control': 'no-store' } }); }
  catch { return NextResponse.json({ error: 'Balance is temporarily unavailable.' }, { status: 503 }); }
}
