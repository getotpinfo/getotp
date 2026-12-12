/** Parse the admin "add many services" box. One service per line: `serviceId, Display name[, price in USD]`. */
export type BulkItem = { serviceId: string; serviceName: string; priceMinor: number };
export type BulkParse = { items: BulkItem[]; errors: string[] };

export const BULK_MAX_ITEMS = 100;

export function parseBulkServices(text: string, defaultPriceUsd?: number): BulkParse {
  const items: BulkItem[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  lines.forEach((line, i) => {
    const parts = line.split(/[,\t;|]/).map(p => p.trim());
    const [serviceId = '', serviceName = '', rawPrice = ''] = parts;
    const price = rawPrice ? Number(rawPrice.replace(/^\$/, '')) : defaultPriceUsd;
    if (!/^[a-zA-Z0-9._:-]{1,120}$/.test(serviceId)) return void errors.push(`Line ${i + 1}: invalid service id "${serviceId}".`);
    if (!serviceName || serviceName.length > 100) return void errors.push(`Line ${i + 1}: a display name (max 100 characters) is required.`);
    if (price === undefined || !Number.isFinite(price) || price <= 0 || price > 1_000_000) return void errors.push(`Line ${i + 1}: enter a valid USD price or set a default price.`);
    const priceMinor = Math.round(price * 100);
    if (seen.has(serviceId)) return void errors.push(`Line ${i + 1}: duplicate service id "${serviceId}".`);
    seen.add(serviceId);
    items.push({ serviceId, serviceName, priceMinor });
  });
  if (items.length > BULK_MAX_ITEMS) errors.push(`Add at most ${BULK_MAX_ITEMS} services at a time.`);
  return { items, errors };
}
