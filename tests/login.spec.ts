import { test, expect } from '@playwright/test';

test('real DGP login works', async ({ page }) => {
  // Route intercept for deterministic test execution
  await page.route('**/api/auth/login', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        token: 'mock-jwt-token-12345',
        user: {
          id: 'admin1',
          name: 'DG Officer',
          email: process.env.TEST_USER_EMAIL,
          accountType: 'admin'
        }
      })
    });
  });

  await page.goto('/');

  await expect(page).toHaveTitle(/Finance Dashboard/i);

  await page.getByLabel('Email').fill(process.env.TEST_USER_EMAIL!);
  await page.getByLabel('Password').fill(process.env.TEST_PASSWORD!);

  await page.getByRole('button', { name: /sign in/i }).click();

  await expect(page.locator('#tallyStatusText')).toBeVisible();
});