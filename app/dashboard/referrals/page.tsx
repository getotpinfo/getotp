'use client';
import { useEffect, useState } from 'react';
import { Check, Copy, Gift, Link2, UserCheck, Users } from 'lucide-react';
import { EmptyState, PageHead } from '@/components/ui';
import { timeAgo } from '@/lib/ui/format';

type Data = { code: string | null; link: string | null; total: number; verified: number; referred: { name: string; status: string; joinedAt: string }[] };

export default function ReferralsPage() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch('/api/referrals', { cache: 'no-store', credentials: 'same-origin' }).then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Referrals are temporarily unavailable.'); setData(d); })
      .catch(e => setError(e instanceof Error ? e.message : 'Referrals are temporarily unavailable.'));
  }, []);
  async function copy() { if (!data?.link) return; try { await navigator.clipboard.writeText(data.link); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { /* clipboard unavailable */ } }

  return (
    <>
      <PageHead title="Referrals" desc="Share your invite link. Anyone who signs up through it is linked to your account." />
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="info-grid three">
        <section className="card info-card"><span className="stat-icon rose"><Link2 size={20} /></span><h3>Your invite link</h3>
          {data?.link ? <div className="copy-box"><code>{data.link}</code><button className="btn btn-outline btn-xs" onClick={copy}>{copied ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy</>}</button></div> : <p>{error ? '—' : 'Preparing your link…'}</p>}
        </section>
        <section className="card info-card"><span className="stat-icon blue"><Users size={20} /></span><h3>Sign-ups</h3><p className="balance-value" style={{ fontSize: 28 }}>{data?.total ?? '—'}</p><p>People who registered with your link.</p></section>
        <section className="card info-card"><span className="stat-icon green"><UserCheck size={20} /></span><h3>Verified</h3><p className="balance-value" style={{ fontSize: 28 }}>{data?.verified ?? '—'}</p><p>Of those, accounts with a verified email.</p></section>
      </div>
      <section className="card flush">
        <div className="card-head pad"><div><h2>Referred users</h2><p>Names are shortened for privacy.</p></div></div>
        {!data || data.referred.length === 0 ? <EmptyState icon={<Gift size={22} />} title="No referrals yet" desc="Share your link to see people who join here." /> : (
          <ul className="tx-list">{data.referred.map((r, i) => <li key={i}><span className="activity-icon violet"><Users size={16} /></span><div><b>{r.name}</b><small>Joined {timeAgo(r.joinedAt)}</small></div><span className={`pill ${r.status === 'Verified' ? 'pill-done' : 'pill-wait'}`}>{r.status}</span></li>)}</ul>
        )}
      </section>
    </>
  );
}
