import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminUser, hasTrustedOrigin } from '@/lib/auth/admin';
import { getPool } from '@/lib/db/pool';
import { readMinimumDepositMinor } from '@/lib/payments/minimum-deposit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const schema = z.object({ minimumDepositMinor: z.number().int().min(0).max(1_000_000) });

export async function GET(request: NextRequest) {
  const admin = await getAdminUser(request);
  if (!admin) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401 });
  try {
    const minimumDepositMinor = await readMinimumDepositMinor();
    return NextResponse.json({ minimumDepositMinor, currency: 'USD' }, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ error: 'Deposit policy is temporarily unavailable.' }, { status: 503 }); }
}

export async function PATCH(request: NextRequest) {
  const admin = await getAdminUser(request);
  if (!admin) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401 });
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Enter a valid minimum deposit amount.' }, { status: 400 });
  try {
    const { minimumDepositMinor } = parsed.data;
    await getPool().query(
      `INSERT INTO app_settings (key,value,updated_at) VALUES ('minimum_deposit_minor',$1,now())
       ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()`, [String(minimumDepositMinor)]);
    await getPool().query(
      `INSERT INTO audit_logs (actor_user_id,action,target_type,target_id,reason,metadata)
       VALUES ($1,'deposit.minimum_changed','app_setting','minimum_deposit_minor','Admin updated minimum deposit policy',$2::jsonb)`,
      [admin.id, JSON.stringify({ minimumDepositMinor })]);
    return NextResponse.json({ minimumDepositMinor, currency: 'USD' }, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ error: 'Deposit policy could not be saved.' }, { status: 503 }); }
}
