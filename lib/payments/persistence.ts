import { getPool } from '@/lib/db/pool';
import { DEFAULT_PAYMENT_METHOD_SETTINGS, PAYMENT_METHODS, type PaymentMethodId, type PaymentMethodSettings } from './types';
import { isIntegrationConfigured, isCheckoutImplemented } from './config';

export type PaymentMethodRecord = { method_id: PaymentMethodId; enabled: boolean; configuration_status: 'not_configured'|'sandbox'|'ready'|'disabled'; updated_at: string; fee_label?: string };

export async function readPaymentSettings(): Promise<Record<PaymentMethodId, PaymentMethodRecord>> {
  const pool = getPool();
  const result = await pool.query<PaymentMethodRecord>('SELECT method_id, enabled, configuration_status, updated_at, fee_label FROM payment_method_settings');
  const rows = Object.fromEntries(result.rows.map(row => [row.method_id, row]));
  const output = {} as Record<PaymentMethodId, PaymentMethodRecord>;
  for (const method of PAYMENT_METHODS) {
    const row = rows[method.id];
    output[method.id] = row ?? {
      method_id: method.id,
      enabled: false,
      configuration_status: isIntegrationConfigured(method.id) ? 'ready' : 'not_configured',
      updated_at: new Date(0).toISOString(),
    };
  }
  return output;
}

export async function updatePaymentSetting(id: PaymentMethodId, requestedEnabled: boolean, actor: string) {
  if (requestedEnabled && process.env.NODE_ENV === 'production' && process.env.GETOTP_LIVE_PAYMENTS_ENABLED !== 'true') {
    throw new Error('Live payment processing is locked. Set GETOTP_LIVE_PAYMENTS_ENABLED=true only after completing sandbox tests and launch checks.');
  }
  const method = PAYMENT_METHODS.find(item => item.id === id);
  if (!method) throw new Error('Unsupported payment method');
  const configured = isIntegrationConfigured(id);
  if (requestedEnabled && !isCheckoutImplemented(id)) throw new Error('This payment method cannot be enabled until its complete checkout, verification, and wallet-credit flow is implemented.');
  if (requestedEnabled && !configured) throw new Error('Configure the required server-side credentials and webhook settings before enabling this method.');
  const status = requestedEnabled ? 'ready' : (configured ? 'disabled' : 'not_configured');
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query<PaymentMethodRecord>(
      `INSERT INTO payment_method_settings (method_id, enabled, display_name, requires_webhook, requires_manual_review, configuration_status, updated_by, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,now())
       ON CONFLICT (method_id) DO UPDATE SET enabled=EXCLUDED.enabled, configuration_status=EXCLUDED.configuration_status, updated_by=EXCLUDED.updated_by, updated_at=now()
       RETURNING method_id, enabled, configuration_status, updated_at`,
      [id, requestedEnabled, method.name, method.requiresWebhook, Boolean(method.requiresManualReview), status, actor],
    );
    await client.query(
      `INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, metadata) VALUES ($1,$2,'payment_method',$3,$4::jsonb)`,
      [actor, requestedEnabled ? 'payment_method.enabled' : 'payment_method.disabled', id, JSON.stringify({ enabled: requestedEnabled })],
    );
    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function readPublicEnabledMethods() {
  if (process.env.NODE_ENV === 'production' && process.env.GETOTP_LIVE_PAYMENTS_ENABLED !== 'true') return [];
  const records = await readPaymentSettings();
  return PAYMENT_METHODS.filter(method => isCheckoutImplemented(method.id) && records[method.id].enabled && records[method.id].configuration_status === 'ready' && isIntegrationConfigured(method.id))
    .map(({ id, name, category, description, requiresManualReview }) => ({ id, name, category, description, requiresManualReview: Boolean(requiresManualReview) }));
}

export function defaultSettingsForPreview(): PaymentMethodSettings { return { ...DEFAULT_PAYMENT_METHOD_SETTINGS }; }

export async function updatePaymentFeeLabel(id: PaymentMethodId, feeLabel: string, actor: string) {
  if (!PAYMENT_METHODS.some(item => item.id === id)) throw new Error('Unsupported payment method');
  const pool = getPool();
  await pool.query('UPDATE payment_method_settings SET fee_label=$2, updated_by=$3, updated_at=now() WHERE method_id=$1', [id, feeLabel, actor]);
  await pool.query(`INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, metadata) VALUES ($1,'payment_method.fee_label','payment_method',$2,$3::jsonb)`, [actor, id, JSON.stringify({ feeLabel })]);
}
