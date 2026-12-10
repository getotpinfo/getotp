import { createHash } from 'node:crypto';
import { getPool } from '@/lib/db/pool';
import { decryptField } from '@/lib/security/field-encryption';
import { normalizeBackupCode, verifyTotp } from '@/lib/totp';

/** Secret for signing short-lived pending-login tokens (derived so no extra env var is required). */
export function pendingLoginSecret(): string {
  const base = process.env.ENCRYPTION_KEY;
  if (!base) throw new Error('ENCRYPTION_KEY is not configured.');
  return createHash('sha256').update(`pending-login:${base}`).digest('hex');
}
export const hashBackupCode = (code: string) => createHash('sha256').update(normalizeBackupCode(code)).digest('hex');

/** Verify a TOTP code or consume a one-time backup code. Returns true when the second factor is satisfied. */
export async function verifySecondFactor(userId: string, input: string): Promise<boolean> {
  const r = await getPool().query<{ totp_secret_ciphertext: string | null; totp_backup_hashes: string[] }>('SELECT totp_secret_ciphertext,totp_backup_hashes FROM users WHERE id=$1 AND totp_enabled_at IS NOT NULL', [userId]);
  const row = r.rows[0];
  if (!row?.totp_secret_ciphertext) return false;
  if (verifyTotp(decryptField(row.totp_secret_ciphertext), input)) return true;
  const hash = hashBackupCode(input);
  if (!row.totp_backup_hashes.includes(hash)) return false;
  // Atomic single use: only one concurrent request can remove the hash.
  const used = await getPool().query('UPDATE users SET totp_backup_hashes=array_remove(totp_backup_hashes,$2) WHERE id=$1 AND $2=ANY(totp_backup_hashes)', [userId, hash]);
  return Boolean(used.rowCount);
}
