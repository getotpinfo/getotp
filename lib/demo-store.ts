import type { ProviderOrder, SmsMessage } from './providers/types';
export type StoredOrder={id:string;serviceName:string;countryCode:string;phoneNumber:string;priceMinor:number;currency:string;status:string;createdAt:string;provider:string;providerOrderId:string;messages:SmsMessage[]};
type Store={orders:StoredOrder[];balanceMinor:number};
const g=globalThis as typeof globalThis & {__getotpStore?:Store};
export const store:Store=g.__getotpStore??(g.__getotpStore={orders:[],balanceMinor:0});
export function toPublicOrder(o:StoredOrder){return {id:o.id,serviceName:o.serviceName,countryCode:o.countryCode,phoneNumber:o.phoneNumber,priceMinor:o.priceMinor,currency:o.currency,status:o.status,createdAt:o.createdAt,messages:o.messages};}
export function storeProviderOrder(o:ProviderOrder):StoredOrder{return {id:`ord_${crypto.randomUUID()}`,serviceName:o.serviceName,countryCode:o.countryCode,phoneNumber:o.phoneNumber,priceMinor:o.priceMinor,currency:o.currency,status:o.status,createdAt:new Date().toISOString(),provider:o.provider,providerOrderId:o.providerOrderId,messages:[]};}
