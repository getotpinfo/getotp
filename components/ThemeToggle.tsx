'use client';
import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { applyTheme, watchDeviceTheme } from '@/lib/ui/theme';

function effectiveTheme(): 'light' | 'dark' {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

/** One-tap light/dark switch. Saves the choice on this device; Settings → Preferences can also change it. */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const [theme, setTheme] = useState<'light' | 'dark' | null>(null);
  useEffect(() => { setTheme(effectiveTheme()); return watchDeviceTheme(setTheme); }, []);
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button type="button" className={`icon-btn theme-toggle ${className}`} aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`}
      onClick={() => { applyTheme(next); setTheme(next); }}>
      {/* Both icons are always rendered; CSS shows the right one, so there is no swap after hydration. */}
      <Sun className="ic-sun" size={19} strokeWidth={1.8} /><Moon className="ic-moon" size={19} strokeWidth={1.8} />
    </button>
  );
}
