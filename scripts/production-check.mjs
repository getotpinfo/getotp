import pg from 'pg';
const { Pool } = pg;

const errors = [];
const warnings = [];
const required = (name, message = `${name} is required`) => {
  if (!process.env[name]?.trim()) errors.push(message);
};

const appUrl = process.env.APP_URL?.trim();
if (!appUrl) errors.push('APP_URL is required');
else {
  try {
    const url = new URL(appUrl);
    if (url.protocol !== 'https:' || ['localhost', '127.0.0.1', '::1'].includes(url.hostname)) {
      errors.push('APP_URL must be a public HTTPS origin (not localhost)');
    }
    if (url.pathname !== '/' || url.search || url.hash) errors.push('APP_URL must be an origin only, without path, query or fragment');
  } catch { errors.push('APP_URL must be a valid absolute URL'); }
}

required('DATABASE_URL');
if (process.env.DATABASE_SSL === 'disable') errors.push('DATABASE_SSL=disable is not permitted for production');
required('CRON_SECRET');
if ((process.env.CRON_SECRET || '').length < 32) errors.push('CRON_SECRET must contain at least 32 characters');
required('RESEND_API_KEY');
required('AUTH_FROM_EMAIL');

const rawKey = process.env.ENCRYPTION_KEY || '';
let keyBytes = Buffer.alloc(0);
if (/^[a-f0-9]{64}$/i.test(rawKey)) keyBytes = Buffer.from(rawKey, 'hex');
else if (rawKey) keyBytes = Buffer.from(rawKey, 'base64');
if (keyBytes.length !== 32) errors.push('ENCRYPTION_KEY must encode exactly 32 random bytes (64 hex characters or base64)');

if (process.env.GETOTP_DEMO_MODE === 'true') errors.push('GETOTP_DEMO_MODE must be false or unset in production');
{
  const markup = Number(process.env.PRICE_MARKUP_PERCENT ?? 0);
  if (!Number.isFinite(markup) || markup < 50) warnings.push('PRICE_MARKUP_PERCENT is below the largest plan discount (50%). The server floors the price at provider cost, but discounted customers will be refused or pay more than the displayed price until the markup is raised.');
}
if (process.env.NODE_ENV !== 'production') warnings.push('NODE_ENV is not production; this is a preflight check, not a production runtime check');
if (process.env.GETOTP_LIVE_PAYMENTS_ENABLED !== 'true') warnings.push('Live payments are locked; this is the safe pre-launch default');

if (process.env.GETOTP_LIVE_PAYMENTS_ENABLED === 'true') {
  const liveGatewayReady = Boolean(
    (process.env.STRIPE_SECRET_KEY?.startsWith('sk_live_') && process.env.STRIPE_WEBHOOK_SECRET) ||
    (process.env.PAYSTACK_SECRET_KEY && !process.env.PAYSTACK_SECRET_KEY.startsWith('sk_test_')) ||
    (process.env.PAYPAL_ENV === 'live' && process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET && process.env.PAYPAL_WEBHOOK_ID) ||
    (process.env.COINBASE_COMMERCE_API_KEY && process.env.COINBASE_COMMERCE_WEBHOOK_SECRET) ||
    (process.env.NOWPAYMENTS_API_KEY && process.env.NOWPAYMENTS_IPN_SECRET)
  );
  if (!liveGatewayReady) errors.push('Live payments are enabled but no complete live payment gateway and webhook credential set was detected');
}

let pool;
if (process.env.DATABASE_URL) {
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'disable' ? false : { rejectUnauthorized: true },
    max: 1,
    connectionTimeoutMillis: 5000,
  });
  try {
    const migrations = await pool.query('SELECT name FROM getotp_schema_migrations ORDER BY name');
    const expected = [
      '0001_initial.sql','0002_payment_method_settings.sql','0003_auth_sessions.sql',
      '0004_durable_wallet_orders.sql','0005_paystack_checkout.sql','0006_manual_deposit_review.sql',
      '0007_password_reset_and_retention.sql','0008_payment_reconciliation.sql',
      '0009_automated_manual_deposit_verification.sql','0010_profile_referrals_pricing.sql',
      '0011_growth_and_operations.sql','0012_landing_content.sql','0013_sms_provider_routing.sql',
      '0014_minimum_deposit_policy.sql','0015_financial_integrity.sql','0016_financial_consistency.sql','0017_custom_catalog.sql','0018_crypto_sender_binding.sql',
    ];
    const applied = new Set(migrations.rows.map(row => row.name));
    const missing = expected.filter(name => !applied.has(name));
    if (missing.length) errors.push(`Database migrations are missing: ${missing.join(', ')}`);

    const integrity = await pool.query(`
      SELECT
        (SELECT count(*)::int FROM (SELECT wt.id FROM wallet_transactions wt LEFT JOIN ledger_entries le ON le.transaction_id=wt.id WHERE wt.status='posted' GROUP BY wt.id HAVING count(le.id)<>1) anomalies) AS bad_posted_transactions,
        (SELECT count(*)::int FROM (SELECT w.id FROM wallets w LEFT JOIN ledger_entries le ON le.wallet_id=w.id LEFT JOIN wallet_transactions wt ON wt.id=le.transaction_id AND wt.status='posted' GROUP BY w.id HAVING coalesce(sum(CASE WHEN wt.id IS NULL THEN 0 WHEN le.entry_type='credit' THEN le.amount_minor ELSE -le.amount_minor END),0)<0) anomalies) AS negative_wallets
    `);
    const badPosted = Number(integrity.rows[0]?.bad_posted_transactions || 0);
    const negativeWallets = Number(integrity.rows[0]?.negative_wallets || 0);
    if (badPosted || negativeWallets) errors.push(`Financial database integrity check failed (posted transaction anomalies: ${badPosted}; negative wallets: ${negativeWallets}). Run npm run financial:audit and reconcile before launch.`);

    const enabled = await pool.query("SELECT method_id FROM payment_method_settings WHERE enabled=true");
    if (enabled.rowCount && process.env.GETOTP_LIVE_PAYMENTS_ENABLED !== 'true') {
      warnings.push(`${enabled.rowCount} payment method(s) are enabled in admin settings but hidden by the server-side live-payment lock`);
    }
  } catch (error) {
    errors.push(`Database preflight failed: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await pool.end();
  }
}

console.log(JSON.stringify({ ok: errors.length === 0, errors, warnings }, null, 2));
if (errors.length) process.exitCode = 1;
