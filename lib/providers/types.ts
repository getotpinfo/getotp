export type CatalogService = { id: string; name: string; country: string; countryCode: string; priceMinor: number; currency: string; available: boolean; dialCode?: string };
export type ProviderOrder = { providerOrderId: string; phoneNumber: string; serviceName: string; countryCode: string; priceMinor: number; currency: string; expiresAt?: string; status: 'active'|'pending'|'completed'|'cancelled'|'expired'|'failed'; provider: 'smspool'|'juicysms'|'fivesim'|'demo' };
export type SmsMessage = { id: string; sender?: string; body: string; code?: string; receivedAt: string };
export interface SmsProvider {
  readonly name: 'smspool'|'juicysms'|'fivesim'|'demo';
  catalog(countryCode?: string): Promise<CatalogService[]>;
  purchase(input: { serviceId: string; serviceName: string; countryCode: string; maxPriceMinor: number }): Promise<ProviderOrder>;
  getMessages(orderId: string): Promise<SmsMessage[]>;
  getStatus(orderId: string): Promise<ProviderOrder['status']>;
  cancel(orderId: string): Promise<boolean>;
}
export class ProviderError extends Error {
  readonly retryable: boolean;
  readonly ambiguous: boolean;
  readonly code: string;
  constructor(message: string, retryable: boolean, ambiguous = false, code = 'provider_error') {
    super(message); this.name = 'ProviderError'; this.retryable = retryable; this.ambiguous = ambiguous; this.code = code;
  }
}
