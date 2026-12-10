import { SmsProvider, ProviderError, CatalogService, ProviderOrder } from './types';
import { smsPool } from './smspool';
import { juicySms } from './juicysms';
import { fiveSim } from './fivesim';
import { demoProvider } from './demo';
import { applyMarkup } from '../markup';
import { getProviderRouting, providerSequence, type ProviderKey } from './routing';
import { mergeCustomCatalog } from '@/lib/custom-catalog';
export { ProviderError };
export { testFiveSimConnection } from './fivesim';

const demo = process.env.GETOTP_DEMO_MODE === 'true';
const providers: Record<ProviderKey, SmsProvider> = { smspool: smsPool, juicysms: juicySms, fivesim: fiveSim };
export function primaryProvider(): SmsProvider { if (demo && process.env.NODE_ENV !== 'production') return demoProvider; return smsPool; }

export type SourcedCatalog = { services: CatalogService[]; source: 'smspool'|'juicysms'|'fivesim'|'demo' };

export function providerCostUsdMinor(service: CatalogService, source: SourcedCatalog['source']): number | null {
  const currency = service.currency.toUpperCase();
  if (currency === 'USD') return service.priceMinor;
  if (currency === 'EUR' && source === 'juicysms') {
    const rate = Number(process.env.JUICYSMS_EUR_TO_USD_RATE);
    if (!Number.isFinite(rate) || rate <= 0 || rate > 10) return null;
    return Math.round(service.priceMinor * rate);
  }
  return null;
}

export async function catalogWithProvider(countryCode?: string): Promise<SourcedCatalog> {
  if (demo && process.env.NODE_ENV !== 'production') return { services: await demoProvider.catalog(countryCode), source: 'demo' };
  const sequence = await providerSequence();
  let lastError: unknown;
  for (const key of sequence) {
    try {
      const services = await providers[key].catalog(countryCode);
      if (services.length) return { services, source: key };
      lastError = new ProviderError('Provider catalog is empty', true, false, 'catalog_empty');
    } catch (error) { lastError = error; }
  }
  throw lastError instanceof ProviderError ? lastError : new ProviderError('Catalog temporarily unavailable', true, false, 'catalog_unavailable');
}

export function customerQuote(service: CatalogService, source: SourcedCatalog['source']): CatalogService | null {
  const usdMinor = providerCostUsdMinor(service, source);
  if (usdMinor === null) return null;
  return { ...service, priceMinor: applyMarkup(usdMinor), currency: 'USD' };
}

export async function catalog(countryCode?: string): Promise<CatalogService[]> {
  let sourced: SourcedCatalog | null = null;
  try { sourced = await catalogWithProvider(countryCode); } catch { /* Admin-defined rows are still returned as unavailable. */ }
  const quoted = sourced ? sourced.services.map(service => customerQuote(service, sourced!.source)).filter((service): service is CatalogService => service !== null) : [];
  return mergeCustomCatalog(quoted, countryCode);
}

function normalizedName(value: string) { return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, ''); }

export async function purchaseWithFallback(input: {
  serviceId: string; serviceName: string; countryCode: string; maxPriceUsdMinor: number;
  preferredProvider: SourcedCatalog['source'];
}): Promise<ProviderOrder> {
  if (input.preferredProvider === 'demo') {
    if (process.env.NODE_ENV === 'production') throw new ProviderError('Demo provider is disabled in production', false, false, 'demo_provider_disabled');
    return demoProvider.purchase({ serviceId: input.serviceId, serviceName: input.serviceName, countryCode: input.countryCode, maxPriceMinor: input.maxPriceUsdMinor });
  }
  const sequence = await providerSequence();
  let lastError: unknown;
  for (const key of sequence) {
    const provider = providers[key];
    try {
      let service: CatalogService | undefined;
      if (key === input.preferredProvider) {
        const services = await provider.catalog(input.countryCode);
        service = services.find(item => item.id === input.serviceId && item.countryCode.toUpperCase() === input.countryCode.toUpperCase());
      } else {
        const services = await provider.catalog(input.countryCode);
        service = services.find(item => normalizedName(item.name) === normalizedName(input.serviceName) && item.countryCode.toUpperCase() === input.countryCode.toUpperCase());
      }
      if (!service || !service.available) { lastError = new ProviderError('Service unavailable on provider', true, false, 'service_unavailable'); continue; }
      const costUsd = providerCostUsdMinor(service, key);
      if (costUsd === null) { lastError = new ProviderError('Provider price currency cannot be safely compared', false, false, 'currency_unsupported'); continue; }
      if (costUsd > input.maxPriceUsdMinor) { lastError = new ProviderError('Fallback provider price exceeds the original provider quote', false, false, 'price_above_maximum'); continue; }
      return await provider.purchase({ serviceId: service.id, serviceName: service.name, countryCode: service.countryCode, maxPriceMinor: service.priceMinor });
    } catch (error) {
      lastError = error;
      if (error instanceof ProviderError && (error.ambiguous || (!error.retryable && !['not_configured', 'reseller_approval_required', 'service_allowlist_required', 'service_not_allowlisted', 'service_unavailable', 'country_unavailable', 'currency_unsupported', 'price_above_maximum'].includes(error.code)))) throw error;
    }
  }
  throw lastError instanceof ProviderError ? lastError : new ProviderError('All configured providers are unavailable', true, false, 'all_providers_unavailable');
}

export async function getProvider(providerName: string): Promise<SmsProvider> {
  if (providerName === 'juicysms') return juicySms;
  if (providerName === 'fivesim') return fiveSim;
  if (providerName === 'demo') {
    if (process.env.NODE_ENV === 'production') throw new ProviderError('Demo provider is disabled in production', false, false, 'demo_provider_disabled');
    return demoProvider;
  }
  if (providerName === 'smspool') return smsPool;
  throw new ProviderError('Unknown provider reference', false, false, 'unknown_provider');
}

export async function readProviderRouting() { return getProviderRouting(); }
