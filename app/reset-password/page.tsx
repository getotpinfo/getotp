'use client';
import { ThemeToggle } from '@/components/ThemeToggle';
import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Logo } from '@/components/Logo';

export default function ResetPasswordPage() {
  const [token, setToken] = useState('');
  useEffect(() => { setToken(new URLSearchParams(window.location.search).get('token') || ''); }, []);
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const r = await fetch('/api/auth/password-reset/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, password }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Unable to reset password.');
      setMessage(d.message || 'Password reset. Sign in with your new password.'); setPassword('');
    } catch (x) { setError(x instanceof Error ? x.message : 'Unable to reset password.'); }
    finally { setBusy(false); }
  }
  return (
    <main className="auth-shell" id="main"><ThemeToggle className="theme-float" /><div className="auth-card">
      <Logo size={38} />
      <p className="auth-kicker">ACCOUNT RECOVERY</p>
      <h1>Choose a new password.</h1>
      <p className="auth-description">Reset links expire after 30 minutes and work once.</p>
      {message && <p role="status" className="auth-success">{message} <Link className="underline font-bold" href="/login">Sign in</Link></p>}
      {error && <p role="alert" className="auth-error">{error}</p>}
      <form className="auth-form" onSubmit={submit}>
        <label>Reset token<input required value={token} onChange={e => setToken(e.target.value)} autoComplete="off" /></label>
        <label>New password<input type="password" required minLength={12} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" placeholder="At least 12 characters" /></label>
        <button disabled={busy} className="btn-primary auth-submit">{busy ? 'Updating…' : 'Reset password'} <ArrowRight size={17} /></button>
      </form>
      <p className="auth-switch"><Link href="/login">← Back to sign in</Link></p>
    </div></main>
  );
}
