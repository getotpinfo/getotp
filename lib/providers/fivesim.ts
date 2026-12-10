import { ProviderError } from './types.ts';
import type { CatalogService, ProviderOrder, SmsMessage, SmsProvider } from './types.ts';

const BASE = (process.env.FIVESIM_BASE_URL || 'https://5sim.net').replace(/\/$/, '');
const allowedProducts = new Set((process.env.FIVESIM_ALLOWED_SERVICE_CODES || '').split(',').map(v => v.trim().toLowerCase()).filter(Boolean));
function assertProviderApproved() {
  if (process.env.FIVESIM_RESELLER_APPROVED !== 'true') throw new ProviderError('5SIM is disabled until written reseller approval is recorded in deployment configuration', false, false, 'reseller_approval_required');
  if (!process.env.FIVESIM_API_KEY) throw new ProviderError('5SIM is not configured', false, false, 'not_configured');
  const coinsPerUsd = Number(process.env.FIVESIM_COINS_PER_USD);
  if (!Number.isFinite(coinsPerUsd) || coinsPerUsd <= 0 || coinsPerUsd > 100000) throw new ProviderError('Set FIVESIM_COINS_PER_USD to the conversion shown in your 5SIM account before enabling prices', false, false, 'price_unit_required');
}
function coinsToUsdMinor(coins: number): number { return Math.round(coins * 100 / Number(process.env.FIVESIM_COINS_PER_USD)); }
function usdMinorToCoins(minor: number): number { return Math.floor(minor * Number(process.env.FIVESIM_COINS_PER_USD) / 100); }

type FiveSimCountry = { iso?: Record<string, number>; text_en?: string };
type FiveSimProduct = Record<string, { cost?: number; count?: number; rate?: number }>;
type FiveSimOrder = { id?: number | string; phone?: string; product?: string; price?: number; status?: string; expires?: string; sms?: Array<{ id?: number | string; sender?: string; text?: string; code?: string; date?: string; created_at?: string }> };

async function request(path: string, authenticated = true): Promise<any> {
  const key = process.env.FIVESIM_API_KEY;
  if (authenticated && !key) throw new ProviderError('5SIM is not configured', false, false, 'not_configured');
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method: 'GET',
      headers: { Accept: 'application/json', ...(authenticated && key ? { Authorization: `Bearer ${key}` } : {}) },
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new ProviderError('5SIM request failed', true, path.includes('/buy/'), 'network_error');
  }
  const raw = await response.text();
  let data: any;
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = { message: raw }; }
  if (!response.ok) {
    const message = String(data?.message || data?.error || raw || `HTTP ${response.status}`).toLowerCase();
    const retryable = response.status >= 500 || response.status === 429 || /no free phones|server offline|temporar|no product/.test(message);
    const ambiguous = path.includes('/buy/') && (response.status >= 500 || response.status === 408);
    throw new ProviderError('5SIM rejected the request', retryable, ambiguous, `fivesim_${response.status}`);
  }
  return data;
}

function countrySlug(countries: Record<string, FiveSimCountry>, countryCode: string): string | null {
  const target = countryCode.toUpperCase();
  for (const [slug, value] of Object.entries(countries)) {
    if (Object.keys(value.iso || {}).some(code => code.toUpperCase() === target)) return slug;
  }
  return null;
}

function productName(product: string): string {
  return product.replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function mapStatus(status: unknown): ProviderOrder['status'] {
  switch (String(status || '').toUpperCase()) {
    case 'RECEIVED': case 'FINISHED': return 'completed';
    case 'CANCELED': return 'cancelled';
    case 'TIMEOUT': return 'expired';
    case 'BANNED': return 'failed';
    default: return 'active';
  }
}

function orderId(id: string): string {
  if (!/^\d+$/.test(id)) throw new ProviderError('Invalid 5SIM order reference', false, false, 'invalid_order_id');
  return id;
}

async function countries(): Promise<Record<string, FiveSimCountry>> {
  return await request('/v1/guest/countries', false) as Record<string, FiveSimCountry>;
}

export const fiveSim: SmsProvider = {
  name: 'fivesim',
  async catalog(countryCode) {
    assertProviderApproved();
    if (!allowedProducts.size) throw new ProviderError('5SIM is disabled until FIVESIM_ALLOWED_SERVICE_CODES contains approved service codes', false, false, 'service_allowlist_required');
    const countryList = await countries();
    const selectedSlug = countryCode ? countrySlug(countryList, countryCode) : null;
    if (countryCode && !selectedSlug) return [];
    const priceData = await request(selectedSlug ? `/v1/guest/prices?country=${encodeURIComponent(selectedSlug)}` : '/v1/guest/prices', false) as Record<string, Record<string, FiveSimProduct>>;
    const output: CatalogService[] = [];
    const countryEntries: Array<[string, Record<string, FiveSimProduct>]> = selectedSlug
      ? [[selectedSlug, priceData as unknown as Record<string, FiveSimProduct>]]
      : Object.entries(priceData || {});
    for (const [slug, products] of countryEntries) {
      const country = countryList[slug];
      if (!country) continue;
      const iso = Object.keys(country.iso || {})[0]?.toUpperCase();
      if (!iso) continue;
      for (const [product, operators] of Object.entries(products || {})) {
        if (!allowedProducts.has(product.toLowerCase())) continue;
        const offers = Object.values(operators || {}).filter(o => Number(o.count || 0) > 0 && Number.isFinite(Number(o.cost)) && Number(o.cost) > 0);
        if (!offers.length) continue;
        // Convert 5SIM account coins to USD minor units using the account-specific rate configured by the operator.
        const costMinor = coinsToUsdMinor(Math.min(...offers.map(o => Number(o.cost))));
        output.push({ id: product, name: productName(product), country: country.text_en || slug, countryCode: iso, priceMinor: costMinor, currency: 'USD', available: true });
      }
    }
    return output;
  },
  async purchase(input) {
    assertProviderApproved();
    if (!allowedProducts.has(input.serviceId.toLowerCase())) throw new ProviderError('This service is not approved for 5SIM use', false, false, 'service_not_allowlisted');
    const countryList = await countries();
    const slug = countrySlug(countryList, input.countryCode);
    if (!slug) throw new ProviderError('5SIM does not support this country', false, false, 'country_unavailable');
    const maxPrice = Math.max(1, usdMinorToCoins(input.maxPriceMinor));
    const data = await request(`/v1/user/buy/activation/${encodeURIComponent(slug)}/any/${encodeURIComponent(input.serviceId)}?maxPrice=${maxPrice}`) as FiveSimOrder;
    if (!data?.id || !data?.phone) throw new ProviderError('5SIM returned an incomplete allocation response', false, true, 'ambiguous_response');
    return {
      providerOrderId: String(data.id), phoneNumber: String(data.phone), serviceName: input.serviceName,
      countryCode: input.countryCode.toUpperCase(), priceMinor: coinsToUsdMinor(Number(data.price ?? maxPrice)),
      currency: 'USD', expiresAt: data.expires, status: mapStatus(data.status), provider: 'fivesim',
    };
  },
  async getMessages(id) {
    const data = await request(`/v1/user/check/${encodeURIComponent(orderId(id))}`) as FiveSimOrder;
    const messages = (Array.isArray(data.sms) ? data.sms : []).map((sms, index): SmsMessage => ({
      id: `${id}-${sms.id ?? index}`, sender: sms.sender, body: String(sms.text || ''),
      code: sms.code ? String(sms.code) : undefined, receivedAt: String(sms.date || sms.created_at || new Date().toISOString()),
    }));
    // Capture the SMS before finishing the activation; the status and message checks run concurrently.
    if (messages.length && String(data.status || '').toUpperCase() === 'RECEIVED') {
      await request(`/v1/user/finish/${encodeURIComponent(orderId(id))}`).catch(() => undefined);
    }
    return messages;
  },
  async getStatus(id) {
    const data = await request(`/v1/user/check/${encodeURIComponent(orderId(id))}`) as FiveSimOrder;
    return mapStatus(data.status);
  },
  async cancel(id) {
    const data = await request(`/v1/user/cancel/${encodeURIComponent(orderId(id))}`) as FiveSimOrder;
    return String(data.status || '').toUpperCase() === 'CANCELED';
  },
};

export async function testFiveSimConnection(): Promise<{ ok: boolean; balance?: number; rating?: number }> {
  assertProviderApproved();
  const data = await request('/v1/user/profile');
  return { ok: true, balance: Number(data.balance), rating: Number(data.rating) };
}
