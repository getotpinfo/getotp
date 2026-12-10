import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserWithPermission, hasTrustedOrigin } from '@/lib/auth/admin';
import { getPool } from '@/lib/db/pool';
import { emailEscape, sendEmail } from '@/lib/email';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const H = { 'Cache-Control': 'no-store' };
const deny = () => NextResponse.json({ error: 'You do not have access to support tickets.' }, { status: 403, headers: H });
const replySchema = z.object({ ticketId: z.string().uuid(), body: z.string().trim().min(1).max(4000) });
const statusSchema = z.object({ ticketId: z.string().uuid(), status: z.enum(['open', 'answered', 'closed']) });

export async function GET(request: NextRequest) {
  if (!(await getUserWithPermission(request, 'support:read'))) return deny();
  const id = request.nextUrl.searchParams.get('id');
  try {
    if (id) {
      if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: 'Ticket not found.' }, { status: 404, headers: H });
      const t = await getPool().query('SELECT t.id,t.subject,t.status,t.created_at,u.email,u.name FROM support_tickets t JOIN users u ON u.id=t.user_id WHERE t.id=$1', [id]);
      if (!t.rows[0]) return NextResponse.json({ error: 'Ticket not found.' }, { status: 404, headers: H });
      const m = await getPool().query('SELECT id,is_staff,body,created_at FROM support_messages WHERE ticket_id=$1 ORDER BY created_at ASC LIMIT 200', [id]);
      return NextResponse.json({ ticket: t.rows[0], messages: m.rows }, { headers: H });
    }
    const status = request.nextUrl.searchParams.get('status');
    const r = await getPool().query(
      `SELECT t.id,t.subject,t.status,t.updated_at,u.email FROM support_tickets t JOIN users u ON u.id=t.user_id
        WHERE ($1::text IS NULL OR t.status=$1) ORDER BY (t.status='open') DESC, t.updated_at DESC LIMIT 200`, [status && ['open', 'answered', 'closed'].includes(status) ? status : null]);
    return NextResponse.json({ tickets: r.rows }, { headers: H });
  } catch { return NextResponse.json({ error: 'Support tickets are temporarily unavailable.' }, { status: 503, headers: H }); }
}

export async function POST(request: NextRequest) {
  const staff = await getUserWithPermission(request, 'support:reply'); if (!staff) return deny();
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403, headers: H });
  const parsed = replySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Write a reply of up to 4000 characters.' }, { status: 400, headers: H });
  try {
    const t = await getPool().query<{ subject: string; email: string; name: string; email_notifications: boolean }>('SELECT t.subject,u.email,u.name,u.email_notifications FROM support_tickets t JOIN users u ON u.id=t.user_id WHERE t.id=$1', [parsed.data.ticketId]);
    if (!t.rows[0]) return NextResponse.json({ error: 'Ticket not found.' }, { status: 404, headers: H });
    await getPool().query('INSERT INTO support_messages (ticket_id,author_id,is_staff,body) VALUES ($1,$2,true,$3)', [parsed.data.ticketId, staff.id, parsed.data.body]);
    await getPool().query("UPDATE support_tickets SET status='answered',updated_at=now() WHERE id=$1", [parsed.data.ticketId]);
    if (t.rows[0].email_notifications) await sendEmail({ to: t.rows[0].email, subject: `Re: ${t.rows[0].subject}`, heading: 'We replied to your support ticket', paragraphs: [`Hello ${emailEscape(t.rows[0].name)},`, 'Our team replied to your ticket. Open it to read the reply.'], cta: { label: 'View ticket', path: '/dashboard/support' } }).catch(() => undefined);
    return NextResponse.json({ ok: true }, { headers: H });
  } catch { return NextResponse.json({ error: 'The reply could not be sent.' }, { status: 503, headers: H }); }
}

export async function PATCH(request: NextRequest) {
  if (!(await getUserWithPermission(request, 'support:reply'))) return deny();
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: 'Request origin could not be verified.' }, { status: 403, headers: H });
  const parsed = statusSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid status.' }, { status: 400, headers: H });
  try {
    const r = await getPool().query('UPDATE support_tickets SET status=$2,updated_at=now() WHERE id=$1 RETURNING id', [parsed.data.ticketId, parsed.data.status]);
    return r.rowCount ? NextResponse.json({ ok: true }, { headers: H }) : NextResponse.json({ error: 'Ticket not found.' }, { status: 404, headers: H });
  } catch { return NextResponse.json({ error: 'The ticket could not be updated.' }, { status: 503, headers: H }); }
}
