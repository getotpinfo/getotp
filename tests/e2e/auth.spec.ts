import { expect, test } from '@playwright/test';

test('login page renders the authentication form', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: /sign in|welcome back|log in/i })).toBeVisible();
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await expect(page.locator('input[type="password"]')).toBeVisible();
});

test('signup page renders registration fields', async ({ page }) => {
  await page.goto('/signup');
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await expect(page.locator('input[type="password"]')).toBeVisible();
});

test('password recovery pages render', async ({ page }) => {
  await page.goto('/forgot-password');
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await page.goto('/reset-password');
  await expect(page.locator('input[type="password"]').first()).toBeVisible();
});

test('unauthenticated customer cannot access protected deposit data', async ({ request }) => {
  const response = await request.get('/api/deposits');
  expect(response.status()).toBe(401);
});

test('unauthenticated user cannot access administrator deposit queue', async ({ request }) => {
  const response = await request.get('/api/admin/deposits');
  expect(response.status()).toBe(401);
});
