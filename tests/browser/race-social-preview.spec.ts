import { expect, test } from '@playwright/test';

const pilots = [
  {
    year: '2026', slug: 'r000263-zimski-jamatlon', image: '2026-r000263-v1.jpg',
    title: 'Zimski jamatlon', place: 'Trbovlje'
  },
  {
    year: '2026', slug: 'r000266-25-stanjelski-tek', image: '2026-r000266-v1.jpg',
    title: '25. Štanjelski tek', place: 'Štanjel'
  },
  {
    year: '2027', slug: 'r000017-kocevsko-outdoor-festival-2027', image: '2027-r000017-v1.jpg',
    title: 'Kočevsko Outdoor Festival 2027', place: 'Kočevje'
  },
  {
    year: '2027', slug: 'r000022-mali-kraski-maraton-2027', image: '2027-r000022-v1.jpg',
    title: 'Mali kraški maraton 2027', place: 'Sežana'
  }
];

for (const language of ['sl', 'en']) {
  const prefix = language === 'sl' ? '/tek' : '/en/races';

  for (const pilot of pilots) {
    test(`${language}: ${pilot.title} has its verified edition preview`, async ({ page }) => {
      const path = `${prefix}/${pilot.year}/${pilot.slug}/`;
      const image = `/images/social-previews/${pilot.image}`;
      await page.goto(path);

      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://tekaski-koledar.si${path}`);
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', `https://tekaski-koledar.si${image}`);
      await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200');
      await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute('content', '630');
      await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
      await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', `https://tekaski-koledar.si${image}`);
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', new RegExp(pilot.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute('content', new RegExp(pilot.place));

      const asset = await page.request.get(image);
      expect(asset.status()).toBe(200);
      expect(asset.headers()['content-type']).toContain('image/jpeg');
      expect((await asset.body()).byteLength).toBeGreaterThan(20_000);
    });
  }

  test(`${language}: unrelated profile keeps original compact metadata`, async ({ page }) => {
    await page.goto(`${prefix}/2026/r000256-go4trail/`);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', 'https://tekaski-koledar.si/stk-logo.jpeg');
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary');
    await expect(page.locator('meta[name="twitter:image"]')).toHaveCount(0);
    await expect(page.locator('meta[property="og:image:width"]')).toHaveCount(0);
  });
}
