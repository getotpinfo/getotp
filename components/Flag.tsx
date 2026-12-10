/** Round flag badges drawn as inline SVG (no emoji fonts or network requests needed). */
const stars = (cx: number, cy: number, r: number) => [0, 1, 2, 3, 4].map(i => {
  const a = (i * 72 - 90) * (Math.PI / 180);
  return <circle key={i} cx={cx + r * Math.cos(a)} cy={cy + r * Math.sin(a)} r={0.9} fill="#fff" />;
});

function Art({ code }: { code: string }) {
  switch (code) {
    case 'US':
      return (<>
        <rect width="36" height="36" fill="#fff" />
        {[0, 2, 4, 6, 8, 10, 12].map(i => <rect key={i} y={i * 2.77} width="36" height="2.77" fill="#d4213d" />)}
        <rect width="19" height="19.4" fill="#2b3a8f" />
        {[4, 9, 14].flatMap(x => [4, 9, 14].map(y => <circle key={`${x}${y}`} cx={x} cy={y} r="1" fill="#fff" />))}
      </>);
    case 'CA':
      return (<>
        <rect width="36" height="36" fill="#fff" />
        <rect width="9" height="36" fill="#e8243c" />
        <rect x="27" width="9" height="36" fill="#e8243c" />
        <path d="M18 9l2 4 3-1-1 5 3-1-3.5 4.5.7 2-5.2-1-5.2 1 .7-2L10 16l3 1-1-5 3 1z" fill="#e8243c" />
        <rect x="17.3" y="22" width="1.4" height="5" fill="#e8243c" />
      </>);
    case 'GB':
      return (<>
        <rect width="36" height="36" fill="#1f3a8a" />
        <path d="M0 0L36 36M36 0L0 36" stroke="#fff" strokeWidth="7" />
        <path d="M0 0L36 36M36 0L0 36" stroke="#d4213d" strokeWidth="2.4" />
        <path d="M18 0V36M0 18H36" stroke="#fff" strokeWidth="11" />
        <path d="M18 0V36M0 18H36" stroke="#d4213d" strokeWidth="6" />
      </>);
    case 'DE':
      return (<><rect width="36" height="12" fill="#1c1c1c" /><rect y="12" width="36" height="12" fill="#dd0000" /><rect y="24" width="36" height="12" fill="#ffce00" /></>);
    case 'AU':
      return (<>
        <rect width="36" height="36" fill="#1f2f86" />
        <g transform="scale(.5)"><rect width="36" height="36" fill="#1f3a8a" /><path d="M0 0L36 36M36 0L0 36" stroke="#fff" strokeWidth="7" /><path d="M0 0L36 36M36 0L0 36" stroke="#d4213d" strokeWidth="2.4" /><path d="M18 0V36M0 18H36" stroke="#fff" strokeWidth="11" /><path d="M18 0V36M0 18H36" stroke="#d4213d" strokeWidth="6" /></g>
        <circle cx="9" cy="27" r="2.6" fill="#fff" />
        {stars(26, 24, 3.2)}<circle cx="29" cy="12" r="1.1" fill="#fff" /><circle cx="22" cy="9" r="1.1" fill="#fff" />
      </>);
    case 'FR':
      return (<><rect width="12" height="36" fill="#1e3a8a" /><rect x="12" width="12" height="36" fill="#fff" /><rect x="24" width="12" height="36" fill="#e8243c" /></>);
    case 'NL':
      return (<><rect width="36" height="12" fill="#ae1c28" /><rect y="12" width="36" height="12" fill="#fff" /><rect y="24" width="36" height="12" fill="#21468b" /></>);
    case 'ES':
      return (<><rect width="36" height="36" fill="#c60b1e" /><rect y="9" width="36" height="18" fill="#ffc400" /></>);
    case 'IT':
      return (<><rect width="12" height="36" fill="#009246" /><rect x="12" width="12" height="36" fill="#fff" /><rect x="24" width="12" height="36" fill="#ce2b37" /></>);
    default:
      return (<><rect width="36" height="36" fill="#e6ebf5" /><circle cx="18" cy="18" r="11" fill="none" stroke="#8a97b1" strokeWidth="1.6" /><ellipse cx="18" cy="18" rx="5" ry="11" fill="none" stroke="#8a97b1" strokeWidth="1.6" /><path d="M7 18h22" stroke="#8a97b1" strokeWidth="1.6" /></>);
  }
}

export function Flag({ code, size = 28 }: { code: string; size?: number }) {
  const c = (code || '').toUpperCase();
  const id = `flag-${c || 'xx'}-${size}`;
  return (
    <svg className="flag" viewBox="0 0 36 36" width={size} height={size} role="img" aria-label={`${c} flag`}>
      <defs><clipPath id={id}><circle cx="18" cy="18" r="17.5" /></clipPath></defs>
      <g clipPath={`url(#${id})`}><Art code={c} /></g>
      <circle cx="18" cy="18" r="17.5" fill="none" stroke="rgba(15,35,71,.12)" />
    </svg>
  );
}
