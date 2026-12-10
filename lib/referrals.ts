/** Mirrors the SQL trigger in migration 0011 so the rule is testable and shown consistently in the UI. */
export function referralReward(depositMinor: number, percent = 10, capMinor = 500): number {
  if (!(depositMinor > 0)) return 0;
  return Math.max(0, Math.min(capMinor, Math.floor(depositMinor * percent / 100)));
}
