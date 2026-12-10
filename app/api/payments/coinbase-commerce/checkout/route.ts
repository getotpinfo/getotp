import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserForSessionToken, SESSION_COOKIE } from '@/lib/auth';
import { hasTrustedOrigin } from '@/lib/auth/admin';
import { getPool } from '@/lib/db/pool';
import { consumeAuthAttempt, requestIp } from '@/lib/auth/rate-limit';
import { readPublicEnabledMethods } from '@/lib/payments/persistence';
import { readMinimumDepositMinor } from '@/lib/payments/minimum-deposit';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const schema=z.object({amountMinor:z.number().int().min(1).max(1_000_000)});
const base='https://api.commerce.coinbase.com';
export async function POST(request:NextRequest){
  if(!hasTrustedOrigin(request)) return NextResponse.json({error:'Request origin is not allowed.'},{status:403});
  const user=await getUserForSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if(!user) return NextResponse.json({error:'Please sign in before adding funds.'},{status:401});
  try{const a=await consumeAuthAttempt(`coinbase-user:${user.id}`,8,900,900);const b=await consumeAuthAttempt(`coinbase-ip:${requestIp(request)}`,16,900,900);if(!a.allowed||!b.allowed)return NextResponse.json({error:'Too many checkout attempts.'},{status:429,headers:{'Retry-After':'900'}});}catch{return NextResponse.json({error:'Checkout is temporarily unavailable.'},{status:503});}
  const key=request.headers.get('idempotency-key')?.trim();
  if(!key||key.length<16||key.length>128||!/^[A-Za-z0-9._:-]+$/.test(key))return NextResponse.json({error:'A valid Idempotency-Key header is required.'},{status:400});
  const parsed=schema.safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return NextResponse.json({error:'Choose a deposit amount between $10 and $10,000.'},{status:400});
  let minimumDepositMinor: number;
  try { minimumDepositMinor = await readMinimumDepositMinor(); } catch { return NextResponse.json({ error: 'Deposit policy is temporarily unavailable.' }, { status: 503 }); }
  if (parsed.data.amountMinor < minimumDepositMinor) return NextResponse.json({ error: `The minimum deposit is $${(minimumDepositMinor / 100).toFixed(2)} USD.`, minimumDepositMinor }, { status: 400 });
  const apiKey=process.env.COINBASE_COMMERCE_API_KEY;
  if(!apiKey)return NextResponse.json({error:'This payment method is unavailable.'},{status:503});
  try{
    const enabled=await readPublicEnabledMethods();if(!enabled.some(m=>m.id==='coinbase_commerce'))return NextResponse.json({error:'This payment method is unavailable.'},{status:503});
    const idem=`coinbase_commerce:${user.id}:${key}`;const pool=getPool();
    const existing=await pool.query<{id:string;status:string;amount_minor:string;provider_checkout_url:string|null}>('SELECT id,status,amount_minor,provider_checkout_url FROM payments WHERE idempotency_key=$1',[idem]);
    if(existing.rows[0]){const p=existing.rows[0];if(Number(p.amount_minor)!==parsed.data.amountMinor)return NextResponse.json({error:'This idempotency key was already used for a different amount.'},{status:409});if(p.status==='paid')return NextResponse.json({paymentId:p.id,status:'paid'});if(p.status==='failed'||p.status==='cancelled')return NextResponse.json({paymentId:p.id,status:p.status},{status:409});if(p.provider_checkout_url)return NextResponse.json({paymentId:p.id,checkoutUrl:p.provider_checkout_url,status:p.status});return NextResponse.json({paymentId:p.id,status:p.status,message:'Checkout initialization is being reconciled.'},{status:202});}
    const inserted=await pool.query<{id:string}>(`INSERT INTO payments (user_id,provider,amount_minor,currency,status,idempotency_key) VALUES ($1,'coinbase_commerce',$2,'USD','pending',$3) RETURNING id`,[user.id,parsed.data.amountMinor,idem]);
    const paymentId=inserted.rows[0].id;const app=(process.env.APP_URL||request.nextUrl.origin).replace(/\/$/,'');
    let response:Response;try{response=await fetch(`${base}/charges`,{method:'POST',headers:{'X-CC-Api-Key':apiKey,'X-CC-Version':'2018-03-22','Content-Type':'application/json'},body:JSON.stringify({name:'getotp wallet deposit',description:'Wallet deposit',pricing_type:'fixed_price',local_price:{amount:(parsed.data.amountMinor/100).toFixed(2),currency:'USD'},metadata:{getotp_payment_id:paymentId},redirect_url:`${app}/dashboard/top-up?payment=${encodeURIComponent(paymentId)}&checkout=return`,cancel_url:`${app}/dashboard/top-up?payment=${encodeURIComponent(paymentId)}&checkout=cancelled`}),cache:'no-store',signal:AbortSignal.timeout(12000)});}catch{await pool.query(`INSERT INTO payment_reconciliation_tasks(payment_id,reason) VALUES($1,'Coinbase Commerce charge creation outcome is unknown') ON CONFLICT(payment_id) DO NOTHING`,[paymentId]);return NextResponse.json({paymentId,status:'pending',message:'Checkout creation is being reconciled.'},{status:202});}
    const payload=await response.json().catch(()=>null) as {data?:{id?:string;hosted_url?:string}}|null;const charge=payload?.data;
    if(!response.ok||!charge?.id||!charge.hosted_url){await pool.query("UPDATE payments SET status='failed',updated_at=now() WHERE id=$1 AND status='pending'",[paymentId]);return NextResponse.json({error:'Coinbase Commerce checkout could not be initialized.'},{status:503});}
    let url:URL;try{url=new URL(charge.hosted_url);}catch{url=new URL('https://invalid.local');}
    if(url.protocol!=='https:'||url.hostname!=='commerce.coinbase.com'){await pool.query("UPDATE payments SET status='failed',updated_at=now() WHERE id=$1 AND status='pending'",[paymentId]);return NextResponse.json({error:'Coinbase returned an invalid checkout destination.'},{status:503});}
    await pool.query('UPDATE payments SET provider_reference=$2,provider_checkout_url=$3,updated_at=now() WHERE id=$1',[paymentId,charge.id,url.toString()]);
    await pool.query(`INSERT INTO payment_reconciliation_tasks(payment_id,reason) VALUES($1,'Awaiting Coinbase Commerce webhook; periodic provider verification enabled') ON CONFLICT(payment_id) DO NOTHING`, [paymentId]);
    return NextResponse.json({paymentId,checkoutUrl:url.toString(),status:'pending'},{headers:{'Cache-Control':'no-store'}});
  }catch{return NextResponse.json({error:'Checkout is temporarily unavailable.'},{status:503});}
}
