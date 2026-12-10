import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/db/pool';
import { encryptField } from '@/lib/security/field-encryption';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const H = { 'Cache-Control': 'no-store' };

/**
 * Uptime endpoint. `GET /api/health` is a cheap liveness check (always 200 while the app is up).
 * `GET /api/health?deep=1` also pings the database and returns 503 if it is unreachable — point your
 * uptime monitor at the deep check. Never returns secrets, only booleans.
 */
export async function GET(request: NextRequest) {
  const body: Record<string, unknown> = { ok: true, service: 'getotp', time: new Date().toISOString() };
  if (request.nextUrl.searchParams.get('deep') === '1') {
    const started = Date.now();
    try {
      await getPool().query('SELECT 1');
      body.database = { ok: true, latencyMs: Date.now() - started };
      // Setup report: booleans and counts only, never values.
      const [mig, rl] = await Promise.all([
        getPool().query<{ n: string }>('SELECT count(*) n FROM getotp_schema_migrations').catch(() => null),
        getPool().query<{ ok: boolean }>("SELECT to_regclass('public.auth_rate_limits') IS NOT NULL AS ok").catch(() => null),
      ]);
      let encryptionKeyValid = false; try { encryptField('x'); encryptionKeyValid = true; } catch { /* invalid or missing */ }
      body.setup = {
        migrationsApplied: mig ? Number(mig.rows[0].n) : 0,
        authTablesReady: Boolean(rl?.rows[0]?.ok),
        emailConfigured: Boolean(process.env.RESEND_API_KEY && process.env.AUTH_FROM_EMAIL),
        encryptionKeyValid,
        cronSecretSet: Boolean(process.env.CRON_SECRET),
        appUrlSet: Boolean(process.env.APP_URL),
      };
      const stale = await getPool().query<{ n: string }>("SELECT count(*) n FROM provider_reconciliation_tasks WHERE status='pending' AND created_at < now() - interval '30 minutes'").catch(() => null);
      if (stale) body.staleReconciliationTasks = Number(stale.rows[0].n);
    } catch {
      return NextResponse.json({ ok: false, service: 'getotp', database: { ok: false } }, { status: 503, headers: H });
    }
  }
  return NextResponse.json(body, { headers: H });
}
