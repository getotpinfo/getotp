import { NextRequest, NextResponse } from 'next/server';
import { getUserForSessionToken, SESSION_COOKIE, type AuthUser } from '@/lib/auth';
import { hasTrustedOrigin } from '@/lib/auth/admin';

export const NO_STORE = { 'Cache-Control': 'no-store' };

/** Resolve the signed-in customer from the session cookie, or null. */
export async function getSignedInUser(request: NextRequest): Promise<AuthUser | null> {
  try { return await getUserForSessionToken(request.cookies.get(SESSION_COOKIE)?.value); } catch { return null; }
}

export const unauthorized = () => NextResponse.json({ error: 'Please sign in to continue.' }, { status: 401, headers: NO_STORE });
export const badOrigin = () => NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403, headers: NO_STORE });
export const unavailable = (what: string) => NextResponse.json({ error: `${what} is temporarily unavailable.` }, { status: 503, headers: NO_STORE });
export { hasTrustedOrigin };
