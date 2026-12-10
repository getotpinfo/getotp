import { NextRequest, NextResponse } from 'next/server';
import type { PoolClient } from 'pg';
import { getPool } from '@/lib/db/pool';
import { hashToken } from '@/lib/auth';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:NextRequest){
 const token=request.nextUrl.searchParams.get('token');
 if(!token||token.length>256)return NextResponse.redirect(new URL('/login?verified=invalid',request.url));
 let client:PoolClient|undefined;
 try{
  client=await getPool().connect();
  await client.query('BEGIN');
  const found=await client.query<{user_id:string}>('SELECT user_id FROM email_verification_tokens WHERE token_hash=$1 AND expires_at>now() AND consumed_at IS NULL FOR UPDATE',[hashToken(token)]);
  if(!found.rows[0]){await client.query('ROLLBACK');return NextResponse.redirect(new URL('/login?verified=invalid',request.url));}
  await client.query("UPDATE users SET email_verified_at=now(),status='active',updated_at=now() WHERE id=$1",[found.rows[0].user_id]);
  await client.query("INSERT INTO wallets (user_id,currency) VALUES ($1,'USD') ON CONFLICT (user_id) DO NOTHING",[found.rows[0].user_id]);
  await client.query('UPDATE email_verification_tokens SET consumed_at=now() WHERE token_hash=$1',[hashToken(token)]);
  await client.query('COMMIT');return NextResponse.redirect(new URL('/login?verified=success',request.url));
 }catch{await client?.query('ROLLBACK').catch(()=>undefined);return NextResponse.redirect(new URL('/login?verified=error',request.url));}finally{client?.release();}
}
