import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { badOrigin, getSignedInUser, hasTrustedOrigin, NO_STORE, unauthorized, unavailable } from '@/lib/auth/user';
import { getPool } from '@/lib/db/pool';
import { consumeAuthAttempt } from '@/lib/auth/rate-limit';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const createSchema = z.object({ subject: z.string().trim().min(3).max(120), body: z.string().trim().min(5).max(4000) });
const replySchema = z.object({ ticketId: z.string().uuid(), body: z.string().trim().min(1).max(4000) });

/** List your tickets, or `?id=<ticket>` for one ticket with its messages. */
export async function GET(request: NextRequest) {
  const user = await getSignedInUser(request); if (!user) return unauthorized();
  const id = request.nextUrl.searchParams.get('id');
  try {
    if (id) {
      if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: 'Ticket not found.' }, { status: 404, headers: NO_STORE });
      const t = await getPool().query('SELECT id,subject,status,created_at,updated_at FROM support_tickets WHERE id=$1 AND user_id=$2', [id, user.id]);
      if (!t.rows[0]) return NextResponse.json({ error: 'Ticket not found.' }, { status: 404, headers: NO_STORE });
      const m = await getPool().query('SELECT id,is_staff,body,created_at FROM support_messages WHERE ticket_id=$1 ORDER BY created_at ASC LIMIT 200', [id]);
      return NextResponse.json({ ticket: t.rows[0], messages: m.rows }, { headers: NO_STORE });
    }
    const r = await getPool().query('SELECT id,subject,status,created_at,updated_at FROM support_tickets WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 50', [user.id]);
    return NextResponse.json({ tickets: r.rows }, { headers: NO_STORE });
  } catch { return unavailable('Support is'); }
}

export async function POST(request: NextRequest) {
  const user = await getSignedInUser(request); if (!user) return unauthorized();
  if (!hasTrustedOrigin(request)) return badOrigin();
  const body = await request.json().catch(() => null);
  try {
    const pool = getPool();
    const limit = await consumeAuthAttempt(`support:${user.id}`, 20, 3600, 3600);
    if (!limit.allowed) return NextResponse.json({ error: 'You are sending messages too quickly. Please wait a while.' }, { status: 429, headers: NO_STORE });
    if (body && 'ticketId' in body) {
      const parsed = replySchema.safeParse(body);
      if (!parsed.success) return NextResponse.json({ error: 'Write a message of up to 4000 characters.' }, { status: 400, headers: NO_STORE });
      const t = await pool.query<{ status: string }>('SELECT status FROM support_tickets WHERE id=$1 AND user_id=$2', [parsed.data.ticketId, user.id]);
      if (!t.rows[0]) return NextResponse.json({ error: 'Ticket not found.' }, { status: 404, headers: NO_STORE });
      if (t.rows[0].status === 'closed') return NextResponse.json({ error: 'This ticket is closed. Please open a new one.' }, { status: 409, headers: NO_STORE });
      await pool.query('INSERT INTO support_messages (ticket_id,author_id,is_staff,body) VALUES ($1,$2,false,$3)', [parsed.data.ticketId, user.id, parsed.data.body]);
      await pool.query("UPDATE support_tickets SET status='open',updated_at=now() WHERE id=$1", [parsed.data.ticketId]);
      return NextResponse.json({ ok: true }, { headers: NO_STORE });
    }
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: 'Add a subject (3–120 characters) and a message (at least 5).' }, { status: 400, headers: NO_STORE });
    const open = await pool.query<{ n: string }>("SELECT count(*) n FROM support_tickets WHERE user_id=$1 AND status<>'closed'", [user.id]);
    if (Number(open.rows[0].n) >= 5) return NextResponse.json({ error: 'You already have 5 open tickets. Please wait for a reply or close one.' }, { status: 409, headers: NO_STORE });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const t = await client.query<{ id: string }>('INSERT INTO support_tickets (user_id,subject) VALUES ($1,$2) RETURNING id', [user.id, parsed.data.subject]);
      await client.query('INSERT INTO support_messages (ticket_id,author_id,is_staff,body) VALUES ($1,$2,false,$3)', [t.rows[0].id, user.id, parsed.data.body]);
      await client.query('COMMIT');
      return NextResponse.json({ id: t.rows[0].id }, { status: 201, headers: NO_STORE });
    } catch (e) { await client.query('ROLLBACK').catch(() => undefined); throw e; } finally { client.release(); }
  } catch { return unavailable('Support is'); }
}
