import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/db/pool';
import { creditVerifiedPayment } from '@/lib/payments/credit';
import { verifyHmacHex } from '@/lib/payments/webhook-signatures';
export const runtime='nodejs';
export const dynamic='force-dynamic';
type Charge={id?:string;code?:string;status?:string;metadata?:{getotp_payment_id?:string};pricing?:{local?:{amount?:string;currency?:string}};timeline?:{status?:string}[]};
type Event={id?:string;type?:string;data?:{id?:string}};
export async function POST(request:NextRequest){
  const apiKey=process.env.COINBASE_COMMERCE_API_KEY;const secret=process.env.COINBASE_COMMERCE_WEBHOOK_SECRET;const signature=request.headers.get('x-cc-webhook-signature')||'';
  if(!apiKey||!secret||!signature)return NextResponse.json({error:'Invalid webhook signature.'},{status:401});
  const raw=await request.text();if(raw.length>1_000_000)return NextResponse.json({error:'Webhook payload is too large.'},{status:413});
  if(!verifyHmacHex(raw,signature,secret,'sha256'))return NextResponse.json({error:'Invalid webhook signature.'},{status:401});
  let event:Event;try{event=JSON.parse(raw) as Event;}catch{return NextResponse.json({error:'Invalid event payload.'},{status:400});}
  if(!event.id||!event.type)return NextResponse.json({error:'Invalid event payload.'},{status:400});
  if(event.type!=='charge:confirmed'&&event.type!=='charge:resolved')return NextResponse.json({received:true});
  const chargeId=event.data?.id;if(!chargeId)return NextResponse.json({error:'Missing charge ID.'},{status:400});
  try{
    const response=await fetch(`https://api.commerce.coinbase.com/charges/${encodeURIComponent(chargeId)}`,{headers:{'X-CC-Api-Key':apiKey,'X-CC-Version':'2018-03-22'},cache:'no-store',signal:AbortSignal.timeout(10000)});
    const body=await response.json().catch(()=>null) as {data?:Charge}|null;const charge=body?.data;
    const completed=charge?.status?.toUpperCase()==='COMPLETED'||charge?.timeline?.some(t=>t.status?.toUpperCase()==='COMPLETED');
    if(!response.ok||!charge?.id||charge.id!==chargeId||!completed||!charge.metadata?.getotp_payment_id||!charge.pricing?.local?.amount||!charge.pricing.local.currency)return NextResponse.json({error:'Coinbase Commerce charge verification is pending.'},{status:503});
    const amountMinor=Math.round(Number(charge.pricing.local.amount)*100);const currency=charge.pricing.local.currency.toUpperCase();
    if(!Number.isSafeInteger(amountMinor)||amountMinor<=0||currency!=='USD')return NextResponse.json({error:'Invalid charge amount or currency.'},{status:400});
    const client=await getPool().connect();
    try{
      await client.query('BEGIN');
      const eventInsert=await client.query<{id:string}>(`INSERT INTO webhook_events(provider,external_event_id,event_type,processing_status) VALUES('coinbase_commerce',$1,$2,'received') ON CONFLICT(provider,external_event_id) DO NOTHING RETURNING id`,[event.id,event.type]);
      if(!eventInsert.rows[0]){await client.query('COMMIT');return NextResponse.json({received:true,duplicate:true});}
      const result=await client.query<{id:string;user_id:string;amount_minor:string;currency:string;status:string;provider_reference:string|null}>('SELECT id,user_id,amount_minor,currency,status,provider_reference FROM payments WHERE id=$1 AND provider=\'coinbase_commerce\' FOR UPDATE',[charge.metadata.getotp_payment_id]);
      const payment=result.rows[0];if(!payment){await client.query('ROLLBACK');return NextResponse.json({error:'Payment record not found.'},{status:404});}
      if((payment.provider_reference&&payment.provider_reference!==charge.id)||Number(payment.amount_minor)!==amountMinor||payment.currency.trim()!==currency){await client.query('ROLLBACK');return NextResponse.json({error:'Verified Coinbase charge does not match stored payment.'},{status:400});}
      if(!payment.provider_reference) await client.query('UPDATE payments SET provider_reference=$2 WHERE id=$1',[payment.id,charge.id]);
      await creditVerifiedPayment(client,payment,'coinbase_commerce',charge.id,charge.code||charge.id,'Coinbase Commerce wallet deposit');
      await client.query("UPDATE webhook_events SET processing_status='processed',processed_at=now() WHERE id=$1",[eventInsert.rows[0].id]);
      await client.query('COMMIT');return NextResponse.json({received:true});
    }catch(error){await client.query('ROLLBACK').catch(()=>undefined);if(error instanceof Error&&error.message==='payment_not_eligible')return NextResponse.json({error:'Payment is not eligible for credit.'},{status:409});throw error;}finally{client.release();}
  }catch{return NextResponse.json({error:'Webhook processing is temporarily unavailable.'},{status:503});}
}
