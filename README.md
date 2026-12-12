# getotp

Mobile-first Next.js application for `getotp.info`, with a public marketing homepage at `/`, a customer dashboard at `/dashboard`, a top-up page, and server-side SMS provider adapters.

## Included

- Original responsive marketing landing page at `/` with hero, product preview, features, workflow, FAQ, and dashboard calls to action.
- Responsive customer dashboard at `/dashboard`, inspired by the supplied reference layout but with original getotp styling.
- Email-verified account registration, password login, opaque server-side sessions, and logout endpoints.
- Dashboard routes require a verified account outside local demo mode.
- Country/service catalog API.
- Server-side SMSPool, JuicySMS API v2, and 5SIM adapters. 5SIM is gated by written reseller approval, an explicit `FIVESIM_ALLOWED_SERVICE_CODES` allowlist, and a verified account price conversion.
- Administrator-configurable default provider and ordered fallback providers at `/admin/providers`, persisted in PostgreSQL. Primary-first routing and conservative fallback rules. When the primary catalog is unavailable, the fallback catalog can be used directly without exposing provider identity to the frontend; EUR quotes are normalized to USD only when `JUICYSMS_EUR_TO_USD_RATE` is explicitly configured.
- Fallback service-ID resolution by service/country and maximum-price guard.
- Development-only mock provider and in-memory demonstration orders.
- Order status/message polling endpoint for local development.
- PostgreSQL production schema foundation.
- Payment-method configuration model for Paystack, PayPal, direct bank transfer, Stripe, Coinbase Commerce, NOWPayments, and manual crypto deposits.
- Admin payment-method settings UI at `/admin/payments`, backed by verified administrator sessions and PostgreSQL settings when configured.
- Server-side payment availability endpoint at `/api/admin/payment-methods`, default-off until an administrator enables a fully implemented method with required server-side credentials.
- SQL migration for durable payment-method settings and manual deposit review records. Manual deposit review is rejection-only; wallet credits require signed, independently verified settlement webhooks.
- `.env.example`, Vercel-oriented Next.js setup, and health endpoint.

## Important implementation status

**This package is a development foundation, not a production-ready money-handling service.** Authentication foundation is implemented with email verification, password reset, database-backed sessions and database-backed rate limiting. Durable user-owned order storage and an immutable wallet ledger foundation reserve wallet debits atomically before provider allocation. Checkout/webhook source exists for Paystack, Stripe, PayPal, Coinbase Commerce and NOWPayments; all remain unverified against real provider sandbox accounts. Signed bank-transfer and blockchain-monitor webhook adapters are available when paired with a trusted settlement/chain-monitor provider. Payment and SMS reconciliation cron routes are included. Do not accept real customers or money until the configured staging database, provider sandbox transactions, browser tests, integration tests and independent security review pass. The production order API now uses PostgreSQL and requires the configured database, verified account, wallet funds, encryption key, and idempotency key. The local demonstration store remains in-memory and does not survive restarts or scale across serverless instances. Demo mode simulates SMS orders/messages only; it does not fund wallets or create payment credits. Production wallets can be funded only by enabled server-side payment integrations after independent provider verification; no payment provider has been live-verified in this environment.

The top-up page shows only payment methods that are both administrator-enabled and fully implemented. Paystack checkout is now implemented in source, but must be configured and sandbox-tested before activation. The other hosted methods have source implementations but remain unverified against real provider sandbox accounts and must stay disabled until end-to-end testing passes. The wallet balance and transaction-history API reads the ledger.

## Requirements

- Node.js 20 or later
- npm
- SMSPool API key for primary provider
- JuicySMS API key for fallback provider
- PostgreSQL and authentication/payment services before production launch

## Local setup

```bash
cp .env.example .env.local
npm install
npm run dev
```

By default, development mode uses a clearly simulated provider and fake test SMS. Set `GETOTP_DEMO_MODE=false` in `.env.local` to use live provider catalog endpoints. Real purchases should not be enabled until the security and persistence work listed above is completed.

Open http://localhost:3000 for the public landing page, then visit http://localhost:3000/dashboard for the dashboard and http://localhost:3000/dashboard/top-up for the wallet top-up screen.

## Provider routing policy

- Provider credentials and provider errors stay on the server.
- SMSPool is primary.
- JuicySMS is a fallback only for explicit, retryable primary failures.
- An ambiguous purchase timeout/response is never automatically retried against another provider because the first provider may already have allocated a number. An explicitly unconfigured primary and definite rate-limit rejection can fall back safely; ambiguous 5xx responses/timeouts do not.
- Before fallback purchase, the service is resolved against the fallback provider's own catalog; provider-specific service IDs are never assumed interchangeable.
- The fallback provider's price must not exceed the approved maximum. SMSPool prices are treated as USD; EUR-priced fallback items require an explicitly configured `JUICYSMS_EUR_TO_USD_RATE`, otherwise fallback fails closed.
- Customer-facing errors are normalized and do not reveal provider identity.

## Environment variables

See `.env.example`. Keep every provider key server-only. Never prefix provider credentials with `NEXT_PUBLIC_`.

## Vercel

1. Push the repository to a private Git provider.
2. Import it into Vercel as a Next.js project.
3. Add environment variables for the target environment.
4. Configure `getotp.info` in Vercel and apply the DNS records it provides.
5. Configure PostgreSQL, authentication/session secrets, payment gateway, and any job scheduler before enabling production workflows.
6. Run migrations through a controlled deployment step; run `DATABASE_URL=… npm run db:migrate` once from your machine; it applies every file in `db/migrations` (currently `0001`–`0018`) in order and skips ones already applied.
7. Keep `GETOTP_DEMO_MODE` disabled in production. The production order API now requires a verified session, a USD wallet balance, a server-verified service price, a valid Idempotency-Key header, PostgreSQL migrations 0001–0018, and a 32-byte ENCRYPTION_KEY. It reserves funds transactionally and fails closed if prerequisites are missing; uncertain provider outcomes are left for reconciliation rather than retried automatically.
8. Run security review and provider integration tests before launch.

## Provider API notes

SMSPool uses its HTTPS API with server-side form requests. JuicySMS uses the current JSON API v2 with a Bearer token. Their schemas and operational behavior may change; verify against current provider documentation and test credentials before production rollout.

- SMSPool docs: https://www.smspool.net/article/smspool-api-order-view-and-cancel-numbers-9883b6969fad
- JuicySMS API v2: https://juicysms.com/api

## Commands

```bash
npm run dev
npm run typecheck
npm run build
```

## Before launch checklist

- [x] Implement baseline authentication and email verification using Resend and database-backed sessions.
- [ ] Add distributed auth rate limiting, password reset, session management UI, and independent security review.
- [x] Bind persistent orders and wallet reads to authenticated user identity.
- [x] Replace production order storage with PostgreSQL transactions and an immutable wallet ledger.
- [x] Add purchase idempotency keys and reconciliation tasks for uncertain provider outcomes.
- [x] Implement Paystack hosted checkout, signed webhook verification, and idempotent wallet crediting in source.
- [ ] Sandbox-test Paystack and implement the remaining payment gateways.
- [ ] Add automated bank and blockchain settlement verification, then test manual deposit review end-to-end against PostgreSQL.
- [x] Add admin RBAC and audit logs for payment-method changes.
- [x] Make ledger entries append-only, validate each entry against its posted wallet transaction, and freeze financial transaction fields.
- [x] Remove manual admin wallet-credit approvals; bank/crypto credits require signed settlement events.
- [ ] Add broader admin RBAC coverage, rate limiting and abuse controls.
- [x] Encrypt sensitive phone/message data using AES-256-GCM; [ ] define retention/deletion policies and key rotation.
- [ ] Test cancellation/refund semantics with provider sandbox/test orders.
- [ ] Verify currency/pricing rules and disclose all fees.
- [ ] Perform threat modeling, automated tests and an independent security review.


## Payment method configuration

The admin payment settings UI is available at `/admin/payments`; the manual deposit review UI is available at `/admin/deposits`. It covers Paystack, PayPal, direct bank transfer, Stripe, Coinbase Commerce, NOWPayments, and manual crypto deposits. Settings are persisted by the server API when PostgreSQL is configured and the signed-in user has the administrator role. Hosted checkout methods are implemented in source for Paystack, PayPal, Stripe, Coinbase Commerce and NOWPayments. Methods remain default-off and must not be enabled for production until their credentials, signed webhook configuration, sandbox test suite and wallet-credit tests pass. Direct bank transfer and manual crypto are intentionally blocked in the application until payer ownership can be cryptographically verified; configuring secrets alone cannot enable them.

Production availability is default-off and requires the persisted enabled setting plus the required server-only secrets documented in `.env.example`. The public API response contains only customer-safe method names and descriptions; never expose payment secrets. Administrator changes require a verified session with the `admin` role. Each payment-method toggle and its audit entry are committed in one database transaction.

Direct bank transfer and manual crypto deposits are intentionally unavailable until settlement is cryptographically bound to the payer; customer-entered bank references and public blockchain sender addresses alone are not sufficient proof. Hosted payment checkouts remain the supported payment path. Never credit a wallet based only on a customer-submitted screenshot, note, or transaction hash. Manual review is rejection-only. A wallet credit requires a signed settlement event from a trusted bank/aggregator or blockchain monitor; a staff note or approval cannot create funds. For gateway payments, credit wallets only after authenticating the provider webhook, checking the actual amount/currency/reference, and processing the event idempotently.

## Payment settings milestone

- `/admin/payments` reads and updates payment-method availability in PostgreSQL through verified administrator sessions and role-based authorization.
- `/admin/deposits` lists submissions by status and lets authorized admins reject invalid manual deposit submissions with an audit reason. It cannot credit a wallet; signed settlement webhooks are the only manual-transfer/crypto credit path.
- `/api/payment-methods` exposes only enabled, ready methods; it fails closed if the database/settings are unavailable.
- `/dashboard/top-up` shows the customer-facing payment options without exposing provider credentials or backend routing details.
- Configure `DATABASE_URL`, `APP_URL`, `ENCRYPTION_KEY` (32 bytes encoded as 64 hex characters or base64), and authentication/email variables, then run `npm run db:migrate` before opening payment settings.
- `PATCH /api/admin/payment-methods` rejects requests without a verified administrator session and a trusted `Origin`; setting changes and audit entries are committed together.
- Hosted checkout/webhook source exists for Paystack, Stripe, PayPal, Coinbase Commerce and NOWPayments. Every method remains default-off until its own sandbox checkout, webhook signature, amount matching, replay, and wallet-credit tests pass.


## Landing page integration

- `/` is the public getotp marketing homepage with hero, features, workflow, country-catalog messaging, transparent pricing guidance, FAQs, and calls to action; `/dashboard` is the customer dashboard.
- The homepage includes responsive hero/product UI, feature cards, a four-step workflow, FAQs, and calls to action.
- No personal account name is hard-coded into the dashboard or landing page.

## Updated visual reference implementation

The dashboard at `/dashboard` has been redesigned to follow the supplied getotp reference: a fixed desktop navigation rail, global search and wallet controls, welcome hero, support card, four metric cards, activity chart, recent orders, popular destinations, quick actions, privacy panel, and a compact mobile bottom navigation. The public homepage hero and navigation have also been aligned with the requested “Get Verified Anywhere in the World” direction, with pricing, workflow, FAQ, and contact anchors.


The screenshot files are rendered from the standalone previews to show the intended layout. They are not captured from a running Next.js production build. The Next.js dependency install timed out in this environment, so a full production build and browser-based integration test could not be completed here.


## Account authentication milestone

- `/signup` creates a pending account and sends an email verification link through Resend.
- `/api/auth/verify` verifies one-time, hashed tokens with a 30-minute expiry.
- `/login` creates an opaque server-side session; the raw session token is held only in an HttpOnly, SameSite=Lax cookie and the database stores only its SHA-256 hash.
- `/api/auth/logout` revokes the current session and clears the cookie.
- Apply `db/migrations/0003_auth_sessions.sql` after the previous migrations. Set `RESEND_API_KEY`, `AUTH_FROM_EMAIL`, `APP_URL`, and `DATABASE_URL`.
- This is a foundational auth implementation, not a completed security review. Add distributed rate limiting, password reset, session revocation UI, monitoring, and penetration testing before public launch.


## Administrator bootstrap

After an account has registered and verified its email, promote the intended administrator using a trusted PostgreSQL console:

```sql
UPDATE users SET role = 'admin', updated_at = now()
WHERE email = lower('your-admin-email@example.com') AND email_verified_at IS NOT NULL;
```

Replace the example email and confirm exactly one row was updated. Do not run this query from a public API or browser.


## Durable orders and wallet milestone

- Migration `0004_durable_wallet_orders.sql` creates provider rows, adds customer/service price and provider-cost currency fields, indexes user-scoped idempotency keys, and creates a provider reconciliation queue.
- Verified accounts receive a USD wallet. Wallet balance is derived from posted immutable ledger entries rather than a mutable balance column.
- In non-demo mode, `POST /api/orders` requires a verified session and `Idempotency-Key`; the server resolves the selected service and current USD price from the catalog, reserves the wallet debit in a database transaction, and only then calls the provider.
- Explicit provider failures trigger an idempotent wallet refund. Uncertain provider outcomes leave the order in `allocating` and create a reconciliation task; the API tells the client not to submit the request again.
- Phone numbers and SMS message bodies are encrypted using AES-256-GCM with `ENCRYPTION_KEY`. Configure a random 32-byte key before enabling purchases; key rotation and backup procedures are operational responsibilities.
- `GET /api/orders`, `GET /api/orders/:id`, and `GET /api/wallet` are user-scoped in non-demo mode. The catalog API normalizes supported fallback-provider EUR prices to USD and does not expose the internal provider source. Confirmed provider cancellation is refunded through the same idempotent ledger path.
- **Still outstanding:** live provider sandbox tests, staging database migration/integration tests, a production build, actual SMS provider transaction tests, and independent security review. Keep real payments disabled until these pass.


## Paystack milestone

- `POST /api/payments/paystack/checkout` creates an idempotent USD-denominated hosted checkout for a verified account. The server requires Paystack to be enabled in the administrator payment settings and configured with `PAYSTACK_SECRET_KEY`.
- `POST /api/webhooks/paystack` verifies the Paystack HMAC signature, independently verifies the transaction with Paystack, checks the exact reference/amount/currency, and credits the USD wallet through an idempotent ledger transaction.
- Paystack supports only USD wallet top-ups in this implementation. Amounts are in minor units and the UI offers $10, $20, $50, and $100. Account eligibility for USD processing depends on the merchant's Paystack account.
- Other methods are deliberately blocked from being enabled until their checkout/webhook or manual-review/credit paths exist. Never turn on a method merely because its API keys are present.
- Set the webhook URL in Paystack to `https://getotp.info/api/webhooks/paystack`. Paystack signs webhook requests with the API secret key; keep that key server-only.


## Manual deposit review milestone (0006)

- `POST /api/deposits` retains the manual-deposit submission API for migration compatibility, but customer checkout cannot enable direct bank transfer or manual crypto until payer ownership is cryptographically verified. Requires a verified account, trusted origin, USD amount, and `Idempotency-Key`.
- `GET /api/admin/deposits?status=awaiting_review` lists deposits for signed-in administrators. `PATCH /api/admin/deposits` rejects a submission with a mandatory reason and writes an audit event. It cannot credit a customer's wallet; only the signed settlement webhook paths can do that.
- **Never trust a customer note, screenshot, or transaction hash by itself.** Automatic bank and blockchain deposit crediting is available only through the signed webhook adapters (`/api/webhooks/bank-transfer` and `/api/webhooks/blockchain`) from a trusted bank/aggregator or blockchain monitor. The adapter checks signature, exact reference/hash, USD minor-unit amount, receiving wallet, confirmations, replay ID and ledger idempotency. It does not itself connect to a bank or scan a blockchain; a real signed settlement monitor must be configured and tested before enabling either method. If no such monitor is configured, keep the method disabled; do not use administrator-entered approval as a substitute for verified settlement.
- Migration `0006_manual_deposit_review.sql` is applied by `npm run db:migrate`. This API foundation still needs a dedicated admin review UI, end-to-end database tests, and a security review before production use.

### Manual deposit submission UI

The customer top-up page does not offer direct bank-transfer or manual-crypto deposits while payer ownership is unverified. The legacy submission API remains closed to these methods and their settlement webhooks return `410 Gone`. Re-enable only after implementing and independently testing payer-bound settlement, not merely by adding credentials.

### Manual deposit history

Signed-in customers can review their recent bank-transfer and manual-crypto submissions in the Add funds page. The `GET /api/deposits` endpoint is session-protected and scopes all records to the authenticated user. Deposit submissions use idempotency keys; retrying the same key with changed payment details is rejected with HTTP 409. These features require the database migrations to be applied and still need staging integration tests before production use.

## Password recovery and security operations

Password recovery is available at `/forgot-password` and `/reset-password`. The request endpoint returns a generic response to avoid account enumeration, stores only a SHA-256 token hash, expires tokens after 30 minutes, and applies database-backed rate limits. Successful resets revoke all active sessions for that account and write an audit record. Apply migration `0007_password_reset_and_retention.sql` with `npm run db:migrate` before using these endpoints.

Run `npm run db:retention` as a scheduled maintenance task to remove expired verification/reset tokens, old revoked/expired sessions, and stale rate-limit buckets. It deliberately retains financial ledger, deposit, order and audit records; define jurisdiction-specific retention periods before deleting financial records.

### Encryption key rotation

New sensitive fields use AES-256-GCM format `v3` (legacy `v1`/`v2` fields remain readable during rotation). To rotate, set `ENCRYPTION_KEY_PREVIOUS` to the current/old key and `ENCRYPTION_KEY` to a newly generated 32-byte key, run `npm run security:rotate-key` once against a backed-up database, validate decrypted fields and restore procedures, and only then remove the previous key. Schedule this as a controlled maintenance operation; the script takes row locks and updates encrypted order phone numbers and SMS bodies in a transaction. Do not run concurrent rotation jobs.

### Staging checklist

The app must not accept real funds until dependencies are installed and `npm run typecheck`, `npm run build`, migrations, browser tests, provider sandbox tests, webhook replay tests, wallet-credit idempotency tests and SMS provider integration tests pass. External provider credentials, live PostgreSQL, email service access and a staging deployment are required to verify those external workflows; source changes alone cannot prove live operation.

## Stripe Checkout (staging implementation)

Stripe is implemented as a hosted Checkout Session flow and is only exposed when its payment method is enabled and both `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are configured. Configure a Stripe webhook endpoint at `/api/webhooks/stripe` for `checkout.session.completed` and `checkout.session.async_payment_succeeded`. The webhook validates Stripe's timestamped HMAC signature against the unmodified request body, checks session metadata, amount and currency, and credits the wallet through an idempotent ledger transaction. The reconciliation API is `/api/admin/reconciliation`; it will only credit a Stripe payment after retrieving the session from Stripe and validating the payment details. It never allows an administrator to mark an unverified payment as paid.

Stripe remains disabled by default. Validate the integration with Stripe test-mode credentials and webhook events in a staging deployment before enabling it for customers. Unit signature tests can be run with `npm run test:unit`.

## PayPal Checkout (staging implementation)

PayPal checkout uses the Orders v2 API with OAuth 2.0, `PayPal-Request-Id` idempotency, an allow-listed approval URL, a customer-authenticated capture endpoint, and the PayPal webhook verification API. Configure `PAYPAL_ENV=sandbox` for test accounts (or `live` only after review), the client ID/secret, and the webhook ID for `/api/webhooks/paypal`. The webhook accepts completed captures only, verifies the event with PayPal, retrieves the order independently, validates payment ID/amount/currency, and credits the ledger transactionally. Wallet credit is not performed by the browser return/capture endpoint; it waits for the verified webhook. This source has not yet been sandbox-tested and must remain disabled until end-to-end tests pass.

## Coinbase Commerce and NOWPayments (staging implementations)

Coinbase Commerce checkout creates a fixed-price USD charge and only credits after the `charge:confirmed`/`charge:resolved` event has a valid raw-body HMAC signature and the charge is independently retrieved and matched to the local payment record. Configure `COINBASE_COMMERCE_API_KEY` and `COINBASE_COMMERCE_WEBHOOK_SECRET` for `/api/webhooks/coinbase-commerce`.

NOWPayments checkout creates a USD-priced invoice and validates the IPN HMAC-SHA512 signature over the recursively key-sorted payload. For a `finished` event, the webhook independently retrieves the provider payment and verifies the order, invoice, amount and currency before idempotent ledger credit. Configure `NOWPAYMENTS_API_KEY` and `NOWPAYMENTS_IPN_SECRET` for `/api/webhooks/nowpayments`.

Both integrations are source-complete for the supported happy paths, but have not been provider-sandbox tested here. Keep them disabled until real test invoices, final-state callbacks, duplicate callbacks, mismatched amounts, timeout behavior and duplicate-credit tests pass.


## Automated reconciliation and signed manual-deposit events

- The migration runner discovers all numbered SQL migrations in `db/migrations`, including `0008_payment_reconciliation.sql` and `0009_automated_manual_deposit_verification.sql`.
- Checkout creation creates a reconciliation task for Paystack, Stripe, PayPal, Coinbase Commerce and NOWPayments. `/api/cron/reconcile-payments` re-queries each provider's API and only credits exact, final USD payments. It is protected by `Authorization: Bearer $CRON_SECRET` and is scheduled every five minutes by `vercel.json`.
- `/api/cron/reconcile-orders` checks known SMSPool/JuicySMS/5SIM order IDs, syncs returned messages and idempotently refunds confirmed terminal failures. Ambiguous purchases without a provider order ID are never retried automatically; they remain for manual resolution.
- `/api/webhooks/bank-transfer` accepts signed settlement events from a configured bank/aggregator. The provider must send JSON containing `id`, `status`, `reference`, `transaction_id`, `amount_minor`, and `currency`, signed as HMAC-SHA256 in `x-getotp-signature` over the exact raw body.
- `/api/webhooks/blockchain` accepts signed finality events from a configured chain monitor. The provider must send JSON containing `id`, `status`, `transaction_hash`, `network`, `destination_address`, `confirmations`, `required_confirmations`, `amount_minor`, and `currency`, signed as HMAC-SHA256 in `x-getotp-signature`. `MANUAL_CRYPTO_WALLETS` must be a JSON map of network to receiving address. The signed monitor is responsible for independently verifying the chain transaction and computing the USD value; getotp does not run a chain node or market-price oracle itself.
- Reconciliation routes and manual deposit review now use role permissions: `admin` can manage all payment operations, `finance` can review deposits/reconcile payments, and `support` can read deposit queues but cannot credit funds or change payment settings.
- New tests cover HMAC verification, payload tampering/oversize, exact amount/currency matching, role permissions, encryption-key rotation, and migration discovery. `tests/db-integration.test.ts` requires a dedicated test/staging database; Playwright browser tests are in `tests/e2e`.

### Validation commands

```bash
npm install
npm run test:unit
npx playwright install chromium
npm run test:e2e
npm run build
npm run typecheck
```

For PostgreSQL integration tests, set `GETOTP_TEST_DATABASE_URL` to a dedicated database whose name includes `test`, `staging`, or `ci`, set `GETOTP_ALLOW_DATABASE_TESTS=true`, and run `npm run test:integration`. Do not point this variable at production. Run migrations against a staging database first with `DATABASE_URL=... npm run db:migrate`.

Configure `CRON_SECRET`, `BANK_TRANSFER_WEBHOOK_SECRET`, `BLOCKCHAIN_WEBHOOK_SECRET`, and provider credentials in the deployment secret store. Never place live secrets in the repository. External payment, bank, blockchain and SMS provider testing remains a required operator step; the present environment has no provider credentials or live database and cannot honestly report those tests as passed.

## Staging release gate

Before enabling live payment methods or SMS purchases, follow [`STAGING_VALIDATION_RUNBOOK.md`](./STAGING_VALIDATION_RUNBOOK.md). It covers isolated PostgreSQL migration/integration tests, gateway sandbox event replay and amount-mismatch cases, SMS provider staging, reconciliation scheduling, key rotation, and the launch decision gate. The runbook is a procedure, not evidence that external staging tests have passed.

## UI redesign notes
- Run `npm run db:migrate` to apply `0010_profile_referrals_pricing.sql` (profile preferences, referral attribution, `pricing_plans`, payment fee labels).
- Landing-page pricing plans come from `pricing_plans` (edit at `/admin/pricing`); payment fee labels are editable at `/admin/payments`. Both are display text only and are not used for billing.

## Growth & operations features (migration 0011)
Run `npm run db:migrate` to apply `0011_growth_and_operations.sql`.

| Feature | Where | Notes |
| --- | --- | --- |
| Live SMS on My Orders | `app/dashboard/orders` | Polls `/api/orders/:id` every 5s while the tab is visible (max 5 live orders), expiry countdown, copy code, cancel & refund, buy again. |
| Order expiry + refund | `/api/cron/expire-orders` (every 2 min) | Orders past `expires_at` with no SMS are cancelled at the provider and refunded **only after the provider confirms**. Ledger refunds are idempotent. |
| Email notifications | `/api/cron/notifications` (every 5 min) | Deposit credited, order refunded, referral reward, low balance (< `app_settings.low_balance_minor`, max once per 24h), support replies. Users can opt out in Settings → Notifications. Needs `RESEND_API_KEY` + `AUTH_FROM_EMAIL`. |
| Referral rewards | DB trigger `award_referral_reward` | 10% of the referred user's **first** posted USD deposit, capped at $5, paid once. Tune in `app_settings` (`referral_reward_percent`, `referral_reward_cap_minor`). Works for every payment path because it fires on the ledger insert. |
| Plans with discounts | `pricing_plans.discount_percent`, `users.plan_id` | Admin sets a user's plan in Admin → Users; the discount applies server-side at purchase (default 0 / 5 / 10%). "Premium Member" shows for Pro/Business. |
| Daily order limit | `DEFAULT_DAILY_ORDER_LIMIT` (default 100), `users.daily_order_limit` | Rolling 24h. Per-user overrides in Admin → Risk & Limits. |
| Public API | `/api/v1/*`, docs at `/docs/api` | Bearer `gotp_live_…` keys, scopes (`catalog:read`, `balance:read`, `orders:read`, `orders:write`), 120 req/min/key, `Idempotency-Key` required for buying. |
| SMS webhooks | Dashboard → API & Developer | HMAC-SHA256 signed (`GetOTP-Signature: t=…,v1=…`), https-only, private/loopback hosts blocked, 4s timeout, no retries (poll as fallback). |
| Two-step verification | Settings → Security | TOTP (RFC 6238) + 8 one-time backup codes. Secret is encrypted with `ENCRYPTION_KEY`. Disabling needs password + code. |
| Sessions | Settings → Security | List devices, sign out one or all others. |
| Favourites / price hints | Buy Number | Star countries; "Lowest price" tag per country; Buy-again prefill via `?country=XX&service=Name`. |
| Support tickets | `/dashboard/support`, `/admin/support` | Rate limited; staff reply emails the customer. |
| Reports | `/admin/reports` | Daily revenue/refunds/provider cost/margin/deposits, CSV export (formula-injection safe). Margin counts only provider costs reported in USD and warns about the rest. |
| Admin roles | `lib/auth/permissions.ts` | `admin` everything; `finance` deposits/reconciliation/reports/users(read); `support` tickets/risk(read)/users(read). The admin sidebar shows only what a role may open and every API re-checks. |
| Provider health | `/admin/provider-health` | 7-day delivery success per provider. Automatic fallback to the backup provider already exists in `purchaseWithFallback`. |
| Dark mode | Settings → Preferences | Per device (`localStorage`), defaults to the OS setting. |
| Legal pages | `/terms`, `/privacy`, `/acceptable-use`, `/refunds` | **Draft templates** — fill the [brackets] and have a lawyer review before launch. |

### Environment variables added
`DEFAULT_DAILY_ORDER_LIMIT` (optional, default 100), `SENTRY_DSN` (optional), plus the existing `CRON_SECRET`, `RESEND_API_KEY`, `AUTH_FROM_EMAIL`, `ENCRYPTION_KEY`, `APP_URL`.

### Monitoring and uptime
- **Errors:** set `SENTRY_DSN` and unhandled server errors are sent via `instrumentation.ts` (only error, method and path — no headers, cookies, bodies or query strings).
- **Uptime:** point an external monitor (UptimeRobot, Better Stack, Pingdom) at `GET /api/health?deep=1`. It returns `503` when the database is unreachable and reports `staleReconciliationTasks` (pending > 30 min). Alert if it is non-200 for 2 consecutive checks, and alert when `staleReconciliationTasks > 0`.
- **Crons:** `vercel.json` schedules reconcile-payments, reconcile-orders, expire-orders and notifications. Each needs `Authorization: Bearer $CRON_SECRET` (Vercel adds it automatically). Alert if a cron stops running.

### Tests
- `npm run test:unit` — includes TOTP (RFC 6238 vectors), webhook signing + SSRF guard, plan discounts, referral rule, pending-login tokens, CSV safety, permissions, monitoring envelope.
- `npm run test:e2e` — `public.spec.ts` runs anywhere. `journeys.spec.ts` (sign-up, buy a number, top-up, 2FA setup, support ticket) needs `E2E_EMAIL`/`E2E_PASSWORD` for a verified account with balance, the server in `GETOTP_DEMO_MODE=true`, and `E2E_ALLOW_SIGNUP=1` for the sign-up journey; otherwise those tests skip.
- Accessibility: skip link, visible focus rings, landmarks, labelled controls, `prefers-reduced-motion`. Run an axe/Lighthouse pass in CI after `next build`.

### Cron schedules on Vercel's free plan
Vercel Hobby only allows daily crons, so `vercel.json` runs each job once a day. For near-real-time expiry, refunds and emails, `.github/workflows/cron.yml` calls the same endpoints every ~5 minutes: add the repository secrets `APP_URL` and `CRON_SECRET`. On Vercel Pro you can instead set the schedules in `vercel.json` to `*/2 * * * *` / `*/5 * * * *` and delete the workflow.


### 5SIM provider setup and routing (migration 0013)

- Apply `db/migrations/0013_sms_provider_routing.sql` with `npm run db:migrate`.
- Set `FIVESIM_API_KEY` in the deployment secret manager. Never commit the key. Set `FIVESIM_RESELLER_APPROVED=true` only after 5SIM has confirmed in writing that your marketplace resale model is authorized.
- Set `FIVESIM_ALLOWED_SERVICE_CODES` to a comma-separated allowlist of product codes that GetOTP has verified are permitted by both 5SIM's rules and each destination service's terms. Set `FIVESIM_COINS_PER_USD` to the exact account coin conversion confirmed by 5SIM; the adapter does not assume a price unit. An empty allowlist disables 5SIM. The adapter fails closed unless written reseller approval, credentials, the service allowlist and the price conversion are all present.
- Configure the default provider and up to two ordered fallbacks in Admin → Providers (`/admin/providers`). API credentials are never returned to the browser.
- The 5SIM adapter uses the documented `/v1/guest/countries`, `/v1/guest/prices`, `/v1/user/buy/activation`, `/v1/user/check`, `/v1/user/finish`, and `/v1/user/cancel` endpoints. Price values are converted from 5SIM account coins using `FIVESIM_COINS_PER_USD`; verify the conversion and account pricing in 5SIM staging before production.
- Provider fallback is only attempted after a definite retryable failure. Ambiguous purchase timeouts are reconciled and never retried against a second provider.
- Test the 5SIM connection from Admin → Providers, then validate catalog, allocation, message polling, finish, cancellation, refunds and reconciliation against a staging account before enabling real purchases.


## Financial controls and pre-launch checks

See [docs/FINANCIAL_OPERATIONS.md](docs/FINANCIAL_OPERATIONS.md) for the append-only wallet ledger rules, the production payment launch lock, migration steps, and the read-only `npm run financial:audit` command. Keep `GETOTP_LIVE_PAYMENTS_ENABLED=false` until provider sandbox and reconciliation tests are complete.

## Countries, flags and phone-number display

- `lib/countries.ts` is the single source of truth: name, ISO 3166-1 alpha-2 code, dial code, flag id and supported status. `lib/ui/format.ts` re-exports from it.
- `components/Flag.tsx` picks a flag from the ISO code only (never from a dial code) and shows a neutral globe for unknown codes. Add artwork there when adding a country to the table; `tests/countries.test.ts` fails if a country has no flag.
- `components/PhoneNumber.tsx` shows a number with the flag of the country stored on the order. Shared dial codes (+1 US/CA, +7 RU/KZ) are never guessed.
- The homepage showcase (`components/landing/HeroMock.tsx`) rotates complete fictional demo records from `DEMO_NUMBER_RECORDS`. They are never used for real orders.
