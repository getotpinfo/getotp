import { NextResponse } from 'next/server';
import { readPublicEnabledMethods } from '@/lib/payments/persistence';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    return NextResponse.json({ methods: await readPublicEnabledMethods() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    // Fail closed: a missing database/configuration must not expose unverified payment methods.
    return NextResponse.json({ methods: [], setupRequired: true }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
