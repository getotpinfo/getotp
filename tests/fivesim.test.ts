import test from 'node:test';
import assert from 'node:assert/strict';

process.env.FIVESIM_API_KEY = 'test-token';
process.env.FIVESIM_RESELLER_APPROVED = 'true';
process.env.FIVESIM_ALLOWED_SERVICE_CODES = 'facebook';
process.env.FIVESIM_COINS_PER_USD = '100';

const { fiveSim, testFiveSimConnection } = await import('../lib/providers/fivesim.ts');
const originalFetch = globalThis.fetch;

test('5SIM catalog maps country ISO and exposes only explicitly allowlisted products', async () => {
  const calls: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input)); calls.push(url.pathname + url.search);
    if (url.pathname === '/v1/guest/countries') return Response.json({ netherlands: { iso: { nl: 1 }, text_en: 'Netherlands' } });
    if (url.pathname === '/v1/guest/prices') return Response.json({ facebook: { any: { cost: 12, count: 4, rate: 98 } }, telegram: { any: { cost: 8, count: 5, rate: 97 } } });
    throw new Error(`Unexpected request ${url}`);
  };
  try {
    const catalog = await fiveSim.catalog('NL');
    assert.equal(catalog.length, 1);
    assert.equal(catalog[0].id, 'facebook');
    assert.equal(catalog[0].countryCode, 'NL');
    assert.equal(catalog[0].priceMinor, 12);
    assert.ok(calls.some(v => v.includes('prices?country=netherlands')));
  } finally { globalThis.fetch = originalFetch; }
});

test('5SIM purchase, message polling, finish, and cancellation follow the provider API', async () => {
  const calls: { path: string; authorization?: string }[] = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    calls.push({ path: url.pathname + url.search, authorization: headers.get('authorization') || undefined });
    if (url.pathname === '/v1/guest/countries') return Response.json({ netherlands: { iso: { nl: 1 }, text_en: 'Netherlands' } });
    if (url.pathname.includes('/buy/activation/')) return Response.json({ id: 123, phone: '+31612345678', product: 'facebook', price: 12, status: 'PENDING', expires: '2026-12-10T12:00:00Z' });
    if (url.pathname === '/v1/user/check/123') return Response.json({ id: 123, status: 'RECEIVED', sms: [{ id: 7, sender: 'Example', text: 'Code 12345', code: '12345', date: '2026-12-10T11:00:00Z' }] });
    if (url.pathname === '/v1/user/finish/123') return Response.json({ id: 123, status: 'FINISHED' });
    if (url.pathname === '/v1/user/cancel/123') return Response.json({ id: 123, status: 'CANCELED' });
    if (url.pathname === '/v1/user/profile') return Response.json({ balance: 50, rating: 98 });
    throw new Error(`Unexpected request ${url}`);
  };
  try {
    const order = await fiveSim.purchase({ serviceId: 'facebook', serviceName: 'Facebook', countryCode: 'NL', maxPriceMinor: 15 });
    assert.equal(order.provider, 'fivesim');
    assert.equal(order.providerOrderId, '123');
    assert.equal(order.priceMinor, 12);
    assert.ok(calls.some(v => v.path.includes('maxPrice=15')));
    assert.equal(calls.find(v => v.path.includes('/buy/activation/'))?.authorization, 'Bearer test-token');
    const messages = await fiveSim.getMessages('123');
    assert.equal(messages[0].code, '12345');
    assert.equal(await fiveSim.getStatus('123'), 'completed');
    assert.ok(calls.some(v => v.path === '/v1/user/finish/123'));
    assert.equal(await fiveSim.cancel('123'), true);
    assert.deepEqual(await testFiveSimConnection(), { ok: true, balance: 50, rating: 98 });
  } finally { globalThis.fetch = originalFetch; }
});

test('5SIM rejects products outside the explicit allowlist', async () => {
  await assert.rejects(() => fiveSim.purchase({ serviceId: 'telegram', serviceName: 'Telegram', countryCode: 'NL', maxPriceMinor: 20 }), /not approved/);
});

test('5SIM stays disabled until written reseller approval and price conversion are configured', async () => {
  const previousApproval = process.env.FIVESIM_RESELLER_APPROVED;
  const previousRate = process.env.FIVESIM_COINS_PER_USD;
  try {
    process.env.FIVESIM_RESELLER_APPROVED = 'false';
    await assert.rejects(() => fiveSim.catalog('NL'), /written reseller approval/);
    process.env.FIVESIM_RESELLER_APPROVED = 'true';
    delete process.env.FIVESIM_COINS_PER_USD;
    await assert.rejects(() => fiveSim.catalog('NL'), /FIVESIM_COINS_PER_USD/);
  } finally {
    process.env.FIVESIM_RESELLER_APPROVED = previousApproval;
    if (previousRate === undefined) delete process.env.FIVESIM_COINS_PER_USD;
    else process.env.FIVESIM_COINS_PER_USD = previousRate;
  }
});
