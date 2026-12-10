import { getPool } from '@/lib/db/pool';
import { FAQS } from '@/lib/ui/faqs';
import { COUNTRIES } from '@/lib/ui/format';
import { catalog } from '@/lib/providers';
import { summarizeCatalog } from '@/lib/landing-stats';

export type LandingFaq = { question: string; answer: string };
export type LandingCountry = { code: string; name: string; dial: string; services: number | null; fromMinor: number | null };
export type LandingContent = { faqs: LandingFaq[]; countries: LandingCountry[]; countryCount: number | null };

const DEFAULT_CODES = ['US', 'CA', 'GB', 'DE', 'AU'];

async function liveStats() {
  try {
    const list = await Promise.race([
      catalog(),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000)),
    ]);
    return summarizeCatalog(list);
  } catch { return null; }
}

export async function getLandingContent(): Promise<LandingContent> {
  let faqs: LandingFaq[] = FAQS.map(f => ({ question: f.q, answer: f.a }));
  let codes = DEFAULT_CODES;
  try {
    const pool = getPool();
    const f = await pool.query<{ question: string; answer: string }>('SELECT question,answer FROM landing_faqs WHERE active ORDER BY sort_order,id');
    if (f.rows.length) faqs = f.rows;
    const c = await pool.query<{ code: string }>('SELECT code FROM landing_countries WHERE active ORDER BY sort_order,code');
    if (c.rows.length) codes = c.rows.map(r => r.code);
  } catch { /* database unreachable: fall back to defaults */ }
  const stats = await liveStats();
  const countries = codes.filter(c => COUNTRIES[c]).map(code => {
    const s = stats?.get(code);
    return { code, name: COUNTRIES[code].name, dial: COUNTRIES[code].dial, services: s ? s.services : null, fromMinor: s ? s.from : null };
  });
  return { faqs, countries, countryCount: stats && stats.size > 0 ? stats.size : null };
}
