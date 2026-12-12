import type { ReactNode } from 'react';
import { getCountry, normalizeCountryCode } from '@/lib/countries';

/**
 * Round flag badges drawn as inline SVG (no emoji fonts, no network requests, no extra dependency).
 *
 * The flag is chosen ONLY from the ISO 3166-1 alpha-2 country code. Dial codes are never used here,
 * because several countries share one (US/CA +1, RU/KZ +7 ...). Unknown or missing codes render a
 * neutral globe badge instead of a wrong flag.
 *
 * Artwork lives in a 36x36 box and is clipped to a circle with CSS (border-radius), so no SVG
 * ids are needed and several flags on one page can never collide.
 */

/** Five-pointed star as a polygon. `rot` is degrees; 0 points straight up. */
function star(cx: number, cy: number, r: number, fill: string, rot = 0, key?: string | number): ReactNode {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = ((i * 36 + rot - 90) * Math.PI) / 180;
    const rad = i % 2 === 0 ? r : r * 0.382;
    pts.push(`${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`);
  }
  return <polygon key={key} points={pts.join(' ')} fill={fill} />;
}

const h3 = (a: string, b: string, c: string): ReactNode => (<><rect width="36" height="12" fill={a} /><rect y="12" width="36" height="12" fill={b} /><rect y="24" width="36" height="12" fill={c} /></>);
const v3 = (a: string, b: string, c: string): ReactNode => (<><rect width="12" height="36" fill={a} /><rect x="12" width="12" height="36" fill={b} /><rect x="24" width="12" height="36" fill={c} /></>);

const unionJack = (
  <>
    <rect width="36" height="36" fill="#012169" />
    <path d="M0 0L36 36M36 0L0 36" stroke="#fff" strokeWidth="7" />
    <path d="M0 0L36 36M36 0L0 36" stroke="#c8102e" strokeWidth="2.4" />
    <path d="M18 0V36M0 18H36" stroke="#fff" strokeWidth="11" />
    <path d="M18 0V36M0 18H36" stroke="#c8102e" strokeWidth="6" />
  </>
);

/** Korean trigram: three bars, each solid (1) or broken (0), stacked outward along the radius. */
function trigram(bars: [number, number, number], rotate: number, key: string): ReactNode {
  return (
    <g key={key} transform={`rotate(${rotate} 18 18)`} fill="#111">
      {bars.map((solid, i) => {
        const y = 18 - (15.4 - i * 2.2) - 0.7;
        return solid
          ? <rect key={i} x="14.6" y={y} width="6.8" height="1.4" />
          : <g key={i}><rect x="14.6" y={y} width="2.9" height="1.4" /><rect x="18.5" y={y} width="2.9" height="1.4" /></g>;
      })}
    </g>
  );
}

const ART: Record<string, ReactNode> = {
  US: (<>
    <rect width="36" height="36" fill="#fff" />
    {[0, 2, 4, 6, 8, 10, 12].map(i => <rect key={i} y={i * 2.769} width="36" height="2.769" fill="#b22234" />)}
    <rect width="20" height="19.4" fill="#3c3b6e" />
    {[4, 8.5, 13, 17].flatMap((x, xi) => [3.6, 7.6, 11.6, 15.6].map((y, yi) => <circle key={`${xi}${yi}`} cx={x} cy={y} r="0.95" fill="#fff" />))}
  </>),
  CA: (<>
    <rect width="36" height="36" fill="#fff" />
    <rect width="9" height="36" fill="#d52b1e" />
    <rect x="27" width="9" height="36" fill="#d52b1e" />
    <path d="M18 7l2.1 4.1 2.4-1.1-.9 5.2 3.2-2.7.8 1.8 3.3-.8-1.3 3.4 1.3 1-5.3 4.4.6 1.7-4.9-.9.1 4.3h-1.4l.1-4.3-4.9.9.6-1.7-5.3-4.4 1.3-1-1.3-3.4 3.3.8.8-1.8 3.2 2.7-.9-5.2 2.4 1.1z" fill="#d52b1e" />
  </>),
  GB: unionJack,
  DE: h3('#000', '#dd0000', '#ffce00'),
  AU: (<>
    <rect width="36" height="36" fill="#012169" />
    <g transform="scale(.5)">{unionJack}</g>
    {star(9, 27, 3.6, '#fff')}
    {star(26, 28, 2, '#fff')}{star(30, 20, 2, '#fff')}{star(22, 17, 2, '#fff')}{star(26, 8, 2, '#fff')}{star(30.5, 13.5, 1.2, '#fff')}
  </>),
  FR: v3('#002395', '#fff', '#ed2939'),
  NL: h3('#ae1c28', '#fff', '#21468b'),
  ES: (<><rect width="36" height="36" fill="#aa151b" /><rect y="9" width="36" height="18" fill="#f1bf00" /></>),
  IT: v3('#009246', '#fff', '#ce2b37'),
  PL: (<><rect width="36" height="18" fill="#fff" /><rect y="18" width="36" height="18" fill="#dc143c" /></>),
  SE: (<><rect width="36" height="36" fill="#006aa7" /><rect x="10" width="6" height="36" fill="#fecc00" /><rect y="15" width="36" height="6" fill="#fecc00" /></>),
  IN: (<>
    <rect width="36" height="12" fill="#ff9933" />
    <rect y="12" width="36" height="12" fill="#fff" />
    <rect y="24" width="36" height="12" fill="#138808" />
    <circle cx="18" cy="18" r="4.6" fill="none" stroke="#000080" strokeWidth="0.9" />
    <circle cx="18" cy="18" r="0.9" fill="#000080" />
    {Array.from({ length: 12 }, (_, i) => <line key={i} x1="18" y1="13.6" x2="18" y2="22.4" stroke="#000080" strokeWidth="0.5" transform={`rotate(${i * 15} 18 18)`} />)}
  </>),
  AE: (<>
    <rect width="36" height="12" fill="#00732f" />
    <rect y="12" width="36" height="12" fill="#fff" />
    <rect y="24" width="36" height="12" fill="#000" />
    <rect width="10" height="36" fill="#ff0000" />
  </>),
  SA: (<>
    <rect width="36" height="36" fill="#006c35" />
    <path d="M7 12.5c2-1.6 3-.2 4.5-1.4s2.5.9 4-.5 2.6 1 4.2-.4 2.4.8 4-.4 2.6 1 4.3-.3 1.6.7 2.6 0M8 16.5c2-1 3.4.4 5-.6s2.6.8 4.2-.4 2.4.8 4-.2 2.5.9 4.4-.1" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" fill="none" />
    <path d="M8 24.5h19" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" />
    <path d="M8 24.5q-1.4 0-1.4 1.3" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" fill="none" />
    <path d="M25 22.6v3.8" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
  </>),
  CH: (<><rect width="36" height="36" fill="#d52b1e" /><rect x="8" y="15" width="20" height="6" fill="#fff" /><rect x="15" y="8" width="6" height="20" fill="#fff" /></>),
  KR: (<>
    <rect width="36" height="36" fill="#fff" />
    <circle cx="18" cy="18" r="8" fill="#0047a0" />
    <path d="M10 18a8 8 0 0 1 16 0a4 4 0 0 1-8 0a4 4 0 0 0-8 0z" fill="#cd2e3a" />
    {trigram([1, 1, 1], -45, 'g')}{trigram([0, 1, 0], 45, 'k')}{trigram([1, 0, 1], -135, 'r')}{trigram([0, 0, 0], 135, 'j')}
  </>),
  CN: (<>
    <rect width="36" height="36" fill="#de2910" />
    {star(9.5, 10, 5.6, '#ffde00')}
    {star(18.5, 4.5, 1.9, '#ffde00', 25)}{star(21.5, 9, 1.9, '#ffde00', 5)}{star(21.5, 14.5, 1.9, '#ffde00', -15)}{star(18.5, 19, 1.9, '#ffde00', -30)}
  </>),
  MX: (<>
    {v3('#006847', '#fff', '#ce1126')}
    <circle cx="18" cy="18" r="4.6" fill="#8c6a3f" />
    <path d="M12.6 19.5a6.1 6.1 0 0 0 10.8 0" stroke="#3a8b3a" strokeWidth="1.3" fill="none" strokeLinecap="round" />
    <path d="M16 17l2-2.2 2 2.2-2 1.8z" fill="#f4e4a8" />
  </>),
  ID: (<><rect width="36" height="18" fill="#e70011" /><rect y="18" width="36" height="18" fill="#fff" /></>),
  PH: (<>
    <rect width="36" height="18" fill="#0038a8" />
    <rect y="18" width="36" height="18" fill="#ce1126" />
    <path d="M0 0L22 18L0 36z" fill="#fff" />
    <circle cx="6.5" cy="18" r="2.6" fill="#fcd116" />
    {Array.from({ length: 8 }, (_, i) => <line key={i} x1="6.5" y1="13.4" x2="6.5" y2="14.6" stroke="#fcd116" strokeWidth="0.9" transform={`rotate(${i * 45} 6.5 18)`} />)}
    {star(2.6, 7.4, 1.7, '#fcd116')}{star(2.6, 28.6, 1.7, '#fcd116')}{star(17, 18, 1.7, '#fcd116', 90)}
  </>),
  NG: v3('#008751', '#fff', '#008751'),
  BR: (<>
    <rect width="36" height="36" fill="#009c3b" />
    <path d="M18 5L33 18L18 31L3 18z" fill="#ffdf00" />
    <circle cx="18" cy="18" r="7" fill="#002776" />
    <path d="M11.3 16.6q6.6-2 13.4 1.8" stroke="#fff" strokeWidth="1.3" fill="none" />
  </>),
  TR: (<>
    <rect width="36" height="36" fill="#e30a17" />
    <circle cx="14.5" cy="18" r="8.4" fill="#fff" />
    <circle cx="17" cy="18" r="6.7" fill="#e30a17" />
    {star(23.5, 18, 4, '#fff', 90)}
  </>),
  UA: (<><rect width="36" height="18" fill="#0057b7" /><rect y="18" width="36" height="18" fill="#ffd700" /></>),
  ZA: (<>
    <rect width="36" height="18" fill="#de3831" />
    <rect y="18" width="36" height="18" fill="#002395" />
    <path d="M-2 2L13 18L-2 34M13 18H38" stroke="#fff" strokeWidth="10" fill="none" />
    <path d="M-2 2L13 18L-2 34M13 18H38" stroke="#007749" strokeWidth="5.4" fill="none" />
    <path d="M0 4.5L12.5 18L0 31.5z" fill="#ffb612" />
    <path d="M0 8L9 18L0 28z" fill="#000" />
  </>),
  JP: (<><rect width="36" height="36" fill="#fff" /><circle cx="18" cy="18" r="9.5" fill="#bc002d" /></>),
  RU: h3('#fff', '#0039a6', '#d52b1e'),
  IE: v3('#169b62', '#fff', '#ff883e'),
  BE: v3('#000', '#fdda24', '#ef3340'),
  AT: h3('#ed2939', '#fff', '#ed2939'),
  DK: (<><rect width="36" height="36" fill="#c8102e" /><rect x="11" width="5" height="36" fill="#fff" /><rect y="15.5" width="36" height="5" fill="#fff" /></>),
  NO: (<>
    <rect width="36" height="36" fill="#ba0c2f" />
    <rect x="9.5" width="7" height="36" fill="#fff" /><rect y="14.5" width="36" height="7" fill="#fff" />
    <rect x="11.3" width="3.4" height="36" fill="#00205b" /><rect y="16.3" width="36" height="3.4" fill="#00205b" />
  </>),
  FI: (<><rect width="36" height="36" fill="#fff" /><rect x="10" width="6.4" height="36" fill="#003580" /><rect y="14.8" width="36" height="6.4" fill="#003580" /></>),
  RO: v3('#002b7f', '#fcd116', '#ce1126'),
  TH: (<>
    <rect width="36" height="36" fill="#a51931" />
    <rect y="6" width="36" height="24" fill="#f4f5f8" />
    <rect y="12" width="36" height="12" fill="#2d2a4a" />
  </>),
  CO: (<><rect width="36" height="18" fill="#fcd116" /><rect y="18" width="36" height="9" fill="#003893" /><rect y="27" width="36" height="9" fill="#ce1126" /></>),
  VN: (<><rect width="36" height="36" fill="#da251d" />{star(18, 18.6, 9.4, '#ffff00')}</>),
  AR: (<>
    <rect width="36" height="36" fill="#74acdf" />
    <rect y="12" width="36" height="12" fill="#fff" />
    <circle cx="18" cy="18" r="3" fill="#f6b40e" />
  </>),
  EG: (<>
    {h3('#ce1126', '#fff', '#000')}
    <path d="M18 14.2c2.6 0 3.4 1.8 3.4 3.4v3.2h-6.8v-3.2c0-1.6.8-3.4 3.4-3.4z" fill="#c09300" />
    <path d="M14 21.6h8" stroke="#c09300" strokeWidth="1.4" />
  </>),
};

const GLOBE = (
  <>
    <rect width="36" height="36" fill="#e6ebf5" />
    <circle cx="18" cy="18" r="11" fill="none" stroke="#8a97b1" strokeWidth="1.6" />
    <ellipse cx="18" cy="18" rx="5" ry="11" fill="none" stroke="#8a97b1" strokeWidth="1.6" />
    <path d="M7 18h22" stroke="#8a97b1" strokeWidth="1.6" />
  </>
);

/** ISO codes that have dedicated flag artwork (exported for tests / admin tooling). */
export const FLAG_ART_CODES: readonly string[] = Object.keys(ART);

export function Flag({ code, size = 28, title }: { code: string | null | undefined; size?: number; title?: string }) {
  const iso = normalizeCountryCode(code);
  const art = iso ? ART[iso] : undefined;
  const label = title ?? (iso ? `${getCountry(iso)?.name ?? iso} flag` : 'Unknown country');
  return (
    <svg
      className="flag"
      viewBox="0 0 36 36"
      width={size}
      height={size}
      role="img"
      aria-label={label}
      data-flag={iso ?? 'unknown'}
      style={{ display: 'inline-block', flex: 'none', borderRadius: '50%', overflow: 'hidden', boxShadow: 'inset 0 0 0 1px rgba(15,35,71,.14)' }}
    >
      <title>{label}</title>
      {art ?? GLOBE}
      <circle cx="18" cy="18" r="17.5" fill="none" stroke="rgba(15,35,71,.14)" />
    </svg>
  );
}
