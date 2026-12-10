import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/db/pool';
import { creditVerifiedPayment } from '@/lib/payments/credit';
import { getPayPalAccessToken, paypalApiBase } from '@/lib/payments/paypal';
export const runtime='nodejs';
export const dynamic='force-dynamic';
type PayPalEvent={id?:string;event_type?:string;resource?:{id?:string;status?:string;amount?:{value?:string;currency_code?:string};supplementary_data?:{related_ids?:{order_id?:string}}}};
export async function POST(request:NextRequest){
  const webhookId=process.env.PAYPAL_WEBHOOK_ID;
  if(!webhookId) return NextResponse.json({error:'Webhook verification is not configured.'},{status:503});
  const rawBody=await request.text();
  if(rawBody.length>1_000_000) return NextResponse.json({error:'Webhook payload is too large.'},{status:413});
  let event:PayPalEvent;
  try{event=JSON.parse(rawBody) as PayPalEvent;}catch{return NextResponse.json({error:'Invalid event payload.'},{status:400});}
  const header=(name:string)=>request.headers.get(name)||'';
  const required={transmission_id:header('paypal-transmission-id'),transmission_time:header('paypal-transmission-time'),cert_url:header('paypal-cert-url'),auth_algo:header('paypal-auth-algo'),transmission_sig:header('paypal-transmission-sig')};
  if(Object.values(required).some(v=>!v)) return NextResponse.json({error:'Missing PayPal signature headers.'},{status:401});
  try{
    const token=await getPayPalAccessToken();
    const verify=await fetch(`${paypalApiBase()}/v1/notifications/verify-webhook-signature`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({...required,webhook_id:webhookId,webhook_event:event}),cache:'no-store',signal:AbortSignal.timeout(10000)});
    const verified=await verify.json().catch(()=>null) as {verification_status?:string}|null;
    if(!verify.ok||verified?.verification_status!=='SUCCESS') return NextResponse.json({error:'Invalid webhook signature.'},{status:401});
  }catch{return NextResponse.json({error:'Webhook verification is temporarily unavailable.'},{status:503});}
  if(!event.id||!event.event_type) return NextResponse.json({error:'Invalid event payload.'},{status:400});
  if(event.event_type!=='PAYMENT.CAPTURE.COMPLETED') return NextResponse.json({received:true});
  const capture=event.resource; const orderId=capture?.supplementary_data?.related_ids?.order_id;
  if(!capture?.id||capture.status!=='COMPLETED'||!orderId||!capture.amount?.value||!capture.amount.currency_code) return NextResponse.json({error:'Invalid capture event.'},{status:400});
  try{
    const token=await getPayPalAccessToken();
    const response=await fetch(`${paypalApiBase()}/v2/checkout/orders/${encodeURIComponent(orderId)}`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal:AbortSignal.timeout(10000)});
    const order=await response.json().catch(()=>null) as {id?:string;status?:string;purchase_units?:{custom_id?:string;amount?:{currency_code?:string;value?:string};payments?:{captures?:{id?:string;status?:string;amount?:{currency_code?:string;value?:string}}[]}}[]}|null;
    if(!response.ok||order?.id!==orderId||order.status!=='COMPLETED') return NextResponse.json({error:'PayPal order verification is pending.'},{status:503});
    const unit=order.purchase_units?.[0]; const orderCapture=unit?.payments?.captures?.find(item=>item.id===capture.id);
    if(!unit?.custom_id||!orderCapture||orderCapture.status!=='COMPLETED'||orderCapture.amount?.currency_code!=='USD'||capture.amount.currency_code!=='USD'||orderCapture.amount.value!==capture.amount.value) return NextResponse.json({error:'PayPal capture details do not match verified order.'},{status:400});
    const amountMinor=Math.round(Number(orderCapture.amount.value)*100);
    if(!Number.isSafeInteger(amountMinor)||amountMinor<=0) return NextResponse.json({error:'Invalid payment amount.'},{status:400});
    const client=await getPool().connect();
    try{
      await client.query('BEGIN');
      const insertedEvent=await client.query<{id:string}>(`INSERT INTO webhook_events (provider,external_event_id,event_type,processing_status) VALUES ('paypal',$1,$2,'received') ON CONFLICT (provider,external_event_id) DO NOTHING RETURNING id`,[event.id,event.event_type]);
      if(!insertedEvent.rows[0]){await client.query('COMMIT');return NextResponse.json({received:true,duplicate:true});}
      const result=await client.query<{id:string;user_id:string;amount_minor:string;currency:string;status:string;provider_reference:string|null}>('SELECT id,user_id,amount_minor,currency,status,provider_reference FROM payments WHERE id=$1 AND provider=\'paypal\' FOR UPDATE',[unit.custom_id]);
      const payment=result.rows[0];
      if(!payment){await client.query('ROLLBACK');return NextResponse.json({error:'Payment record not found.'},{status:404});}
      if((payment.provider_reference&&payment.provider_reference!==orderId)||Number(payment.amount_minor)!==amountMinor||payment.currency.trim()!=='USD'){await client.query('ROLLBACK');return NextResponse.json({error:'Verified PayPal payment does not match stored payment.'},{status:400});}
      if(payment.status==='paid'){await client.query("UPDATE webhook_events SET processing_status='processed',processed_at=now() WHERE id=$1",[insertedEvent.rows[0].id]);await client.query('COMMIT');return NextResponse.json({received:true,duplicate:true});}
      if(payment.status!=='pending'){await client.query('ROLLBACK');return NextResponse.json({error:'Payment is not eligible for credit.'},{status:409});}
      await creditVerifiedPayment(client,payment,'paypal',orderId,capture.id,'PayPal wallet deposit');
      await client.query("UPDATE webhook_events SET processing_status='processed',processed_at=now() WHERE id=$1",[insertedEvent.rows[0].id]);
      await client.query('COMMIT');return NextResponse.json({received:true});
    }catch(error){await client.query('ROLLBACK').catch(()=>undefined);throw error;}finally{client.release();}
  }catch{return NextResponse.json({error:'Webhook processing is temporarily unavailable.'},{status:503});}
}
