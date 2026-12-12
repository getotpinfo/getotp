# GetOTP admin fixes and catalogue expansion

## Changes

### System Settings
- Fixed the resource-key mismatch: `/admin/settings` requests `resource=settings`, while the API previously recognized only `system`.
- The admin data API now normalizes `settings` to `system` and keeps `system` working for compatibility.

### Reconciliation
- Kept the queue uncached and explicitly used same-origin credentials in the browser request.
- Added status filters for pending, resolved, failed, and dismissed tasks so admins can inspect the complete queue, not just pending items.
- Added a clear migration diagnostic and server-side error logging when the queue cannot be loaded.
- Only pending and failed tasks expose provider verification/dismiss actions; resolved and dismissed records are read-only.
- Provider verification remains required before any wallet credit. Dismissal does not credit a wallet.

### Admin catalogue/listing
- The countries listing now includes active admin-configured countries even if no services have been added for that country yet.
- Empty country service counts and missing prices render as `—` rather than an invalid `Infinity` price.
- Country rows sort predictably by service count and then country name.

### New catalogue seed migration
- Added `db/migrations/0019_catalog_expansion.sql`.
- Seeds 39 country entries and a 20-service starter set across 20 commonly used markets (400 country/service combinations).
- Starter services: WhatsApp, Telegram, Google, Facebook, Instagram, Twitter/X, TikTok, Discord, Snapchat, LinkedIn, Microsoft, Apple, Amazon, Uber, Netflix, PayPal, Tinder, WeChat, Viber, and OpenAI.
- Customer-facing USD list prices are seeded from $1.00 to $2.00 per activation (for example Telegram/Discord $1.00, WhatsApp/Google/Facebook/Instagram $1.25, LinkedIn/Apple/PayPal $1.75, OpenAI $2.00).
- Existing rows are preserved with `ON CONFLICT DO NOTHING`, so existing admin edits are not overwritten.
- Seeded services are catalog entries, not proof of live supply. The application should show them unavailable unless a connected provider returns the exact country/service pair as available. Purchase flow still checks provider availability and price ceiling.

## Verification
- Full Node test suite: **102 passed, 0 failed, 1 skipped**.
- The skipped test is the PostgreSQL integration test because no staging/test database is configured in this environment.
- A production Next.js build, live database migration, provider sandbox transaction, and browser E2E test could not be run here because dependencies/credentials and a deployed staging environment are not available.

## Deployment steps
1. Back up the staging database.
2. Deploy this source bundle.
3. Run the project's normal database migration command so migration `0019_catalog_expansion.sql` is applied (migrations `0017` and `0008` must also be present/applied).
4. Confirm `/admin/settings` loads and displays environment readiness without exposing secret values.
5. Confirm `/admin/reconciliation` loads and the four status filters work.
6. Confirm seeded services are shown as unavailable unless a provider actually supplies them; test one real provider sandbox order before enabling live sales.

Do not treat the seeded list prices as guaranteed provider costs or guaranteed profit margins. Confirm live supplier prices and configure an appropriate margin before production sales.
