import { NextRequest, NextResponse } from 'next/server';
import { getUserForSessionToken, SESSION_COOKIE } from '@/lib/auth';
import { getPool } from '@/lib/db/pool';
import { readWalletBalance } from '@/lib/orders/persistence';
import { store } from '@/lib/demo-store';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  if (process.env.NODE_ENV !== 'production' && process.env.GETOTP_DEMO_MODE === 'true') {
    return NextResponse.json({ currency: 'USD', balanceMinor: store.balanceMinor, transactions: [], demo: true }, { headers: { 'Cache-Control': 'no-store' } });
  }
  const user = await getUserForSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: 'Please sign in to view your wallet.' }, { status: 401 });
  try {
    const balance = await readWalletBalance(user.id, 'USD');
    const result = await getPool().query<{id:string;type:string;amount_minor:string;currency:string;status:string;description:string|null;created_at:Date;direction:'credit'|'debit'|null}>(
      `SELECT wt.id,wt.type,wt.amount_minor,wt.currency,wt.status,wt.description,wt.created_at,
              (SELECT le.entry_type FROM ledger_entries le WHERE le.transaction_id=wt.id LIMIT 1) AS direction
         FROM wallet_transactions wt JOIN wallets w ON w.id=wt.wallet_id
        WHERE w.user_id=$1 ORDER BY wt.created_at DESC LIMIT 100`, [user.id]);
    return NextResponse.json({ ...balance, transactions: result.rows.map(row => ({ id: row.id, type: row.type, amountMinor: Number(row.amount_minor), currency: row.currency.trim(), status: row.status, direction: row.direction ?? undefined, description: row.description, createdAt: row.created_at.toISOString() })) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ error: 'Wallet information is temporarily unavailable.' }, { status: 503 }); }
}
