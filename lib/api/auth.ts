import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/db/pool';
import { hashToken } from '@/lib/auth';
import { consumeAuthAttempt } from '@/lib/auth/rate-limit';

export const API_SCOPES = ['catalog:read', 'balance:read', 'orders:read', 'orders:write'] as const;
export type ApiScope = (typeof API_SCOPES)[number];
export type ApiPrincipal = { keyId: string; userId: string; scopes: string[] };

const json = (status: number, error: string, extra: Record<string, string> = {}) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store', ...extra } });

/**
 * Authenticate `Authorization: Bearer gotp_live_…`. Keys are stored as SHA-256 hashes, are scoped, and are
 * rate limited (120 requests/minute/key). Returns a principal or a ready-to-send error response.
 */
export async function authenticateApiKey(request: NextRequest, scope: ApiScope): Promise<ApiPrincipal | NextResponse> {
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token.startsWith('gotp_live_') || token.length > 200) return json(401, 'Missing or invalid API key. Send "Authorization: Bearer gotp_live_…".');
  try {
    const r = await getPool().query<{ id: string; user_id: string; scopes: string[] }>(
      `SELECT k.id,k.user_id,k.scopes FROM api_keys k JOIN users u ON u.id=k.user_id
        WHERE k.key_hash=$1 AND k.revoked_at IS NULL AND u.status='active' AND u.email_verified_at IS NOT NULL LIMIT 1`, [hashToken(token)]);
    const key = r.rows[0];
    if (!key) return json(401, 'Missing or invalid API key. Send "Authorization: Bearer gotp_live_…".');
    if (!key.scopes.includes(scope)) return json(403, `This API key does not have the "${scope}" scope.`);
    const limit = await consumeAuthAttempt(`api-key:${key.id}`, 120, 60, 60);
    if (!limit.allowed) return json(429, 'Rate limit exceeded (120 requests per minute).', { 'Retry-After': '60' });
    await getPool().query("UPDATE api_keys SET last_used_at=now() WHERE id=$1 AND (last_used_at IS NULL OR last_used_at < now() - interval '1 minute')", [key.id]);
    return { keyId: key.id, userId: key.user_id, scopes: key.scopes };
  } catch { return json(503, 'The API is temporarily unavailable.'); }
}
export const isResponse = (v: ApiPrincipal | NextResponse): v is NextResponse => v instanceof NextResponse;
