import pg from 'pg';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const { Pool } = pg;
if (!process.env.DATABASE_URL) { console.error('DATABASE_URL is required'); process.exit(1); }
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'disable' ? false : { rejectUnauthorized: true } });
try {
  await pool.query('CREATE TABLE IF NOT EXISTS getotp_schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const files = (await readdir(resolve('db/migrations'))).filter(name => /^\d{4}_[a-z0-9_-]+\.sql$/i.test(name)).sort();
  for (const file of files) {
    const prior = await pool.query('SELECT 1 FROM getotp_schema_migrations WHERE name=$1', [file]);
    if (prior.rowCount) { console.log(`Skipped ${file} (already applied)`); continue; }
    const sql = await readFile(resolve('db/migrations', file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO getotp_schema_migrations(name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log(`Applied ${file}`);
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }
} catch (error) { console.error('Migration failed:', error instanceof Error ? error.message : error); process.exitCode = 1; }
finally { await pool.end(); }
