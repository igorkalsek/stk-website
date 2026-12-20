import { expect, test, type Page } from '@playwright/test';

const api = 'https://stk-master-api.igor-kalsek.workers.dev';
const languages = [
  { lang: 'sl', home: '/', finder: '/iskalnik-tekov/', myRaces: '/moji-teki/', save: 'Shrani tek', notice: 'Shranjeno v tem brskalniku. Shranjen tek ni prijava.' },
  { lang: 'en', home: '/en/', finder: '/en/find-races/', myRaces: '/en/my-races/', save: 'Save race', notice: 'Saved in this browser. Saving is not registration.' }
] as const;

const events = [
  { row: '101', datum: '2027-04-10', naziv_prireditve: 'First 2027 race', kraj: 'Kranj', regija: 'Gorenjska', status_dogodka: 'potrjeno', vidno_v_javnem_koledarju: 'DA', povezava_prijava: 'https://example.com/registration' },
  { row: '102', datum: '2027-05-10', naziv_prireditve: 'Second 2027 race', kraj: 'Celje', regija: 'Savinjska', status_dogodka: 'potrjeno', vidno_v_javnem_koledarju: 'DA', povezava_prijava: 'https://example.com/registration' },
  { row: '103', datum: '2027-06-10', naziv_prireditve: 'No known deadline', kraj: 'Bled', regija: 'Gorenjska', status_dogodka: 'potrjeno', vidno_v_javnem_koledarju: 'DA' }
];
const additional = [
  { leto: '2027', master_sheet: '2027', master_row: '101', datum: '2027-04-10', naziv_prireditve: 'First 2027 race', zanesljivost: 'visoka', rok_cenejse_prijave: '2026-12-03', rok_prijave: '2027-04-01' },
  { leto: '2027', master_sheet: '2027', master_row: '102', datum: '2027-05-10', naziv_prireditve: 'Second 2027 race', zanesljivost: 'visoka', rok_prijave: '2026-12-04' }
];

async function mockApi(page: Page, release2027?: Promise<void>) {
  await page.clock.setFixedTime(new Date('2026-11-30T12:00:00Z'));
  await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
  await page.route(`${api}/**`, async route => {
    const url = new URL(route.request().url());
    const year = url.searchParams.get('year');
    if (url.pathname === '/' && year === '2027' && release2027) await release2027;
    if (url.pathname === '/') return route.fulfill({ json: { data: year === '2027' ? events : [] } });
    if (url.pathname === '/additional') return route.fulfill({ json: { data: year === '2027' ? additional : [] } });
    if (url.pathname === '/stats') return route.fulfill({ json: { confirmed_public_events_total: 303, family_friendly_total: 144 } });
    if (url.pathname === '/group-runs') return route.fulfill({ json: { row_count: 24 } });
    return route.fulfill({ json: { data: [] } });
  });
  await page.route('**/api/interest-preview*', route => route.fulfill({ json: { ok: true, type: 'interest_preview', items: [] } }));
}

for (const language of languages) for (const width of [320, 390, 768, 1440]) {
  test(`${language.lang} home actions and deadline jump at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page);
    await page.goto(language.home);
    const card = page.locator('[data-nearest-events] .event-card[data-analytics-event-year="2027"]').first();
    await expect(card).toBeVisible();
    const details = card.locator('.event-actions > a').first();
    const register = card.locator('.event-actions > a').nth(1);
    const save = card.locator('.race-card-title-row > [data-saved-race-button]');
    for (const element of [details, register, save]) {
      const rect = (await element.boundingBox())!;
      expect(rect.width).toBeGreaterThanOrEqual(43.999);
      expect(rect.height).toBeGreaterThanOrEqual(43.999);
    }
    await expect(details).toHaveClass(/race-card-details/);
    await expect(register).toHaveAttribute('data-analytics-link-type', 'prijava');
    await expect(card.locator('.calendar-menu, [data-analytics-link-type="razpis"]')).toHaveCount(0);
    await expect(save).toHaveAccessibleName(language.save);
    await expect(save.locator('svg')).toHaveCount(1);
    const labelContrast = await save.evaluate(element => {
      const match = getComputedStyle(element).color.match(/[\d.]+/g);
      if (!match) return 0;
      const channels = match.slice(0, 3).map(Number).map(value => {
        const linear = value / 255;
        return linear <= 0.04045 ? linear / 12.92 : ((linear + 0.055) / 1.055) ** 2.4;
      });
      const luminance = channels.reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
      return 1.05 / (luminance + 0.05);
    });
    expect(labelContrast).toBeGreaterThanOrEqual(4.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await save.click();
    await expect(save).toHaveAttribute('aria-pressed', 'true');

    const cta = page.locator('[data-registration-deadlines-section] .registration-deadlines-cta');
    await expect(cta).toBeVisible();
    await expect(cta).toHaveAttribute('href', `${language.finder}?year=2027&deadline=upcoming&sort=registration-deadline`);
    await cta.click();
    await expect(page).toHaveURL(new RegExp(`${language.finder.replaceAll('/', '\\/')}\\?year=2027&deadline=upcoming&sort=registration-deadline`));
    await expect(page.locator('[data-filter="deadline"]')).toHaveValue('upcoming');
    await expect(page.locator('[data-filter="sort"]')).toHaveValue('registration-deadline');
    const results = page.locator('[data-search-results]');
    await expect(results).toContainText('First 2027 race');
    await expect(results).toContainText('Second 2027 race');
    await expect(results).not.toContainText('No known deadline');
    const savedResult = results.locator('.search-event-card').filter({ hasText: 'First 2027 race' });
    await expect(savedResult.locator('.race-card-bookmark')).toHaveAttribute('aria-pressed', 'true');
    await savedResult.locator('.search-event-more-menu summary').click();
    await expect(savedResult.locator('[data-analytics-calendar-type="google"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });

  test(`${language.lang} My races keeps one concise safety notice at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page);
    await page.goto(language.myRaces);
    const notices = page.locator('[data-my-races-panel="plan"] .my-races-local-note');
    await expect(notices).toHaveCount(1);
    await expect(notices.first()).toHaveText(language.notice);
    await expect(page.locator('[data-my-races-backup] details')).not.toHaveAttribute('open', '');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const language of languages) {
  test(`${language.lang} pending 2027 stats do not display unavailable data`, async ({ page }) => {
    let release!: () => void;
    const hold = new Promise<void>(resolve => { release = resolve; });
    await mockApi(page, hold);
    try {
      await page.goto(language.home);
      const stats = page.locator('[data-home-year-stats="2027"] [data-year-stat]');
      await expect(stats).toHaveCount(2);
      await expect(stats).toHaveText(['', '']);
      await expect(stats.first()).toHaveClass(/stat-loading/);
      release();
      await expect(stats).toHaveText(['3', '0']);
      await expect(stats.first()).not.toHaveClass(/stat-loading/);
    } finally { release(); }
  });
}

for (const language of languages) for (const width of [320, 390, 919, 920, 960, 1440]) {
  test(`${language.lang} navigation keeps its links, focus and active state at ${width}px`, async ({ page }) => {
    const sl = language.lang === 'sl';
    const family = sl ? '/druzinam-prijazni-teki/' : '/en/family-friendly-races/';
    const otherFamily = sl ? '/en/family-friendly-races/' : '/druzinam-prijazni-teki/';
    const organizer = sl ? '/za-organizatorje/' : '/en/for-organizers/';
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page);
    await page.goto(family + '?year=2027');
    const header = page.locator('.site-header');
    const menu = header.locator('.nav-toggle');
    const nav = header.getByRole('navigation');
    const mobile = width < 920;

    if (mobile) {
      await expect(menu).toHaveAttribute('aria-expanded', 'false');
      await expect(nav).toBeHidden();
      await menu.press('Enter');
      await expect(menu).toHaveAttribute('aria-expanded', 'true');
      await expect(menu).toBeFocused();
    } else {
      await expect(menu).toBeHidden();
    }
    await expect(nav).toBeVisible();
    const finder = nav.locator(':scope > a').first();
    const details = nav.locator('.nav-more');
    const more = details.getByRole('button').or(details.locator('summary')).first();
    const languageLink = nav.locator('[data-language-switch]');
    expect(await nav.locator(':scope > a').evaluateAll(nodes => nodes.map(a => a.getAttribute('href'))))
      .toEqual([language.finder, language.myRaces, organizer]);
    if (mobile) {
      await menu.focus();
      await page.keyboard.press('Tab');
      await expect(finder).toBeFocused();
      await expect(finder).toHaveCSS('outline-style', 'solid');
      for (const control of [menu, finder, more, languageLink]) {
        const rect = (await control.boundingBox())!;
        expect(rect.height).toBeGreaterThanOrEqual(44);
        expect(rect.width).toBeGreaterThanOrEqual(44);
      }
    }
    await expect(more).toHaveCSS('background-color', 'rgb(9, 47, 56)');
    await more.press('Enter');
    await expect(details).toHaveAttribute('open', '');
    await expect(details.locator('a[aria-current="page"]')).toHaveAttribute('href', family);
    await page.keyboard.press('Tab');
    await expect(details.locator('a').first()).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(more).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(details).not.toHaveAttribute('open', '');
    await expect(more).toBeFocused();
    await expect(languageLink).toHaveAttribute('href', otherFamily + '?year=2027');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (mobile) {
      await menu.press('Space');
      await expect(menu).toHaveAttribute('aria-expanded', 'false');
      await expect(nav).toBeHidden();
    }
  });
}
