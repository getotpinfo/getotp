import { expect, test } from '@playwright/test';

test('landing page shows the hero, pricing and legal links', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /get verified anywhere/i })).toBeVisible();
  await expect(page.locator('#pricing')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Legal' }).getByRole('link', { name: 'Terms' })).toBeVisible();
});

test('skip link jumps to the main content', async ({ page }) => {
  await page.goto('/login');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: /skip to content/i })).toBeFocused();
});

for (const [path, heading] of [['/terms', /terms of service/i], ['/privacy', /privacy policy/i], ['/acceptable-use', /acceptable use/i], ['/refunds', /refund policy/i], ['/docs/api', /getotp api/i]] as const) {
  test(`${path} renders`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  });
}

test('dark theme can be forced and persists across reloads', async ({ page }) => {
  await page.goto('/login');
  await page.evaluate(() => localStorage.setItem('getotp-theme', 'dark'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('health endpoint is up', async ({ request }) => {
  const r = await request.get('/api/health');
  expect(r.status()).toBe(200);
  expect((await r.json()).ok).toBe(true);
});

test('protected endpoints reject anonymous callers', async ({ request }) => {
  for (const [method, path] of [['get', '/api/support'], ['get', '/api/account/sessions'], ['get', '/api/account/2fa'], ['get', '/api/favorites'], ['get', '/api/webhook-endpoint']] as const) {
    expect((await request[method](path)).status(), path).toBe(401);
  }
  for (const path of ['/api/admin/reports', '/api/admin/support', '/api/admin/data?resource=risk']) {
    expect([401, 403], path).toContain((await request.get(path)).status());
  }
  expect((await request.get('/api/cron/expire-orders')).status()).toBe(401);
  expect((await request.get('/api/cron/notifications')).status()).toBe(401);
});

test('public API requires a valid key', async ({ request }) => {
  for (const path of ['/api/v1/catalog', '/api/v1/balance', '/api/v1/orders']) expect((await request.get(path)).status(), path).toBe(401);
  const bad = await request.get('/api/v1/balance', { headers: { Authorization: 'Bearer gotp_live_not-a-real-key' } });
  expect([401, 503]).toContain(bad.status());
});
