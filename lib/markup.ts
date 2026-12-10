/**
 * Customer price = provider price + your markup. Configure with environment variables:
 *   PRICE_MARKUP_PERCENT      e.g. 40  -> +40% on top of the provider price (default 0, max 500)
 *   PRICE_MARKUP_FIXED_MINOR  e.g. 5   -> +$0.05 per number, added after the percentage (default 0, max 10000)
 * Plan discounts are applied AFTER the markup (see lib/plans.ts), so keep the markup above the largest discount.
 */
export function applyMarkup(providerPriceMinor: number, env: Record<string, string | undefined> = process.env): number {
  const pct = Number(env.PRICE_MARKUP_PERCENT ?? 0);
  const fixed = Number(env.PRICE_MARKUP_FIXED_MINOR ?? 0);
  const p = Number.isFinite(pct) && pct > 0 ? Math.min(pct, 500) : 0;
  const f = Number.isFinite(fixed) && fixed > 0 ? Math.min(Math.floor(fixed), 10000) : 0;
  return Math.max(1, Math.round(providerPriceMinor * (1 + p / 100)) + f);
}
