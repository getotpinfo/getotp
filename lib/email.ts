const escapeHtml = (v: string) => v.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export const emailEscape = escapeHtml;

export type BrandedEmailInput = {
  to: string;
  subject: string;
  heading: string;
  paragraphs: string[];
  eyebrow?: string;
  preheader?: string;
  cta?: { label: string; url: string };
  note?: string;
};

/** Shared, table-based email layout for consistent rendering in Gmail, Apple Mail and Outlook. */
export function renderBrandedEmail(input: Omit<BrandedEmailInput, 'to' | 'subject'>) {
  const paragraphs = input.paragraphs.map(p => `<p style="margin:0 0 16px;color:#52617b;font-size:16px;line-height:1.75">${escapeHtml(p)}</p>`).join('');
  const button = input.cta ? `<tr><td style="padding:10px 0 24px"><a href="${escapeHtml(input.cta.url)}" style="display:inline-block;background:#f52d49;color:#ffffff;text-decoration:none;font-size:16px;font-weight:700;padding:17px 28px;border-radius:13px">${escapeHtml(input.cta.label)} &nbsp; &#8594;</a></td></tr>` : '';
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head><body style="margin:0;padding:0;background:#f3f5fa;font-family:Arial,Helvetica,sans-serif;color:#17233e"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(input.preheader || input.heading)}</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f3f5fa"><tr><td align="center" style="padding:38px 16px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px"><tr><td style="padding:0 0 22px 4px"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td width="54" height="54" align="center" valign="middle" style="background:#f52d49;border-radius:16px;box-shadow:0 8px 18px rgba(245,45,73,.2)"><span style="display:inline-block;background:#ffffff;color:#f52d49;border-radius:7px;padding:3px 5px;font-size:13px;line-height:16px;font-weight:900;letter-spacing:1px">&#8226;&#8226;&#8226;</span></td><td style="padding-left:13px;font-size:29px;font-weight:800;letter-spacing:-1.2px;color:#17233e">getotp</td></tr></table></td></tr><tr><td style="background:#ffffff;border:1px solid #e5eaf2;border-radius:22px;padding:42px 42px 30px"><div style="display:inline-block;margin:0 0 18px;padding:7px 11px;border-radius:20px;background:#fff0f2;color:#d91f3b;font-size:11px;font-weight:800;letter-spacing:1.3px;text-transform:uppercase">${escapeHtml(input.eyebrow || 'GETOTP ACCOUNT')}</div><h1 style="margin:0 0 18px;color:#17233e;font-size:30px;line-height:1.2;letter-spacing:-.8px">${escapeHtml(input.heading)}</h1>${paragraphs}${button}${input.note ? `<p style="margin:0;padding-top:17px;border-top:1px solid #edf0f5;color:#71809a;font-size:13px;line-height:1.65">${escapeHtml(input.note)}</p>` : ''}</td></tr><tr><td align="center" style="padding:24px 18px 0;color:#8793a8;font-size:12px;line-height:1.7">Sent by <strong style="color:#5b6880">getotp</strong><br>Secure verification, made simple.<br><a href="${escapeHtml((process.env.APP_URL || 'https://getotp.info').replace(/\/$/, ''))}" style="color:#e52a45;text-decoration:none">getotp.info</a></td></tr></table></td></tr></table></body></html>`;
}

export async function deliverBrandedEmail(input: BrandedEmailInput) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.AUTH_FROM_EMAIL;
  if (!apiKey || !from) throw new Error('Email is not configured.');
  const html = renderBrandedEmail(input);
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [input.to], subject: input.subject, html }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Could not send email.');
}

/** Branded transactional email used by wallet, order and support notifications. */
export async function sendEmail(input: { to: string; subject: string; heading: string; paragraphs: string[]; cta?: { label: string; path: string } }) {
  const base = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
  return deliverBrandedEmail({ ...input, eyebrow: 'ACCOUNT UPDATE', cta: input.cta ? { label: input.cta.label, url: `${base}${input.cta.path}` } : undefined, note: 'If you did not expect this message, you can safely ignore it or contact our support team.' });
}

export const usd = (minor: number) => `$${(minor / 100).toFixed(2)}`;
