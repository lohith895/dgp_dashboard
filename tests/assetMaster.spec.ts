import { test, expect } from '@playwright/test';

test.describe('Asset Level Master Information Tests', () => {

  test('User can view and save Asset Level Master Information', async ({ page }) => {
    // 1. Intercept network endpoints BEFORE navigating
    await page.route('**/api/status', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          connected: true,
          ready: true,
          modTime: 99999,
          fileName: 'Tally: CITY POLICE SERVICE STATION',
          totalRows: 120,
          dataSource: 'tally',
          tallyCompany: 'CITY POLICE SERVICE STATION'
        })
      });
    });

    await page.route('**/api/data', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          rows: [
            { u: 'CITY POLICE SERVICE STATION', cat: 'Current Assets', sh: 'Bank Accounts', lg: 'SBI Main A/c', dr: 50000, cr: 0, d: '2025-05-10' }
          ],
          openingBalances: [],
          meta: { units: ['CITY POLICE SERVICE STATION', 'DISTRICT HQ'] },
          modTime: 99999,
          fileName: 'Tally: CITY POLICE SERVICE STATION',
          dataSource: 'tally'
        })
      });
    });

    await page.route('**/api/assets/**', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            asset: {
              unitName: 'CITY POLICE SERVICE STATION',
              pan: 'ABCDE1234F',
              gstin: '37ABCDE1234F1Z5',
              tan: 'HYDD12345E',
              regNo: 'REG/2025/998',
              landDetails: {
                surveyNo: 'Sy. No. 142/A',
                measure: '2.5 Acres',
                heldBy: 'Police Dept',
                borders: { north: 'Main Road', south: 'Govt Land', east: 'Compound Wall', west: 'Station Bldg' }
              }
            }
          })
        });
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            message: 'Asset Level Master Information saved successfully'
          })
        });
      }
    });

    // 2. Set auth credentials in localStorage
    await page.addInitScript(() => {
      localStorage.setItem('dgp_auth_token', 'mock-test-token');
      localStorage.setItem('dgp_auth_user', JSON.stringify({
        id: 'admin1',
        name: 'DG Officer',
        email: 'admin@dgp.gov.in',
        role: 'admin',
        accountType: 'admin'
      }));
    });

    // 3. Navigate to app
    await page.goto('/');

    // 4. Click Asset Level Master button in header
    const masterBtn = page.locator('#assetMasterBtn');
    await expect(masterBtn).toBeVisible({ timeout: 10000 });
    await masterBtn.click();

    // 5. Verify modal header is visible
    await expect(page.getByText('Asset Level Master Information')).toBeVisible();

    // 6. Verify prefilled PAN value
    const panInput = page.getByPlaceholder('e.g. ABCDE1234F');
    await expect(panInput).toHaveValue('ABCDE1234F');

    // 7. Click Land Details & Borders tab
    await page.getByRole('button', { name: /Land Details & Borders/i }).click();

    // 8. Verify Survey No prefilled
    const surveyInput = page.getByPlaceholder('e.g. Sy. No. 142/A');
    await expect(surveyInput).toHaveValue('Sy. No. 142/A');

    // 9. Click Save Master Details
    const saveBtn = page.getByRole('button', { name: /Save Master Details/i });
    await saveBtn.click();

    // 10. Confirm success message
    await expect(page.getByText(/saved successfully/i)).toBeVisible();
  });

});
