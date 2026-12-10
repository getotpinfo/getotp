import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminUser, hasTrustedOrigin } from '@/lib/auth/admin';
import { getPool } from '@/lib/db/pool';
import { providerConfigured, getProviderRouting, type ProviderKey } from '@/lib/providers/routing';
import { testFiveSimConnection } from '@/lib/providers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const H = { 'Cache-Control': 'no-store' };
const providerKey = z.enum(['smspool', 'juicysms', 'fivesim']);
const updateSchema = z.object({ primary: providerKey, fallbacks: z.array(providerKey).max(2) }).superRefine((value, ctx) => {
  if (value.fallbacks.includes(value.primary)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['fallbacks'], message: 'The default provider cannot also be a fallback.' });
  if (new Set(value.fallbacks).size !== value.fallbacks.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['fallbacks'], message: 'Fallback providers must be unique.' });
});

export async function GET(request: NextRequest) {
  if (!(await getAdminUser(request))) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401, headers: H });
  const routing = await getProviderRouting();
  const allowedServices = (process.env.FIVESIM_ALLOWED_SERVICE_CODES || '').split(',').map(v => v.trim()).filter(Boolean);
  const coinsPerUsd = Number(process.env.FIVESIM_COINS_PER_USD);
  const priceUnitConfigured = Number.isFinite(coinsPerUsd) && coinsPerUsd > 0 && coinsPerUsd <= 100000;
  return NextResponse.json({
    routing,
    providers: [
      { key: 'smspool', label: 'SMSPool', configured: providerConfigured('smspool'), credentialsConfigured: Boolean(process.env.SMSPOOL_API_KEY), credentials: 'SMSPOOL_API_KEY' },
      { key: 'juicysms', label: 'JuicySMS', configured: providerConfigured('juicysms'), credentialsConfigured: Boolean(process.env.JUICYSMS_API_KEY), credentials: 'JUICYSMS_API_KEY' },
      { key: 'fivesim', label: '5SIM', configured: providerConfigured('fivesim'), credentialsConfigured: Boolean(process.env.FIVESIM_API_KEY), credentials: 'FIVESIM_API_KEY', resellerApproved: process.env.FIVESIM_RESELLER_APPROVED === 'true', priceUnitConfigured, allowedServices },
    ],
  }, { headers: H });
}

export async function PUT(request: NextRequest) {
  const admin = await getAdminUser(request);
  if (!admin) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401, headers: H });
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403, headers: H });
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Choose one default provider and up to two unique fallback providers.' }, { status: 400, headers: H });
  const config = parsed.data;
  const selectedProviders = [config.primary, ...config.fallbacks];
  const unavailable = selectedProviders.find(key => !providerConfigured(key));
  if (unavailable === 'fivesim') return NextResponse.json({ error: '5SIM requires FIVESIM_API_KEY, written reseller approval, FIVESIM_ALLOWED_SERVICE_CODES, and a verified FIVESIM_COINS_PER_USD conversion.' }, { status: 409, headers: H });
  if (unavailable) return NextResponse.json({ error: `${unavailable} is selected but its API credentials are not configured.` }, { status: 409, headers: H });
  const value = JSON.stringify(config);
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query(`INSERT INTO app_settings (key,value) VALUES ('sms_provider_routing',$1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()`, [value]);
    await client.query(`UPDATE providers SET status=CASE WHEN internal_key=ANY($1::text[]) THEN 'enabled' ELSE 'disabled' END,updated_at=now() WHERE internal_key=ANY(ARRAY['smspool','juicysms','fivesim'])`, [selectedProviders]);
    await client.query(`INSERT INTO audit_logs (actor_user_id,action,target_type,target_id,metadata) VALUES ($1,'sms_provider_routing.updated','settings','sms_provider_routing',$2::jsonb)`, [admin.id, value]);
    await client.query('COMMIT');
    return NextResponse.json({ ok: true, routing: config }, { headers: H });
  } catch {
    await client.query('ROLLBACK').catch(() => undefined);
    return NextResponse.json({ error: 'Provider routing could not be saved.' }, { status: 503, headers: H });
  } finally { client.release(); }
}

export async function POST(request: NextRequest) {
  if (!(await getAdminUser(request))) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401, headers: H });
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403, headers: H });
  const body = await request.json().catch(() => null);
  const key = providerKey.safeParse(body?.provider);
  if (!key.success) return NextResponse.json({ error: 'Unknown provider.' }, { status: 400, headers: H });
  if (!providerConfigured(key.data)) return NextResponse.json({ error: 'Provider credentials or required service allowlist are not configured.' }, { status: 409, headers: H });
  try {
    if (key.data === 'fivesim') {
      const result = await testFiveSimConnection();
      return NextResponse.json({ ok: true, message: '5SIM API connection successful.', account: { balance: result.balance, rating: result.rating } }, { headers: H });
    }
    const base = key.data === 'smspool' ? 'https://api.smspool.net' : (process.env.JUICYSMS_BASE_URL || 'https://juicysms.com/api/v2');
    if (key.data === 'smspool') {
      const response = await fetch(`${base}/request/pricing`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ key: process.env.SMSPOOL_API_KEY!, country: 'US' }), cache: 'no-store', signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error('connection_failed');
    } else {
      const response = await fetch(`${base.replace(/\/$/, '')}/services?country=US`, { headers: { authorization: `Bearer ${process.env.JUICYSMS_API_KEY}` }, cache: 'no-store', signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error('connection_failed');
    }
    return NextResponse.json({ ok: true, message: 'Provider API connection successful.' }, { headers: H });
  } catch {
    return NextResponse.json({ error: 'Provider connection test failed. Check credentials and provider account status.' }, { status: 502, headers: H });
  }
}
