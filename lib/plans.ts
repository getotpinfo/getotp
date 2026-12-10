/** Apply a plan's percentage discount to a price in minor units. Never below 1 minor unit, never above the base. */
export function applyPlanDiscount(priceMinor: number, discountPercent: number): number {
  const pct = Math.min(50, Math.max(0, Math.floor(Number.isFinite(discountPercent) ? discountPercent : 0)));
  if (priceMinor <= 0 || pct === 0) return Math.max(0, Math.round(priceMinor));
  return Math.max(1, Math.round(priceMinor * (100 - pct) / 100));
}

export function memberLabel(planId: string | null | undefined): string {
  return planId === 'pro' || planId === 'business' ? 'Premium Member' : 'Member';
}

/** True when the user is at/over their daily order allowance. `limit` null = unlimited. */
export function dailyLimitReached(limit: number | null | undefined, ordersToday: number): boolean {
  return typeof limit === 'number' && ordersToday >= limit;
}
