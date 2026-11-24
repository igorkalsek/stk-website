import { test, expect } from '@playwright/test';

const slug = 'r000267-velenje-trail-2026';
for (const language of ['sl', 'en']) for (const width of [390, 768, 1440]) {
  test(`DEV-059 hierarchy, deadlines, keyboard and saved state: ${language} ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.clock.setFixedTime(new Date('2026-11-14T12:00:00Z'));
    await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' && route.request().method() === 'GET' ? route.continue() : route.abort());
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${language === 'sl' ? '/tek' : '/en/races'}/2026/${slug}/`);
    const fee = page.locator('.registration-fee-value');
    const deadline = page.locator('[data-deadline-kind="registration"]').locator('..').locator('.registration-deadline-absolute');
    const feeBox = (await fee.boundingBox())!;
    const deadlineBox = (await deadline.boundingBox())!;
    console.log(JSON.stringify({ language, width, feeY: feeBox.y, deadlineY: deadlineBox.y, deadlineBottom: deadlineBox.y + deadlineBox.height }));
    // DEV-061: the approved place image now precedes the registration panel.
    // Keep an explicit bound for the newly chosen photo-first hierarchy instead
    // of retaining the old fee-first viewport thresholds from DEV-059.
    const imageBox = (await page.locator('.event-detail-place-image').boundingBox())!;
    const heroBox = (await page.locator('.event-detail-profile-hero').boundingBox())!;
    expect(imageBox.y).toBeGreaterThanOrEqual(heroBox.y + heroBox.height);
    expect(imageBox.y + imageBox.height).toBeLessThanOrEqual(feeBox.y);
    if (width < 900) {
      const limit = width === 390 ? 1100 : 1250;
      expect(feeBox.y).toBeLessThanOrEqual(limit);
      expect(deadlineBox.y).toBeLessThanOrEqual(limit);
    }
    const registration = page.locator('.event-detail-info-card-grid article').first();
    const save = page.locator('.event-detail-my-race-panel [data-saved-race-button]');
    expect((await registration.boundingBox())!.y + (await registration.boundingBox())!.height).toBeLessThan((await save.boundingBox())!.y);
    expect(await registration.locator('.registration-deadline-detail dt').allTextContents()).toEqual(language === 'sl' ? ['Rok prijave', 'Cenejša prijava'] : ['Registration deadline', 'Cheaper registration']);
    expect(await page.locator('.event-detail-highlight-text strong').allTextContents()).not.toContain(language === 'sl' ? 'Razdalje' : 'Distances');
    await expect(page.locator('.event-detail-info-card-grid')).toContainText(language === 'sl' ? 'Višinski vzpon (razdalja ni navedena)' : 'Elevation gain (distance unspecified)');
    await expect(page.locator('.event-detail-hero-badges')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: language === 'sl' ? 'Družine in otroci' : 'Families and children' })).toBeVisible();
    await expect(page.locator('.event-detail-highlights')).toContainText(language === 'sl' ? 'Brezplačna možnost' : 'Free option');

    // Keyboard order follows the visible photo-first hierarchy: image credits,
    // then fee details, then the saved-race tools.
    const lastOfficial = page.locator('.event-detail-official-actions a:visible').last();
    await lastOfficial.focus();
    for (const imageCredit of await page.locator('.event-detail-place-image a:visible').all()) {
      await page.keyboard.press('Tab');
      await expect(imageCredit).toBeFocused();
    }
    await page.keyboard.press('Tab');
    const summary = page.locator('.registration-fee-details summary');
    await expect(summary).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('.registration-fee-details')).toHaveAttribute('open', '');
    await page.keyboard.press('Space');
    await expect(page.locator('.registration-fee-details')).not.toHaveAttribute('open');
    let reachedSave = false;
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      if (await save.evaluate(el => el === document.activeElement)) { reachedSave = true; break; }
    }
    expect(reachedSave).toBe(true);
    expect(await save.evaluate(el => getComputedStyle(el).outlineStyle)).toBe('solid');
    await page.keyboard.press('Enter');
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Tab');
    const status = page.locator('[data-race-status-control]');
    await expect(status).toBeFocused();
    await page.keyboard.press('p');
    await page.keyboard.press('Enter');
    await expect(status).toHaveValue('planning');
    await page.reload();
    await expect(status).toHaveValue('planning');
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    // A past free option must not leave an empty highlights heading behind.
    await page.clock.setFixedTime(new Date('2026-12-06T12:00:00Z'));
    await page.reload();
    await expect(page.locator('.event-detail-highlights')).toBeHidden();
    await expect(fee).toHaveText('0–60 €');
    await expect(page.locator('.event-detail-official-actions [data-race-archive-only]')).toBeVisible();
    await page.clock.setFixedTime(new Date('2026-11-14T12:00:00Z'));
    await page.reload();
    await page.locator('.event-detail-language-switch a').click();
    await expect(page.locator('html')).toHaveAttribute('lang', language === 'sl' ? 'en' : 'sl');
    await expect(status).toHaveValue('planning');
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.event-detail-breadcrumb a').click();
    await page.locator('[data-year-link="2027"]').click();
    await expect(page).toHaveURL(/year=2027/);
    await page.locator('[data-year-link="2026"]').click();
    await expect(page).toHaveURL(/\/(?:iskalnik-tekov|en\/find-races)\/$/);
    await expect(page.locator('[data-year-link="2026"]')).toHaveAttribute('aria-current', 'page');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(errors).toEqual([]);
  });
}

const pilotStarts = [
  {
    slug: 'r000251-caven-vertikal-trail',
    names: ['Čaven Vrh', 'Čaven Trail', 'Čaven Vertikal'],
    sl: ['23 km · 1.535 m+', '18 km · 1.354 m+', '4,3 km · 1.081 m+'],
    en: ['23 km · 1,535 m+', '18 km · 1,354 m+', '4.3 km · 1,081 m+'],
    times: ['09:00', '09:30', '11:00']
  },
  {
    slug,
    names: ['Mastodont', 'Poskok', 'Družinski trail', 'Pozoj'],
    sl: ['36 km', '18 km · pohod', '10 km', '18 km'],
    en: ['36 km', '18 km · hike', '10 km', '18 km'],
    times: ['07:30', '08:00', '09:00', '09:30']
  }
];

for (const language of ['sl', 'en'] as const) for (const width of [390, 768, 1440]) {
  test(`Pilot start rows: ${language} ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 });
    await page.clock.setFixedTime(new Date('2026-11-24T12:00:00+01:00'));
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' && route.request().method() === 'GET' ? route.continue() : route.abort());
    const heading = language === 'sl' ? 'Štarti po disciplinah' : 'Start times';
    for (const race of pilotStarts) {
      await page.goto(`${language === 'sl' ? '/tek' : '/en/races'}/2026/${race.slug}/`);
      const region = page.getByRole('region', { name: heading, exact: true });
      const list = region.getByRole('list', { name: heading, exact: true });
      const rows = list.getByRole('listitem');
      await expect(region.getByRole('heading', { level: 2 })).toHaveText(heading);
      await expect(rows.locator('strong')).toHaveText(race.names);
      await expect(rows.locator('.start-details')).toHaveText(race[language]);
      await expect(rows.locator('time')).toHaveText(race.times);
      if (language === 'en') await expect(rows.locator('strong[lang="sl"]')).toHaveCount(race.names.length);
      await expect(page.locator('.event-detail-hero-facts dt')).toHaveCount(2);
      const listBox = (await list.boundingBox())!;
      const copyBox = (await page.locator('.event-detail-hero-copy').boundingBox())!;
      if (width === 390) {
        await expect(region).toBeInViewport({ ratio: 1 });
        expect(listBox.width).toBeCloseTo(copyBox.width, 0);
      } else {
        expect(listBox.width).toBeLessThanOrEqual(464);
      }
      for (const [i, row] of (await rows.all()).entries()) {
        const time = row.locator('time');
        await expect(time).toHaveAttribute('datetime', race.times[i]);
        const timeBox = (await time.boundingBox())!;
        const nameBox = (await row.locator('strong').boundingBox())!;
        expect(timeBox.x).toBeGreaterThanOrEqual(nameBox.x + nameBox.width);
        expect(timeBox.x + timeBox.width).toBeCloseTo(listBox.x + listBox.width, 0);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  });
}
