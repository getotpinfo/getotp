import { getPool } from '@/lib/db/pool';

export type ProviderKey = 'smspool' | 'juicysms' | 'fivesim';
export type ProviderRouting = { primary: ProviderKey; fallbacks: ProviderKey[] };
const DEFAULT_ROUTING: ProviderRouting = { primary: 'smspool', fallbacks: ['juicysms'] };
const valid = (value: unknown): value is ProviderKey => value === 'smspool' || value === 'juicysms' || value === 'fivesim';

export function providerConfigured(key: ProviderKey): boolean {
  if (key === 'smspool') return Boolean(process.env.SMSPOOL_API_KEY);
  if (key === 'juicysms') return Boolean(process.env.JUICYSMS_API_KEY);
  const coinsPerUsd = Number(process.env.FIVESIM_COINS_PER_USD);
  return Boolean(process.env.FIVESIM_API_KEY && process.env.FIVESIM_RESELLER_APPROVED === 'true' && (process.env.FIVESIM_ALLOWED_SERVICE_CODES || '').trim() && Number.isFinite(coinsPerUsd) && coinsPerUsd > 0 && coinsPerUsd <= 100000);
}

export async function getProviderRouting(): Promise<ProviderRouting> {
  try {
    const result = await getPool().query<{ value: string }>(`SELECT value FROM app_settings WHERE key='sms_provider_routing' LIMIT 1`);
    if (!result.rows[0]) return DEFAULT_ROUTING;
    const parsed = JSON.parse(result.rows[0].value);
    const primary = valid(parsed?.primary) ? parsed.primary : DEFAULT_ROUTING.primary;
    const fallbacks = Array.isArray(parsed?.fallbacks) ? parsed.fallbacks.filter(valid).filter((v: ProviderKey, i: number, a: ProviderKey[]) => v !== primary && a.indexOf(v) === i) : DEFAULT_ROUTING.fallbacks;
    return { primary, fallbacks };
  } catch { return DEFAULT_ROUTING; }
}

export async function providerSequence(): Promise<ProviderKey[]> {
  const config = await getProviderRouting();
  return [config.primary, ...config.fallbacks].filter((key, index, list) => list.indexOf(key) === index);
}
