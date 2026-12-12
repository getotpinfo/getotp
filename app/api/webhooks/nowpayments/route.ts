import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/db/pool';
import { creditVerifiedPayment } from '@/lib/payments/credit';
import { verifyNowPaymentsSignature } from '@/lib/payments/webhook-signatures';
import { nowPaymentsAmountSufficient } from '@/lib/payments/verification';
export const runtime='nodejs';
export const dynamic='force-dynamic';
type IpN={payment_id?:string|number;payment_status?:string;invoice_id?:string|number;order_id?:string;price_amount?:number|string;price_currency?:string;pay_amount?:number|string;actually_paid?:number|string;pay_currency?:string};
export async function POST(request:NextRequest){
  const apiKey=process.env.NOWPAYMENTS_API_KEY;const secret=process.env.NOWPAYMENTS_IPN_SECRET;const signature=request.headers.get('x-nowpayments-sig')||'';
  if(!apiKey||!secret||!signature)return NextResponse.json({error:'Invalid IPN signature.'},{status:401});
  const raw=await request.text();if(raw.length>1_000_000)return NextResponse.json({error:'Webhook payload is too large.'},{status:413});
  let event:IpN;try{event=JSON.parse(raw) as IpN;}catch{return NextResponse.json({error:'Invalid IPN payload.'},{status:400});}
  if(!verifyNowPaymentsSignature(event,signature,secret))return NextResponse.json({error:'Invalid IPN signature.'},{status:401});
  if(String(event.payment_status||'').toLowerCase()!=='finished')return NextResponse.json({received:true});
  if(!event.payment_id||!event.invoice_id||!event.order_id)return NextResponse.json({error:'Missing payment references.'},{status:400});
  try{
    const response=await fetch(`https://api.nowpayments.io/v1/payment/${encodeURIComponent(String(event.payment_id))}`,{headers:{'x-api-key':apiKey},cache:'no-store',signal:AbortSignal.timeout(10000)});
    const verified=await response.json().catch(()=>null) as IpN|null;
    if(!response.ok||!verified||String(verified.payment_id)!==String(event.payment_id)||String(verified.payment_status).toLowerCase()!=='finished'||verified.order_id!==event.order_id||String(verified.invoice_id)!==String(event.invoice_id))return NextResponse.json({error:'NOWPayments status verification is pending.'},{status:503});
    const amountMinor=Math.round(Number(verified.price_amount)*100);const currency=String(verified.price_currency||'').toUpperCase();
    if(!Number.isSafeInteger(amountMinor)||amountMinor<=0||currency!=='USD')return NextResponse.json({error:'Invalid payment amount or currency.'},{status:400});
    if(!verified.pay_currency || !nowPaymentsAmountSufficient(verified.pay_amount, verified.actually_paid))return NextResponse.json({error:'NOWPayments reports an underpaid or unverifiable settlement; no wallet credit was made.'},{status:409});
    const client=await getPool().connect();
    try{
      await client.query('BEGIN');
      const externalEventId=`${String(verified.payment_id)}:${String(verified.payment_status).toLowerCase()}`;
      const inserted=await client.query<{id:string}>(`INSERT INTO webhook_events(provider,external_event_id,event_type,processing_status) VALUES('nowpayments',$1,'payment.finished','received') ON CONFLICT(provider,external_event_id) DO NOTHING RETURNING id`,[externalEventId]);
      if(!inserted.rows[0]){await client.query('COMMIT');return NextResponse.json({received:true,duplicate:true});}
      const result=await client.query<{id:string;user_id:string;amount_minor:string;currency:string;status:string;provider_reference:string|null}>('SELECT id,user_id,amount_minor,currency,status,provider_reference FROM payments WHERE id=$1 AND provider=\'nowpayments\' FOR UPDATE',[verified.order_id]);
      const payment=result.rows[0];if(!payment){await client.query('ROLLBACK');return NextResponse.json({error:'Payment record not found.'},{status:404});}
      if((payment.provider_reference&&payment.provider_reference!==String(verified.invoice_id))||Number(payment.amount_minor)!==amountMinor||payment.currency.trim()!==currency){await client.query('ROLLBACK');return NextResponse.json({error:'Verified NOWPayments invoice does not match stored payment.'},{status:400});}
      if(!payment.provider_reference) await client.query('UPDATE payments SET provider_reference=$2 WHERE id=$1',[payment.id,String(verified.invoice_id)]);
      await creditVerifiedPayment(client,payment,'nowpayments',String(verified.invoice_id),String(verified.payment_id),'NOWPayments wallet deposit');
      await client.query("UPDATE webhook_events SET processing_status='processed',processed_at=now() WHERE id=$1",[inserted.rows[0].id]);
      await client.query('COMMIT');return NextResponse.json({received:true});
    }catch(error){await client.query('ROLLBACK').catch(()=>undefined);if(error instanceof Error&&error.message==='payment_not_eligible')return NextResponse.json({error:'Payment is not eligible for credit.'},{status:409});throw error;}finally{client.release();}
  }catch{return NextResponse.json({error:'Webhook processing is temporarily unavailable.'},{status:503});}
}
