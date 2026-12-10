import Link from 'next/link';

/** The getotp speech-bubble mark: red rounded square with a white chat bubble. */
export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <span className="logo-mark" style={{ width: size, height: size, borderRadius: Math.round(size * 0.3) }} aria-hidden="true">
      <svg viewBox="0 0 24 24" width={size * 0.62} height={size * 0.62}>
        <path d="M6 4.5h12a2.5 2.5 0 0 1 2.5 2.5v7.2a2.5 2.5 0 0 1-2.5 2.5h-5.6l-3.9 3.1a.6.6 0 0 1-1-.47v-2.63H6a2.5 2.5 0 0 1-2.5-2.5V7A2.5 2.5 0 0 1 6 4.5Z" fill="#fff" />
        <circle cx="8.6" cy="10.6" r="1.15" fill="#f92b46" />
        <circle cx="12" cy="10.6" r="1.15" fill="#f92b46" />
        <circle cx="15.4" cy="10.6" r="1.15" fill="#f92b46" />
      </svg>
    </span>
  );
}

export function Logo({ href = '/', size = 36, light = false, text = true }: { href?: string; size?: number; light?: boolean; text?: boolean }) {
  return (
    <Link href={href} className="logo" aria-label="getotp home">
      <LogoMark size={size} />
      {text && <span className={`logo-word${light ? ' light' : ''}`} style={{ fontSize: Math.round(size * 0.72) }}>getotp</span>}
    </Link>
  );
}
