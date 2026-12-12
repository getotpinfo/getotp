# GetOTP Landing Header Redesign

## Changes
- Increased the landing header's visual hierarchy with a larger, compact brand lockup.
- Added a translucent, blurred sticky header with a softer border.
- Refined desktop navigation spacing and active-state underline.
- Restyled the primary Get Started action with a red gradient and subtle elevation.
- Restyled the mobile menu control as a square, bordered surface and refined the dropdown panel/backdrop.
- Added responsive sizing for narrow screens and reduced-motion handling.
- Kept the existing routes, navigation destinations, login/signup behavior, and theme control.

## Files changed
- `app/page.tsx`
- `app/globals.css`
- `components/landing/MobileNav.tsx`

## Validation
- Reviewed the existing header and navigation component wiring.
- Confirmed the mobile menu retains its existing open/close, Escape-key, backdrop-click, and link-click behavior.
- Automated typecheck/build was not run because dependencies (`node_modules`) are not installed in this workspace.
