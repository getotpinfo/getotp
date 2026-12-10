export function verifiedAmountMatches(expectedMinor: unknown, expectedCurrency: unknown, actualMinor: unknown, actualCurrency: unknown): boolean {
  const expected = typeof expectedMinor === 'number' ? expectedMinor : Number(expectedMinor);
  const actual = typeof actualMinor === 'number' ? actualMinor : Number(actualMinor);
  const expectedCode = String(expectedCurrency ?? '').trim().toUpperCase();
  const actualCode = String(actualCurrency ?? '').trim().toUpperCase();
  return Number.isSafeInteger(expected) && expected > 0 && Number.isSafeInteger(actual) && actual > 0 && expected === actual && expectedCode.length === 3 && expectedCode === actualCode;
}
