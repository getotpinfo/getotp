'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight, ArrowUp, ChevronDown, ChevronRight, ClipboardCheck, Clock3, Code2, Globe2, Headphones, LockKeyhole,
  Check, MessageSquare, Plus, ShieldCheck, ShoppingCart, Smartphone, Users, Wallet, Zap,
} from 'lucide-react';
import { Flag } from '@/components/Flag';
import { PhoneNumber } from '@/components/PhoneNumber';
import { CardHead, EmptyState, StatusPill } from '@/components/ui';
import { useWorkspace } from '@/components/workspace';
import { countryName, formatPhoneNumber, money, orderRef, timeAgo, statusTone, type OrderRecord } from '@/lib/ui/format';
import { memberLabel } from '@/lib/plans';

const DAY = 86_400_000;

function niceMax(value: number) {
  for (const step of [4, 8, 10, 20, 40, 80, 100, 200, 400, 1000]) if (value <= step) return step;
  return Math.ceil(value / 1000) * 1000;
}

function lastSevenDays(orders: OrderRecord[], metric: 'orders' | 'spend') {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 7 }, (_, i) => new Date(start.getTime() - (6 - i) * DAY));
  const values = days.map(day => {
    const from = day.getTime(); const to = from + DAY;
    // Refunded / failed / expired orders cost the customer nothing, so they are not counted as spend.
    const inDay = orders.filter(o => { const t = new Date(o.createdAt).getTime(); return t >= from && t < to && (metric === 'orders' || statusTone(o.status) !== 'expired'); });
    return metric === 'orders' ? inDay.length : Math.round(inDay.reduce((sum, o) => sum + o.priceMinor, 0) / 100);
  });
  const labels = days.map(d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
  return { values, labels };
}

function ActivityChart({ values, labels }: { values: number[]; labels: string[] }) {
  const W = 560, H = 190, L = 34, R = 14, T = 12, B = 30;
  const max = niceMax(Math.max(0, ...values));
  const x = (i: number) => L + (i * (W - L - R)) / (values.length - 1);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const pts = values.map((v, i) => [x(i), y(v)] as const);
  const line = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
  const area = `${line} L${x(values.length - 1)} ${H - B} L${x(0)} ${H - B} Z`;
  const ticks = [0, 1, 2, 3, 4].map(i => (max * i) / 4);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Order activity over the last 7 days">
      <defs><linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f92b46" stopOpacity=".16" /><stop offset="1" stopColor="#f92b46" stopOpacity="0" /></linearGradient></defs>
      {ticks.map(t => (
        <g key={t}>
          <line className="chart-grid" x1={L} x2={W - R} y1={y(t)} y2={y(t)} />
          <text className="chart-text" x={L - 10} y={y(t) + 3} textAnchor="end" fontSize="9.5">{Number.isInteger(t) ? t : t.toFixed(1)}</text>
        </g>
      ))}
      <path d={area} fill="url(#chartFill)" />
      <path d={line} fill="none" stroke="#f92b46" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
      {pts.map(([px, py], i) => <circle key={i} cx={px} cy={py} r="2.6" fill="#f92b46" />)}
      {labels.map((label, i) => <text className="chart-text" key={label} x={x(i)} y={H - 8} textAnchor="middle" fontSize="9.5">{label}</text>)}
    </svg>
  );
}

function WelcomeArt() {
  return (
    <div className="welcome-art" aria-hidden="true">
      <div className="art-glow" />
      <div className="art-phone">
        <span className="art-notch" />
        <div className="art-bubble-ui"><i /><i /></div>
        <div className="art-code">482931</div>
      </div>
      <div className="art-msg"><MessageSquare size={30} fill="#fff" strokeWidth={0} /><i><b /><b /><b /></i></div>
      <div className="art-shield"><ShieldCheck size={22} strokeWidth={2.4} /></div>
    </div>
  );
}

function MiniBars({ values, labels }: { values: number[]; labels: string[] }) {
  const max = Math.max(1, ...values);
  return (
    <div className="m-bars" role="img" aria-label="Orders over the last 7 days">
      {values.map((v, i) => (
        <div key={labels[i]} className="m-bar">
          <span className="m-bar-val">{v || ''}</span>
          <div className="m-track"><i style={{ height: `${Math.max(6, Math.round((v / max) * 100))}%` }} className={v ? 'on' : ''} /></div>
          <small>{labels[i].split(' ')[1]}</small>
        </div>
      ))}
    </div>
  );
}

function GettingStarted({ funded, ordered }: { funded: boolean; ordered: boolean }) {
  const steps = [
    { done: funded, title: 'Add funds to your wallet', sub: 'Top up once, spend on any number', href: '/dashboard/top-up', cta: 'Top up' },
    { done: ordered, title: 'Buy your first number', sub: 'Pick a country and service', href: '/dashboard/buy', cta: 'Buy' },
    { done: false, title: 'Explore the developer API', sub: 'Automate verifications with API keys', href: '/dashboard/api', cta: 'Open' },
  ];
  const doneCount = steps.filter(x => x.done).length;
  return (
    <section className="card getting-started" aria-label="Getting started">
      <div className="gs-head"><h2>Get started</h2><span>{doneCount} of {steps.length}</span></div>
      <div className="gs-bar" aria-hidden="true"><i style={{ width: `${(doneCount / steps.length) * 100}%` }} /></div>
      <ul>
        {steps.map(st => (
          <li key={st.title} className={st.done ? 'done' : ''}>
            <span className="gs-check">{st.done ? <Check size={13} strokeWidth={3} /> : null}</span>
            <div><b>{st.title}</b><small>{st.sub}</small></div>
            {!st.done && <Link href={st.href} className="btn btn-outline btn-xs">{st.cta}</Link>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function DashboardPage() {
  const { user, balanceMinor, balanceText, walletOk, currency, orders, transactions, loaded } = useWorkspace();
  const [metric, setMetric] = useState<'orders' | 'spend'>('orders');
  const now = Date.now();

  const stats = useMemo(() => {
    const total = orders.length;
    const completed = orders.filter(o => statusTone(o.status) === 'done').length;
    const active = orders.filter(o => statusTone(o.status) === 'active').length;
    const recent = orders.filter(o => now - new Date(o.createdAt).getTime() < 7 * DAY).length;
    const previous = orders.filter(o => { const age = now - new Date(o.createdAt).getTime(); return age >= 7 * DAY && age < 14 * DAY; }).length;
    const month = orders.filter(o => now - new Date(o.createdAt).getTime() < 30 * DAY).length;
    const failed = orders.filter(o => statusTone(o.status) === 'expired').length;
    const growth = previous > 0 ? Math.round(((recent - previous) / previous) * 100) : null;
    return { total, completed, active, recent, growth, month, rate: completed + failed > 0 ? Math.round((completed / (completed + failed)) * 1000) / 10 : null };
  }, [orders, now]);

  const chart = useMemo(() => lastSevenDays(orders, metric), [orders, metric]);

  const countries = useMemo(() => {
    const map = new Map<string, { code: string; count: number; spend: number }>();
    for (const o of orders) {
      if (statusTone(o.status) === 'expired') continue; // refunded / failed orders are not usage or spend
      const code = (o.countryCode || '').toUpperCase();
      const entry = map.get(code) ?? { code, count: 0, spend: 0 };
      entry.count += 1; entry.spend += o.priceMinor; map.set(code, entry);
    }
    return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 5);
  }, [orders]);

  const activity = useMemo(() => {
    const items = [
      ...orders.map(o => ({ kind: 'order' as const, id: o.id, at: o.createdAt, title: `Order #${orderRef(o.id)}`, sub: `${countryName(o.countryCode)} - ${o.serviceName}`, status: o.status })),
      ...transactions.filter(t => t.type === 'deposit').map(t => ({ kind: 'topup' as const, id: t.id, at: t.createdAt, title: 'Top up', sub: money(t.amountMinor, t.currency), status: t.status === 'posted' ? 'Successful' : t.status })),
    ];
    return items.sort((a, b) => +new Date(b.at) - +new Date(a.at)).slice(0, 5);
  }, [orders, transactions]);

  const displayName = user?.name || (user?.email ? user.email.split('@')[0] : '');
  const trend = (text: string) => <p className="stat-trend"><ArrowUp size={11} strokeWidth={2.6} /> {text}</p>;

  return (
    <>
      {/* ───────── Desktop / tablet dashboard ───────── */}
      <div className="dash dash-desktop">
        <div className="dash-main">
          <section className="welcome">
            <div className="welcome-copy">
              <p className="eyebrow">WELCOME BACK,</p>
              <h1>{displayName || 'there'}</h1>
              <p className="welcome-sub">Get temporary phone numbers and receive SMS for verification, safely and instantly.</p>
              <div className="welcome-actions">
                <Link href="/dashboard/buy" className="btn btn-primary">Buy Number <ArrowRight size={15} /></Link>
                <Link href="/dashboard/top-up" className="btn btn-outline">Top Up Wallet</Link>
              </div>
              <ul className="welcome-points">
                <li><Globe2 size={15} />Global Coverage</li>
                <li><Zap size={15} />Instant Delivery</li>
                <li><LockKeyhole size={15} />Secure &amp; Private</li>
                <li><Clock3 size={15} />24/7 Support</li>
              </ul>
            </div>
            <WelcomeArt />
          </section>

          {loaded && walletOk && (stats.total === 0 || balanceMinor === 0) && <GettingStarted funded={balanceMinor > 0} ordered={stats.total > 0} />}

          <section className="stats" aria-label="Account summary">
            <article className="stat">
              <span className="stat-icon rose"><Wallet size={20} /></span>
              <div><p className="stat-label">Wallet Balance</p><p className="stat-value">{balanceText}</p>{trend('Available to spend')}</div>
              <Link href="/dashboard/top-up" className="stat-plus" aria-label="Top up wallet"><Plus size={12} strokeWidth={2.6} /></Link>
            </article>
            <article className="stat">
              <span className="stat-icon blue"><ClipboardCheck size={20} /></span>
              <div><p className="stat-label">Total Orders</p><p className="stat-value">{stats.total}</p>{trend(stats.growth === null ? `${stats.recent} in last 7 days` : `${Math.abs(stats.growth)}% ${stats.growth >= 0 ? 'up' : 'down'} from last week`)}</div>
            </article>
            <article className="stat">
              <span className="stat-icon green"><ShieldCheck size={20} /></span>
              <div><p className="stat-label">Success Rate</p><p className="stat-value">{stats.rate === null ? '—' : `${stats.rate}%`}</p>{trend(`${stats.completed} delivered order${stats.completed === 1 ? '' : 's'}`)}</div>
            </article>
            <article className="stat">
              <span className="stat-icon violet"><Smartphone size={20} /></span>
              <div><p className="stat-label">Active Numbers</p><p className="stat-value">{stats.active}</p>{trend(`${stats.recent} new this week`)}</div>
            </article>
          </section>

          <div className="dash-grid">
            <section className="card chart-card">
              <div className="card-head">
                <div><h2>Order Activity</h2><p>Last 7 days</p></div>
                <label className="select-wrap">
                  <select value={metric} onChange={e => setMetric(e.target.value as 'orders' | 'spend')} aria-label="Chart metric"><option value="orders">Orders</option><option value="spend">Spend ($)</option></select>
                  <ChevronDown size={14} />
                </label>
              </div>
              <ActivityChart values={chart.values} labels={chart.labels} />
            </section>

            <section className="card countries-card">
              <CardHead title="Top Countries" href="/dashboard/buy" />
              {countries.length === 0 ? (
                <p className="muted-note">{loaded ? 'Your most-used countries will appear here after your first order.' : 'Loading…'}</p>
              ) : (
                <ul className="country-list">
                  {countries.map(c => (
                    <li key={c.code}>
                      <Flag code={c.code} size={28} />
                      <div><b>{countryName(c.code)}</b><small>{c.count} order{c.count === 1 ? '' : 's'}</small></div>
                      <span>{money(Math.round(c.spend / c.count), currency)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="card orders-card">
              <CardHead title="Recent Orders" href="/dashboard/orders" />
              {orders.length === 0 ? (
                <EmptyState icon={<Smartphone size={22} />} title="No orders yet" desc="Buy your first number to start receiving SMS verification codes." action={<Link href="/dashboard/buy" className="btn btn-primary btn-sm">Buy Number</Link>} />
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>ID</th><th>Country</th><th>Service</th><th>Number</th><th>Status</th><th>Created</th></tr></thead>
                    <tbody>
                      {orders.slice(0, 5).map(o => (
                        <tr key={o.id}>
                          <td>{orderRef(o.id)}</td>
                          <td><span className="cell-flag"><Flag code={o.countryCode} size={16} />{countryName(o.countryCode)}</span></td>
                          <td>{o.serviceName}</td>
                          <td><PhoneNumber number={o.phoneNumber} country={o.countryCode} size={16} /></td>
                          <td><StatusPill status={o.status} /></td>
                          <td className="faint">{timeAgo(o.createdAt, now)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="card quick-card">
              <CardHead title="Quick Actions" />
              <ul className="quick-list">
                {[
                  { href: '/dashboard/buy', icon: ShoppingCart, title: 'Buy Number', sub: 'Get a new number', tone: 'rose' },
                  { href: '/dashboard/top-up', icon: Wallet, title: 'Top Up Wallet', sub: 'Add funds', tone: 'green' },
                  { href: '/dashboard/api', icon: Code2, title: 'View API Docs', sub: 'Integrate easily', tone: 'blue' },
                  { href: '/dashboard/referrals', icon: Users, title: 'Referral Program', sub: 'Earn rewards', tone: 'violet' },
                ].map(q => (
                  <li key={q.title}>
                    <Link href={q.href}>
                      <span className={`quick-icon ${q.tone}`}><q.icon size={16} /></span>
                      <span><b>{q.title}</b><small>{q.sub}</small></span>
                      <ChevronRight size={15} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>

        <aside className="dash-side">
          <section className="help-card">
            <div>
              <h2>Need help?</h2>
              <p>Our support team is available 24/7 to assist you.</p>
              <Link href="/dashboard/support" className="btn btn-white"><Headphones size={15} /> Contact Support</Link>
            </div>
            <span className="help-art" aria-hidden="true"><Headphones size={74} strokeWidth={1.4} /></span>
          </section>

          <section className="card activity-card">
            <CardHead title="Recent Activity" href="/dashboard/history" />
            {activity.length === 0 ? (
              <p className="muted-note">{loaded ? 'Orders and top-ups will show up here.' : 'Loading…'}</p>
            ) : (
              <ul className="activity-list">
                {activity.map(a => (
                  <li key={`${a.kind}-${a.id}`}>
                    <span className={`activity-icon ${a.kind === 'order' ? 'rose' : 'green'}`}>{a.kind === 'order' ? <MessageSquare size={16} /> : <ShoppingCart size={16} />}</span>
                    <div><b>{a.title}</b><small>{a.sub}</small></div>
                    <div className="activity-meta">
                      <span className={`pill ${a.kind === 'order' && statusTone(a.status) === 'active' ? 'pill-wait' : `pill-${statusTone(a.status)}`}`}>{a.status.charAt(0).toUpperCase() + a.status.slice(1)}</span>
                      <small>{timeAgo(a.at, now)}</small>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="privacy-card">
            <span className="privacy-icon"><ShieldCheck size={24} strokeWidth={1.6} /></span>
            <h2>Your privacy matters</h2>
            <p>We use advanced encryption and security measures to keep your data and messages safe.</p>
            <Link href="/#faq" className="btn btn-ghost-light">Learn More</Link>
          </section>
        </aside>
      </div>

      {/* ───────── Mobile dashboard ───────── */}
      <div className="dash-mobile">
        <div className="m-welcome"><h1>Welcome back,<br />{displayName || 'there'}</h1><p>{memberLabel(user?.planId)}</p></div>
        <section className="m-card m-wallet">
          <div><p className="m-label">Wallet Balance</p><p className="m-value">{balanceText}</p></div>
          <Link href="/dashboard/top-up" className="btn btn-primary btn-sm">Top Up <Plus size={14} /></Link>
        </section>

        <nav className="m-actions" aria-label="Quick actions">
          {[
            { href: '/dashboard/buy', icon: ShoppingCart, label: 'Buy', tone: 'rose' },
            { href: '/dashboard/top-up', icon: Wallet, label: 'Top up', tone: 'green' },
            { href: '/dashboard/api', icon: Code2, label: 'API', tone: 'blue' },
            { href: '/dashboard/referrals', icon: Users, label: 'Refer', tone: 'violet' },
          ].map(a => (
            <Link key={a.label} href={a.href}><span className={`m-ico ${a.tone}`}><a.icon size={20} /></span><b>{a.label}</b></Link>
          ))}
        </nav>

        {loaded && walletOk && (stats.total === 0 || balanceMinor === 0) && <GettingStarted funded={balanceMinor > 0} ordered={stats.total > 0} />}

        <section className="m-stats">
          <div className="m-card m-stat"><span className="m-ico blue"><ClipboardCheck size={17} /></span><p className="m-label">Total Orders</p><p className="m-num">{stats.total}</p></div>
          <div className="m-card m-stat"><span className="m-ico green"><ShieldCheck size={17} /></span><p className="m-label">Success Rate</p><p className="m-num">{stats.rate === null ? '—' : `${stats.rate}%`}</p></div>
          <div className="m-card m-stat"><span className="m-ico violet"><Smartphone size={17} /></span><p className="m-label">Active Numbers</p><p className="m-num">{stats.active}</p></div>
          <div className="m-card m-stat"><span className="m-ico rose"><Clock3 size={17} /></span><p className="m-label">This Month</p><p className="m-num">{stats.month}</p></div>
        </section>

        <section className="m-card m-section">
          <div className="m-orders-head"><h2>Last 7 days</h2><small className="faint">{stats.recent} order{stats.recent === 1 ? '' : 's'}</small></div>
          <MiniBars values={lastSevenDays(orders, 'orders').values} labels={lastSevenDays(orders, 'orders').labels} />
        </section>

        <section className="m-orders">
          <div className="m-orders-head"><h2>Recent Orders</h2><Link href="/dashboard/orders" aria-label="View all orders"><ChevronRight size={16} /></Link></div>
          {orders.length === 0 ? <p className="muted-note" style={{ padding: '14px 4px' }}>{loaded ? 'No orders yet — tap the + button to buy a number.' : 'Loading…'}</p> : (
            <ul>
              {orders.slice(0, 5).map(o => (
                <li key={o.id}>
                  <Flag code={o.countryCode} size={26} />
                  <div><b>{countryName(o.countryCode)}</b><small>{o.serviceName}{o.phoneNumber ? ` · ${formatPhoneNumber(o.phoneNumber, o.countryCode)}` : ''}</small></div>
                  <StatusPill status={o.status} />
                  <small className="faint">{timeAgo(o.createdAt, now)}</small>
                </li>
              ))}
            </ul>
          )}
        </section>

        {countries.length > 0 && (
          <section className="m-card m-section">
            <div className="m-orders-head"><h2>Top Countries</h2><Link href="/dashboard/buy" aria-label="Buy a number"><ChevronRight size={16} /></Link></div>
            <ul className="country-list">
              {countries.slice(0, 3).map(c => (
                <li key={c.code}>
                  <Flag code={c.code} size={26} />
                  <div><b>{countryName(c.code)}</b><small>{c.count} order{c.count === 1 ? '' : 's'}</small></div>
                  <span>{money(Math.round(c.spend / c.count), currency)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {activity.length > 0 && (
          <section className="m-card m-section">
            <div className="m-orders-head"><h2>Recent Activity</h2><Link href="/dashboard/history" aria-label="View history"><ChevronRight size={16} /></Link></div>
            <ul className="activity-list">
              {activity.slice(0, 4).map(a => (
                <li key={`${a.kind}-${a.id}`}>
                  <span className={`activity-icon ${a.kind === 'order' ? 'rose' : 'green'}`}>{a.kind === 'order' ? <MessageSquare size={16} /> : <ShoppingCart size={16} />}</span>
                  <div><b>{a.title}</b><small>{a.sub}</small></div>
                  <div className="activity-meta"><small>{timeAgo(a.at, now)}</small></div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="help-card m-help">
          <div>
            <h2>Need help?</h2>
            <p>Our support team is available 24/7 to assist you.</p>
            <Link href="/dashboard/support" className="btn btn-white"><Headphones size={15} /> Contact Support</Link>
          </div>
          <span className="help-art" aria-hidden="true"><Headphones size={64} strokeWidth={1.4} /></span>
        </section>

        <section className="privacy-card m-privacy">
          <span className="privacy-icon"><ShieldCheck size={22} strokeWidth={1.6} /></span>
          <h2>Your privacy matters</h2>
          <p>Advanced encryption and security measures keep your data and messages safe.</p>
          <Link href="/#faq" className="btn btn-ghost-light">Learn More</Link>
        </section>
      </div>
    </>
  );
}
