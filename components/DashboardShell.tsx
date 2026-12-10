'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell, ChevronDown, Code2, Crown, FileText, Grid2X2, Headphones, History, Home, LogOut, Menu, Plus, Search,
  Settings, ShieldCheck, ShoppingCart, Users, Wallet, X, CircleSlash, Ellipsis, Twitter, Send, MessageCircle,
} from 'lucide-react';
import { Logo, LogoMark } from './Logo';
import { WorkspaceProvider, useWorkspace } from './workspace';
import { memberLabel } from '@/lib/plans';
import { ThemeToggle } from './ThemeToggle';

const NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: Grid2X2, exact: true },
  { href: '/dashboard/buy', label: 'Buy Number', icon: ShoppingCart },
  { href: '/dashboard/orders', label: 'My Orders', icon: FileText },
  { href: '/dashboard/wallet', label: 'Wallet', icon: Wallet, also: ['/dashboard/top-up'] },
  { href: '/dashboard/history', label: 'History', icon: History },
  { href: '/dashboard/api', label: 'API & Developer', icon: Code2 },
  { href: '/dashboard/referrals', label: 'Referrals', icon: Users },
  { href: '/dashboard/operators', label: 'Disabled Operators', icon: CircleSlash },
  { href: '/dashboard/support', label: 'Support', icon: Headphones },
];

function isActive(pathname: string, item: { href: string; exact?: boolean; also?: string[] }) {
  if (item.exact) return pathname === item.href;
  return [item.href, ...(item.also ?? [])].some(h => pathname === h || pathname.startsWith(`${h}/`));
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  return <WorkspaceProvider><Shell>{children}</Shell></WorkspaceProvider>;
}

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/dashboard';
  const router = useRouter();
  const { user, balanceText } = useWorkspace();
  const [drawer, setDrawer] = useState(false);
  const [menu, setMenu] = useState(false);
  const [query, setQuery] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setDrawer(false); setMenu(false); }, [pathname]);
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [drawer]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const showAdmin = !user || ['admin', 'finance', 'support'].includes(user.role);
  const name = user?.name || 'Your account';
  const initial = (user?.name || user?.email || 'G').trim().charAt(0).toUpperCase();

  async function signOut() {
    try { await fetch('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
    window.location.href = '/login';
  }
  function search(e: React.FormEvent) {
    e.preventDefault();
    router.push(`/dashboard/buy${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''}`);
  }

  const links = (onNavigate?: () => void) => (
    <>
      <nav className="side-nav" aria-label="Main">
        {NAV.map(item => (
          <Link key={item.href} href={item.href} onClick={onNavigate} className={`side-link${isActive(pathname, item) ? ' selected' : ''}`}>
            <item.icon size={18} strokeWidth={1.8} /><span>{item.label}</span>
          </Link>
        ))}
      </nav>
      {showAdmin && (
        <>
          <p className="side-label">ADMIN</p>
          <nav className="side-nav" aria-label="Admin">
            <Link href="/admin/users" onClick={onNavigate} className="side-link"><ShieldCheck size={18} strokeWidth={1.8} /><span>Admin Panel</span></Link>
            <Link href="/dashboard/settings" onClick={onNavigate} className={`side-link${pathname.startsWith('/dashboard/settings') ? ' selected' : ''}`}><Settings size={18} strokeWidth={1.8} /><span>Settings</span></Link>
          </nav>
        </>
      )}
      {!showAdmin && (
        <nav className="side-nav" style={{ marginTop: 18 }} aria-label="Account">
          <Link href="/dashboard/settings" onClick={onNavigate} className={`side-link${pathname.startsWith('/dashboard/settings') ? ' selected' : ''}`}><Settings size={18} strokeWidth={1.8} /><span>Settings</span></Link>
        </nav>
      )}
    </>
  );

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="sidebar-logo"><Logo size={36} /></div>
        {links()}
        <div className="upgrade">
          <span className="upgrade-crown"><Crown size={17} /></span>
          <h3>Upgrade to Pro</h3>
          <p>Get higher limits, lower fees and priority support.</p>
          <Link href="/dashboard/support?subject=Upgrade%20my%20plan" className="btn btn-primary btn-block">Upgrade Now</Link>
        </div>
      </aside>

      {drawer && <div className="drawer-backdrop" onClick={() => setDrawer(false)} />}
      <aside className={`drawer${drawer ? ' open' : ''}`} aria-hidden={!drawer} inert={!drawer}>
        <div className="drawer-head"><Logo size={32} /><button aria-label="Close menu" onClick={() => setDrawer(false)} className="icon-btn"><X size={20} /></button></div>
        {links(() => setDrawer(false))}
        <div className="drawer-foot"><span className="drawer-user">{user?.email}</span><div className="btn-row"><ThemeToggle /><button className="btn btn-outline btn-sm" onClick={signOut}><LogOut size={14} /> Sign out</button></div></div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" aria-label="Open menu" onClick={() => setDrawer(true)}><Menu size={22} /></button>
          <Link href="/dashboard" className="topbar-brand" aria-label="getotp"><LogoMark size={30} /><span>getotp</span></Link>
          <form className="search" onSubmit={search} role="search">
            <Search size={17} />
            <input aria-label="Search" placeholder="Search countries, services, or orders..." value={query} onChange={e => setQuery(e.target.value)} />
          </form>
          <div className="topbar-right">
            <ThemeToggle />
            <button className="icon-btn bell" aria-label="Notifications"><Bell size={20} strokeWidth={1.8} /><i /></button>
            <Link href="/dashboard/top-up" className="balance-pill" aria-label="Add funds"><span>{balanceText}</span><Plus size={15} strokeWidth={2.4} /></Link>
            <div className="user" ref={menuRef}>
              <button className="user-btn" onClick={() => setMenu(v => !v)} aria-haspopup="menu" aria-expanded={menu}>
                <span className="avatar">{initial}<i /></span>
                <span className="user-text"><b>{name}</b><small>{memberLabel(user?.planId)}</small></span>
                <ChevronDown size={15} />
              </button>
              {menu && (
                <div className="user-menu" role="menu">
                  {user?.email && <p className="user-email">{user.email}</p>}
                  <Link href="/dashboard/settings" role="menuitem"><Settings size={15} /> Settings</Link>
                  <button role="menuitem" onClick={signOut}><LogOut size={15} /> Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="content" id="main">{children}</main>

        <footer className="app-footer">
          <div className="app-footer-brand"><b>getotp</b><span>Your trusted SMS verification platform.</span></div>
          <nav aria-label="Legal"><Link href="/terms">Terms</Link><Link href="/privacy">Privacy</Link><Link href="/acceptable-use">Acceptable Use</Link><Link href="/refunds">Refunds</Link><Link href="/dashboard/support">Contact</Link></nav>
          <div className="socials" aria-label="Social"><Twitter size={15} /><MessageCircle size={15} /><Send size={15} /></div>
        </footer>
      </div>

      <nav className="bottom-nav" aria-label="Mobile">
        <Link href="/dashboard" className={pathname === '/dashboard' ? 'active' : ''}><Home size={20} /><span>Home</span></Link>
        <Link href="/dashboard/buy" className={pathname.startsWith('/dashboard/buy') ? 'active' : ''}><ShoppingCart size={20} /><span>Buy</span></Link>
        <Link href="/dashboard/buy" className="fab" aria-label="Buy a number"><Plus size={26} strokeWidth={2.6} /></Link>
        <Link href="/dashboard/wallet" className={pathname.startsWith('/dashboard/wallet') || pathname.startsWith('/dashboard/top-up') ? 'active' : ''}><Wallet size={20} /><span>Wallet</span></Link>
        <button onClick={() => setDrawer(true)}><Ellipsis size={20} /><span>More</span></button>
      </nav>
    </div>
  );
}
