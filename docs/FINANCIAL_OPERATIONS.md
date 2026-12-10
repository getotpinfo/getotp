# GetOTP financial controls and pre-launch runbook

## Production launch lock

Production payment checkout methods remain unavailable unless `GETOTP_LIVE_PAYMENTS_ENABLED=true` is explicitly set. Keep it `false` during development, sandbox testing, and financial reconciliation. The admin payment-method screen reports the launch lock. Enabling a payment method in the database does not bypass this server-side gate.

## Ledger rules

- Wallet balances are derived from append-only `ledger_entries`; never update a wallet balance directly.
- A posted wallet transaction must have exactly one matching ledger entry.
- Deposits must point to a paid provider payment or a confirmed manual settlement record with a verified transaction ID and source.
- Purchases must match a persisted order; refunds must match a refunded order; referral credits must match a referral reward record.
- Adjustment transactions are intentionally blocked until a separately reviewed dual-control adjustment workflow is implemented.
- Debit insertion locks the wallet and rejects any operation that would make its balance negative.
- Manual bank/blockchain settlement retries validate the existing idempotency row and ledger entry before treating a collision as a duplicate.

## Pre-launch commands

1. Configure a non-production PostgreSQL database and provider sandbox credentials.
2. Apply migrations: `npm run db:migrate`.
3. Run unit tests: `npm run test:unit`.
4. Run database integration tests with `DATABASE_URL` set: `npm run test:integration`.
5. Run the read-only financial audit: `npm run financial:audit`.
6. Run type checking and production build after dependencies install: `npm run typecheck` and `npm run build`.
7. Complete one sandbox deposit per enabled provider, including duplicate webhook delivery, amount mismatch, currency mismatch, checkout timeout, expired payment, and reconciliation cases.
8. Keep the production launch lock false until the above checks pass and provider terms/compliance approvals are documented.

## Financial audit checks

`scripts/financial-audit.mjs` is read-only. It reports posted transactions without exactly one ledger entry, mismatched entries, negative balances, paid payments without wallet credits, unpaid payments with credits, deposits without authoritative settlement records, and stale pending reconciliation tasks. It exits non-zero when blocking financial inconsistencies are found. Stale reconciliation tasks are reported separately for review.

## Important operational limits

The project cannot independently prove bank settlement or blockchain finality from a customer-submitted reference. Those flows depend on a trusted settlement bridge that authenticates its events with the configured HMAC secret and independently validates the underlying bank/provider or chain data. Do not expose the HMAC secret to customers or browser code.

Do not enable manual wallet credits through support/admin screens. Corrections must be implemented as separately audited compensating transactions under a reviewed dual-control process, not by editing or deleting historical ledger rows.


## Production readiness gate

Run `npm run production:check` against the intended production environment after migrations and before enabling checkout. This read-only preflight validates HTTPS `APP_URL`, database TLS, the 32-byte encryption key, cron/email configuration, demo-mode isolation, expected migrations, and basic wallet-ledger invariants. It warns when payment methods are enabled in admin settings while the server-side live-payment lock remains closed. It does not replace `npm run financial:audit`, provider sandbox tests, or an independent security review.

Keep `GETOTP_LIVE_PAYMENTS_ENABLED=false` until every provider has completed successful sandbox checkout, webhook signature/replay, exact amount/currency, duplicate-event, failed/expired payment, and reconciliation tests. Do not enable a gateway until the merchant account, webhook endpoint, settlement bank account, refunds, and chargeback procedures have been verified by the business owner.
