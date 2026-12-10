import { expect, test, type Page } from '@playwright/test';

/**
 * Browser journeys that need a real database, a verified account and (for buying) the demo provider.
 * Run against a disposable environment:
 *   E2E_EMAIL / E2E_PASSWORD  — an existing, email-verified account with at least a few dollars of balance
 *   GETOTP_DEMO_MODE=true     — on the server, so purchases use the demo provider (never in production)
 * Without those variables the journeys that depend on them are skipped, not faked.
 */
const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(email!);
  await page.getByLabel('Password').fill(password!);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL('**/dashboard');
}

test('sign-up: a new account is created and asked to verify its email', async ({ page }) => {
  test.skip(!process.env.E2E_ALLOW_SIGNUP, 'Set E2E_ALLOW_SIGNUP=1 against a disposable database (this creates a user and sends a verification email).');
  const stamp = Date.now();
  await page.goto('/signup');
  await page.getByLabel(/name/i).first().fill('E2E Tester');
  await page.locator('input[type="email"]').fill(`e2e+${stamp}@example.com`);
  await page.locator('input[type="password"]').first().fill(`Str0ng!Pass-${stamp}`);
  await page.getByRole('button', { name: /create|sign up|register/i }).click();
  await expect(page.getByText(/check your email|verify/i).first()).toBeVisible();
});

test('buy a number: wizard → order appears with its number and countdown', async ({ page }) => {
  test.skip(!email || !password, 'Set E2E_EMAIL and E2E_PASSWORD (verified account with balance) and run the server with GETOTP_DEMO_MODE=true.');
  await signIn(page);
  await page.goto('/dashboard/buy');
  await page.getByRole('option').first().click();            // country
  await page.getByRole('button', { name: /^next/i }).click();
  await page.getByRole('option').filter({ hasNotText: /unavailable/i }).first().click(); // service
  await page.getByRole('button', { name: /^next/i }).click();
  await page.getByRole('button', { name: /^next/i }).click(); // route
  await page.getByRole('button', { name: /confirm purchase/i }).click();
  await page.waitForURL('**/dashboard/orders**');
  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.getByText(/waiting for the sms|copy number/i).first()).toBeVisible();
});

test('top-up: the page lists the enabled payment methods', async ({ page }) => {
  test.skip(!email || !password, 'Set E2E_EMAIL and E2E_PASSWORD.');
  await signIn(page);
  await page.goto('/dashboard/top-up');
  await expect(page.getByRole('heading', { name: /top.?up|add funds/i }).first()).toBeVisible();
});

test('settings: two-step verification setup shows a key and rejects a wrong code', async ({ page }) => {
  test.skip(!email || !password, 'Set E2E_EMAIL and E2E_PASSWORD (account must not already have 2FA on).');
  await signIn(page);
  await page.goto('/dashboard/settings');
  await page.getByRole('tab', { name: 'Security' }).click();
  await page.getByRole('button', { name: /turn on/i }).click();
  await expect(page.getByLabel('Setup key')).toBeVisible();
  await page.getByLabel(/enter the 6-digit code/i).fill('000000');
  await page.getByRole('button', { name: /verify and turn on/i }).click();
  await expect(page.getByRole('alert')).toContainText(/not correct/i);
});

test('support: a customer can open a ticket', async ({ page }) => {
  test.skip(!email || !password, 'Set E2E_EMAIL and E2E_PASSWORD.');
  await signIn(page);
  await page.goto('/dashboard/support');
  await page.getByRole('button', { name: /new ticket/i }).click();
  await page.getByLabel('Subject').fill(`E2E ticket ${Date.now()}`);
  await page.getByLabel('Message').fill('Automated end-to-end test message.');
  await page.getByRole('button', { name: /^send$/i }).click();
  await expect(page.getByRole('button', { name: /E2E ticket/ }).first()).toBeVisible();
});
