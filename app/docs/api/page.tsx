import Link from 'next/link';
import type { Metadata } from 'next';
import { Logo } from '@/components/Logo';
import { ThemeToggle } from '@/components/ThemeToggle';

export const metadata: Metadata = { title: 'API documentation — getotp' };

const base = (process.env.APP_URL || 'https://your-domain.com').replace(/\/$/, '');

const ENDPOINTS: { method: string; path: string; scope: string; desc: string }[] = [
  { method: 'GET', path: '/api/v1/catalog?country=US', scope: 'catalog:read', desc: 'Services and prices. yourPriceMinor includes your plan discount.' },
  { method: 'GET', path: '/api/v1/balance', scope: 'balance:read', desc: 'Wallet balance in minor units (cents).' },
  { method: 'POST', path: '/api/v1/orders', scope: 'orders:write', desc: 'Buy a number. Requires an Idempotency-Key header.' },
  { method: 'GET', path: '/api/v1/orders', scope: 'orders:read', desc: 'Your recent orders (?limit=1–100).' },
  { method: 'GET', path: '/api/v1/orders/{id}', scope: 'orders:read', desc: 'One order with its messages and verification codes. Poll this, or use a webhook.' },
  { method: 'DELETE', path: '/api/v1/orders/{id}', scope: 'orders:write', desc: 'Cancel an order with no SMS yet and get an automatic refund.' },
];

const buy = `curl -X POST ${base}/api/v1/orders \\
  -H "Authorization: Bearer gotp_live_..." \\
  -H "Idempotency-Key: $(uuidgen)" \\
  -H "Content-Type: application/json" \\
  -d '{"serviceId":"<id from the catalog>","countryCode":"US","maxPriceMinor":50}'`;

const verify = `import { createHmac, timingSafeEqual } from 'node:crypto';

// header looks like: t=1700000000,v1=<hex>
export function verify(secret, rawBody, header) {
  const { t, v1 } = Object.fromEntries(header.split(',').map(p => p.split('=')));
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;       // reject replays
  const expected = createHmac('sha256', secret).update(\`\${t}.\${rawBody}\`).digest('hex');
  return expected.length === v1.length && timingSafeEqual(Buffer.from(expected), Buffer.from(v1));
}`;

const payload = `{
  "type": "sms.received",
  "orderId": "…",
  "serviceName": "WhatsApp",
  "countryCode": "US",
  "phoneNumber": "+15672345678",
  "message": { "id": "…", "sender": "WhatsApp", "body": "Your code is 123-456", "code": "123456", "receivedAt": "2026-01-01T12:00:00.000Z" }
}`;

export default function ApiDocs() {
  return (
    <main id="main" className="docs">
      <header className="docs-head"><Logo size={32} /><nav><Link href="/dashboard/api">Create an API key</Link><ThemeToggle /><Link href="/login">Sign in</Link></nav></header>
      <h1>getotp API</h1>
      <p className="lead">Buy numbers, read verification codes and check your balance from your own code. All endpoints return JSON, use HTTPS, and need an API key created in <Link href="/dashboard/api">API &amp; Developer</Link>.</p>

      <h2>Authentication</h2>
      <p>Send your key as a bearer token. Keys are scoped — a request without the needed scope gets <code>403</code>. Limit: 120 requests per minute per key (<code>429</code> with <code>Retry-After</code>).</p>
      <pre><code>Authorization: Bearer gotp_live_…</code></pre>

      <h2>Endpoints</h2>
      <div className="docs-table">{ENDPOINTS.map(e => <div key={e.method + e.path}><span className={`verb ${e.method.toLowerCase()}`}>{e.method}</span><code>{e.path}</code><small>scope: {e.scope}</small><p>{e.desc}</p></div>)}</div>

      <h2>Buying a number</h2>
      <p>Always send a unique <code>Idempotency-Key</code> (16–128 characters). If your request times out, retry with the <strong>same</strong> key — you will never be charged twice. A <code>202</code> response means the provider outcome is being confirmed; do not buy again, poll the order instead. Amounts are in minor units (cents, USD).</p>
      <pre><code>{buy}</code></pre>

      <h2>Webhooks</h2>
      <p>Set an https URL in <Link href="/dashboard/api">API &amp; Developer</Link>. For every new SMS we POST this JSON, signed with your endpoint secret in the <code>GetOTP-Signature</code> header. Delivery is best effort with a 4 second timeout and no retries — always keep polling as a fallback. Webhook URLs must be public https hosts.</p>
      <pre><code>{payload}</code></pre>
      <p>Verify the signature against the <em>raw</em> request body:</p>
      <pre><code>{verify}</code></pre>

      <h2>Errors</h2>
      <p>Errors look like <code>{'{ "error": "message" }'}</code>. <code>400</code> bad input · <code>401</code> bad key · <code>402</code> insufficient balance · <code>403</code> missing scope · <code>409</code> price or availability changed · <code>429</code> rate or daily-order limit · <code>503</code> temporarily unavailable.</p>
    </main>
  );
}
