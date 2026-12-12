/**
 * Single source of truth for country metadata used by the UI.
 *
 * - Pure data + helpers: no React, no server imports (safe in client, server and node tests).
 * - The ISO 3166-1 alpha-2 code is the ONLY identifier used to pick a flag. A dial code is
 *   never used to choose a country because several countries share one (+1: US/CA, +7: RU/KZ, ...).
 * - `supported` means GetOTP ships metadata and flag artwork for the country. Live availability
 *   and pricing still come from the provider catalogue / admin-managed database, never from here.
 */

export type CountryRecord = {
  /** English display name. */
  name: string;
  /** ISO 3166-1 alpha-2 code, upper case. Primary key everywhere. */
  iso: string;
  /** International dial code including "+". */
  dial: string;
  /** Flag artwork identifier (lower-case ISO code; resolved by components/Flag.tsx). */
  flag: string;
  /** Metadata + flag artwork exist for this country. */
  supported: boolean;
};

const c = (iso: string, name: string, dial: string): CountryRecord => ({ iso, name, dial, flag: iso.toLowerCase(), supported: true });

export const COUNTRY_LIST: readonly CountryRecord[] = [
  c('US', 'United States', '+1'),
  c('CA', 'Canada', '+1'),
  c('GB', 'United Kingdom', '+44'),
  c('DE', 'Germany', '+49'),
  c('AU', 'Australia', '+61'),
  c('FR', 'France', '+33'),
  c('NL', 'Netherlands', '+31'),
  c('ES', 'Spain', '+34'),
  c('IT', 'Italy', '+39'),
  c('PL', 'Poland', '+48'),
  c('SE', 'Sweden', '+46'),
  c('IN', 'India', '+91'),
  c('AE', 'United Arab Emirates', '+971'),
  c('SA', 'Saudi Arabia', '+966'),
  c('CH', 'Switzerland', '+41'),
  c('KR', 'South Korea', '+82'),
  c('CN', 'China', '+86'),
  c('NG', 'Nigeria', '+234'),
  c('BR', 'Brazil', '+55'),
  c('MX', 'Mexico', '+52'),
  c('ID', 'Indonesia', '+62'),
  c('PH', 'Philippines', '+63'),
  c('TR', 'Türkiye', '+90'),
  c('UA', 'Ukraine', '+380'),
  c('ZA', 'South Africa', '+27'),
  c('JP', 'Japan', '+81'),
  c('RU', 'Russia', '+7'),
  c('IE', 'Ireland', '+353'),
  c('BE', 'Belgium', '+32'),
  c('AT', 'Austria', '+43'),
  c('DK', 'Denmark', '+45'),
  c('NO', 'Norway', '+47'),
  c('FI', 'Finland', '+358'),
  c('RO', 'Romania', '+40'),
  c('TH', 'Thailand', '+66'),
  c('CO', 'Colombia', '+57'),
  c('VN', 'Vietnam', '+84'),
  c('AR', 'Argentina', '+54'),
  c('EG', 'Egypt', '+20'),
];

const BY_ISO: ReadonlyMap<string, CountryRecord> = new Map(COUNTRY_LIST.map(r => [r.iso, r]));

/** Provider / legacy spellings that are not valid ISO 3166-1 alpha-2 codes. */
const ALIASES: Readonly<Record<string, string>> = {
  UK: 'GB', GBR: 'GB', USA: 'US', CAN: 'CA', NLD: 'NL', ARE: 'AE', SAU: 'SA', CHE: 'CH', KOR: 'KR',
  MEX: 'MX', IND: 'IN', CHN: 'CN', IDN: 'ID', PHL: 'PH', DEU: 'DE', FRA: 'FR', ESP: 'ES', ITA: 'IT',
  AUS: 'AU', BRA: 'BR', NGA: 'NG', TUR: 'TR', UKR: 'UA', ZAF: 'ZA', POL: 'PL', SWE: 'SE', JPN: 'JP', RUS: 'RU',
};

const BY_NAME: ReadonlyMap<string, string> = new Map([
  ...COUNTRY_LIST.map(r => [r.name.toLowerCase(), r.iso] as const),
  ['usa', 'US'], ['united states of america', 'US'], ['uk', 'GB'], ['great britain', 'GB'], ['england', 'GB'],
  ['uae', 'AE'], ['turkey', 'TR'], ['korea', 'KR'], ['republic of korea', 'KR'], ['holland', 'NL'], ['the netherlands', 'NL'],
  ['russian federation', 'RU'], ['viet nam', 'VN'],
]);

/**
 * Normalise a provider- or user-supplied country value to an ISO alpha-2 code.
 * Accepts ISO codes (any case), a few well-known aliases ("UK") and English country names.
 * Returns null when the value cannot be identified. It NEVER inspects a phone number.
 */
export function normalizeCountryCode(value: string | null | undefined): string | null {
  const raw = (value ?? '').trim();
  if (!raw) return null;
  const upper = raw.toUpperCase();
  if (ALIASES[upper]) return ALIASES[upper];
  if (/^[A-Z]{2}$/.test(upper)) return upper;
  return BY_NAME.get(raw.toLowerCase()) ?? null;
}

/** Country record for an ISO code / alias / name, or undefined when it is not in the built-in table. */
export function getCountry(value: string | null | undefined): CountryRecord | undefined {
  const iso = normalizeCountryCode(value);
  return iso ? BY_ISO.get(iso) : undefined;
}

export function countryName(value: string | null | undefined, fallback?: string): string {
  return getCountry(value)?.name ?? fallback ?? normalizeCountryCode(value) ?? (value ?? '').toUpperCase();
}

export function countryDial(value: string | null | undefined): string {
  return getCountry(value)?.dial ?? '';
}

/** Legacy shape kept for existing importers (`COUNTRIES[code]?.name`). Derived, never edited separately. */
export const COUNTRIES: Record<string, { name: string; dial: string }> = Object.fromEntries(
  COUNTRY_LIST.map(r => [r.iso, { name: r.name, dial: r.dial }]),
);

/* ------------------------------------------------------------------------------------------ */
/* Phone numbers                                                                              */
/* ------------------------------------------------------------------------------------------ */

const digitsOf = (s: string) => s.replace(/\D/g, '');

/**
 * Format an E.164-ish number for display using the dial code of the number's OWN country record.
 * The country must be supplied by the caller (stored with the order / returned by the provider).
 * If the number does not start with that dial code it is returned with a leading "+" and no regrouping,
 * so we never invent a split for data we cannot interpret.
 */
export function formatPhoneNumber(number: string | null | undefined, countryValue?: string | null): string {
  const raw = (number ?? '').trim();
  if (!raw) return '';
  const digits = digitsOf(raw);
  if (!digits) return raw;
  const country = getCountry(countryValue);
  const dial = country ? digitsOf(country.dial) : '';
  if (!country || !digits.startsWith(dial)) return `+${digits}`;
  const national = digits.slice(dial.length);
  if (dial === '1') {
    if (national.length === 10) return `+1 (${national.slice(0, 3)}) ${national.slice(3, 6)}-${national.slice(6)}`;
    return `+1 ${national}`;
  }
  const groups = national.length > 8 ? [national.length - 7, 3, 4] : national.length > 5 ? [national.length - 4, 4] : [national.length];
  const parts: string[] = [];
  let at = 0;
  for (const g of groups) { if (g > 0) { parts.push(national.slice(at, at + g)); at += g; } }
  return `${country.dial} ${parts.join(' ')}`;
}

export type NumberCountryCheck = {
  /** ISO code to use for the flag. */
  iso: string | null;
  /** The stored country does not agree with the number's dial code. */
  mismatch: boolean;
};

/**
 * Decide which country a phone number belongs to for display.
 * - The country stored with the order / returned by the provider always wins.
 * - A dial-code prefix is used ONLY as a consistency check, or as a last resort when no country is stored
 *   and the dial code is unambiguous (not shared by several countries).
 */
export function resolveNumberCountry(number: string | null | undefined, storedCountry: string | null | undefined): NumberCountryCheck {
  const stored = getCountry(storedCountry);
  const digits = digitsOf(number ?? '');
  if (stored) {
    const dial = digitsOf(stored.dial);
    return { iso: stored.iso, mismatch: Boolean(digits) && !digits.startsWith(dial) };
  }
  const rawIso = normalizeCountryCode(storedCountry);
  if (rawIso) return { iso: rawIso, mismatch: false };
  if (!digits) return { iso: null, mismatch: false };
  const matches = COUNTRY_LIST.filter(r => digits.startsWith(digitsOf(r.dial)));
  const longest = Math.max(0, ...matches.map(r => r.dial.length));
  const best = matches.filter(r => r.dial.length === longest);
  // Shared dial codes (+1, +7 ...) or no match: do not guess.
  return { iso: best.length === 1 ? best[0].iso : null, mismatch: false };
}

/* ------------------------------------------------------------------------------------------ */
/* Animated homepage showcase: complete, internally consistent demo records                    */
/* ------------------------------------------------------------------------------------------ */

export type DemoNumberRecord = {
  iso: string;
  /** Sample service category shown in the demo. */
  service: string;
  /** Fictional, display-formatted number that belongs to `iso`. */
  number: string;
  /** Fixed sample verification code (deterministic, so server and client render identically). */
  code: string;
};

/**
 * Every record is selected as a whole. Country name, flag and dial code are derived from `iso`
 * through the country table, so a flag can never be paired with a number from another country.
 * Numbers use fictional / reserved sample ranges and are never allocated to customers.
 */
export const DEMO_NUMBER_RECORDS: readonly DemoNumberRecord[] = [
  { iso: 'US', service: 'Messaging', number: '+1 (202) 555-0142', code: '482193' },
  { iso: 'CA', service: 'Social', number: '+1 (416) 555-0176', code: '716204' },
  { iso: 'GB', service: 'Marketplace', number: '+44 7700 900123', code: '395821' },
  { iso: 'NL', service: 'Cloud', number: '+31 6 1234 5678', code: '628407' },
  { iso: 'AE', service: 'Messaging', number: '+971 50 123 4567', code: '254719' },
  { iso: 'SA', service: 'Social', number: '+966 50 123 4567', code: '837150' },
  { iso: 'CH', service: 'Marketplace', number: '+41 79 123 45 67', code: '190653' },
  { iso: 'KR', service: 'Cloud', number: '+82 10 1234 5678', code: '573926' },
  { iso: 'MX', service: 'Messaging', number: '+52 55 1234 5678', code: '461082' },
  { iso: 'IN', service: 'Social', number: '+91 91234 56789', code: '928374' },
  { iso: 'CN', service: 'Marketplace', number: '+86 138 0000 1234', code: '305716' },
  { iso: 'ID', service: 'Cloud', number: '+62 812 3456 7890', code: '647291' },
  { iso: 'PH', service: 'Messaging', number: '+63 917 123 4567', code: '812046' },
];

export type ResolvedDemoRecord = DemoNumberRecord & { name: string; dial: string };

export function resolveDemoRecord(record: DemoNumberRecord): ResolvedDemoRecord {
  const country = BY_ISO.get(record.iso);
  if (!country) throw new Error(`Demo record references unknown country ${record.iso}`);
  return { ...record, name: country.name, dial: country.dial };
}
