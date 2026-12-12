# GetOTP source audit and repair report — 12 December 2026

## Scope reviewed

- Admin and customer route trees, navigation shells, layouts, and server-side route guards.
- Authentication, sessions, MFA, account settings, API keys, user profiles, and support endpoints.
- Order purchase, provider routing, message polling, cancellation, expiry, refunds, and reconciliation workers.
- Payment checkout/webhook handlers, manual-deposit submission and review, wallet ledger, pricing, referrals, and financial audit scripts.
- Database migrations through `0018`, production preflight, unit tests, and E2E test definitions.

This was a source-level review of the supplied ZIP. It was not a live deployment inspection; no production URL, database credentials, payment-provider credentials, SMS-provider credentials, or mail credentials were supplied.

## Repairs made

1. Added `0018_crypto_sender_binding.sql` and sender-address recording/matching as defense-in-depth for manual crypto claims. This does not itself prove wallet ownership.
2. Blocked direct bank-transfer and manual-crypto methods at the checkout, submission API, and settlement-webhook layers until the settlement process can cryptographically bind a deposit to its payer. Hosted provider-verified checkouts remain available subject to the global launch lock and provider configuration.
3. Added NOWPayments underlying-payment verification to both webhook and scheduled reconciliation paths. The actual received crypto amount must cover the quoted amount; missing or insufficient settlement details fail closed.
4. Enforced daily order limits inside the transaction that locks the user's wallet, closing a parallel-request race.
5. Replaced direct cron bearer-token string comparisons with a constant-time comparison helper.
6. Changed order expiry/reconciliation workers so a failed SMS lookup cannot be interpreted as an empty inbox before a refund decision.
7. Hid permission-gated admin navigation until the user's permissions have loaded; server-side authorization remains authoritative.
8. Updated production preflight to require migration `0018` and updated operational documentation.

## Test results

- Unit suite: **99 passed, 0 failed, 1 skipped** (100 tests total).
- The skipped test is the PostgreSQL integration test; no database connection was configured.
- All 189 TypeScript/TSX source and test files passed syntax transpilation checks.

## Not verified in this environment

- `npm install` did not complete before the environment's command timeout. Dependencies are therefore unavailable.
- Full TypeScript semantic typecheck, Next.js production build, ESLint, and Playwright browser tests could not be completed.
- No live admin/customer portal interaction, database migration application, database integrity audit, payment sandbox transaction, webhook delivery, SMS-provider allocation, or real reconciliation run was performed.

## Remaining production blockers

1. Implement payer-bound manual deposit settlement (unique per-user receiving addresses, or a verified ownership challenge) before enabling manual bank or manual crypto.
2. Implement and test dispute/chargeback handling for supported payment gateways so reversed deposits cannot remain spendable.
3. Add stronger referral abuse controls for self-referrals and duplicate-account farming.
4. Complete real sandbox end-to-end acceptance for each hosted payment provider and each enabled SMS provider.
5. Run all migrations on a staging PostgreSQL database, execute `npm run financial:audit` and `npm run production:check`, then pass build, typecheck, lint, integration, and Playwright tests.
6. Obtain an independent security review before accepting real customer funds.

## Launch posture

Keep `GETOTP_LIVE_PAYMENTS_ENABLED=false` until the outstanding financial and operational blockers above are resolved and staging acceptance is complete. Do not treat this source audit as production approval.
