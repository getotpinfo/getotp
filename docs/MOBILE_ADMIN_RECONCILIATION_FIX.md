# Mobile admin and reconciliation repair

## Source changes

- Admin Services and Countries listings now expose a direct **Manage services/countries** action for staff with `providers:manage`, linking to the existing custom catalogue manager.
- Admin navigation now labels that destination **Manage Countries & Services** so the create/edit workflow is discoverable.
- Mobile CSS applies a 16px minimum rendered font size to form controls to prevent iOS Safari's automatic focus zoom, clips accidental horizontal overflow, keeps table scrolling inside the table wrapper, and allows admin toolbars/actions to wrap.
- Reconciliation GET now checks for the migration tracking table, migration `0008_payment_reconciliation.sql`, reconciliation tables, payments table, and users table before querying. It returns a specific missing-schema message rather than showing an ambiguous queue error.

## Why the screenshot shows the reconciliation warning

The reconciliation page is not merely showing an empty queue. Its API returns HTTP 503 because the production database schema is not ready for the reconciliation query. The source archive contains `db/migrations/0008_payment_reconciliation.sql`; this does not prove that the production database has applied it. The API now identifies missing schema objects and names the migration runner needed.

## Production database action required

Run the repository migration runner against the **same production PostgreSQL database referenced by the Vercel Production `DATABASE_URL`**:

```bash
npm install
npm run db:migrate
```

Do not run this against Preview or Development unintentionally. Confirm the selected database/branch before executing. The migration runner applies unapplied SQL migrations in sorted order and records each in `getotp_schema_migrations`. Then redeploy/refresh the admin page and verify `/api/admin/reconciliation?status=pending` returns HTTP 200.

## Catalogue workflow

The source already contains a custom catalogue manager at `/admin/custom-catalog` and API endpoints for adding/updating countries, adding/updating services, bulk service creation, activation/deactivation, and removal. The regular `/admin/services` and `/admin/countries` pages are provider-fed summaries, not editors. This change makes the separate management workflow directly discoverable from those two pages for users with `providers:manage`.

A custom listing must not be represented as live supply until an actual configured provider returns the matching country/service as available.

## Verification limits

The uploaded archive has no package lockfile. `npm ci` therefore cannot run. An `npm install` attempt timed out in this environment, so a Next.js production build, browser/device testing, and live database verification could not be completed here. No production database or Vercel deployment was modified.
