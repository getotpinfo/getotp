'use client';
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, LoaderCircle, RefreshCw, Send } from 'lucide-react';
import { TicketPill } from '@/components/ui';
import { timeAgo } from '@/lib/ui/format';

type Ticket = { id: string; subject: string; status: string; updated_at: string; email: string };
type Message = { id: string; is_staff: boolean; body: string; created_at: string };
type Detail = { ticket: { id: string; subject: string; status: string; email: string; name: string }; messages: Message[] };
const FILTERS = [['', 'All'], ['open', 'Open'], ['answered', 'Replied'], ['closed', 'Closed']] as const;

async function call(url: string, method = 'GET', body?: unknown) {
  const r = await fetch(url, { method, credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Something went wrong. Please try again.');
  return d;
}

export default function AdminSupportPage() {
  const [status, setStatus] = useState('open');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [reply, setReply] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [canReply, setCanReply] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setTickets((await call(`/api/admin/support${status ? `?status=${status}` : ''}`)).tickets); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Unavailable.'); } finally { setLoading(false); }
  }, [status]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { fetch('/api/auth/me', { cache: 'no-store', credentials: 'same-origin' }).then(r => r.json()).then(d => setCanReply((d.user?.permissions ?? []).includes('support:reply'))).catch(() => undefined); }, []);

  async function open(id: string) { setMessage(''); try { setDetail(await call(`/api/admin/support?id=${id}`)); setReply(''); } catch (e) { setError(e instanceof Error ? e.message : 'Could not load the ticket.'); } }
  async function send(e: React.FormEvent) {
    e.preventDefault(); if (!detail) return; setBusy(true); setError('');
    try { await call('/api/admin/support', 'POST', { ticketId: detail.ticket.id, body: reply }); setMessage('Reply sent.'); await open(detail.ticket.id); await load(); } catch (x) { setError(x instanceof Error ? x.message : 'Could not send.'); } finally { setBusy(false); }
  }
  async function setTicketStatus(s: 'open' | 'closed') {
    if (!detail) return; setBusy(true); setError('');
    try { await call('/api/admin/support', 'PATCH', { ticketId: detail.ticket.id, status: s }); await open(detail.ticket.id); await load(); } catch (x) { setError(x instanceof Error ? x.message : 'Could not update.'); } finally { setBusy(false); }
  }

  return (
    <div className="admin-card card wide">
      <div className="admin-card-head"><div><h2>Support Inbox</h2><p>Customer tickets. Replying emails the customer (if they have notifications on).</p></div>
        <button className="btn btn-outline btn-sm" onClick={() => void load()} disabled={loading}>{loading ? <LoaderCircle className="spin" size={14} /> : <RefreshCw size={14} />} Refresh</button></div>
      {message && <div role="status" className="alert alert-success"><CheckCircle2 size={16} /> {message}</div>}
      {error && <div role="alert" className="alert alert-error">{error}</div>}
      <div className="tabs-row" role="tablist" aria-label="Ticket filters">{FILTERS.map(([id, label]) => <button key={id || 'all'} role="tab" aria-selected={status === id} className={status === id ? 'on' : ''} onClick={() => { setStatus(id); setDetail(null); }}>{label}</button>)}</div>
      <div className="inbox">
        <ul className="inbox-list">
          {tickets.map(t => <li key={t.id}><button className={detail?.ticket.id === t.id ? 'on' : ''} onClick={() => void open(t.id)}><b>{t.subject}</b><small>{t.email} · {timeAgo(t.updated_at)}</small><TicketPill status={t.status} /></button></li>)}
          {!loading && tickets.length === 0 && <li className="faint pad">No tickets.</li>}
        </ul>
        <div className="inbox-detail">
          {!detail ? <p className="muted-note">Select a ticket to read it.</p> : (
            <>
              <h3>{detail.ticket.subject}</h3><p className="faint">{detail.ticket.name} · {detail.ticket.email}</p>
              <div className="ticket-thread">{detail.messages.map(m => <div key={m.id} className={`bubble${m.is_staff ? ' staff' : ''}`}><small>{m.is_staff ? 'Support' : detail.ticket.name} · {timeAgo(m.created_at)}</small><p>{m.body}</p></div>)}</div>
              {canReply && (
                <form onSubmit={send} className="reply-form"><textarea className="input" required maxLength={4000} rows={4} value={reply} onChange={e => setReply(e.target.value)} placeholder="Write a reply…" aria-label="Reply" />
                  <div className="btn-row"><button className="btn btn-primary btn-sm" disabled={busy}><Send size={14} /> Send reply</button>
                    {detail.ticket.status === 'closed' ? <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void setTicketStatus('open')}>Reopen</button> : <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void setTicketStatus('closed')}>Close ticket</button>}</div></form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
