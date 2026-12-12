'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowLeft, BadgeDollarSign, ClipboardList, CreditCard, FileClock, Gift, Globe2, LayoutDashboard, Layers, 
  Landmark, Server, Settings, Users, Wallet, Menu, X, Scale, TrendingUp, LifeBuoy, ShieldAlert, Activity, LayoutTemplate, BadgePercent,
} from 'lucide-react';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';

type Item = { label: string; icon: typeof Users; href?: string; perm?: string };
const ITEMS: Item[] = [
  { label: 'Dashboard', icon: LayoutDashboard, href: '/dashboard' },
  { label: 'Users', icon: Users, href: '/admin/users', perm: 'users:read' },
  { label: 'Orders', icon: ClipboardList, href: '/admin/orders', perm: 'users:read' },
  { label: 'Support Inbox', icon: LifeBuoy, href: '/admin/support', perm: 'support:read' },
  { label: 'Reports', icon: TrendingUp, href: '/admin/reports', perm: 'reports:read' },
  { label: 'Risk & Limits', icon: ShieldAlert, href: '/admin/risk', perm: 'risk:read' },
  { label: 'Deposits', icon: Landmark, href: '/admin/deposits', perm: 'deposits:read' },
  { label: 'Deposit Policy', icon: BadgePercent, href: '/admin/deposit-policy', perm: 'payments:settings' },
  { label: 'Providers', icon: Server, href: '/admin/providers', perm: 'providers:manage' },
  { label: 'Provider Health', icon: Activity, href: '/admin/provider-health', perm: 'providers:read' },
  { label: 'Services', icon: Layers, href: '/admin/services', perm: 'providers:read' },
  { label: 'Manage Countries & Services', icon: Globe2, href: '/admin/custom-catalog', perm: 'providers:manage' },
  { label: 'Countries', icon: Globe2, href: '/admin/countries', perm: 'providers:read' },
  { label: 'Pricing', icon: BadgeDollarSign, href: '/admin/pricing', perm: 'payments:settings' },
  { label: 'Landing Page', icon: LayoutTemplate, href: '/admin/landing', perm: 'payments:settings' },
  { label: 'Payments', icon: CreditCard, href: '/admin/payments', perm: 'payments:settings' },
  { label: 'Reconciliation', icon: Scale, href: '/admin/reconciliation', perm: 'payments:reconcile' },
  { label: 'Wallets', icon: Wallet, href: '/admin/wallets', perm: 'reports:read' },
  { label: 'Referrals', icon: Gift, href: '/admin/referrals', perm: 'reports:read' },
  { label: 'Audit Logs', icon: FileClock, href: '/admin/audit', perm: 'risk:manage' },
  { label: 'Settings', icon: Settings, href: '/admin/settings', perm: 'risk:manage' },
];
const TITLES: Record<string, string> = { '/admin/users': 'Users', '/admin/orders': 'Orders', '/admin/providers': 'Providers', '/admin/services': 'Services', '/admin/countries': 'Countries', '/admin/pricing': 'Pricing', '/admin/landing': 'Landing Page', '/admin/wallets': 'Wallets', '/admin/referrals': 'Referrals', '/admin/audit': 'Audit Logs', '/admin/settings': 'Settings', '/admin/payments': 'Payment Methods', '/admin/deposit-policy': 'Deposit Policy', '/admin/deposits': 'Deposit Review', '/admin/reconciliation': 'Payment Reconciliation', '/admin/support': 'Support Inbox', '/admin/reports': 'Reports', '/admin/risk': 'Risk & Limits', '/admin/provider-health': 'Provider Health', '/admin/custom-catalog': 'Manage Countries & Services' };

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/admin/payments';
  const [open, setOpen] = useState(false);
  const [perms, setPerms] = useState<string[] | null>(null);
  const [me, setMe] = useState<{ name: string; email: string; role: string } | null>(null);
  // Show only what this role may open; the server enforces the same permissions on every request.
  useEffect(() => { fetch('/api/auth/me', { cache: 'no-store', credentials: 'same-origin' }).then(r => r.json()).then(d => { setPerms(d.user?.permissions ?? null); setMe(d.user ? { name: d.user.name, email: d.user.email, role: d.user.role } : null); }).catch(() => { setPerms(null); setMe(null); }); }, []);
  const items = ITEMS.filter(i => !i.perm || (perms !== null && perms.includes(i.perm)));
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  const title = TITLES[pathname] ?? 'Administration';

  return (
    <div className="admin">
      <header className="admin-top">
        <button className="icon-btn admin-menu" aria-label="Toggle navigation" onClick={() => setOpen(v => !v)}>{open ? <X size={20} /> : <Menu size={20} />}</button>
        <h1 className="admin-title">Admin <i>•</i> {title}</h1>
        {me && <div className="admin-who" title={me.email}><b>{me.email}</b><small>{me.role}</small></div>}
        <ThemeToggle />
        <Link href="/dashboard" className="btn btn-outline btn-sm" aria-label="Back to app"><ArrowLeft size={14} /><span className="back-label">Back to app</span></Link>
      </header>
      {open && <div className="admin-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />}
      <div className="admin-body-wrap">
        <aside className={`admin-side${open ? ' open' : ''}`}>
          <div className="admin-brand"><Logo size={30} /></div>
          <nav aria-label="Admin">
            {items.map(item => {
              const active = item.href && (pathname === item.href);
              const inner = <><item.icon size={17} strokeWidth={1.8} /><span>{item.label}</span></>;
              return item.href
                ? <Link key={item.label} href={item.href} className={`admin-link${active ? ' selected' : ''}`}>{inner}</Link>
                : <span key={item.label} className="admin-link disabled" title="Not available yet" aria-disabled="true">{inner}</span>;
            })}
          </nav>
          {me && <div className="admin-me"><small>Signed in as</small><b>{me.name}</b><span title={me.email}>{me.email}</span><em>{me.role}</em></div>}
        </aside>
        <main className="admin-content" id="main">{children}</main>
      </div>
    </div>
  );
}
