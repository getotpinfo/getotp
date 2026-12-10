import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyPassword } from '@/lib/auth';
import { badOrigin, getSignedInUser, hasTrustedOrigin, NO_STORE, unauthorized, unavailable } from '@/lib/auth/user';
import { getPool } from '@/lib/db/pool';
import { decryptField, encryptField } from '@/lib/security/field-encryption';
import { generateBackupCodes, generateTotpSecret, otpauthUrl, verifyTotp } from '@/lib/totp';
import { hashBackupCode, verifySecondFactor } from '@/lib/auth/mfa';
import { consumeAuthAttempt } from '@/lib/auth/rate-limit';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const bodySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('setup') }),
  z.object({ action: z.literal('enable'), code: z.string().trim().min(6).max(8) }),
  z.object({ action: z.literal('disable'), password: z.string().min(1).max(128), code: z.string().trim().min(6).max(20) }),
]);

export async function GET(request: NextRequest) {
  const user = await getSignedInUser(request); if (!user) return unauthorized();
  try {
    const r = await getPool().query<{ enabled: boolean; backups: number }>('SELECT (totp_enabled_at IS NOT NULL) AS enabled, cardinality(totp_backup_hashes) AS backups FROM users WHERE id=$1', [user.id]);
    return NextResponse.json({ enabled: Boolean(r.rows[0]?.enabled), backupCodesRemaining: Number(r.rows[0]?.backups ?? 0) }, { headers: NO_STORE });
  } catch { return unavailable('Two-factor settings are'); }
}

export async function POST(request: NextRequest) {
  const user = await getSignedInUser(request); if (!user) return unauthorized();
  if (!hasTrustedOrigin(request)) return badOrigin();
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request.' }, { status: 400, headers: NO_STORE });
  try {
    const pool = getPool();
    const limit = await consumeAuthAttempt(`2fa-manage:${user.id}`, 10, 900, 900);
    if (!limit.allowed) return NextResponse.json({ error: 'Too many attempts. Please wait before trying again.' }, { status: 429, headers: NO_STORE });
    const row = (await pool.query<{ totp_secret_ciphertext: string | null; totp_enabled_at: Date | null; password_hash: string | null }>('SELECT totp_secret_ciphertext,totp_enabled_at,password_hash FROM users WHERE id=$1', [user.id])).rows[0];
    if (parsed.data.action === 'setup') {
      if (row.totp_enabled_at) return NextResponse.json({ error: 'Two-factor authentication is already on.' }, { status: 409, headers: NO_STORE });
      const secret = generateTotpSecret();
      await pool.query('UPDATE users SET totp_secret_ciphertext=$2 WHERE id=$1', [user.id, encryptField(secret)]);
      return NextResponse.json({ secret, otpauthUrl: otpauthUrl(secret, user.email) }, { headers: NO_STORE });
    }
    if (parsed.data.action === 'enable') {
      if (row.totp_enabled_at || !row.totp_secret_ciphertext) return NextResponse.json({ error: 'Start setup first.' }, { status: 409, headers: NO_STORE });
      if (!verifyTotp(decryptField(row.totp_secret_ciphertext), parsed.data.code)) return NextResponse.json({ error: 'That code is not correct. Check your authenticator app and try again.' }, { status: 400, headers: NO_STORE });
      const codes = generateBackupCodes();
      await pool.query('UPDATE users SET totp_enabled_at=now(), totp_backup_hashes=$2 WHERE id=$1', [user.id, codes.map(hashBackupCode)]);
      await pool.query(`INSERT INTO audit_logs (actor_user_id,action,target_type,target_id) VALUES ($1,'2fa.enabled','user',$1)`, [user.id]);
      // Backup codes are shown exactly once.
      return NextResponse.json({ enabled: true, backupCodes: codes }, { headers: NO_STORE });
    }
    // disable: needs the password AND a current code, so a stolen session alone cannot remove 2FA
    if (!row.totp_enabled_at) return NextResponse.json({ error: 'Two-factor authentication is not on.' }, { status: 409, headers: NO_STORE });
    if (!row.password_hash || !(await verifyPassword(parsed.data.password, row.password_hash)) || !(await verifySecondFactor(user.id, parsed.data.code))) return NextResponse.json({ error: 'Password or code is not correct.' }, { status: 400, headers: NO_STORE });
    await pool.query('UPDATE users SET totp_enabled_at=NULL, totp_secret_ciphertext=NULL, totp_backup_hashes=$2 WHERE id=$1', [user.id, []]);
    await pool.query(`INSERT INTO audit_logs (actor_user_id,action,target_type,target_id) VALUES ($1,'2fa.disabled','user',$1)`, [user.id]);
    return NextResponse.json({ enabled: false }, { headers: NO_STORE });
  } catch { return unavailable('Two-factor settings are'); }
}
