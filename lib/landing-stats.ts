export function summarizeCatalog(list: { countryCode: string; priceMinor: number; available: boolean }[]) {
  const by = new Map<string, { services: number; from: number }>();
  for (const s of list) {
    if (!s.available || !(s.priceMinor > 0)) continue;
    const k = s.countryCode.toUpperCase();
    const e = by.get(k) ?? { services: 0, from: Infinity };
    e.services += 1; e.from = Math.min(e.from, s.priceMinor); by.set(k, e);
  }
  return by;
}
