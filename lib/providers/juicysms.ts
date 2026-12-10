import { CatalogService, ProviderError, ProviderOrder, SmsMessage, SmsProvider } from './types';
const BASE=(process.env.JUICYSMS_BASE_URL || 'https://juicysms.com/api/v2').replace(/\/$/,'');
async function request(path:string, method='GET', body?:Record<string,unknown>) {
  const key=process.env.JUICYSMS_API_KEY; if(!key) throw new ProviderError('Fallback provider is not configured',false,false,'not_configured');
  let res:Response; try { res=await fetch(`${BASE}${path}`,{method,headers:{authorization:`Bearer ${key}`,'content-type':'application/json'},body:body?JSON.stringify(body):undefined,cache:'no-store',signal:AbortSignal.timeout(12000)}); }
  catch { throw new ProviderError('Fallback provider request failed',true,method==='POST','network_error'); }
  const data=await res.json().catch(()=>({}));
  if(!res.ok) { const code=String(data.code||'').toLowerCase(); const retryable=res.status>=500||res.status===429||['out_of_stock','price_above_maximum'].includes(code); throw new ProviderError('Fallback provider rejected the request',retryable,false,code||`http_${res.status}`); }
  return data;
}
export const juicySms:SmsProvider={
 name:'juicysms',
 async catalog(countryCode) { const q=countryCode?`?country=${encodeURIComponent(countryCode)}`:''; const data=await request(`/services${q}`); const rows=Array.isArray(data.data)?data.data:(Array.isArray(data)?data:[]); return rows.map((r:any)=>({id:String(r.id),name:String(r.name||r.service||'Service'),country:String(r.country||countryCode||''),countryCode:String(r.country_iso||r.country||countryCode||''),priceMinor:Number(r.price?.amount_minor??Math.round(Number(r.price?.amount??r.price??0)*100)),currency:String(r.price?.currency||'EUR'),available:true})); },
 async purchase(input) { const data=await request('/orders','POST',{service_id:Number(input.serviceId),country:input.countryCode,max_price:(input.maxPriceMinor/100).toFixed(2)}); const o=data.order||data; if(!o.id||!o.phone_number) throw new ProviderError('Unrecognized allocation response',false,true,'ambiguous_response'); return {providerOrderId:String(o.id),phoneNumber:String(o.phone_number),serviceName:input.serviceName,countryCode:String(o.country_iso||input.countryCode),priceMinor:Number(o.price?.amount_minor??input.maxPriceMinor),currency:String(o.price?.currency||'EUR'),expiresAt:o.expires_at,status:'active',provider:'juicysms'}; },
 async getMessages(orderId) { const data=await request(`/orders/${encodeURIComponent(orderId)}/messages`); return (data.data||[]).map((m:any)=>({id:String(m.id),sender:m.sender,body:String(m.text||''),code:m.code?String(m.code):undefined,receivedAt:String(m.received_at||new Date().toISOString())})); },
 async getStatus(orderId) { const data=await request(`/orders/${encodeURIComponent(orderId)}`); const s=String((data.order||data).status||'pending'); return s==='completed'?'completed':s==='canceled'?'cancelled':s==='expired'?'expired':s==='failed'?'failed':'active'; },
 async cancel(orderId) { await request(`/orders/${encodeURIComponent(orderId)}/cancel`,'POST',{}); return true; }
};
