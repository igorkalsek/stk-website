import { expect, test, type Page } from '@playwright/test';

const API_HOST = 'https://stk-master-api.igor-kalsek.workers.dev';

const versions = [
  { lang: 'sl', home: '/', finder: '/iskalnik-tekov/', preferences: 'Moje tekaške želje', news: 'Novosti STK', latest: 'Izvoz in obnova Mojih tekov', myRaces: '/moji-teki/', backupLink: 'Odpri Moje teke' },
  { lang: 'en', home: '/en/', finder: '/en/find-races/', preferences: 'Your race preferences', news: 'What’s new in STK', latest: 'Export and restore your saved races', myRaces: '/en/my-races/', backupLink: 'Open My races' }
];

const mockApi = async (page: Page, deferMain?: Promise<void>) => {
  await page.route(`${API_HOST}/**`, async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/stats') return route.fulfill({ json: { confirmed_public_events_total: 1 } });
    if (url.pathname === '/') {
      if (deferMain) await deferMain;
      return route.fulfill({ json: { data: [{
        row: '77', datum: '2026-12-12', naziv_prireditve: 'Discovery Pilot Run', kraj: 'Kranj', regija: 'Gorenjska',
        tip_podlage: 'cesta', razdalje_km: '10', cas_zacetka: '10:00', status_dogodka: 'potrjeno', vidno_v_javnem_koledarju: 'DA'
      }] } });
    }
    return route.fulfill({ json: { data: [] } });
  });
};

for (const version of versions) for (const width of [390, 1440]) {
  test(`${version.lang} discovery link opens preferences at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page);
    await page.goto(version.home);
    const discovery = page.locator('.feature-discovery');
    // Discovery must not push the primary upcoming-race section further down the page.
    expect(await discovery.evaluate((element) => {
      const upcoming = document.querySelector('.home-current-sections');
      return Boolean(upcoming && (upcoming.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING));
    })).toBe(true);
    await expect(discovery.locator('.feature-discovery-link')).toHaveCount(3);
    await expect(discovery.locator('.feature-discovery-news summary')).toContainText(version.latest);
    await discovery.getByText(version.news).click();
    await expect(discovery.locator('.feature-discovery-news')).toHaveAttribute('open', '');
    await discovery.getByText(version.preferences, { exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${version.finder}#finder-preferences$`));
    await expect(page.locator('#finder-preferences')).toBeVisible();
    await expect(page.locator('[data-mobile-filter-panel]')).toHaveAttribute('open', '');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const version of versions) for (const width of [390, 1440]) {
  test(`${version.lang} latest news opens backup controls at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page);
    await page.goto(version.home);
    const news = page.locator('.feature-discovery-news');
    await expect(news).not.toHaveAttribute('open', '');
    await news.locator('summary').click();
    const link = news.getByRole('link', { name: version.backupLink });
    await expect(link).toHaveAttribute('href', `${version.myRaces}#my-races-backup`);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${version.myRaces}#my-races-backup$`));
    await expect(page.locator('#my-races-backup details')).toHaveAttribute('open', '');
    await expect(page.locator('[data-backup-export]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const version of versions) for (const width of [320, 390, 768, 1440]) {
  test(`${version.lang} delayed API focuses deep-linked preferences at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let releaseMain!: () => void;
    const deferredMain = new Promise<void>((resolve) => { releaseMain = resolve; });
    await mockApi(page, deferredMain);
    try {
      await page.goto(`${version.finder}#finder-preferences`);
      const target = page.locator('#finder-preferences');
      await expect(target).toBeVisible();
      await expect(page.locator('[data-finder-controls]')).toHaveAttribute('inert', '');
      await expect(target).not.toBeFocused();
      releaseMain();
      await expect(page.locator('[data-finder-controls]')).not.toHaveAttribute('inert', '');
      await expect(target).toBeFocused();
      await expect(page.locator('[data-mobile-filter-panel]')).toHaveAttribute('open', '');
      const geometry = await target.evaluate((element) => ({
        top: element.getBoundingClientRect().top,
        headerBottom: document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 68,
        nearbyMargin: Number.parseFloat(getComputedStyle(document.querySelector('#finder-nearby')!).scrollMarginTop)
      }));
      expect(geometry.top).toBeGreaterThanOrEqual(geometry.headerBottom + 8);
      expect(geometry.nearbyMargin).toBeGreaterThanOrEqual(100);
    } finally {
      releaseMain();
    }
  });
}

test('a saved race shows one dismissible contextual hint, without exposing race data', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await mockApi(page);
  await page.goto('/iskalnik-tekov/');
  const hint = page.locator('[data-feature-action-hint]');
  await expect(hint).toBeHidden();
  const save = page.locator('[data-saved-race-button]').first();
  await expect(save).toBeVisible();
  await save.click();
  await expect(hint).toBeVisible();
  await expect(hint).not.toContainText('Discovery Pilot Run');
  await hint.locator('[data-feature-hint-dismiss]').click();
  await expect(hint).toBeHidden();
  await save.click(); // unsave never shows a tip
  await save.click(); // a second save in the session never repeats it
  await expect(hint).toBeHidden();
});


for (const version of versions) for (const width of [390, 1440]) {
  test(`${version.lang} contextual priority and persistence at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page);
    await page.goto(version.home);
    const hint = page.locator('[data-feature-action-hint]');
    await expect(hint).toHaveAttribute('data-feature-hint-ready', 'true');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('stk:feature-discovery-hint', { detail: ['backup', 'season', 'registered'] })));
    await expect(hint).toBeVisible();
    await expect(hint.locator('[data-feature-hint-title]')).toHaveText(version.lang === 'sl' ? 'Osebni koledar' : 'Your race calendar');
    await hint.locator('[data-feature-hint-dismiss]').click();
    await expect(hint).toBeHidden();
    await page.reload();
    await expect(hint).toHaveAttribute('data-feature-hint-ready', 'true');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('stk:feature-discovery-hint', { detail: 'backup' })));
    await expect(hint).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test('storage unavailable suppresses hints safely', async ({ page }) => {
  await page.addInitScript(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith('stk-feature-discovery-hint-')) throw new Error('storage unavailable');
      return setItem.call(this, key, value);
    };
  });
  await mockApi(page);
  await page.goto('/');
  const hint = page.locator('[data-feature-action-hint]');
  await expect(hint).toHaveAttribute('data-feature-hint-ready', 'true');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('stk:feature-discovery-hint', { detail: 'saved' })));
  await expect(hint).toBeHidden();
});

for (const version of versions) for (const kind of ['season', 'backup'] as const) {
  test(`${version.lang} real save triggers ${kind} discovery`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.clock.setFixedTime(new Date('2026-12-01T10:00:00+01:00'));
    await page.addInitScript((kind) => {
      const races = [{ version: 2, year: '2026', eventId: 'r000001', date: '2026-12-11', title: 'Fixture One', status: 'following' }];
      if (kind === 'backup') {
        races.push({ version: 2, year: '2027', eventId: 'r000002', date: '2027-01-11', title: 'Fixture Two', status: 'following' });
        localStorage.setItem('stk-feature-discovery-hint-preferences-v1', JSON.stringify({ lastShown: 0, used: { season: true }, dismissed: {} }));
      }
      localStorage.setItem('stkSavedRacesV2', JSON.stringify({ version: 2, races }));
    }, kind);
    await mockApi(page);
    await page.goto(version.finder + '?year=2026');
    const hint = page.locator('[data-feature-action-hint]');
    await expect(hint).toHaveAttribute('data-feature-hint-ready', 'true');
    await page.locator('[data-saved-race-button]').first().click();
    await expect(hint).toBeVisible();
    await expect(hint.locator('a')).toHaveAttribute('href', kind === 'season' ? version.myRaces + '?view=season' : version.myRaces + '#my-races-backup');
  });
}
