import { test, expect } from '@playwright/test';

// DEV-024: the standalone public verified-race list was retired. The organiser
// confirmation workflow and the badge on individual race profiles remain live.
for (const en of [false, true]) for (const width of [390, 1440]) {
  const path = en ? '/en/for-organizers/' : '/za-organizatorje/';
  test(`${path} keeps confirmation CTA without public race list at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 950 });
    const errors: string[] = [];
    const confirmationRequests: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      if (request.url().includes('/organizer-confirmations?')) confirmationRequests.push(request.url());
    });

    await page.goto(path);
    await page.waitForLoadState('networkidle');

    await expect(page.locator('[data-confirmed-races]')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: en ? 'Races with organiser-verified information' : 'Teki z organizatorsko verifikacijo podatkov' })).toHaveCount(0);
    await expect(page.locator('#organizer-confirmation-title')).toHaveText(en ? 'Keep your race information useful' : 'Naj bodo podatki o teku uporabni');
    await expect(page.locator('.organizer-confirmation-card')).toContainText(en ? 'The confirmation badge appears after STK verifies that edition' : 'Značka potrditve se prikaže, ko STK preveri to izvedbo');
    await expect(page.locator('[data-organizer-action="check_2027_dates"]')).toHaveCount(1);
    await expect(page.locator('[data-organizer-action="check_2027_dates"]')).toHaveAttribute('data-organizer-placement', 'workflow');
    await expect(page.locator('[data-organizer-placement="confirmation"]')).toHaveAttribute('href', en ? '/en/find-races/' : '/iskalnik-tekov/');
    await expect(page.locator('#promotion-title')).toBeVisible();
    expect(confirmationRequests).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(errors).toEqual([]);
  });
}
