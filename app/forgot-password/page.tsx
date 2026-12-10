'use client';
import { ThemeToggle } from '@/components/ThemeToggle';
import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Logo } from '@/components/Logo';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const r = await fetch('/api/auth/password-reset/request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Unable to request a reset.');
      setMessage(d.message || 'If the account exists, a reset link will be sent.');
    } catch (x) { setError(x instanceof Error ? x.message : 'Unable to request a reset.'); }
    finally { setBusy(false); }
  }
  return (
    <main className="auth-shell" id="main"><ThemeToggle className="theme-float" /><div className="auth-card">
      <Logo size={38} />
      <p className="auth-kicker">ACCOUNT RECOVERY</p>
      <h1>Reset your password.</h1>
      <p className="auth-description">Enter your account email and we’ll send a one-time reset link if an eligible account exists.</p>
      {message && <p role="status" className="auth-success">{message}</p>}
      {error && <p role="alert" className="auth-error">{error}</p>}
      <form className="auth-form" onSubmit={submit}>
        <label>Email address<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" /></label>
        <button disabled={busy} className="btn-primary auth-submit">{busy ? 'Sending…' : 'Send reset link'} <ArrowRight size={17} /></button>
      </form>
      <p className="auth-switch"><Link href="/login">← Back to sign in</Link></p>
    </div></main>
  );
}
