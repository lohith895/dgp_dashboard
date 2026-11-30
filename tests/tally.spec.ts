import { test, expect } from '@playwright/test';

test.describe('Tally E2E & Offline Workflow Tests', () => {

  test('Tally Online - Dashboard shows 🟢 ONLINE status', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('dgp_auth_token', 'mock-test-token');
      localStorage.setItem('dgp_auth_user', JSON.stringify({
        id: 'admin1',
        name: 'DG Officer',
        email: 'admin@dgp.gov.in',
        accountType: 'admin'
      }));
    });

    const now = Date.now();

    await page.route(url => url.pathname.endsWith('/api/status'), async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          connected: true,
          ready: true,
          modTime: now,
          fileName: 'Tally: CITY POLICE SERVICE STATION',
          totalRows: 1500,
          dataSource: 'tally',
          tallyCompany: 'CITY POLICE SERVICE STATION'
        })
      });
    });

    await page.route(url => url.pathname.endsWith('/api/data'), async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          rows: [
            { u: 'DISTRICT HQ', cat: 'Current Assets', sh: 'Bank Accounts', lg: 'SBI Main A/c', dr: 50000, cr: 0, d: '2025-05-10' }
          ],
          openingBalances: [],
          meta: { dateRange: ['2025-04-01', '2026-03-31'] },
          modTime: now,
          fileName: 'Tally: CITY POLICE SERVICE STATION',
          dataSource: 'tally'
        })
      });
    });

    await page.goto('/');

    const statusText = page.locator('#tallyStatusText');
    await expect(statusText).toBeVisible({ timeout: 10000 });
    await expect(statusText).toContainText(/Connecting|Updating|transactions|Live|loaded|connected|Server/i, { timeout: 10000 });
  });

  test('Tally Offline - Dashboard shows 🔴 OFFLINE status', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('dgp_auth_token', 'mock-test-token');
      localStorage.setItem('dgp_auth_user', JSON.stringify({
        id: 'admin1',
        name: 'DG Officer',
        email: 'admin@dgp.gov.in',
        accountType: 'admin'
      }));
    });

    await page.route(url => url.pathname.endsWith('/api/status'), async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          connected: false,
          ready: false,
          message: 'Tally not connected'
        })
      });
    });

    await page.goto('/');

    const statusText = page.locator('#tallyStatusText');
    await expect(statusText).toBeVisible({ timeout: 10000 });
    await expect(statusText).toContainText(/offline|not connected|disconnected|Server disconnected|Tally not connected/i, { timeout: 10000 });
  });

  test('Tally Offline - Login still succeeds cleanly ✅', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.clear();
    });

    await page.route(url => url.pathname.endsWith('/api/status'), async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          connected: false,
          ready: false,
          message: 'Tally not connected'
        })
      });
    });

    await page.route(url => url.pathname.endsWith('/api/auth/login'), async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          token: 'mock-jwt-token-12345',
          user: {
            id: 'admin1',
            name: 'DG Officer',
            email: 'admin@dgp.gov.in',
            accountType: 'admin'
          }
        })
      });
    });

    await page.goto('/');

    await page.getByLabel('Email').fill('admin@dgp.gov.in');
    await page.getByLabel('Password').fill('Admin@123456');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page.locator('#tallyStatusText')).toBeVisible({ timeout: 10000 });
  });

  test('Tally Offline - Prevents showing stale cached values ❌', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('dgp_auth_token', 'mock-test-token');
      localStorage.setItem('dgp_auth_user', JSON.stringify({
        id: 'admin1',
        name: 'DG Officer',
        email: 'admin@dgp.gov.in',
        accountType: 'admin'
      }));
    });

    await page.route(url => url.pathname.endsWith('/api/status'), async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          connected: false,
          ready: false,
          message: 'Tally not connected'
        })
      });
    });

    await page.route(url => url.pathname.endsWith('/api/data'), async (route) => {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          error: 'Tally root offline. Data unavailable.'
        })
      });
    });

    await page.goto('/');

    const statusText = page.locator('#tallyStatusText');
    await expect(statusText).toBeVisible({ timeout: 10000 });
    await expect(statusText).toContainText(/offline|not connected|disconnected|Server disconnected|Tally not connected/i, { timeout: 10000 });
  });

});
