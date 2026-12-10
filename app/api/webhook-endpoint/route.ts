import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { badOrigin, getSignedInUser, hasTrustedOrigin, NO_STORE, unauthorized, unavailable } from '@/lib/auth/user';
import { getPool } from '@/lib/db/pool';
import { encryptField } from '@/lib/security/field-encryption';
import { assertSafeWebhookUrl } from '@/lib/webhooks';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const schema = z.object({ url: z.string().trim().min(8).max(500) });

export async function GET(request: NextRequest) {
  const user = await getSignedInUser(request); if (!user) return unauthorized();
  try {
    const r = await getPool().query('SELECT url,active,last_status,last_delivery_at FROM webhook_endpoints WHERE user_id=$1', [user.id]);
    return NextResponse.json({ endpoint: r.rows[0] ? { url: r.rows[0].url, active: r.rows[0].active, lastStatus: r.rows[0].last_status, lastDeliveryAt: r.rows[0].last_delivery_at } : null }, { headers: NO_STORE });
  } catch { return unavailable('Webhook settings are'); }
}

/** Create/replace the endpoint. A fresh signing secret is generated and returned exactly once. */
export async function PUT(request: NextRequest) {
  const user = await getSignedInUser(request); if (!user) return unauthorized();
  if (!hasTrustedOrigin(request)) return badOrigin();
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Enter an https URL.' }, { status: 400, headers: NO_STORE });
  try { assertSafeWebhookUrl(parsed.data.url); } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : 'Invalid URL.' }, { status: 400, headers: NO_STORE }); }
  try {
    const secret = `whsec_${randomBytes(24).toString('base64url')}`;
    await getPool().query(
      `INSERT INTO webhook_endpoints (user_id,url,secret_ciphertext,active) VALUES ($1,$2,$3,true)
       ON CONFLICT (user_id) DO UPDATE SET url=EXCLUDED.url,secret_ciphertext=EXCLUDED.secret_ciphertext,active=true,last_status=NULL,last_delivery_at=NULL`,
      [user.id, parsed.data.url, encryptField(secret)]);
    return NextResponse.json({ ok: true, secret }, { headers: NO_STORE });
  } catch { return unavailable('Webhook settings are'); }
}
export async function DELETE(request: NextRequest) {
  const user = await getSignedInUser(request); if (!user) return unauthorized();
  if (!hasTrustedOrigin(request)) return badOrigin();
  try { await getPool().query('DELETE FROM webhook_endpoints WHERE user_id=$1', [user.id]); return NextResponse.json({ ok: true }, { headers: NO_STORE }); }
  catch { return unavailable('Webhook settings are'); }
}
