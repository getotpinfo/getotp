import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserForSessionToken, SESSION_COOKIE } from '@/lib/auth';
import { hasTrustedOrigin } from '@/lib/auth/admin';
import { getPool } from '@/lib/db/pool';
import { getPayPalAccessToken, paypalApiBase } from '@/lib/payments/paypal';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const schema=z.object({paymentId:z.string().uuid(),orderId:z.string().min(5).max(64)});
export async function POST(request:NextRequest){
  if(!hasTrustedOrigin(request)) return NextResponse.json({error:'Request origin is not allowed.'},{status:403});
  const user=await getUserForSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if(!user) return NextResponse.json({error:'Please sign in.'},{status:401});
  const parsed=schema.safeParse(await request.json().catch(()=>null));
  if(!parsed.success) return NextResponse.json({error:'Invalid PayPal return details.'},{status:400});
  try{
    const found=await getPool().query<{id:string;provider_reference:string|null;status:string}>('SELECT id,provider_reference,status FROM payments WHERE id=$1 AND user_id=$2 AND provider=\'paypal\'',[parsed.data.paymentId,user.id]);
    const payment=found.rows[0];
    if(!payment || payment.provider_reference!==parsed.data.orderId) return NextResponse.json({error:'Payment not found.'},{status:404});
    if(payment.status==='paid') return NextResponse.json({status:'paid'});
    if(payment.status!=='pending') return NextResponse.json({error:'Payment is not eligible for capture.'},{status:409});
    const token=await getPayPalAccessToken();
    const response=await fetch(`${paypalApiBase()}/v2/checkout/orders/${encodeURIComponent(parsed.data.orderId)}/capture`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json','PayPal-Request-Id':createHash('sha256').update(`capture:${payment.id}`).digest('hex').slice(0,32)},body:'{}',cache:'no-store',signal:AbortSignal.timeout(12000)});
    const payload=await response.json().catch(()=>null) as {id?:string;status?:string}|null;
    if(!response.ok || payload?.status!=='COMPLETED') return NextResponse.json({error:'PayPal has not confirmed capture. Wallet credit waits for verified webhook processing.'},{status:503});
    return NextResponse.json({status:'processing',message:'Capture completed; wallet credit will follow verified PayPal webhook processing.'},{headers:{'Cache-Control':'no-store'}});
  }catch{return NextResponse.json({error:'PayPal capture is temporarily unavailable.'},{status:503});}
}
