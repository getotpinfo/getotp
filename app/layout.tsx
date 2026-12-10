import type { Metadata, Viewport } from 'next';
import './globals.css';
import { THEME_BOOT_SCRIPT } from '@/lib/ui/theme';

export const metadata: Metadata = { title: 'getotp — Verification made simple', description: 'Manage verification sessions and incoming messages in one simple dashboard.', metadataBase: new URL(process.env.APP_URL || 'http://localhost:3000') };

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover', // lets env(safe-area-inset-*) work so the headers and bottom nav clear notches
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#ffffff' }, { media: '(prefers-color-scheme: dark)', color: '#111a33' }],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} /></head>
      <body><a className="skip-link" href="#main">Skip to content</a>{children}</body>
    </html>
  );
}
