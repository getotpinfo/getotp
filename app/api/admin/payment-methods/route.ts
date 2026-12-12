import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminUser, hasTrustedOrigin } from '@/lib/auth/admin';
import { PAYMENT_METHODS } from '@/lib/payments/types';
import { isCheckoutImplemented, isIntegrationConfigured } from '@/lib/payments/config';
import { readPaymentSettings, updatePaymentFeeLabel, updatePaymentSetting } from '@/lib/payments/persistence';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const patchSchema = z.object({ id: z.enum(['paystack','paypal','bank_transfer','stripe','coinbase_commerce','nowpayments','manual_crypto']), enabled: z.boolean().optional(), feeLabel: z.string().trim().max(40).optional() }).refine(v => v.enabled !== undefined || v.feeLabel !== undefined);

export async function GET(request: NextRequest) {
  const admin = await getAdminUser(request);
  if (!admin) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  try {
    const records = await readPaymentSettings();
    const launchLocked = process.env.NODE_ENV === 'production' && process.env.GETOTP_LIVE_PAYMENTS_ENABLED !== 'true';
    return NextResponse.json({ launchLocked, methods: PAYMENT_METHODS.map(({ id, name, category, description, requiresWebhook, requiresManualReview }) => ({ id, name, category, description, requiresWebhook, requiresManualReview: Boolean(requiresManualReview), ...records[id], enabled: !launchLocked && isCheckoutImplemented(id) && records[id].enabled && isIntegrationConfigured(id), credentialsConfigured: isIntegrationConfigured(id) })) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Payment settings are temporarily unavailable.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export async function PATCH(request: NextRequest) {
  const admin = await getAdminUser(request);
  if (!admin) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid payment-method update' }, { status: 400 });
  try {
    if (parsed.data.feeLabel !== undefined) await updatePaymentFeeLabel(parsed.data.id, parsed.data.feeLabel, admin.id);
    const record = parsed.data.enabled !== undefined ? await updatePaymentSetting(parsed.data.id, parsed.data.enabled, admin.id) : (await readPaymentSettings())[parsed.data.id];
    return NextResponse.json({ method: record }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error && (error.message.startsWith('Configure') || error.message.startsWith('Live payment processing is locked'))
      ? error.message
      : 'Payment settings could not be updated. Please try again.';
    return NextResponse.json({ error: message }, { status: message.startsWith('Configure') || message.startsWith('Live payment processing is locked') ? 409 : 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
