import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getPool } from '@/lib/db/pool';
import { badOrigin, getSignedInUser, hasTrustedOrigin, NO_STORE, unauthorized, unavailable } from '@/lib/auth/user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const LANGUAGES = ['English'] as const;
const CURRENCIES = ['USD'] as const;
const patchSchema = z.object({ name: z.string().trim().min(2).max(80), language: z.enum(LANGUAGES), currency: z.enum(CURRENCIES), emailNotifications: z.boolean().optional() });

export async function GET(request: NextRequest) {
  const user = await getSignedInUser(request);
  if (!user) return unauthorized();
  try {
    const r = await getPool().query('SELECT name,email,language,currency,email_notifications AS "emailNotifications" FROM users WHERE id=$1', [user.id]);
    return NextResponse.json({ profile: r.rows[0], languages: LANGUAGES, currencies: CURRENCIES }, { headers: NO_STORE });
  } catch { return unavailable('Your profile'); }
}

export async function PATCH(request: NextRequest) {
  const user = await getSignedInUser(request);
  if (!user) return unauthorized();
  if (!hasTrustedOrigin(request)) return badOrigin();
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Enter a name of 2–80 characters and a supported language and currency.' }, { status: 400, headers: NO_STORE });
  try {
    const r = await getPool().query('UPDATE users SET name=$2, language=$3, currency=$4, email_notifications=COALESCE($5,email_notifications), updated_at=now() WHERE id=$1 RETURNING name,email,language,currency,email_notifications AS "emailNotifications"', [user.id, parsed.data.name, parsed.data.language, parsed.data.currency, parsed.data.emailNotifications ?? null]);
    return NextResponse.json({ profile: r.rows[0] }, { headers: NO_STORE });
  } catch { return unavailable('Profile updates are'); }
}
