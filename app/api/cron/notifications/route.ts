import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/db/pool';
import { isValidCronAuthorization } from '@/lib/security/cron';
import { emailEscape, sendEmail, usd } from '@/lib/email';
import { readWalletBalance } from '@/lib/orders/persistence';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Claimed = { id: string; type: string; amount_minor: string; currency: string; description: string | null; user_id: string; email: string; name: string; email_notifications: boolean };

/**
 * Sends account emails for newly posted wallet activity (deposit credited, order refunded, referral reward)
 * and a low-balance nudge after purchases. Rows are claimed with `notified_at` (SKIP LOCKED) so overlapping
 * runs never double-send; a failed send releases the claim so the next run retries.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!isValidCronAuthorization(request.headers.get('authorization'), secret)) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  const pool = getPool();
  const claimed = await pool.query<Claimed>(
    `WITH picked AS (
       SELECT id FROM wallet_transactions WHERE notified_at IS NULL AND status='posted' ORDER BY created_at ASC LIMIT 100 FOR UPDATE SKIP LOCKED)
     UPDATE wallet_transactions wt SET notified_at=now() FROM picked, wallets w, users u
      WHERE wt.id=picked.id AND w.id=wt.wallet_id AND u.id=w.user_id
  RETURNING wt.id,wt.type,wt.amount_minor::text,wt.currency,wt.description,u.id AS user_id,u.email,u.name,u.email_notifications`);
  let sent = 0, failed = 0;
  const purchasers = new Set<string>();
  for (const tx of claimed.rows) {
    if (tx.type === 'purchase') purchasers.add(tx.user_id);
    if (!['deposit', 'refund', 'referral'].includes(tx.type) || !tx.email_notifications) continue;
    const amount = usd(Number(tx.amount_minor));
    const copy = {
      deposit: { subject: `Deposit received: ${amount}`, heading: 'Your deposit was credited', body: `${amount} has been added to your getotp wallet.`, cta: { label: 'Buy a number', path: '/dashboard/buy' } },
      refund: { subject: `Refund issued: ${amount}`, heading: 'Your order was refunded', body: `${amount} was returned to your wallet${tx.description ? ` (${emailEscape(tx.description)})` : ''}.`, cta: { label: 'View wallet', path: '/dashboard/wallet' } },
      referral: { subject: `You earned a ${amount} referral reward`, heading: 'Referral reward credited', body: `Someone you invited made their first deposit, so ${amount} was added to your wallet.`, cta: { label: 'View referrals', path: '/dashboard/referrals' } },
    }[tx.type as 'deposit' | 'refund' | 'referral'];
    try {
      await sendEmail({ to: tx.email, subject: copy.subject, heading: copy.heading, paragraphs: [`Hello ${emailEscape(tx.name)},`, copy.body], cta: copy.cta });
      sent += 1;
    } catch { failed += 1; await pool.query('UPDATE wallet_transactions SET notified_at=NULL WHERE id=$1', [tx.id]).catch(() => undefined); }
  }

  let lowBalance = 0;
  if (purchasers.size) {
    const setting = await pool.query<{ value: string }>("SELECT value FROM app_settings WHERE key='low_balance_minor'");
    const threshold = Number(setting.rows[0]?.value ?? 100);
    const users = await pool.query<{ id: string; email: string; name: string }>(
      `SELECT id,email,name FROM users WHERE id = ANY($1::uuid[]) AND email_notifications AND (last_low_balance_email_at IS NULL OR last_low_balance_email_at < now() - interval '24 hours')`, [[...purchasers]]);
    for (const u of users.rows) {
      const { balanceMinor } = await readWalletBalance(u.id, 'USD');
      if (balanceMinor >= threshold) continue;
      try {
        await sendEmail({ to: u.email, subject: 'Your getotp balance is running low', heading: 'Low wallet balance', paragraphs: [`Hello ${emailEscape(u.name)},`, `Your balance is ${usd(balanceMinor)}. Top up to keep receiving verification codes without interruption.`], cta: { label: 'Add funds', path: '/dashboard/top-up' } });
        await pool.query('UPDATE users SET last_low_balance_email_at=now() WHERE id=$1', [u.id]);
        lowBalance += 1;
      } catch { failed += 1; }
    }
  }
  return NextResponse.json({ claimed: claimed.rowCount, sent, lowBalance, failed }, { headers: { 'Cache-Control': 'no-store' } });
}
export async function GET(request: NextRequest) { return POST(request); }
