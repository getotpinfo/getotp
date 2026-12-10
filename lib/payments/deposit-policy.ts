/** Even when the configured minimum is zero, a verified deposit is still required. */
export function meetsDepositRequirement(verifiedDepositMinor: number, minimumDepositMinor: number): boolean {
  if (!Number.isSafeInteger(verifiedDepositMinor) || verifiedDepositMinor < 0 || !Number.isSafeInteger(minimumDepositMinor) || minimumDepositMinor < 0) return false;
  return verifiedDepositMinor >= Math.max(1, minimumDepositMinor);
}
