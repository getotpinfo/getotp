/**
 * Minimal, dependency-free error reporting to Sentry (or any Sentry-compatible endpoint) via the envelope API.
 * Enabled only when SENTRY_DSN is set. Reports the error name/message/stack plus the request method and path —
 * never headers, cookies, bodies or query strings (which can contain tokens or personal data).
 */
export function parseDsn(dsn: string): { url: string; key: string } | null {
  try {
    const u = new URL(dsn);
    const project = u.pathname.replace(/^\/+|\/+$/g, '').split('/').pop();
    if (!u.username || !project) return null;
    return { url: `${u.protocol}//${u.host}/api/${project}/envelope/?sentry_key=${u.username}&sentry_version=7`, key: u.username };
  } catch { return null; }
}

export function buildEnvelope(dsn: string, err: { name?: string; message?: string; stack?: string }, request: { method?: string; path?: string }, environment: string, eventId = crypto.randomUUID().replace(/-/g, '')) {
  const path = (request.path ?? '').split('?')[0].slice(0, 200);
  const event = {
    event_id: eventId, timestamp: Date.now() / 1000, platform: 'node', level: 'error', environment,
    exception: { values: [{ type: err.name || 'Error', value: String(err.message ?? '').slice(0, 500), stacktrace: undefined }] },
    extra: { stack: String(err.stack ?? '').slice(0, 4000) },
    request: { method: request.method, url: path },
    tags: { route: path },
  };
  return [JSON.stringify({ event_id: eventId, dsn, sent_at: new Date().toISOString() }), JSON.stringify({ type: 'event' }), JSON.stringify(event)].join('\n');
}

export async function reportError(err: unknown, request: { method?: string; path?: string }) {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  const parsed = parseDsn(dsn);
  if (!parsed) return;
  const e = err instanceof Error ? err : new Error(String(err));
  try {
    await fetch(parsed.url, { method: 'POST', headers: { 'content-type': 'application/x-sentry-envelope' }, body: buildEnvelope(dsn, e, request, process.env.NODE_ENV || 'production'), signal: AbortSignal.timeout(3000) });
  } catch { /* monitoring must never break a request */ }
}
