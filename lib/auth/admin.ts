import { NextRequest } from 'next/server';
import { getUserForSessionToken, SESSION_COOKIE, type AuthUser } from '@/lib/auth';

import { hasAdminPermission, type AdminPermission } from './permissions';

export async function getUserWithPermission(request: NextRequest, permission: AdminPermission): Promise<AuthUser | null> {
  try {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    if (!token) return null;
    const user = await getUserForSessionToken(token);
    return user && hasAdminPermission(user.role, permission) ? user : null;
  } catch { return null; }
}

/** Resolve the administrator from the signed-in, database-backed session. */
export async function getAdminUser(request: NextRequest): Promise<AuthUser | null> {
  try {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    if (!token) return null;
    const user = await getUserForSessionToken(token);
    return user?.role === 'admin' ? user : null;
  } catch {
    return null;
  }
}

/** Cookie-authenticated mutations must originate from the configured app origin. */
export function hasTrustedOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const trusted = new URL(process.env.APP_URL || request.nextUrl.origin).origin;
    return new URL(origin).origin === trusted;
  } catch {
    return false;
  }
}
