import { expect, test } from '@playwright/test';

const recoveryLinks = [
  { name: 'Domov', path: '/' },
  { name: 'Iskalnik tekov', path: '/iskalnik-tekov/' },
  { name: 'English home', path: '/en/' },
  { name: 'Find races', path: '/en/find-races/' }
];

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`missing routes show the bilingual 404 page at ${viewport.width} px`, async ({ page }) => {
    await page.setViewportSize(viewport);

    for (const path of ['/stk-dev-005-missing-page/', '/en/about/']) {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);

      const main = page.getByRole('main');
      await expect(main.getByRole('heading', { level: 1, name: 'Strani ni mogoče najti.' })).toBeVisible();
      const english = main.getByRole('region', { name: 'Page not found.' });
      await expect(english).toHaveAttribute('lang', 'en');
      await expect(english.getByRole('heading', { name: 'Page not found.' })).toBeVisible();

      for (const { name, path: href } of recoveryLinks) {
        const link = main.getByRole('link', { name, exact: true });
        await expect(link).toHaveAttribute('href', href);
        await expect(link).toBeInViewport();
      }

      const documentWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(documentWidth).toBeLessThanOrEqual(viewport.width);
    }
  });
}
