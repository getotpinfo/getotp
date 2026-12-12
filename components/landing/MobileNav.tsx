'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Menu, X } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';

const LINKS = [
  ['Home', '#home'],
  ['Pricing', '#pricing'],
  ['How It Works', '#how-it-works'],
  ['FAQ', '#faq'],
  ['Contact', '#contact'],
] as const;

/** Hamburger + dropdown for the landing header. Shown only below 860px, where the inline links are hidden. */
export function MobileNav() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button type="button" className="icon-btn l-menu-btn" aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
        aria-expanded={open} aria-controls="l-mobile-nav" onClick={() => setOpen(v => !v)}>
        {open ? <X size={22} /> : <Menu size={22} />}
      </button>
      {open && (
        <>
          <div className="l-mobile-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />
          <div id="l-mobile-nav" className="l-mobile-nav" role="navigation" aria-label="Mobile primary">
            {LINKS.map(([label, href]) => (
              <a key={href} href={href} onClick={() => setOpen(false)}>{label}</a>
            ))}
            <div className="l-mobile-actions">
              <Link href="/login" className="btn btn-outline btn-block" onClick={() => setOpen(false)}>Login</Link>
              <Link href="/signup" className="btn btn-primary btn-block" onClick={() => setOpen(false)}>Get Started</Link>
            </div>
            <div className="l-mobile-theme"><span>Theme</span><ThemeToggle /></div>
          </div>
        </>
      )}
    </>
  );
}
