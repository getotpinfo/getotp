import { getPool } from '@/lib/db/pool';
import { decryptField } from '@/lib/security/field-encryption';
import { assertSafeWebhookUrl, signWebhook } from '@/lib/webhooks';
import { extractCode } from '@/lib/orders/code';
import type { SmsMessage } from '@/lib/providers/types';

/**
 * POST each new SMS to the owner's webhook endpoint, signed with HMAC-SHA256 (`GetOTP-Signature: t=…,v1=…`).
 * Bounded by a 4s timeout, never follows redirects, and re-validates the URL at send time.
 * Delivery is best-effort (no retry queue): customers can always fetch messages through the API.
 */
export async function dispatchSmsWebhook(orderId: string, messages: SmsMessage[]) {
  const result = await getPool().query<{ service_name: string; country_code: string; phone_number_ciphertext: string | null; url: string; secret_ciphertext: string; user_id: string }>(
    `SELECT o.service_name,o.country_code,o.phone_number_ciphertext,o.user_id,w.url,w.secret_ciphertext
       FROM orders o JOIN webhook_endpoints w ON w.user_id=o.user_id AND w.active WHERE o.id=$1`, [orderId]);
  const row = result.rows[0];
  if (!row) return;
  let phoneNumber: string | null = null;
  try { phoneNumber = row.phone_number_ciphertext ? decryptField(row.phone_number_ciphertext) : null; } catch { phoneNumber = null; }
  const secret = decryptField(row.secret_ciphertext);
  let lastStatus = 0;
  for (const message of messages) {
    const body = JSON.stringify({
      type: 'sms.received', orderId, serviceName: row.service_name, countryCode: row.country_code.trim(), phoneNumber,
      message: { id: message.id, sender: message.sender ?? null, body: message.body, code: extractCode(message.body) ?? null, receivedAt: new Date(message.receivedAt).toISOString() },
    });
    try {
      const url = assertSafeWebhookUrl(row.url);
      const response = await fetch(url, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(4000), headers: { 'content-type': 'application/json', 'user-agent': 'getotp-webhooks/1', 'getotp-signature': signWebhook(secret, body) }, body });
      lastStatus = response.status;
    } catch { lastStatus = 0; }
  }
  await getPool().query('UPDATE webhook_endpoints SET last_status=$2,last_delivery_at=now() WHERE user_id=$1', [row.user_id, lastStatus]).catch(() => undefined);
}
