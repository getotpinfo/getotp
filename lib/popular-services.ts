/**
 * Popular service names used to (a) pre-fill the admin "quick add" box and (b) keep the homepage services
 * strip populated while live provider inventory is empty or small. The ids are suggestions only:
 * ALWAYS confirm the exact service id with your connected SMS provider. No prices are defined here.
 */
export type PopularService = { id: string; name: string };

export const POPULAR_SERVICES: readonly PopularService[] = [
  { id: 'wa', name: 'WhatsApp' }, { id: 'tg', name: 'Telegram' }, { id: 'go', name: 'Google' },
  { id: 'fb', name: 'Facebook' }, { id: 'ig', name: 'Instagram' }, { id: 'tw', name: 'Twitter / X' },
  { id: 'tt', name: 'TikTok' }, { id: 'ds', name: 'Discord' }, { id: 'sn', name: 'Snapchat' },
  { id: 'li', name: 'LinkedIn' }, { id: 'mm', name: 'Microsoft' }, { id: 'ap', name: 'Apple' },
  { id: 'am', name: 'Amazon' }, { id: 'ub', name: 'Uber' }, { id: 'nf', name: 'Netflix' },
  { id: 'pp', name: 'PayPal' }, { id: 'oi', name: 'Tinder' }, { id: 'vk', name: 'VKontakte' },
  { id: 'wc', name: 'WeChat' }, { id: 'vi', name: 'Viber' }, { id: 'li2', name: 'Line' },
  { id: 'sg', name: 'Signal' }, { id: 'ya', name: 'Yahoo' }, { id: 'ot', name: 'OpenAI' },
  { id: 'sp', name: 'Spotify' }, { id: 'tw2', name: 'Twitch' }, { id: 'sh', name: 'Shopee' },
  { id: 'bk', name: 'Booking.com' }, { id: 'ab', name: 'Airbnb' }, { id: 'rd', name: 'Reddit' },
];

/** Live names first (deduplicated, case-insensitive), topped up with popular names until `min` is reached. */
export function padServiceNames(live: readonly string[], min = 16): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of live) {
    const key = name.trim().toLowerCase();
    if (key && !seen.has(key)) { seen.add(key); out.push(name.trim()); }
  }
  for (const p of POPULAR_SERVICES) {
    if (out.length >= min) break;
    const key = p.name.toLowerCase();
    if (!seen.has(key)) { seen.add(key); out.push(p.name); }
  }
  return out;
}
