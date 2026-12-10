'use client';
import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, Headphones, LoaderCircle, MessageSquarePlus, Send } from 'lucide-react';
import { EmptyState, PageHead, TicketPill } from '@/components/ui';
import { useWorkspace } from '@/components/workspace';
import { FAQS } from '@/lib/ui/faqs';
import { timeAgo } from '@/lib/ui/format';

type Ticket = { id: string; subject: string; status: string; updated_at: string };
type Message = { id: string; is_staff: boolean; body: string; created_at: string };

async function call(url: string, method = 'GET', body?: unknown) {
  const r = await fetch(url, { method, credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Something went wrong. Please try again.');
  return d;
}

export default function SupportPage() {
  const { user } = useWorkspace();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [composing, setComposing] = useState(false);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [thread, setThread] = useState<Message[]>([]);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try { setTickets((await call('/api/support')).tickets); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Support is unavailable.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    void load();
    const p = new URLSearchParams(window.location.search);
    const pre = p.get('subject');
    if (pre) { setSubject(pre.slice(0, 120)); setComposing(true); }
  }, [load]);

  async function openTicket(id: string) {
    if (openId === id) { setOpenId(null); return; }
    setOpenId(id); setThread([]); setReply('');
    try { setThread((await call(`/api/support?id=${id}`)).messages); } catch (e) { setError(e instanceof Error ? e.message : 'Could not load this ticket.'); }
  }
  async function create(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try { await call('/api/support', 'POST', { subject, body }); setSubject(''); setBody(''); setComposing(false); await load(); } catch (x) { setError(x instanceof Error ? x.message : 'Could not send your message.'); } finally { setBusy(false); }
  }
  async function send(e: React.FormEvent) {
    e.preventDefault(); if (!openId) return; setBusy(true); setError('');
    try { await call('/api/support', 'POST', { ticketId: openId, body: reply }); setReply(''); setThread((await call(`/api/support?id=${openId}`)).messages); await load(); } catch (x) { setError(x instanceof Error ? x.message : 'Could not send your reply.'); } finally { setBusy(false); }
  }

  return (
    <>
      <PageHead title="Support" desc="Open a ticket and our team will reply here and by email. Common answers are below.">
        <button className="btn btn-primary" onClick={() => setComposing(v => !v)}><MessageSquarePlus size={15} /> New ticket</button>
      </PageHead>
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {composing && (
        <form className="card ticket-form" onSubmit={create}>
          <h2 className="settings-title">New support ticket</h2>
          <label className="field-label">Subject<input className="input" required minLength={3} maxLength={120} value={subject} onChange={e => setSubject(e.target.value)} placeholder="e.g. SMS never arrived for order GT-7842" /></label>
          <label className="field-label">Message<textarea className="input" required minLength={5} maxLength={4000} rows={5} value={body} onChange={e => setBody(e.target.value)} placeholder="Include your order reference (for example GT-7842) so we can find it fast." /></label>
          <div className="btn-row"><button className="btn btn-primary" disabled={busy}>{busy ? <LoaderCircle className="spin" size={15} /> : <Send size={15} />} Send</button><button type="button" className="btn btn-outline" onClick={() => setComposing(false)}>Cancel</button></div>
        </form>
      )}

      <section className="card flush ticket-card" aria-label="Your tickets">
        <div className="card-head pad"><div><h2>Your tickets</h2><p>{user ? `Signed in as ${user.email}` : ''}</p></div></div>
        {loading ? <p className="muted-note pad">Loading…</p> : tickets.length === 0 ? (
          <EmptyState icon={<Headphones size={22} />} title="No tickets yet" desc="Need a hand with a number, a deposit or your account? Open a ticket and we’ll get back to you." />
        ) : (
          <ul className="ticket-list">
            {tickets.map(t => (
              <li key={t.id}>
                <button className="ticket-row" aria-expanded={openId === t.id} onClick={() => void openTicket(t.id)}><b>{t.subject}</b><TicketPill status={t.status} /><small>{t.status === 'answered' ? 'Replied' : t.status === 'closed' ? 'Closed' : 'Open'} · {timeAgo(t.updated_at)}</small><ChevronDown size={16} /></button>
                {openId === t.id && (
                  <div className="ticket-thread">
                    {thread.map(m => <div key={m.id} className={`bubble${m.is_staff ? ' staff' : ''}`}><small>{m.is_staff ? 'getotp support' : 'You'} · {timeAgo(m.created_at)}</small><p>{m.body}</p></div>)}
                    {t.status !== 'closed' ? (
                      <form onSubmit={send} className="reply-form"><textarea className="input" required maxLength={4000} rows={3} value={reply} onChange={e => setReply(e.target.value)} placeholder="Write a reply…" aria-label="Reply" /><button className="btn btn-primary btn-sm" disabled={busy}><Send size={14} /> Reply</button></form>
                    ) : <p className="muted-note">This ticket is closed. Open a new ticket if you still need help.</p>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card faq-card">
        <h2>Frequently asked questions</h2>
        {FAQS.map(f => <details key={f.q} className="faq"><summary>{f.q}<ChevronDown size={16} /></summary><p>{f.a}</p></details>)}
      </section>
    </>
  );
}
