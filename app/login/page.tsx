'use client';
import { ThemeToggle } from '@/components/ThemeToggle';
import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { ArrowRight, LockKeyhole, ShieldCheck } from 'lucide-react';
import { Logo } from '@/components/Logo';

export default function LoginPage() {
  const [verified, setVerified] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pendingToken, setPendingToken] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setVerified(new URLSearchParams(window.location.search).get('verified') || ''); }, []);

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Sign-in failed.');
      if (d.mfaRequired) { setPendingToken(d.pendingToken); setPassword(''); return; }
      location.href = '/dashboard';
    } catch (x) { setError(x instanceof Error ? x.message : 'Sign-in failed.'); }
    finally { setBusy(false); }
  }

  async function verify(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const r = await fetch('/api/auth/mfa', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pendingToken, code }) });
      const d = await r.json();
      if (!r.ok) { if (d.expired) { setPendingToken(''); setCode(''); } throw new Error(d.error || 'Verification failed.'); }
      location.href = '/dashboard';
    } catch (x) { setError(x instanceof Error ? x.message : 'Verification failed.'); }
    finally { setBusy(false); }
  }

  return (
    <main className="auth-shell" id="main"><ThemeToggle className="theme-float" />
      <div className="auth-card">
        <Logo size={38} />
        {pendingToken ? (
          <>
            <p className="auth-kicker">TWO-STEP VERIFICATION</p>
            <h1>Enter your code.</h1>
            <p className="auth-description">Open your authenticator app and enter the 6-digit code for getotp. You can also use one of your backup codes.</p>
            {error && <div className="auth-error" role="alert">{error}</div>}
            <form onSubmit={verify} className="auth-form">
              <label>Verification code<input className="otp-input" inputMode="text" autoComplete="one-time-code" autoFocus required maxLength={20} value={code} onChange={e => setCode(e.target.value)} placeholder="123456" /></label>
              <button className="btn-primary auth-submit" disabled={busy}>{busy ? 'Verifying…' : 'Verify and sign in'} <ShieldCheck size={17} /></button>
            </form>
            <p className="auth-switch"><a href="/login" onClick={e => { e.preventDefault(); setPendingToken(''); setCode(''); setError(''); }}>Use a different account</a></p>
          </>
        ) : (
          <>
            <p className="auth-kicker">YOUR VERIFICATION WORKSPACE</p>
            <h1>Welcome back.</h1>
            <p className="auth-description">Sign in to manage your numbers, orders, and wallet.</p>
            {verified === 'success' && <div className="auth-success" role="status">Email verified. You can now sign in.</div>}
            {verified === 'invalid' && <div className="auth-error" role="alert">That verification link is invalid or has expired. Please register again or request a new link.</div>}
            {error && <div className="auth-error" role="alert">{error}</div>}
            <form onSubmit={submit} className="auth-form">
              <label>Email address<input autoComplete="email" type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" /></label>
              <label>Password<input autoComplete="current-password" type="password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="Your password" /></label>
              <p className="-mt-2 text-right text-sm"><Link href="/forgot-password" className="text-brand underline">Forgot password?</Link></p>
              <button className="btn-primary auth-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} <ArrowRight size={17} /></button>
            </form>
            <div className="auth-foot"><LockKeyhole size={15} /> Protected with secure, server-side sessions.</div>
            <p className="auth-switch">New to getotp? <Link href="/signup">Create an account</Link></p>
          </>
        )}
      </div>
    </main>
  );
}
