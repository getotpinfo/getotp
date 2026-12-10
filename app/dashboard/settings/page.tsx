'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, LoaderCircle, Monitor, ShieldCheck } from 'lucide-react';
import { useWorkspace } from '@/components/workspace';
import { Toggle } from '@/components/ui';
import { timeAgo } from '@/lib/ui/format';
import { applyTheme, readTheme, watchDeviceTheme, type Theme } from '@/lib/ui/theme';

type Session = { id: string; device: string; ip: string | null; createdAt: string; current: boolean };

async function api(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Something went wrong. Please try again.');
  return d;
}

function SecurityPanel() {
  const { refresh } = useWorkspace();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [backupLeft, setBackupLeft] = useState(0);
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [codes, setCodes] = useState<string[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [disabling, setDisabling] = useState(false);

  const load = useCallback(async () => {
    try { const d = await api('/api/account/2fa', 'GET'); setEnabled(d.enabled); setBackupLeft(d.backupCodesRemaining); } catch { setEnabled(null); }
    try { const d = await api('/api/account/sessions', 'GET'); setSessions(d.sessions); } catch { setSessions([]); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function run(fn: () => Promise<void>) { setBusy(true); setError(''); setInfo(''); try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); } finally { setBusy(false); } }
  const start = () => run(async () => { setSetup(await api('/api/account/2fa', 'POST', { action: 'setup' })); setCode(''); });
  const enable = (e: React.FormEvent) => { e.preventDefault(); return run(async () => { const d = await api('/api/account/2fa', 'POST', { action: 'enable', code }); setCodes(d.backupCodes); setSetup(null); setCode(''); await load(); await refresh(); }); };
  const disable = (e: React.FormEvent) => { e.preventDefault(); return run(async () => { await api('/api/account/2fa', 'POST', { action: 'disable', password, code }); setDisabling(false); setPassword(''); setCode(''); setInfo('Two-step verification is off.'); await load(); await refresh(); }); };
  const revoke = (id: string) => run(async () => { await api('/api/account/sessions', 'DELETE', { id }); await load(); });
  const revokeAll = () => run(async () => { const d = await api('/api/account/sessions', 'DELETE', { all: true }); setInfo(d.revoked ? `Signed out ${d.revoked} other device${d.revoked === 1 ? '' : 's'}.` : 'No other devices were signed in.'); await load(); });

  return (
    <div>
      <h2 className="settings-title">Security</h2>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {info && <div className="alert alert-success" role="status">{info}</div>}

      <div className="settings-box">
        <div className="setting-row"><div><b>Two-step verification</b><p className="settings-copy">{enabled ? `On. ${backupLeft} backup code${backupLeft === 1 ? '' : 's'} left.` : 'Require a code from an authenticator app (Google Authenticator, 1Password, Authy) when you sign in.'}</p></div>
          {enabled === false && !setup && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void start()}><ShieldCheck size={14} /> Turn on</button>}
          {enabled && !disabling && <button className="btn btn-outline btn-sm" onClick={() => { setDisabling(true); setError(''); }}>Turn off</button>}
        </div>
        {setup && (
          <form onSubmit={enable} className="twofa-setup">
            <p className="settings-copy">1. Add this key to your authenticator app (choose “enter a setup key”, time-based).</p>
            <div className="key-secret"><span style={{ flex: 1 }} aria-label="Setup key">{setup.secret.match(/.{1,4}/g)?.join(' ')}</span></div>
            <p className="fine-note">On a phone, <a href={setup.otpauthUrl}>tap here to open it in your authenticator app</a>.</p>
            <label className="field-label">2. Enter the 6-digit code it shows<input className="input otp-input" inputMode="numeric" autoComplete="one-time-code" maxLength={8} required value={code} onChange={e => setCode(e.target.value)} placeholder="123456" /></label>
            <div className="btn-row"><button className="btn btn-primary" disabled={busy}>{busy ? 'Checking…' : 'Verify and turn on'}</button><button type="button" className="btn btn-outline" onClick={() => setSetup(null)}>Cancel</button></div>
          </form>
        )}
        {disabling && (
          <form onSubmit={disable} className="twofa-setup">
            <p className="settings-copy">Confirm with your password and a current code (or a backup code).</p>
            <label className="field-label">Password<input className="input" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>
            <label className="field-label">Code<input className="input otp-input" required maxLength={20} value={code} onChange={e => setCode(e.target.value)} /></label>
            <div className="btn-row"><button className="btn btn-primary" disabled={busy}>Turn off</button><button type="button" className="btn btn-outline" onClick={() => setDisabling(false)}>Cancel</button></div>
          </form>
        )}
        {codes.length > 0 && (
          <div className="alert alert-warn" role="status">
            <div><b>Save your backup codes.</b> Each works once if you lose your phone. They will not be shown again.
              <ul className="backup-grid">{codes.map(c => <li key={c}>{c}</li>)}</ul>
              <button className="btn btn-outline btn-xs" onClick={() => void navigator.clipboard?.writeText(codes.join('\n'))}>Copy all</button> <button className="btn btn-outline btn-xs" onClick={() => setCodes([])}>I’ve saved them</button></div>
          </div>
        )}
      </div>

      <div className="settings-box">
        <div className="setting-row"><div><b>Active sessions</b><p className="settings-copy">Devices currently signed in to your account.</p></div>
          {sessions.some(s => !s.current) && <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => void revokeAll()}>Sign out other devices</button>}</div>
        <ul className="session-list">
          {sessions.map(s => (
            <li key={s.id}><Monitor size={18} /><div><b>{s.device}{s.current && <em className="pill-best">This device</em>}</b><small>{s.ip ? `${s.ip} · ` : ''}signed in {timeAgo(s.createdAt)}</small></div>
              {!s.current && <button className="btn btn-outline btn-xs" disabled={busy} onClick={() => void revoke(s.id)}>Sign out</button>}</li>
          ))}
          {sessions.length === 0 && <li><small>No session information available.</small></li>}
        </ul>
      </div>

      <div className="settings-box"><p className="settings-copy">To change your password, request a one-time reset link sent to your email.</p><Link href="/forgot-password" className="btn btn-outline">Reset password</Link></div>
    </div>
  );
}

const TABS = ['Profile', 'Security', 'Notifications', 'Preferences', 'API'] as const;
type Tab = (typeof TABS)[number];

export default function SettingsPage() {
  const { user, refresh } = useWorkspace();
  const [tab, setTab] = useState<Tab>('Profile');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [language, setLanguage] = useState('English');
  const [currency, setCurrency] = useState('USD');
  const [languages, setLanguages] = useState<string[]>(['English']);
  const [currencies, setCurrencies] = useState<string[]>(['USD']);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [theme, setTheme] = useState<Theme>('light');

  useEffect(() => { setTheme(readTheme()); return watchDeviceTheme(); }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/profile', { cache: 'no-store', credentials: 'same-origin' }).then(r => r.json().then(d => ({ ok: r.ok, d }))).then(({ ok, d }) => {
      if (cancelled || !ok) return;
      setName(d.profile.name); setEmail(d.profile.email); setLanguage(d.profile.language); setCurrency(d.profile.currency.trim()); setEmailNotifications(d.profile.emailNotifications !== false);
      if (Array.isArray(d.languages)) setLanguages(d.languages); if (Array.isArray(d.currencies)) setCurrencies(d.currencies);
    }).catch(() => { if (!cancelled && user) { setName(user.name); setEmail(user.email); } });
    return () => { cancelled = true; };
  }, [user]);

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setSaved(false);
    try {
      const r = await fetch('/api/profile', { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, language, currency, emailNotifications }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Your changes could not be saved.');
      setName(d.profile.name); setSaved(true); await refresh(); window.setTimeout(() => setSaved(false), 2500);
    } catch (x) { setError(x instanceof Error ? x.message : 'Your changes could not be saved.'); }
    finally { setBusy(false); }
  }

  const initials = (name || email || 'G').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase()).join('') || 'G';

  return (
    <div className="settings-card card">
      <div className="wizard-head"><Link href="/dashboard" className="icon-btn" aria-label="Back to dashboard"><ArrowLeft size={19} /></Link><h1>Settings</h1></div>
      <div className="settings-tabs" role="tablist">{TABS.map(t => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</div>

      {tab === 'Profile' && (
        <form onSubmit={save}>
          <h2 className="settings-title">Profile Information</h2>
          <div className="settings-box">
            <div className="photo-row"><span className="avatar-lg">{initials}</span></div>
            <label className="field-label">Full Name<input className="input" value={name} onChange={e => setName(e.target.value)} minLength={2} maxLength={80} required /></label>
            <label className="field-label">Email Address<input className="input" value={email} readOnly /></label>
            <label className="field-label">Preferred Language<span className="select-field"><select value={language} onChange={e => setLanguage(e.target.value)}>{languages.map(l => <option key={l}>{l}</option>)}</select></span></label>
            <label className="field-label">Preferred Currency<span className="select-field"><select value={currency} onChange={e => setCurrency(e.target.value)}>{currencies.map(c => <option key={c}>{c}</option>)}</select></span></label>
            <p className="fine-note">Your email is your verified sign-in and can’t be changed here. Wallet balances are held in USD.</p>
          </div>
          {error && <div className="alert alert-error" role="alert">{error}</div>}
          <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={busy}>{busy ? <><LoaderCircle className="spin" size={16} /> Saving…</> : saved ? <><Check size={16} /> Saved</> : 'Save Changes'}</button>
        </form>
      )}
      {tab === 'Security' && <SecurityPanel />}
      {tab === 'Notifications' && (
        <form onSubmit={save}>
          <h2 className="settings-title">Notifications</h2>
          <div className="settings-box">
            <div className="setting-row"><div><b>Email notifications</b><p className="settings-copy">Get an email when a deposit is credited, an order is refunded, you earn a referral reward, your balance runs low, or support replies to a ticket.</p></div>
              <Toggle on={emailNotifications} onChange={setEmailNotifications} label="Email notifications" /></div>
            <p className="fine-note">New SMS messages always appear in My Orders as they arrive. Security emails (verification, password reset) are always sent.</p>
          </div>
          {error && <div className="alert alert-error" role="alert">{error}</div>}
          <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={busy}>{busy ? <><LoaderCircle className="spin" size={16} /> Saving…</> : saved ? <><Check size={16} /> Saved</> : 'Save Changes'}</button>
        </form>
      )}
      {tab === 'Preferences' && (
        <div>
          <h2 className="settings-title">Preferences</h2>
          <div className="settings-box">
            <label className="field-label">Appearance<span className="select-field"><select value={theme} onChange={e => { const t = e.target.value as Theme; setTheme(t); applyTheme(t); }}><option value="light">Light</option><option value="dark">Dark</option><option value="system">Match my device</option></select></span></label>
            <p className="fine-note">Saved on this device. Language and currency are saved to your account under the Profile tab.</p>
            <button className="btn btn-outline" onClick={() => setTab('Profile')}>Go to Profile</button>
          </div>
        </div>
      )}
      {tab === 'API' && (
        <div><h2 className="settings-title">API</h2><div className="settings-box"><p className="settings-copy">Create and revoke your API keys in API &amp; Developer.</p><Link href="/dashboard/api" className="btn btn-outline">API &amp; Developer</Link></div></div>
      )}
    </div>
  );
}
