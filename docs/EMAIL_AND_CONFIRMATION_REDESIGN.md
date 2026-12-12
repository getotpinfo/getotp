# GetOTP email and post-registration redesign

## Changes

- Rebuilt the post-registration confirmation state in `app/signup/page.tsx` with a branded header, prominent inbox illustration, three clear next steps, spam-folder guidance, link expiry reminder, security reassurance, and a clear sign-in action.
- Added responsive confirmation-page styling in `app/globals.css` while preserving the existing sign-up form and theme toggle.
- Added one shared, table-based transactional email renderer in `lib/email.ts`. It includes the GetOTP logo mark and wordmark, preheader, branded heading, clear CTA, footer, and safe HTML escaping.
- Routed verification and password-reset messages through the shared renderer in `lib/auth/index.ts`.
- Existing wallet, order, low-balance and support notification emails already use `sendEmail`; that function now uses the same shared branded template.
- Added email renderer tests for branding, CTA, responsive markup, and escaping.

## Verification

- Unit suite: 104 passed, 0 failed, 1 skipped (database integration test skipped without a configured database).
- A production build and TypeScript check could not be completed in this workspace because project dependencies (`next`, `react`, `lucide-react`, and type packages) are not installed. Install dependencies in the deployment environment and run `npm run typecheck`, `npm run build`, and `npm run test:unit` before release.
- No live deployment or real email delivery was performed. Verify the rendered messages in Gmail, Apple Mail and Outlook using the configured Resend account before enabling in production.
