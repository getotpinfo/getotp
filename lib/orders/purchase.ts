import { catalogWithProvider, customerQuote, purchaseWithFallback, providerCostUsdMinor, ProviderError } from '@/lib/providers';
import { getPool } from '@/lib/db/pool';
import { encryptField } from '@/lib/security/field-encryption';
import { addReconciliationTask, insertAllocatingOrder, markProviderAllocation, publicOrder, readWalletBalance, readVerifiedDepositTotal, refundOrder } from '@/lib/orders/persistence';
import { applyCostFloor, applyPlanDiscount, dailyLimitReached } from '@/lib/plans';
import { readMinimumDepositMinor } from '@/lib/payments/minimum-deposit';
import { meetsDepositRequirement } from '@/lib/payments/deposit-policy';

export type PurchaseInput = { serviceId: string; countryCode: string; maxPriceMinor: number };
export type PurchaseResult = { status: number; body: Record<string, unknown> };

const ORDER_SQL = 'SELECT o.*, p.internal_key AS provider_key FROM orders o LEFT JOIN providers p ON p.id=o.provider_id WHERE o.id=$1 AND o.user_id=$2';
const defaultDailyLimit = () => { const n = Number(process.env.DEFAULT_DAILY_ORDER_LIMIT ?? 100); return Number.isFinite(n) && n >= 0 ? n : 100; };

/** The user's plan discount and effective 24h order allowance (per-user override beats the platform default). */
export async function readPurchasePolicy(userId: string) {
  const r = await getPool().query<{ discount: number; limit: number | null; plan_id: string | null; ordered: string }>(
    `SELECT COALESCE(p.discount_percent,0) AS discount, u.daily_order_limit AS limit, u.plan_id,
            (SELECT count(*) FROM orders o WHERE o.user_id=u.id AND o.created_at > now() - interval '24 hours')::text AS ordered
       FROM users u LEFT JOIN pricing_plans p ON p.id=u.plan_id WHERE u.id=$1`, [userId]);
  const row = r.rows[0];
  return { discountPercent: Number(row?.discount ?? 0), planId: row?.plan_id ?? null, dailyLimit: row?.limit ?? defaultDailyLimit(), ordersToday: Number(row?.ordered ?? 0) };
}

/**
 * Single purchase pipeline shared by the dashboard and the public API: canonical server-side pricing,
 * plan discount, daily limit, idempotent wallet reservation, provider allocation with fallback and
 * ambiguity handling (reconciliation task rather than a guess).
 */
export async function executePurchase(userId: string, input: PurchaseInput, idempotencyKey: string): Promise<PurchaseResult> {
  const country = input.countryCode.toUpperCase();
  try {
    const minimumDepositMinor = await readMinimumDepositMinor();
    const walletBalance = await readWalletBalance(userId, 'USD');
    const verifiedDepositTotal = await readVerifiedDepositTotal(userId, 'USD');
    if (!meetsDepositRequirement(verifiedDepositTotal, minimumDepositMinor)) {
      return { status: 402, body: { error: minimumDepositMinor > 0 ? `Make verified deposits totaling at least $${(minimumDepositMinor / 100).toFixed(2)} before starting a service.` : 'Make a verified deposit before starting a service.', code: 'minimum_deposit_required', minimumDepositMinor, verifiedDepositTotalMinor: verifiedDepositTotal, balanceMinor: walletBalance.balanceMinor, currency: 'USD' } };
    }
    const policy = await readPurchasePolicy(userId);
    const existing = await getPool().query('SELECT 1 FROM orders WHERE user_id=$1 AND idempotency_key=$2', [userId, idempotencyKey]);
    if (!existing.rowCount && dailyLimitReached(policy.dailyLimit, policy.ordersToday)) {
      return { status: 429, body: { error: 'You have reached your 24-hour order limit. Contact support if you need a higher limit.' } };
    }

    const sourced = await catalogWithProvider(country);
    const rawService = sourced.services.find(item => item.id === input.serviceId && item.countryCode.toUpperCase() === country && item.available);
    if (!rawService) return { status: 409, body: { error: 'This service is no longer available. Refresh the catalog and try again.' } };
    const service = customerQuote(rawService, sourced.source);
    if (!service || !Number.isSafeInteger(service.priceMinor) || service.priceMinor <= 0) return { status: 503, body: { error: 'This service is temporarily unavailable for wallet purchase.' } };
    const customPrice = await getPool().query<{ price_minor: number }>(
      `SELECT s.price_minor FROM custom_catalog_services s JOIN custom_countries c ON c.code=s.country_code
        WHERE s.country_code=$1 AND s.service_id=$2 AND s.active=true AND c.active=true LIMIT 1`,
      [country, rawService.id]);
    const retailPriceMinor = customPrice.rows[0] ? Number(customPrice.rows[0].price_minor) : service.priceMinor;
    if (!Number.isSafeInteger(retailPriceMinor) || retailPriceMinor <= 0) return { status: 503, body: { error: 'This service has an invalid configured price.' } };
    const discountedMinor = applyPlanDiscount(retailPriceMinor, policy.discountPercent);
    // Admin-set custom prices are explicit; for provider-catalogue prices never sell below the provider's cost.
    const chargeMinor = customPrice.rows[0] ? discountedMinor : applyCostFloor(discountedMinor, providerCostUsdMinor(rawService, sourced.source));
    if (chargeMinor > input.maxPriceMinor) return { status: 409, body: { error: 'The service price changed. Refresh the catalog before purchasing.' } };

    encryptField('getotp-encryption-preflight');
    const reserved = await insertAllocatingOrder({ userId, idempotencyKey, serviceId: service.id, serviceName: service.name, countryCode: service.countryCode, priceMinor: chargeMinor, dailyLimit: policy.dailyLimit });
    if (!reserved.created) {
      const existingOrder = (await getPool().query(ORDER_SQL, [reserved.order.id, userId])).rows[0];
      const pending = existingOrder.status === 'allocating' && !existingOrder.provider_order_id;
      return { status: pending ? 202 : 200, body: { order: publicOrder(existingOrder), ...(await readWalletBalance(userId, 'USD')), pendingReconciliation: pending } };
    }

    const placeholder = { id: reserved.order.id, serviceName: service.name, countryCode: service.countryCode, phoneNumber: null, priceMinor: chargeMinor, currency: 'USD', status: 'allocating', createdAt: new Date(reserved.order.created_at).toISOString(), expiresAt: null, messages: [] };
    try {
      const maxPriceUsdMinor = providerCostUsdMinor(rawService, sourced.source);
      if (maxPriceUsdMinor === null) throw new ProviderError('Provider price cannot be safely converted to USD', false, false, 'currency_unsupported');
      const allocated = await purchaseWithFallback({ serviceId: rawService.id, serviceName: rawService.name, countryCode: rawService.countryCode, maxPriceUsdMinor, preferredProvider: sourced.source });
      try { await markProviderAllocation(reserved.order.id, allocated); }
      catch {
        await addReconciliationTask(reserved.order.id, 'Provider allocation succeeded but local persistence failed.', allocated).catch(() => undefined);
        return { status: 202, body: { order: placeholder, pendingReconciliation: true } };
      }
      const refreshed = (await getPool().query(ORDER_SQL, [reserved.order.id, userId])).rows[0];
      return { status: 201, body: { order: publicOrder(refreshed), ...(await readWalletBalance(userId, 'USD')) } };
    } catch (error) {
      if (error instanceof ProviderError && !error.ambiguous) {
        await refundOrder(userId, reserved.order.id, idempotencyKey, 'Provider declined the number allocation').catch(() => undefined);
        return { status: error.retryable ? 503 : 409, body: { error: 'We could not allocate a number. Any wallet reservation has been released.' } };
      }
      await addReconciliationTask(reserved.order.id, error instanceof ProviderError ? `Uncertain provider result (${error.code}).` : 'Uncertain provider result; manual reconciliation required.').catch(() => undefined);
      return { status: 202, body: { order: placeholder, pendingReconciliation: true, message: 'Your request is being reconciled. Do not submit it again.' } };
    }
  } catch (error) {
    if (error instanceof Error && error.message === 'daily_order_limit_reached') return { status: 429, body: { error: 'You have reached your 24-hour order limit. Contact support if you need a higher limit.' } };
    if (error instanceof Error && error.message === 'insufficient_funds') return { status: 402, body: { error: 'Your wallet balance is too low. Add funds before purchasing.' } };
    if (error instanceof Error && error.message === 'wallet_currency_unsupported') return { status: 409, body: { error: 'Your wallet currency is not supported for this service.' } };
    return { status: 503, body: { error: 'Purchasing is temporarily unavailable.' } };
  }
}
