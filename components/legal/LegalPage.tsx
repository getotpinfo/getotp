import Link from 'next/link';
import { Logo } from '../Logo';
import { ThemeToggle } from '../ThemeToggle';

export const LEGAL_LINKS = [['/terms', 'Terms of Service'], ['/privacy', 'Privacy Policy'], ['/acceptable-use', 'Acceptable Use'], ['/refunds', 'Refunds']] as const;

/** Shared chrome for the legal documents. Content is a DRAFT template and must be reviewed by counsel before launch. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <main id="main" className="legal">
      <header className="docs-head"><Logo size={32} /><nav><ThemeToggle /><Link href="/login">Sign in</Link></nav></header>
      <div className="alert alert-warn" role="note"><b>Draft template.</b> This text is a starting point written for the product as built. Replace the [bracketed] details and have a qualified lawyer review it for your jurisdiction before you launch.</div>
      <h1>{title}</h1>
      <p className="faint">Last updated: {updated}</p>
      {children}
      <nav className="legal-links" aria-label="Legal documents">{LEGAL_LINKS.map(([href, label]) => <Link key={href} href={href}>{label}</Link>)}</nav>
    </main>
  );
}
