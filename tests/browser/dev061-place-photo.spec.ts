import { test, expect } from '@playwright/test';

const places = [
  { year: '2026', slug: 'r000264-tek-na-kalanov-hrib', asset: 'izlake-aerial.webp', altSl: 'Simbolna upodobitev kraja Izlake, ustvarjena z AI.', altEn: 'AI-generated illustration of Izlake.', responsive: true },
  { year: '2027', slug: 'r000013-tek-stirih-srcnih-moz-2027', asset: 'bohinj-ribcev-laz-aerial.webp', altSl: 'Simbolna upodobitev kraja Bohinj (Ribčev Laz), ustvarjena z AI.', altEn: 'AI-generated illustration of Bohinj (Ribčev Laz).', responsive: true },
  { year: '2026', slug: 'r000266-25-stanjelski-tek', asset: 'stanjel-aerial.webp', altSl: 'AI-upodobitev Štanjela s pogledom iz zraka; ne prikazuje štarta ali trase teka', altEn: 'AI depiction of Štanjel from above; not the race start or route' },
  { year: '2027', slug: 'r000010-8-trail-celje', asset: 'celje-aerial.webp', altSl: 'AI-upodobitev Celja s pogledom iz zraka; ne prikazuje štarta ali trase teka', altEn: 'AI depiction of Celje from above; not the race start or route' },
  { year: '2027', slug: 'r000048-22-tek-in-pohod-po-zagorski-dolini', asset: 'zagorje-ob-savi-aerial.webp', altSl: 'AI-upodobitev Zagorja ob Savi s pogledom iz zraka; ne prikazuje štarta ali trase teka', altEn: 'AI depiction of Zagorje ob Savi from above; not the race start or route' }
];

for (const place of places) for (const lang of ['sl', 'en'] as const) for (const width of [390, 768, 1440]) {
  test(`DEV-061 approved AI card: ${place.asset} ${lang} ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
    await page.route('**/*', route => {
      const req = route.request();
      return new URL(req.url()).hostname === '127.0.0.1' && ['GET', 'HEAD'].includes(req.method())
        ? route.continue() : route.abort();
    });

    await page.goto(`${lang === 'sl' ? '/tek' : '/en/races'}/${place.year}/${place.slug}/`);
    const card = page.locator('[data-stk-place-ai]');
    const img = card.locator('img');
    await expect(card).toHaveCount(1);
    await expect(page.locator('[data-stk-place-photo]')).toHaveCount(0);
    await expect(img).toHaveAttribute('src', `/images/places/ai/${place.asset}`);
    await expect(img).toHaveAttribute('alt', lang === 'sl' ? place.altSl : place.altEn);
    await expect(img).toHaveAttribute('loading', 'lazy');
    if (place.responsive) {
      await expect(img).toHaveAttribute('srcset', `/images/places/ai/${place.asset.replace('.webp', '-thumb.webp')} 320w, /images/places/ai/${place.asset} 960w`);
      await expect(img).toHaveAttribute('height', '540');
    }
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

    const personalTools = await page.locator('.event-detail-my-race-panel').boundingBox();
    const imageBox = await card.boundingBox();
    const frame = await card.locator('.stk-place-ai-frame').boundingBox();
    expect(personalTools && imageBox && frame).toBeTruthy();
    expect(imageBox!.y).toBeGreaterThanOrEqual(personalTools!.y + personalTools!.height);
    expect(frame!.width).toBeLessThanOrEqual(480);
    expect(Math.abs(frame!.width / frame!.height - 16 / 9)).toBeLessThan(0.05);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    await expect(card.locator('figcaption')).toHaveCount(0);
    const notice = page.locator('.event-detail-place-ai-note');
    await expect(notice).toHaveCount(1);
    await expect(notice).toBeVisible();
    await expect(notice).toContainText(lang === 'sl' ? 'Podobe krajev so ustvarjene z AI.' : 'Place images are AI-generated.');
    await expect(notice.getByRole('link')).toHaveAccessibleName(lang === 'sl' ? 'Viri podob' : 'Image credits');
    const noticeBox = await notice.boundingBox();
    expect(noticeBox!.y + noticeBox!.height).toBeLessThanOrEqual(personalTools!.y);
  });
}

test('DEV-061 original Master title allows Kranj despite normalized display punctuation', async ({ page }) => {
  await page.goto('/tek/2026/r000261-kztl-2026-27-sv-jost-nad-kranjem-1-krog/');
  await expect(page.locator('[data-stk-place-photo]')).toHaveCount(0);
  await expect(page.locator('[data-stk-place-ai] img')).toHaveAttribute('src', '/images/places/ai/kranj-aerial.webp');
});

for (const base of ['/tek', '/en/races']) {
  test(`DEV-061 review-only Križe uses the profile fallback on ${base}`, async ({ page }) => {
    await page.goto(`${base}/2027/r000035-kriska-gora-trail-2027/`);
    await expect(page.locator('h1')).toContainText('Kriška gora Trail');
    await expect(page.locator('[data-stk-place-ai]')).toHaveCount(0);
    await expect(page.locator('.event-detail-place-ai-note')).toHaveCount(0);
  });
}

for (const lang of ['sl', 'en'] as const) {
  test(`DEV-061 ${lang} image credits open by keyboard on the existing page`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    const base = lang === 'sl' ? '/tek' : '/en/races';
    await page.goto(`${base}/2026/r000264-tek-na-kalanov-hrib/`);
    const creditLink = page.locator('.event-detail-place-ai-note').getByRole('link');
    await creditLink.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/o-projektu-in-zasebnost\/#viri-in-nastanek-podob$/);

    const credits = page.locator('details.image-credits');
    const summary = credits.locator('summary');
    await expect(summary).toBeInViewport();
    await expect(credits.locator('ul')).toBeHidden();
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(credits.getByRole('listitem')).toHaveCount(23);
    const izlake = credits.getByRole('listitem').filter({ hasText: 'Izlake' });
    await expect(izlake).toContainText('Z.K.');
    await expect(izlake.getByRole('link', { name: 'Izlake' })).toHaveAttribute('href', 'https://commons.wikimedia.org/wiki/File:Izlake_panorama.jpg');
    await expect(izlake.getByRole('link', { name: 'CC BY 3.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/3.0/');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.keyboard.press('Tab');
    await expect(credits.getByRole('link').first()).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(summary).toBeFocused();
    await page.keyboard.press('Space');
    await expect(credits.locator('ul')).toBeHidden();
  });
}
