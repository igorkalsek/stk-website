import { expect, test, type Page } from '@playwright/test';

const API_HOST = 'https://stk-master-api.igor-kalsek.workers.dev';

const versions = [
  { lang: 'sl', home: '/', finder: '/iskalnik-tekov/', preferences: 'Po mojih željah', news: 'Novosti STK', archive: 'Več novosti STK', latest: 'STK Data: tekaški koledar na vaši strani', organizerHref: '/za-organizatorje/', familyHref: '/druzinam-prijazni-teki/', myRaces: '/moji-teki/', backupLink: 'Odpri Moje teke' },
  { lang: 'en', home: '/en/', finder: '/en/find-races/', preferences: 'By preferences', news: 'What’s new in STK', archive: 'More STK updates', latest: 'STK Data: a race calendar for your website', organizerHref: '/en/for-organizers/', familyHref: '/en/family-friendly-races/', myRaces: '/en/my-races/', backupLink: 'Open My races' }
];

const mockApi = async (page: Page, deferMain?: Promise<void>) => {
  await page.route(/\/api\/site-event(?:\?|$)|\/site-event(?:\?|$)|\/site-events(?:\?|$)/, route => route.fulfill({status:200,body:"{}"}));
  // Feature fixtures must never submit real anonymous analytics.
  await page.route(/script\.google(?:usercontent)?\.com/, route => route.abort());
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
    await expect(discovery.locator('.feature-discovery-link')).toHaveCount(5);
    await expect(discovery.locator('.feature-discovery-results')).toHaveAttribute('href', version.finder + '?year=2026&results=1');
    const groupRuns = version.lang === 'sl' ? '/skupinski-teki/' : '/en/group-runs/';
    await expect(discovery.locator('a[href="' + groupRuns + '"]')).toHaveCount(1);
    const news = page.getByRole('region', { name: version.news });
    await expect(news.getByRole('heading', { name: version.latest })).toBeVisible();
    await news.getByText(version.archive, { exact: true }).click();
    await expect(news.locator('.feature-discovery-news')).toHaveAttribute('open', '');
    await discovery.getByText(version.preferences, { exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${version.finder}#finder-preferences$`));
    await expect(page.locator('#finder-preferences')).toBeVisible();
    await expect(page.locator('[data-mobile-filter-panel]')).toHaveAttribute('open', '');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const version of versions) for (const width of [390, 1440]) {
  test(`${version.lang} news archive opens backup controls at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page);
    await page.goto(version.home);
    const news = page.locator('.feature-discovery-news');
    await expect(news).not.toHaveAttribute('open', '');
    await news.locator('summary').click();
    const link = news.locator('[data-news-entry="backup"]').getByRole('link', { name: version.backupLink, exact: true });
    await expect(link).toHaveAttribute('href', `${version.myRaces}#my-races-backup`);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${version.myRaces}#my-races-backup$`));
    await expect(page.locator('#my-races-backup details')).toHaveAttribute('open', '');
    await expect(page.locator('[data-backup-export]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const version of versions) for (const width of [320, 390, 768, 1440]) {
  test(`${version.lang} news cards and native archive work at ${width}px`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width, height: 900 } });
    try {
      const page = await context.newPage();
      await page.goto(version.home);
      const news = page.getByRole('region', { name: version.news });
      const cards = news.locator('.news-grid').getByRole('article');
      await expect(cards).toHaveCount(3);
      expect(await news.locator('.news-grid > li').evaluateAll((items) => items.map((item) => item.getAttribute('data-news-entry'))))
        .toEqual(['data-partnership', 'group-runs-refresh', 'race-stories']);
      await expect(cards.nth(0).getByRole('link')).toHaveAttribute('href', `${version.organizerHref}#data-partnership`);
      await expect(cards.nth(1).getByRole('link')).toHaveAttribute('href', version.lang === 'sl' ? '/skupinski-teki/' : '/en/group-runs/');
      await expect(cards.nth(2).getByRole('link')).toHaveAttribute('href', `${version.lang === 'sl' ? '/tek/' : '/en/races/'}2027/r000002-knap-trail-2027-slovenski-zimski-trail/`);
      const mainBox = await cards.nth(0).boundingBox();
      const secondaryBox = await cards.nth(1).boundingBox();
      const resultsBox = await cards.nth(2).boundingBox();
      expect(secondaryBox!.y).toBeGreaterThanOrEqual(mainBox!.y + mainBox!.height - 1);
      expect(resultsBox!.y).toBeGreaterThanOrEqual(mainBox!.y + mainBox!.height - 1);
      const organizer = news.locator('.news-organizer-callout');
      await expect(organizer.getByRole('link')).toHaveAttribute('href', version.organizerHref);
      await expect(organizer.locator('time, .news-badge')).toHaveCount(0);
      await expect(page.locator(`.home-utility-card a[href="${version.organizerHref}"]`)).toHaveCount(0);
      await expect(news.locator('.news-organizer-callout + details')).toHaveCount(1);
      await expect(news.locator('.news-badge:visible')).toHaveCount(0);
      const archive = news.locator('details');
      const summary = archive.locator('summary');
      await summary.focus();
      await page.keyboard.press('Enter');
      await expect(archive).toHaveAttribute('open', '');
      await expect(archive.locator('[data-news-entry="family-refresh"]').getByRole('link')).toHaveAttribute('href', version.familyHref);
      await expect(archive.locator('[data-news-entry="race-themes"]').getByRole('link')).toHaveAttribute('href', version.lang==='sl' ? '/teki/koledar-2027/' : '/en/running-races/calendar-2027/');
      await expect(archive.locator('[data-news-entry="official-results"]').getByRole('link')).toHaveAttribute('href', `${version.finder}?year=2026&results=1`);
      const dates = await archive.locator('time').evaluateAll((items) => items.map((item) => item.getAttribute('datetime')));
      expect(dates.slice(0, 17)).toEqual(['2026-12-27', '2026-12-25', '2026-12-24', '2026-12-19', '2026-12-19', '2026-12-16', '2026-12-16', '2026-12-16', '2026-12-03', '2026-12-02', '2026-12-02', '2026-12-01', '2026-11-30', '2026-11-29', '2026-11-29', '2026-11-27', '2026-11-21']);
      const nearby = await page.locator('.feature-discovery-link[href$="#finder-nearby"]').count();
      expect(dates.slice(17)).toEqual(nearby ? ['2026-11-13'] : []);
      await expect(summary).toBeFocused();
      expect(await summary.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('solid');
      const urls = await news.getByRole('link').evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
      for (const url of urls) expect((await page.request.get(url)).ok(), url).toBe(true);
      await page.keyboard.press('Space');
      await expect(archive).not.toHaveAttribute('open', '');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    } finally {
      await context.close();
    }
  });
}

test.describe('news freshness in a different browser time zone', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });

  test('news badges expire at Ljubljana midnight on the unchanged page', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-23T22:59:30Z') });
    await page.clock.pauseAt(new Date('2026-12-23T22:59:59Z'));
    await mockApi(page);
    await page.goto('/');
    const visibleBadges = page.locator('.home-news .news-badge:visible');
    await expect(visibleBadges).toHaveCount(0);
    await expect(page.locator('.news-grid [data-news-entry="data-partnership"] .news-badge')).toBeHidden();
    await expect(page.locator('.news-grid [data-news-entry="race-stories"] .news-badge')).toBeHidden();
    await page.clock.runFor(1_000);
    await expect(visibleBadges).toHaveCount(2);
    await page.clock.setSystemTime(new Date('2026-12-28T22:59:59Z'));
    await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
    await expect(visibleBadges).toHaveCount(2);
    await page.clock.runFor(1_000);
    await expect(visibleBadges).toHaveCount(3);

    await page.clock.setSystemTime(new Date('2027-01-01T22:59:59Z'));
    await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
    await expect(visibleBadges).toHaveCount(3);
    await page.clock.runFor(1_000);
    await expect(visibleBadges).toHaveCount(3);
    await page.clock.setSystemTime(new Date('2027-01-06T22:59:59Z'));
    await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
    await expect(visibleBadges).toHaveCount(3);
    await page.clock.runFor(1_000);
    await expect(visibleBadges).toHaveCount(2);
    await page.clock.setSystemTime(new Date('2027-01-20T22:59:59Z'));
    await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
    await expect(visibleBadges).toHaveCount(1);
    await page.clock.runFor(1_000);
    await expect(visibleBadges).toHaveCount(0);
    await expect(page.locator('.news-grid > li').first()).toHaveAttribute('data-news-entry', 'data-partnership');
  });

  test('an archived editorial pick temporarily replaces the third news card', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-24T22:59:30Z') });
    await page.clock.pauseAt(new Date('2026-12-24T22:59:59Z'));
    await mockApi(page);
    await page.route('**/en/', async (route) => {
      const response = await route.fetch();
      const html = (await response.text())
        .replace(' data-news-pin-until="2026-12-16"', '')
        .replace('data-news-entry="organizers"', 'data-news-entry="organizers" data-news-pin-until="2026-12-25"');
      await route.fulfill({ response, body: html });
    });
    await page.goto('/en/');
    const cards = page.locator('.news-grid > li');
    const archive = page.locator('.news-archive > li');
    const keys = (items: typeof cards) => items.evaluateAll((elements) => elements.map((item) => item.getAttribute('data-news-entry')));
    expect(await keys(cards)).toEqual(['organizers', 'data-partnership', 'group-runs-refresh']);
    await expect(archive.first()).toHaveAttribute('data-news-entry', 'race-stories');
    await expect(cards.first().locator('.news-badge')).toBeHidden();

    await cards.first().getByRole('link').focus();
    await page.clock.runFor(1_000);
    expect(await keys(cards)).toEqual(['data-partnership', 'group-runs-refresh', 'race-stories']);
    await expect(archive.first()).toHaveAttribute('data-news-entry', 'race-themes');
    await expect(page.locator('.feature-discovery-news summary')).toBeFocused();
  });
});

for (const version of versions) {
  test(`${version.lang} homepage uses the race profile’s actual Open Graph JPEG when available`, async ({ page }) => {
    await mockApi(page);
    await page.goto(version.home);
    await page.locator('.feature-discovery-news summary').click();
    const card = page.locator('[data-news-entry="social-preview"]');
    const image = card.locator('img');
    const href = await card.getByRole('link').getAttribute('href');
    if (href === version.finder) {
      await expect(image).toHaveCount(0);
      return;
    }
    const racePrefix = version.lang === 'en' ? '/en/races/' : '/tek/';
    expect(href).toBe(`${racePrefix}2027/r000011-45-maraton-treh-src/`);
    const profile = await page.request.get(href!);
    expect(profile.ok()).toBe(true);
    const imageUrl = (await profile.text()).match(/property="og:image" content="([^"]+)"/)?.[1];
    if (!imageUrl?.includes('/images/social-previews/')) {
      await expect(image).toHaveCount(0);
      return;
    }
    const imagePath = new URL(imageUrl).pathname;
    await expect(image).toHaveAttribute('src', imagePath);
    await expect(image).toHaveAttribute('width', '1200');
    await expect(image).toHaveAttribute('height', '630');
    await expect(image).toBeHidden(); // The preview stays available to featured entries, but is deliberately hidden in the compact archive.
    expect(await image.evaluate(async (img: HTMLImageElement) => {
      const probe = new Image();
      probe.src = img.src;
      await probe.decode();
      return [probe.naturalWidth, probe.naturalHeight];
    })).toEqual([1200, 630]);
    const file = await page.request.get(imagePath);
    expect(file.headers()['content-type']).toContain('image/jpeg');
    expect(Array.from((await file.body()).subarray(0, 3))).toEqual([0xff, 0xd8, 0xff]);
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
  await page.clock.setFixedTime(new Date('2026-12-01T10:00:00+01:00'));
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

test('only published hints are accepted, with an in-page limit if session storage is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === 'stk-feature-discovery-hint-shown-v1') throw new Error('storage unavailable');
      return setItem.call(this, key, value);
    };
  });
  await mockApi(page);
  await page.goto('/en/');
  const hint = page.locator('[data-feature-action-hint]');
  const trigger = (detail: string) => page.evaluate(kind => {
    window.dispatchEvent(new CustomEvent('stk:feature-discovery-hint', { detail: kind }));
  }, detail);
  for (const kind of ['season', 'backup', 'registered']) {
    await trigger(kind);
    await expect(hint).toBeHidden();
  }
  await trigger('completed');
  await expect(hint).toBeVisible();
  await expect(hint.getByRole('link')).toHaveAttribute('href', '/en/my-races/?view=season');
  await hint.getByRole('button').click();
  await trigger('saved');
  await expect(hint).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('stk-feature-discovery-hint-preferences-v1'))).toBeNull();
});

for (const version of versions) for (const width of [320, 390, 920, 1440]) {
  test(`${version.lang} group promotion appears and expires at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.install({ time: new Date('2026-12-24T11:00:00Z') });
    await mockApi(page);
    await page.goto(version.home);
    const groupPath = version.lang === 'sl' ? '/skupinski-teki/' : '/en/group-runs/';
    const card = page.locator('.feature-discovery a[href="' + groupPath + '"]');
    await expect(card.locator('[data-group-runs-new]')).toBeVisible();
    if (width < 920) await page.locator('.nav-toggle').click();
    const more = page.locator('.nav-more summary');
    await expect(more.locator('[data-group-runs-new]')).toBeVisible();
    await more.click();
    const groupLink = page.locator('.nav-more-menu a[href="' + groupPath + '"]');
    await expect(groupLink.locator('[data-group-runs-new]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    await page.clock.setSystemTime(new Date('2027-01-20T22:59:59Z'));
    await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
    await expect(card.locator('[data-group-runs-new]')).toBeVisible();
    await page.clock.runFor(1_000);
    await expect(page.locator('[data-group-runs-new]:visible')).toHaveCount(0);
    await expect(groupLink).toBeVisible();
    await groupLink.click();
    await expect(page).toHaveURL(new RegExp(groupPath + '$'));
  });
}
