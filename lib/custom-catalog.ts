import { getPool } from '@/lib/db/pool';
import type { CatalogService } from '@/lib/providers/types';

export type CustomCatalogRow = {
  id: string; country_code: string; service_id: string; service_name: string;
  price_minor: number; active: boolean; country_name: string; dial_code: string;
};

export async function readCustomCatalog(countryCode?: string): Promise<CustomCatalogRow[]> {
  const result = await getPool().query<CustomCatalogRow>(
    `SELECT s.id,s.country_code,s.service_id,s.service_name,s.price_minor,s.active,
            c.name AS country_name,c.dial_code
       FROM custom_catalog_services s JOIN custom_countries c ON c.code=s.country_code
      WHERE c.active=true AND s.active=true AND ($1::text IS NULL OR s.country_code=$1)
      ORDER BY c.sort_order,c.name,s.service_name`, [countryCode?.toUpperCase() ?? null]);
  return result.rows;
}

/** Merge admin-defined rows with live provider supply. Missing upstream inventory is explicitly unavailable. */
export async function mergeCustomCatalog(live: CatalogService[], countryCode?: string): Promise<CatalogService[]> {
  const rows = await readCustomCatalog(countryCode);
  const disabledResult = await getPool().query<{ code: string }>('SELECT code FROM custom_countries WHERE active=false');
  const disabledCountries = new Set(disabledResult.rows.map(row => row.code.toUpperCase()));
  const byKey = new Map(live.map(s => [`${s.countryCode.toUpperCase()}:${s.id}`, s]));
  const customKeys = new Set<string>();
  const merged: CatalogService[] = [];
  for (const row of rows) {
    const key = `${row.country_code.toUpperCase()}:${row.service_id}`;
    customKeys.add(key);
    const supplied = byKey.get(key);
    merged.push({
      id: row.service_id, name: row.service_name, country: row.country_name,
      countryCode: row.country_code.toUpperCase(), priceMinor: Number(row.price_minor),
      currency: 'USD', available: Boolean(supplied?.available), dialCode: row.dial_code,
    });
  }
  for (const service of live) {
    if (disabledCountries.has(service.countryCode.toUpperCase())) continue;
    const key = `${service.countryCode.toUpperCase()}:${service.id}`;
    if (!customKeys.has(key)) merged.push(service);
  }
  return merged;
}


export type CustomCountryRow = { code: string; name: string; dial_code: string };
export async function readActiveCustomCountries(): Promise<CustomCountryRow[]> {
  const result = await getPool().query<CustomCountryRow>(
    `SELECT code,name,dial_code FROM custom_countries WHERE active=true ORDER BY sort_order,name`
  );
  return result.rows;
}
