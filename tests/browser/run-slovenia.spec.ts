import { test, expect } from '@playwright/test';

const targets = ['alps-soca', 'coast-karst-vipava', 'city-road'];
for (const width of [320, 390, 1440]) test(`Run Slovenia works at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.route('**/api/site-event', route => route.fulfill({ json: { ok: true } }));
  await page.route('https://script.google.com/**', route => route.abort());
  await page.goto('/');
  await expect(page.locator('.run-guide')).toHaveCount(0);
  await page.goto('/en/');
  const guide = page.locator('.run-guide');
  const groupLinks = await guide.locator('.rg-region').evaluateAll(elements => elements.map(el => el.getAttribute('href')));
  expect(new Set(groupLinks).size).toBe(groupLinks.length);
  await expect(page.getByRole('heading', { name: 'Upcoming races' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  for (const target of targets) {
    const path = `/en/run-slovenia/${target}/`;
    await page.goto(path);
    expect(await page.locator('link[rel=canonical]').getAttribute('href')).toBe(`https://tekaski-koledar.si${path}`);
    await expect(page.locator('main[data-run-slovenia-region] h1')).toBeVisible();
    const races = page.locator('article[data-analytics-event-id]');
    const ids = await races.evaluateAll(elements => elements.map(el => el.getAttribute('data-analytics-event-id')));
    expect(new Set(ids).size).toBe(ids.length);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (ids.length) {
      const firstLink = races.first().getByRole('link').first();
      await expect(firstLink).toHaveAttribute('href', /^\/en\/races\/2027\//);
      await firstLink.click();
      await expect(page.locator('[data-run-slovenia-profile-guide] a')).toHaveAttribute('href', path);
      await expect(page.locator('[data-race-profile]')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});
