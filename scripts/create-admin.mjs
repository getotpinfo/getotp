// Creates (or promotes) an administrator directly in the database. Run from a trusted machine only.
//   DATABASE_URL="postgres://…" ADMIN_EMAIL="you@example.com" ADMIN_NAME="Your Name" ADMIN_PASSWORD="at-least-12-characters" npm run admin:create
// If the email already exists, the account is promoted to admin, activated and email-verified; the password is changed only if ADMIN_PASSWORD is set.
import pg from 'pg';
import { randomBytes, scrypt as scryptCb } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(scryptCb);
const { DATABASE_URL, ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD } = process.env;
if (!DATABASE_URL || !ADMIN_EMAIL) { console.error('DATABASE_URL and ADMIN_EMAIL are required.'); process.exit(1); }
if (ADMIN_PASSWORD && ADMIN_PASSWORD.length < 12) { console.error('ADMIN_PASSWORD must be at least 12 characters.'); process.exit(1); }
const email = ADMIN_EMAIL.trim().toLowerCase();
// Same format as lib/auth/index.ts hashPassword().
async function hash(password) { const salt = randomBytes(16).toString('hex'); const key = await scrypt(password, salt, 64); return `scrypt$${salt}$${key.toString('hex')}`; }
const pool = new pg.Pool({ connectionString: DATABASE_URL, ssl: process.env.DATABASE_SSL === 'disable' ? false : { rejectUnauthorized: true } });
try {
  const existing = await pool.query('SELECT id FROM users WHERE email=$1', [email]);
  if (existing.rowCount) {
    const sets = ["role='admin'", "status='active'", 'email_verified_at=COALESCE(email_verified_at, now())', 'updated_at=now()']; const args = [existing.rows[0].id];
    if (ADMIN_PASSWORD) { args.push(await hash(ADMIN_PASSWORD)); sets.push(`password_hash=$${args.length}`); }
    await pool.query(`UPDATE users SET ${sets.join(', ')} WHERE id=$1`, args);
    console.log(`Promoted existing account ${email} to admin.`);
  } else {
    if (!ADMIN_PASSWORD) { console.error('No account with that email exists yet: set ADMIN_PASSWORD (12+ characters) to create it.'); process.exit(1); }
    await pool.query("INSERT INTO users (name,email,password_hash,role,status,email_verified_at) VALUES ($1,$2,$3,'admin','active',now())", [ADMIN_NAME?.trim() || 'Administrator', email, await hash(ADMIN_PASSWORD)]);
    console.log(`Created admin account ${email}.`);
  }
} catch (e) { console.error('Failed:', e instanceof Error ? e.message : e); process.exitCode = 1; }
finally { await pool.end(); }
