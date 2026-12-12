export function verifiedAmountMatches(expectedMinor: unknown, expectedCurrency: unknown, actualMinor: unknown, actualCurrency: unknown): boolean {
  const expected = typeof expectedMinor === 'number' ? expectedMinor : Number(expectedMinor);
  const actual = typeof actualMinor === 'number' ? actualMinor : Number(actualMinor);
  const expectedCode = String(expectedCurrency ?? '').trim().toUpperCase();
  const actualCode = String(actualCurrency ?? '').trim().toUpperCase();
  return Number.isSafeInteger(expected) && expected > 0 && Number.isSafeInteger(actual) && actual > 0 && expected === actual && expectedCode.length === 3 && expectedCode === actualCode;
}

/** Require a provider-confirmed completed crypto payment to have received at least the quoted amount. */
export function nowPaymentsAmountSufficient(expected: unknown, actual: unknown): boolean {
  const parse = (value: unknown): { units: bigint; scale: number } | null => {
    if (typeof value !== 'number' && typeof value !== 'string') return null;
    const raw = String(value).trim();
    if (!/^\d+(?:\.\d{1,18})?$/.test(raw)) return null;
    const [whole, fraction = ''] = raw.split('.');
    try { return { units: BigInt(`${whole}${fraction}`), scale: fraction.length }; }
    catch { return null; }
  };
  const expectedValue = parse(expected);
  const actualValue = parse(actual);
  if (!expectedValue || !actualValue || expectedValue.units <= 0n || actualValue.units <= 0n) return false;
  const scale = Math.max(expectedValue.scale, actualValue.scale);
  const expectedUnits = expectedValue.units * (10n ** BigInt(scale - expectedValue.scale));
  const actualUnits = actualValue.units * (10n ** BigInt(scale - actualValue.scale));
  return actualUnits >= expectedUnits;
}
