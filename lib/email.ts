const escapeHtml = (v: string) => v.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export const emailEscape = escapeHtml;

/** Branded transactional email via Resend. Throws if email is not configured or the send fails. */
export async function sendEmail(input: { to: string; subject: string; heading: string; paragraphs: string[]; cta?: { label: string; path: string } }) {
  const apiKey = process.env.RESEND_API_KEY; const from = process.env.AUTH_FROM_EMAIL;
  if (!apiKey || !from) throw new Error('Email is not configured.');
  const base = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#101a31"><h1 style="font-size:22px">${escapeHtml(input.heading)}</h1>${input.paragraphs.map(p => `<p>${p}</p>`).join('')}${input.cta ? `<p><a href="${base}${input.cta.path}" style="display:inline-block;background:#f53646;color:white;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:bold">${escapeHtml(input.cta.label)}</a></p>` : ''}<p style="color:#64748b;font-size:12px">You can turn these emails off in Settings → Notifications.</p></div>`;
  const response = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from, to: [input.to], subject: input.subject, html }), signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error('Could not send email.');
}

export const usd = (minor: number) => `$${(minor / 100).toFixed(2)}`;
