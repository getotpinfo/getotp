import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/db/pool';
import { clearSessionCookie, SESSION_COOKIE, hashToken } from '@/lib/auth';
export const runtime='nodejs';
export async function POST(request:NextRequest){
 const token=request.cookies.get(SESSION_COOKIE)?.value;
 if(token){try{await getPool().query('UPDATE auth_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL',[hashToken(token)]);}catch{/* Cookie is still cleared if storage is temporarily unavailable. */}}
 const response=NextResponse.json({ok:true});clearSessionCookie(response);return response;
}
