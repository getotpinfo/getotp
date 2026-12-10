import { createHash } from 'node:crypto';
import { getPool } from '@/lib/db/pool';

/** Database-backed, serverless-safe fixed-window limiter. Bucket identifiers are hashed before persistence. */
export async function consumeAuthAttempt(bucket: string, maxAttempts: number, windowSeconds = 900, blockSeconds = 900) {
  const key = createHash('sha256').update(bucket).digest('hex');
  const result = await getPool().query<{ attempts: number; blocked_until: Date | null }>(
    `INSERT INTO auth_rate_limits (bucket_key, attempts, window_started_at, blocked_until)
     VALUES ($1, 1, now(), NULL)
     ON CONFLICT (bucket_key) DO UPDATE SET
       attempts = CASE WHEN auth_rate_limits.window_started_at < now() - make_interval(secs => $2::int) THEN 1 ELSE auth_rate_limits.attempts + 1 END,
       window_started_at = CASE WHEN auth_rate_limits.window_started_at < now() - make_interval(secs => $2::int) THEN now() ELSE auth_rate_limits.window_started_at END,
       blocked_until = CASE
         WHEN auth_rate_limits.window_started_at < now() - make_interval(secs => $2::int) THEN NULL
         WHEN auth_rate_limits.attempts + 1 >= $3 THEN now() + make_interval(secs => $4::int)
         ELSE auth_rate_limits.blocked_until END
     RETURNING attempts, blocked_until`, [key, windowSeconds, maxAttempts, blockSeconds]);
  const row = result.rows[0];
  return { allowed: !row.blocked_until || new Date(row.blocked_until).getTime() <= Date.now(), remaining: Math.max(0, maxAttempts - Number(row.attempts)) };
}

export function requestIp(request: Request) {
  // On Vercel this header is populated by the edge proxy; never use it for authorization.
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}
