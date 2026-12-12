import { NextRequest, NextResponse } from 'next/server';
import { getAdminUser, hasTrustedOrigin } from '@/lib/auth/admin';
import { getPool } from '@/lib/db/pool';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const H = { 'Cache-Control': 'no-store' };
const clean = (v: unknown, max: number) => typeof v === 'string' ? v.trim().slice(0, max) : '';

export async function GET(request: NextRequest) {
  if (!(await getAdminUser(request))) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401, headers: H });
  try {
    const pool = getPool();
    const [countries, services] = await Promise.all([
      pool.query('SELECT code,name,dial_code,active,sort_order FROM custom_countries ORDER BY sort_order,name'),
      pool.query(`SELECT s.id,s.country_code,s.service_id,s.service_name,s.price_minor,s.active,c.name AS country_name
                    FROM custom_catalog_services s JOIN custom_countries c ON c.code=s.country_code
                   ORDER BY c.sort_order,c.name,s.service_name`),
    ]);
    return NextResponse.json({ countries: countries.rows, services: services.rows }, { headers: H });
  } catch { return NextResponse.json({ error: 'Custom catalogue is unavailable. Apply database migration 0017.' }, { status: 503, headers: H }); }
}

export async function POST(request: NextRequest) {
  const admin = await getAdminUser(request);
  if (!admin) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401, headers: H });
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403, headers: H });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid request.' }, { status: 400, headers: H });
  const action = clean(body.action, 20);
  const pool = getPool();
  try {
    if (action === 'country') {
      const code = clean(body.code, 3).toUpperCase();
      const name = clean(body.name, 80);
      const dial = clean(body.dialCode, 12);
      if (!/^[A-Z]{2,3}$/.test(code) || !name || !/^\+?[0-9]{1,6}$/.test(dial)) return NextResponse.json({ error: 'Enter a valid ISO country code, country name and dial code.' }, { status: 400, headers: H });
      await pool.query(`INSERT INTO custom_countries(code,name,dial_code,active) VALUES($1,$2,$3,true)
        ON CONFLICT(code) DO UPDATE SET name=EXCLUDED.name,dial_code=EXCLUDED.dial_code,active=true,updated_at=now()`, [code,name,dial]);
      await pool.query(`INSERT INTO audit_logs(actor_user_id,action,target_type,target_id,metadata) VALUES($1,'custom_country.saved','country',$2,$3::jsonb)`, [admin.id,code,JSON.stringify({name,dialCode:dial})]);
      return NextResponse.json({ ok: true }, { headers: H });
    }
    if (action === 'service') {
      const countryCode = clean(body.countryCode, 3).toUpperCase();
      const serviceId = clean(body.serviceId, 120);
      const serviceName = clean(body.serviceName, 100);
      const price = Number(body.priceMinor);
      if (!/^[A-Z]{2,3}$/.test(countryCode) || !/^[a-zA-Z0-9._:-]{1,120}$/.test(serviceId) || !serviceName || !Number.isSafeInteger(price) || price < 1 || price > 100000000) {
        return NextResponse.json({ error: 'Enter a valid country, provider service ID, service name and USD price.' }, { status: 400, headers: H });
      }
      const country = await pool.query('SELECT 1 FROM custom_countries WHERE code=$1', [countryCode]);
      if (!country.rowCount) return NextResponse.json({ error: 'Create this country before adding a service.' }, { status: 409, headers: H });
      await pool.query(`INSERT INTO custom_catalog_services(country_code,service_id,service_name,price_minor,active)
        VALUES($1,$2,$3,$4,true) ON CONFLICT(country_code,service_id) DO UPDATE
        SET service_name=EXCLUDED.service_name,price_minor=EXCLUDED.price_minor,active=true,updated_at=now()`,
        [countryCode,serviceId,serviceName,price]);
      await pool.query(`INSERT INTO audit_logs(actor_user_id,action,target_type,target_id,metadata) VALUES($1,'custom_service.saved','catalog_service',$2,$3::jsonb)`,
        [admin.id,`${countryCode}:${serviceId}`,JSON.stringify({serviceName,priceMinor:price})]);
      return NextResponse.json({ ok: true }, { headers: H });
    }
    if (action === 'bulk') {
      const codes = Array.isArray(body.countryCodes) ? [...new Set((body.countryCodes as unknown[]).map(c => clean(c, 3).toUpperCase()))].filter(c => /^[A-Z]{2,3}$/.test(c)) : [];
      const raw = Array.isArray(body.items) ? (body.items as unknown[]) : [];
      if (!codes.length || codes.length > 60 || !raw.length || raw.length > 100) return NextResponse.json({ error: 'Choose 1-60 countries and 1-100 services.' }, { status: 400, headers: H });
      const items = raw.map(r => r as Record<string, unknown>).map(r => ({ serviceId: clean(r.serviceId, 120), serviceName: clean(r.serviceName, 100), priceMinor: Number(r.priceMinor) }));
      if (items.some(i => !/^[a-zA-Z0-9._:-]{1,120}$/.test(i.serviceId) || !i.serviceName || !Number.isSafeInteger(i.priceMinor) || i.priceMinor < 1 || i.priceMinor > 100000000)) {
        return NextResponse.json({ error: 'Every service needs a valid id, name and USD price.' }, { status: 400, headers: H });
      }
      const known = await pool.query<{ code: string }>('SELECT code FROM custom_countries WHERE code = ANY($1::text[])', [codes]);
      const missing = codes.filter(c => !known.rows.some(r => r.code === c));
      if (missing.length) return NextResponse.json({ error: `Create these countries first: ${missing.join(', ')}.` }, { status: 409, headers: H });
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        for (const code of codes) for (const i of items) {
          await client.query(`INSERT INTO custom_catalog_services(country_code,service_id,service_name,price_minor,active) VALUES($1,$2,$3,$4,true)
            ON CONFLICT(country_code,service_id) DO UPDATE SET service_name=EXCLUDED.service_name,price_minor=EXCLUDED.price_minor,active=true,updated_at=now()`, [code, i.serviceId, i.serviceName, i.priceMinor]);
        }
        await client.query(`INSERT INTO audit_logs(actor_user_id,action,target_type,target_id,metadata) VALUES($1,'custom_service.bulk_saved','catalog_service','bulk',$2::jsonb)`, [admin.id, JSON.stringify({ countries: codes, services: items.length })]);
        await client.query('COMMIT');
      } catch (e) { await client.query('ROLLBACK').catch(() => undefined); throw e; } finally { client.release(); }
      return NextResponse.json({ ok: true, saved: codes.length * items.length }, { headers: H });
    }
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400, headers: H });
  } catch { return NextResponse.json({ error: 'The custom catalogue item could not be saved.' }, { status: 503, headers: H }); }
}

export async function PATCH(request: NextRequest) {
  const admin = await getAdminUser(request);
  if (!admin) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401, headers: H });
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403, headers: H });
  const body = await request.json().catch(() => null);
  const id = clean(body?.id, 64);
  const countryCode = clean(body?.countryCode, 3).toUpperCase();
  if (!id && /^[A-Z]{2,3}$/.test(countryCode) && typeof body?.active === 'boolean') {
    try {
      const result = await getPool().query('UPDATE custom_countries SET active=$2,updated_at=now() WHERE code=$1 RETURNING code', [countryCode,body.active]);
      if (!result.rowCount) return NextResponse.json({ error: 'Country not found.' }, { status: 404, headers: H });
      await getPool().query('UPDATE landing_countries SET active=$2 WHERE code=$1', [countryCode,body.active]);
      return NextResponse.json({ ok: true }, { headers: H });
    } catch { return NextResponse.json({ error: 'The country could not be updated.' }, { status: 503, headers: H }); }
  }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Invalid service ID.' }, { status: 400, headers: H });
  const price = Number(body?.priceMinor);
  const active = typeof body?.active === 'boolean' ? body.active : null;
  if (active === null || !Number.isSafeInteger(price) || price < 1 || price > 100000000) return NextResponse.json({ error: 'A valid price and active status are required.' }, { status: 400, headers: H });
  try {
    const result = await getPool().query(`UPDATE custom_catalog_services SET price_minor=$2,active=$3,updated_at=now() WHERE id=$1 RETURNING id`, [id,price,active]);
    if (!result.rowCount) return NextResponse.json({ error: 'Service not found.' }, { status: 404, headers: H });
    await getPool().query(`INSERT INTO audit_logs(actor_user_id,action,target_type,target_id,metadata) VALUES($1,'custom_service.updated','catalog_service',$2,$3::jsonb)`,
      [admin.id,id,JSON.stringify({priceMinor:price,active})]);
    return NextResponse.json({ ok: true }, { headers: H });
  } catch { return NextResponse.json({ error: 'The service could not be updated.' }, { status: 503, headers: H }); }
}

export async function DELETE(request: NextRequest) {
  const admin = await getAdminUser(request);
  if (!admin) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401, headers: H });
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403, headers: H });
  const body = await request.json().catch(() => null);
  const id = clean(body?.id, 64);
  const code = clean(body?.countryCode, 3).toUpperCase();
  try {
    const ids = Array.isArray(body?.ids) ? (body.ids as unknown[]).map(v => clean(v, 64)).filter(v => /^[0-9a-f-]{36}$/i.test(v)).slice(0, 500) : [];
    if (ids.length) {
      await getPool().query('DELETE FROM custom_catalog_services WHERE id = ANY($1::uuid[])', [ids]);
      await getPool().query(`INSERT INTO audit_logs(actor_user_id,action,target_type,target_id,metadata) VALUES($1,'custom_service.bulk_removed','catalog_service','bulk',$2::jsonb)`, [admin.id, JSON.stringify({ count: ids.length })]);
    }
    else if (id) await getPool().query('DELETE FROM custom_catalog_services WHERE id=$1', [id]);
    else if (/^[A-Z]{2,3}$/.test(code)) { await getPool().query('UPDATE custom_countries SET active=false,updated_at=now() WHERE code=$1', [code]); await getPool().query('UPDATE landing_countries SET active=false WHERE code=$1', [code]); }
    else return NextResponse.json({ error: 'Specify a service or country.' }, { status: 400, headers: H });
    return NextResponse.json({ ok: true }, { headers: H });
  } catch { return NextResponse.json({ error: 'The catalogue item could not be removed.' }, { status: 503, headers: H }); }
}
