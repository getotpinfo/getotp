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
4. Manual deposit claim-jacking: source-address matching is added as defense-in-depth, but a public blockchain sender address does not prove the claimant controls that wallet. Manual bank and manual crypto methods are therefore blocked from customer checkout until deposits are cryptographically bound to the payer (e.g. unique per-user destination addresses or a verified wallet-ownership challenge). Existing unbound submissions are not auto-creditable.
5. NOWPayments underpayment: both webhook and scheduled reconciliation now verify the underlying payment's actual received crypto amount against the quoted crypto amount before wallet credit.
6. Daily order limits: the limit is enforced again inside the wallet-locked debit transaction, preventing parallel requests from exceeding it.
7. Cron credentials: scheduled workers compare bearer credentials in constant time.
8. Order expiry reconciliation: an SMS lookup failure no longer gets treated as an empty inbox before a possible refund.

## Open: needs a decision (not changed)
A. Manual deposit payer-binding (high). Implement per-user destination addresses or another trusted payer-ownership proof before enabling either manual bank or manual crypto deposits. The current source-address comparison is not sufficient on its own.
B. Chargebacks/disputes: nothing handles Stripe/PayPal dispute events, so a charged-back deposit stays spendable. Add dispute webhooks that suspend the account and record a ledger adjustment (needs a new allowed transaction type in migration 0016's trigger).
C. Referral rewards: a second account referred by yourself earns a 10% rebate (cap $5) on its first deposit. Consider limiting by payment fingerprint or a minimum spend.
D. Referral rewards still need stronger self-referral/duplicate-account controls.
