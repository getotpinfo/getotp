import pg from 'pg';
const { Pool } = pg;
if (!process.env.DATABASE_URL) { console.error('DATABASE_URL is required'); process.exit(1); }
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'disable' ? false : { rejectUnauthorized: true } });
try {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const verification = await client.query("DELETE FROM email_verification_tokens WHERE expires_at < now() - interval '7 days' OR consumed_at < now() - interval '30 days'");
    const resets = await client.query("DELETE FROM password_reset_tokens WHERE expires_at < now() - interval '7 days' OR consumed_at < now() - interval '30 days'");
    const sessions = await client.query("DELETE FROM auth_sessions WHERE expires_at < now() - interval '30 days' OR revoked_at < now() - interval '30 days'");
    const limits = await client.query("DELETE FROM auth_rate_limits WHERE window_started_at < now() - interval '7 days'");
    await client.query('COMMIT');
    console.log(JSON.stringify({ emailVerificationTokens: verification.rowCount, passwordResetTokens: resets.rowCount, sessions: sessions.rowCount, rateLimitBuckets: limits.rowCount }));
  } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; }
  finally { client.release(); }
} catch (error) { console.error('Retention cleanup failed:', error instanceof Error ? error.message : error); process.exitCode = 1; }
finally { await pool.end(); }
