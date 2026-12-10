import { CatalogService, ProviderError, ProviderOrder, SmsMessage, SmsProvider } from './types';
const BASE = (process.env.SMSPOOL_BASE_URL || 'https://api.smspool.net').replace(/\/$/, '');
async function post(path: string, values: Record<string,string>, timeout = 10000): Promise<any> {
  const key = process.env.SMSPOOL_API_KEY;
  if (!key) throw new ProviderError('Primary provider is not configured', false, false, 'not_configured');
  const form = new URLSearchParams({ key, ...values });
  let response: Response;
  try { response = await fetch(`${BASE}${path}`, { method:'POST', headers:{'content-type':'application/x-www-form-urlencoded'}, body:form, cache:'no-store', signal:AbortSignal.timeout(timeout) }); }
  catch { throw new ProviderError('Primary provider request failed', true, path.includes('/purchase/'), 'network_error'); }
  if (!response.ok) {
    const purchasePath = path.includes('/purchase/');
    const ambiguous = purchasePath && (response.status >= 500 || response.status === 408);
    throw new ProviderError('Primary provider unavailable', response.status >= 500 || response.status === 429, ambiguous, `http_${response.status}`);
  }
  let data:any; try { data = await response.json(); } catch { throw new ProviderError('Invalid provider response', false, path.includes('/purchase/')); }
  if (data?.success === 0 || data?.success === false) {
    const type = String(data.type || data.message || 'provider_error').toUpperCase();
    const safeRetry = ['OUT_OF_STOCK','PRICE_NOT_FOUND','NO_PHONE_AVAILABLE','NO_STOCK','TEMPORARY_ERROR'].some(x => type.includes(x));
    throw new ProviderError('Primary provider rejected the request', safeRetry, false, type.toLowerCase());
  }
  return data;
}
export const smsPool: SmsProvider = {
  name:'smspool',
  async catalog(countryCode) {
    // SMSPool catalog endpoints have multiple response shapes across account/API versions.
    const data = await post('/request/pricing', countryCode ? { country: countryCode } : {});
    const rows = Array.isArray(data) ? data : (data.data || data.services || data.pricing || []);
    return rows.map((r:any) => ({ id:String(r.service_id ?? r.service ?? r.id ?? r.name), name:String(r.service_name ?? r.name ?? r.service ?? 'Service'), country:String(r.country_name ?? r.country ?? countryCode ?? ''), countryCode:String(r.country_code ?? countryCode ?? ''), priceMinor:Math.round(Number(r.cost ?? r.price ?? 0)*100), currency:'USD', available:Number(r.stock ?? r.available ?? 1)>0 }));
  },
  async purchase(input) {
    const data = await post('/purchase/sms', { country:input.countryCode, service:input.serviceId, max_price:(input.maxPriceMinor/100).toFixed(2), pricing_option:'0', activation_type:'SMS' }, 15000);
    if (!data.number || !data.order_id) throw new ProviderError('Unrecognized allocation response', false, true, 'ambiguous_response');
    return { providerOrderId:String(data.order_id), phoneNumber:`+${String(data.number)}`, serviceName:input.serviceName, countryCode:input.countryCode, priceMinor:Number(data.cost_in_cents ?? Math.round(Number(data.cost ?? 0)*100)), currency:'USD', expiresAt:data.expiration ? new Date(Number(data.expiration)*1000).toISOString() : undefined, status:'active', provider:'smspool' };
  },
  async getMessages(orderId) {
    const data = await post('/sms/check', { orderid:orderId });
    const body = data.sms ?? data.message ?? data.messages ?? '';
    if (!body || typeof body !== 'string') return [];
    const code = body.match(/\b\d[\d -]{3,8}\d\b/)?.[0]?.replace(/\D/g,'');
    return [{ id:`${orderId}-sms`, sender: data.sender, body, code, receivedAt:new Date().toISOString() }];
  },
  async getStatus(orderId) {
    const data = await post('/sms/check', { orderid:orderId });
    const status=String(data.status ?? data.type ?? '').toLowerCase();
    if (data.sms || status.includes('complete') || status.includes('success')) return 'completed';
    if (status.includes('cancel')) return 'cancelled'; if(status.includes('expir')) return 'expired'; return 'active';
  },
  async cancel(orderId) { const data=await post('/sms/cancel',{orderid:orderId}); return data.success === 1 || data.success === true; }
};
