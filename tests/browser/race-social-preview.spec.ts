import { test, expect } from '@playwright/test';
import sharp from 'sharp';
import { getTodayIsoInLjubljana } from '../../src/utils-date';

const pilot = [
  ['r000002-knap-trail-2027-slovenski-zimski-trail', 'trbovlje-aerial.webp'],
  ['r000007-luka-koper-13-istrski-maraton', 'izola-aerial.webp'],
  ['r000008-utvv-i-feel-slovenia-2027', 'vipavska-dolina-gradiska-tura.webp'],
  ['r000011-45-maraton-treh-src', 'radenci-aerial.webp'],
  ['r000013-tek-stirih-srcnih-moz-2027', 'bohinj-ribcev-laz-aerial.webp'],
  ['r000017-kocevsko-outdoor-festival-2027', 'kocevje-aerial.webp'],
  ['r000018-hrastnik-trail-2027', 'hrastnik-aerial.webp'],
  ['r000020-k24-ultra-trail', 'crna-na-koroskem-aerial.webp'],
  ['r000021-podbrdo-trail-running-festival-2027', 'podbrdo-aerial.webp'],
  ['r000022-mali-kraski-maraton-2027', 'sezana-aerial.webp']
];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
  await page.route('https://**/*', (route) => route.abort());
});

for (const [slug, photo] of pilot) {
  test(`DEV-073 static OG and Twitter image in both locales for ${slug}`, async ({ page, request }) => {
    const images = [];
    for (const [base, lang, locale] of [['/tek', 'sl', 'sl_SI'], ['/en/races', 'en', 'en_US']]) {
      const path = `${base}/2027/${slug}/`;
      const response = await page.goto(path);
      expect(response?.ok()).toBe(true);
      await expect(page.locator('[data-stk-place-ai] img')).toHaveAttribute('src', `/images/places/ai/${photo}`);
      const html = await response!.text();
      expect(html).toContain('property="og:image"');
      const og = (property: string) => page.locator(`meta[property="og:${property}"]`);
      const twitter = (name: string) => page.locator(`meta[name="twitter:${name}"]`);
      const eventDate = await page.locator('.event-detail-profile-hero time').getAttribute('datetime');
      expect(eventDate).toMatch(/^2027-\d{2}-\d{2}$/);
      if (eventDate! < getTodayIsoInLjubljana()) {
        await expect(og('image')).toHaveAttribute('content', 'https://tekaski-koledar.si/stk-logo.jpeg');
        await expect(twitter('card')).toHaveAttribute('content', 'summary');
        continue;
      }

      const image = await og('image').getAttribute('content');
      expect(image).toMatch(/^https:\/\/tekaski-koledar\.si\/images\/social-previews\/[a-f0-9]{24}\.jpg$/);
      images.push(image);
      await expect(og('url')).toHaveAttribute('content', `https://tekaski-koledar.si${path}`);
      await expect(og('locale')).toHaveAttribute('content', locale);
      await expect(og('image:type')).toHaveAttribute('content', 'image/jpeg');
      await expect(og('image:width')).toHaveAttribute('content', '1200');
      await expect(og('image:height')).toHaveAttribute('content', '630');
      const alt = await og('image:alt').getAttribute('content');
      expect(alt).toContain(await page.locator('h1').innerText());
      expect(alt).toMatch(lang === 'sl' ? /^Predogled teka:/ : /^Race preview:/);
      await expect(twitter('image')).toHaveAttribute('content', image!);
      await expect(twitter('image:alt')).toHaveAttribute('content', alt!);
      await expect(twitter('card')).toHaveAttribute('content', 'summary_large_image');
    }

    if (!images.length) return;
    expect(images).toHaveLength(2);
    expect(images[0]).toBe(images[1]);
    const file = await request.get(new URL(images[0]!).pathname);
    expect(file.ok()).toBe(true);
    expect(file.headers()['content-type']).toContain('image/jpeg');
    expect(await sharp(await file.body()).metadata()).toMatchObject({ format: 'jpeg', width: 1200, height: 630 });
  });
}

test('DEV-073 keeps the default logo on the homepages and on an unapproved place in SL and EN', async ({ page }) => {
  for (const path of ['/', '/en/', '/tek/2027/r000035-kriska-gora-trail-2027/', '/en/races/2027/r000035-kriska-gora-trail-2027/']) {
    expect((await page.goto(path))?.ok()).toBe(true);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', 'https://tekaski-koledar.si/stk-logo.jpeg');
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary');
    await expect(page.locator('meta[property="og:image:width"]')).toHaveCount(0);
  }
});
