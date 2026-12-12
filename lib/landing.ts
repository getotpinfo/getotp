import { getPool } from '@/lib/db/pool';
import { FAQS } from '@/lib/ui/faqs';
import { COUNTRIES } from '@/lib/ui/format';
import { catalog } from '@/lib/providers';
import { padServiceNames } from '@/lib/popular-services';
import { COUNTRY_LIST } from '@/lib/countries';
import { summarizeCatalog } from '@/lib/landing-stats';

export type LandingFaq = { question: string; answer: string };
export type LandingCountry = { code: string; name: string; dial: string; services: number | null; fromMinor: number | null };
export type LandingContent = { faqs: LandingFaq[]; countries: LandingCountry[]; countryCount: number | null; serviceNames: string[] };

const PRIORITY_CODES = ['US', 'IN', 'CN', 'KR', 'ID', 'PH', 'AE', 'SA', 'CH', 'MX', 'CA', 'GB', 'DE', 'AU'];
const DEFAULT_CODES = [...PRIORITY_CODES, ...COUNTRY_LIST.map(c => c.iso).filter(c => !PRIORITY_CODES.includes(c))];

async function liveCatalogStats() {
  try {
    const list = await Promise.race([
      catalog(),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000)),
    ]);
    const serviceNames = [...new Set(list.filter(item => item.available).map(item => item.name.trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b))
      .slice(0, 36);
    return { stats: summarizeCatalog(list), serviceNames };
  } catch { return { stats: null, serviceNames: [] as string[] }; }
}

export async function getLandingContent(): Promise<LandingContent> {
  let faqs: LandingFaq[] = FAQS.map(f => ({ question: f.q, answer: f.a }));
  let codes = DEFAULT_CODES;
  const customMeta: Record<string, { name: string; dial: string }> = {};
  try {
    const pool = getPool();
    const f = await pool.query<{ question: string; answer: string }>('SELECT question,answer FROM landing_faqs WHERE active ORDER BY sort_order,id');
    if (f.rows.length) faqs = f.rows;
    const c = await pool.query<{ code: string }>('SELECT code FROM landing_countries WHERE active ORDER BY sort_order,code');
    const custom = await pool.query<{ code: string; name: string; dial_code: string; active: boolean }>('SELECT code,name,dial_code,active FROM custom_countries ORDER BY sort_order,code');
    for (const row of custom.rows) if (row.active) customMeta[row.code] = { name: row.name, dial: row.dial_code };
    const disabled = new Set(custom.rows.filter(row => !row.active).map(row => row.code));
    const merged = [...new Set([...c.rows.map(r => r.code), ...custom.rows.filter(row => row.active).map(r => r.code)])].filter(code => !disabled.has(code));
    if (merged.length) codes = merged;
  } catch { /* database unreachable: fall back to defaults */ }
  const live = await liveCatalogStats();
  const countries = codes.filter(c => COUNTRIES[c] || customMeta[c]).map(code => {
    const s = live.stats?.get(code);
    const meta = customMeta[code] ?? COUNTRIES[code] ?? { name: code, dial: '' };
    return { code, name: meta.name, dial: meta.dial, services: s ? s.services : null, fromMinor: s ? s.from : null };
  });
  return { faqs, countries, countryCount: live.stats && live.stats.size > 0 ? live.stats.size : null, serviceNames: padServiceNames(live.serviceNames) };
}
