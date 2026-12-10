'use client';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { statusLabel, statusTone } from '@/lib/ui/format';

export function StatusPill({ status }: { status: string }) {
  return <span className={`pill pill-${statusTone(status)}`}>{statusLabel(status)}</span>;
}

export function TicketPill({ status }: { status: string }) {
  const [tone, label] = status === 'answered' ? ['completed', 'Replied'] : status === 'closed' ? ['expired', 'Closed'] : ['active', 'Open'];
  return <span className={`pill pill-${tone}`}>{label}</span>;
}

export function Toggle({ on, onChange, disabled, label }: { on: boolean; onChange?: (next: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange?.(!on)} className={`toggle${on ? ' on' : ''}`}>
      <span />
    </button>
  );
}

export function PageHead({ title, desc, back, children }: { title: string; desc?: string; back?: string; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        {back && <Link href={back} className="back-link">← Back</Link>}
        <h1>{title}</h1>
        {desc && <p>{desc}</p>}
      </div>
      {children && <div className="page-head-actions">{children}</div>}
    </div>
  );
}

export function CardHead({ title, sub, href, linkLabel = 'View all' }: { title: string; sub?: string; href?: string; linkLabel?: string }) {
  return (
    <div className="card-head">
      <div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
      {href && <Link href={href} className="view-all">{linkLabel} <ArrowRight size={13} /></Link>}
    </div>
  );
}

export function EmptyState({ icon, title, desc, action }: { icon: ReactNode; title: string; desc: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-icon">{icon}</span>
      <h3>{title}</h3>
      <p>{desc}</p>
      {action}
    </div>
  );
}
