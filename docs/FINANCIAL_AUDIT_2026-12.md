# Financial and order-placement audit (read-through, December 2026)

Scope: deposits, wallet ledger, purchases, refunds, cancellations, demo/mock paths, public API.
Method: source and migration review plus unit tests. No live database, provider or payment-gateway calls were made.

## Verified safe
- Only four code paths write wallet ledger rows: purchase, refund, provider-payment credit and manual-deposit credit. There is no admin "add balance" endpoint.
- Stripe, Paystack, PayPal, NOWPayments and Coinbase webhooks all verify a signature, re-verify with the provider API (Stripe verifies the signature only), match amount and currency in USD, de-duplicate by event id, and credit through one idempotent function.
- Database triggers enforce an append-only ledger, no negative balance, and that deposits need a matching paid payment or verified settlement.
- Purchases lock the wallet row, price is computed server-side, and idempotency keys are required.
- Demo/mock mode only runs when NODE_ENV is not production AND GETOTP_DEMO_MODE=true. `npm run production:check` fails if the flag is set.

## Fixed in this change
1. Selling below provider cost: plan discounts (up to 50%) apply after markup, and PRICE_MARKUP_PERCENT defaults to 0. The server now floors catalogue-priced orders at provider cost (`applyCostFloor`). Admin-set custom prices are unchanged. `production:check` warns when the markup is below 50%.
2. Cancel after SMS: cancelling now first checks the provider for messages. If an SMS arrived, the order is marked sms_received and is not refunded. If the provider cannot be queried, the cancel is refused.
3. Stale poll overwrite: order polling can no longer overwrite a refunded/cancelled status with a stale provider status.

## Open: needs a decision (not changed)
A. Crypto deposit claim-jacking (high). Transaction hashes are public. A signed-in user can submit someone else's hash and amount as their own deposit and be credited first. Do NOT fix this with a unique index alone: that makes the first claimant win deterministically. Bind the deposit to the payer instead: require the sender address on submission and include `source_address` in the signed blockchain event (reject on mismatch or absence), or issue per-user deposit addresses or unique amount tags. Until then, consider disabling the manual_crypto method.
B. Bank reference: the customer types the reference, so it is not unique. Prefer a server-issued, unguessable reference shown before the customer pays.
C. Chargebacks/disputes: nothing handles Stripe/PayPal dispute events, so a charged-back deposit stays spendable. Add dispute webhooks that suspend the account and record a ledger adjustment (needs a new allowed transaction type in migration 0016's trigger).
D. Referral rewards: a second account referred by yourself earns a 10% rebate (cap $5) on its first deposit. Consider limiting by payment fingerprint or a minimum spend.
E. Minor: daily-limit check is not atomic across parallel requests; cron secret comparison is not constant-time; NOWPayments credits on `finished` without comparing `actually_paid`.
