import { test, expect } from '@playwright/test';

test.describe('Fuel Stations Navigation & Edit Details Tests', () => {

  test('Fuel Stations - View details, edit address/details, and navigate back using Backspace key', async ({ page }) => {
    // 1. Intercept network endpoints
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
            { u: 'NTR Dist', cat: 'Current Assets', sh: 'Bank Accounts', lg: 'HPCL Service Station Vijayawada', as: 'HPCL Petrol Pump', l: 'MG Road Vijayawada', dr: 50000, cr: 0, d: '2025-05-10' },
            { u: 'Guntur Dist', cat: 'Current Assets', sh: 'Bank Accounts', lg: 'IOCL Fuel Depot', as: 'IOCL Outlet', l: 'GT Road Guntur', dr: 40000, cr: 0, d: '2025-05-10' }
          ],
          openingBalances: [],
          meta: { units: ['NTR Dist', 'Guntur Dist'] },
          modTime: 99999,
          fileName: 'Tally: CITY POLICE SERVICE STATION',
          dataSource: 'tally'
        })
      });
    });

    let mockStations = [
      {
        _id: '65f1234567890abcdef12345',
        brandName: 'HPCL',
        unitName: 'NTR Dist',
        stationName: 'HPCL Prime Station MG Road',
        stationCode: 'FS-HPCL-NTR-01',
        stationType: 'Retail Outlet (RO)',
        fuelTypes: ['Petrol (MS)', 'Diesel (HSD)'],
        nozzlesCount: 6,
        capacityLiters: 30000,
        dealerName: 'HPCL Direct Operations',
        licenseNumber: 'LIC-NTR-001',
        status: 'Active',
        latitude: '16.5062',
        longitude: '80.6480',
        address: 'MG Road, Vijayawada, NTR Dist, Andhra Pradesh',
        notes: 'Main District Station'
      }
    ];

    await page.route('**/api/fuel-stations', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            stations: mockStations
          })
        });
      } else if (route.request().method() === 'POST') {
        const payload = JSON.parse(route.request().postData() || '{}');
        const updated = {
          _id: payload.id || '65f1234567890abcdef12345',
          ...payload
        };
        mockStations = [updated];
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            message: 'Fuel station details saved successfully.',
            station: updated
          })
        });
      }
    });

    // 2. Auth setup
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

    // 3. Open App
    await page.goto('/');

    const statusText = page.locator('#tallyStatusText');
    await expect(statusText).toBeVisible({ timeout: 10000 });

    // 4. Open Fuel Stations modal
    const fuelStationsBtn = page.locator('#fuelStationsBtn');
    await expect(fuelStationsBtn).toBeVisible({ timeout: 10000 });
    await fuelStationsBtn.click();

    // 5. Level 1: Verify Brands are displayed
    await expect(page.getByText(/Select Fuel Station Company/i)).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('HPCL NETWORK')).toBeVisible();

    // 6. Click HPCL -> Level 2: Units for HPCL
    await page.getByText('HPCL NETWORK').first().click();
    await expect(page.getByText(/Units related to HPCL/i)).toBeVisible();
    await expect(page.getByText('NTR Dist').first()).toBeVisible();

    // 7. Click NTR Dist -> Level 3: Stations list
    await page.getByText('NTR Dist').first().click();
    await expect(page.getByText(/HPCL Stations & Outlets in NTR Dist/i)).toBeVisible();
    await expect(page.getByText('HPCL Prime Station MG Road')).toBeVisible();
    await expect(page.getByText(/MG Road, Vijayawada/i)).toBeVisible();

    // 8. Click Edit on the station to update details & address
    const editBtn = page.getByRole('button', { name: /Edit/i }).first();
    await expect(editBtn).toBeVisible();
    await editBtn.click();

    // Verify Edit form is open
    await expect(page.getByText(/Edit Fuel Station Details/i)).toBeVisible();

    // Update Address and Station Name
    const addressInput = page.locator('textarea').first();
    await addressInput.fill('Updated Highway Junction Plaza, NTR Dist, Andhra Pradesh 520002');

    const saveBtn = page.getByRole('button', { name: /Save Station Details/i });
    await saveBtn.click();

    // Verify success toast & updated address on station card
    await expect(page.getByText(/Fuel station details updated successfully/i)).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/Updated Highway Junction Plaza/i)).toBeVisible();

    // 9. Test Backspace navigation:
    // When in Level 3 (stations), pressing Backspace goes back to Level 2 (Units)
    await page.keyboard.press('Backspace');
    await expect(page.getByText(/Units related to HPCL/i)).toBeVisible();

    // When in Level 2 (units), pressing Backspace goes back to Level 1 (Brands)
    await page.keyboard.press('Backspace');
    await expect(page.getByText(/Select Fuel Station Company/i)).toBeVisible();

    // When in Level 1 (brands), pressing Backspace closes the modal
    await page.keyboard.press('Backspace');
    await expect(page.getByText(/Select Fuel Station Company/i)).not.toBeVisible();
  });

});
