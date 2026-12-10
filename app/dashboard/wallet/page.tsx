'use client';
import Link from 'next/link';
import { ArrowDownLeft, ArrowUpRight, Plus, ReceiptText, Wallet } from 'lucide-react';
import { EmptyState, PageHead, StatusPill } from '@/components/ui';
import { useWorkspace } from '@/components/workspace';
import { money, timeAgo } from '@/lib/ui/format';

const LABEL: Record<string, string> = { deposit: 'Top up', purchase: 'Purchase', refund: 'Refund', adjustment: 'Adjustment', referral: 'Referral reward' };

export default function WalletPage() {
  const { balanceText, walletOk, transactions, loaded } = useWorkspace();
  const now = Date.now();
  return (
    <>
      <PageHead title="Wallet" desc="Your balance and every deposit, purchase and refund.">
        <Link href="/dashboard/top-up" className="btn btn-primary"><Plus size={15} /> Add Funds</Link>
      </PageHead>
      <section className="card balance-card">
        <span className="stat-icon rose"><Wallet size={22} /></span>
        <div><p className="stat-label">Available balance</p><p className="balance-value">{balanceText}</p>{loaded && !walletOk && <p className="fine-note" role="alert">We couldn’t load your balance. Refresh to try again — your funds are not affected.</p>}</div>
        <p className="fine-note">Deposits are credited only after the payment is verified by the provider or approved by an administrator.</p>
      </section>
      <section className="card flush">
        <div className="card-head pad"><div><h2>Transactions</h2><p>Latest 100 wallet movements</p></div></div>
        {transactions.length === 0 ? (
          <EmptyState icon={<ReceiptText size={22} />} title={loaded ? 'No transactions yet' : 'Loading…'} desc="Top-ups, purchases and refunds will be listed here." />
        ) : (
          <ul className="tx-list">
            {transactions.map(t => {
              // The ledger's own entry direction decides the sign; the type list is only a fallback.
              const credit = t.direction ? t.direction === 'credit' : ['deposit', 'refund', 'referral'].includes(t.type);
              return (
                <li key={t.id}>
                  <span className={`activity-icon ${credit ? 'green' : 'rose'}`}>{credit ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}</span>
                  <div><b>{LABEL[t.type] ?? t.type}</b><small>{t.description || timeAgo(t.createdAt, now)}</small></div>
                  <StatusPill status={t.status === 'posted' ? 'Successful' : t.status} />
                  <b className={credit ? 'amt credit' : 'amt'}>{credit ? '+' : '−'}{money(t.amountMinor, t.currency)}</b>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
