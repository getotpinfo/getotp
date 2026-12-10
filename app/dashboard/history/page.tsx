'use client';
import { useMemo } from 'react';
import { History as HistoryIcon, MessageSquare, ShoppingCart } from 'lucide-react';
import { EmptyState, PageHead, StatusPill } from '@/components/ui';
import { useWorkspace } from '@/components/workspace';
import { countryName, money, orderRef } from '@/lib/ui/format';

export default function HistoryPage() {
  const { orders, transactions, loaded } = useWorkspace();
  const items = useMemo(() => [
    ...orders.map(o => ({ key: `o-${o.id}`, kind: 'order' as const, at: o.createdAt, title: `Order #${orderRef(o.id)}`, sub: `${countryName(o.countryCode)} · ${o.serviceName} · ${money(o.priceMinor, o.currency)}`, status: o.status })),
    ...transactions.map(t => ({ key: `t-${t.id}`, kind: 'tx' as const, at: t.createdAt, title: t.type === 'deposit' ? 'Wallet top up' : t.type.charAt(0).toUpperCase() + t.type.slice(1), sub: `${money(t.amountMinor, t.currency)}${t.description ? ` · ${t.description}` : ''}`, status: t.status === 'posted' ? 'Successful' : t.status })),
  ].sort((a, b) => +new Date(b.at) - +new Date(a.at)), [orders, transactions]);

  return (
    <>
      <PageHead title="History" desc="A single timeline of your orders and wallet activity." />
      <section className="card flush">
        {items.length === 0 ? (
          <EmptyState icon={<HistoryIcon size={22} />} title={loaded ? 'Nothing here yet' : 'Loading…'} desc="Orders and wallet activity will build up here as you use getotp." />
        ) : (
          <ul className="tx-list">
            {items.map(i => (
              <li key={i.key}>
                <span className={`activity-icon ${i.kind === 'order' ? 'rose' : 'green'}`}>{i.kind === 'order' ? <MessageSquare size={16} /> : <ShoppingCart size={16} />}</span>
                <div><b>{i.title}</b><small>{i.sub}</small></div>
                <StatusPill status={i.status} />
                <small className="faint when">{new Date(i.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</small>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
