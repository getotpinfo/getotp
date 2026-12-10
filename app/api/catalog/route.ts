import { NextRequest, NextResponse } from 'next/server';
import { catalog, ProviderError } from '@/lib/providers';
import { readActiveCustomCountries } from '@/lib/custom-catalog';
export const dynamic='force-dynamic';
export async function GET(req:NextRequest){
 const country=(req.nextUrl.searchParams.get('country')||undefined)?.toUpperCase();
 try { const [services,countries]=await Promise.all([catalog(country),readActiveCustomCountries()]); return NextResponse.json({services,countries,asOf:new Date().toISOString()},{headers:{'Cache-Control':'no-store'}}); }
 catch(e){ const error=e instanceof ProviderError?e.code:'catalog_unavailable'; return NextResponse.json({error:'Service catalog is temporarily unavailable.',code:error},{status:503}); }
}
