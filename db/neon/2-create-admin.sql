-- getotp: create your administrator. Edit the three values in the CTE below, then run in the Neon SQL Editor.
-- Get PASSWORD_HASH by running the one-line command from the instructions (it prints scrypt$...$...).
WITH input AS (
  SELECT 'you@example.com'::text            AS email,
         'Your Name'::text                  AS name,
         'PASTE_THE_scrypt$_HASH_HERE'::text AS password_hash
)
INSERT INTO users (name, email, password_hash, role, status, email_verified_at)
SELECT name, lower(email), password_hash, 'admin', 'active', now() FROM input
ON CONFLICT (email) DO UPDATE
  SET role = 'admin', status = 'active', password_hash = EXCLUDED.password_hash,
      email_verified_at = COALESCE(users.email_verified_at, now()), updated_at = now();

-- Check: should show one row with role = admin, status = active, verified = true
SELECT email, role, status, email_verified_at IS NOT NULL AS verified FROM users WHERE role = 'admin';
