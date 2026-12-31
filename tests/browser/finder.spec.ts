import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const API_HOST = 'https://stk-master-api.igor-kalsek.workers.dev';
const ANALYTICS_HOST = 'https://script.google.com';

const races2026 = [
  race('101', '2026-08-15', 'Ljubljana 10K Trail', 'Ljubljana', 'Osrednjeslovenska', 'trail', '10', 'družinam prijazno otroški tek'),
  race('102', '2026-09-20', 'Maribor Road 5K', 'Maribor', 'Podravska', 'cesta', '5', ''),
  race('103', '2026-10-10', 'Soča Mountain Ultra', 'Bovec', 'Goriška', 'gorski tek', '55', ''),
  race('104', '2026-11-08', 'Celje City Run', 'Celje', 'Savinjska', 'cesta', '21.1', '')
];

const races2027 = [
  race('201', '2027-05-01', 'Koper Spring Run', 'Koper', 'Obalno-kraška', 'cesta', '10', ''),
  race('202', '2027-06-12', 'Pohorje Trail', 'Maribor', 'Podravska', 'trail', '25', ''),
  race('203', '2027-09-04', 'Bled Family Run', 'Bled', 'Gorenjska', 'cesta/trail', '5;10', 'družinam prijazno otroški tek')
];

const additional2026 = [
  additional('101', '2026-08-15', 'Ljubljana 10K Trail', '15', '25', '2026-08-05', '2026-07-25', 'da', '450', 'https://example.com/route-ljubljana'),
  additional('102', '2026-09-20', 'Maribor Road 5K', '8', '12', '2026-09-10', '', '', '90', ''),
  additional('103', '2026-10-10', 'Soča Mountain Ultra', '35', '50', '2026-09-25', '', '', '2100', 'https://example.com/route-soca'),
  additional('104', '2026-11-08', 'Celje City Run', '12', '24', '2026-10-28', '', '', '120', 'https://example.com/notice')
];

const additional2027 = [
  additional('201', '2027-05-01', 'Koper Spring Run', '15', '20', '2027-04-20', '', 'da', '250', 'https://example.com/route-koper'),
  additional('202', '2027-06-12', 'Pohorje Trail', '30', '45', '2027-05-30', '', '', '1400', 'https://example.com/route-pohorje')
];

function race(row: string, datum: string, naziv_prireditve: string, kraj: string, regija: string, tip_podlage: string, razdalje_km: string, opombe_javne: string) {
  return { row, datum, naziv_prireditve, kraj, regija, tip_podlage, razdalje_km, opombe_javne, status_dogodka: 'potrjeno', vidno_v_javnem_koledarju: 'DA', cas_zacetka: '10:00', povezava_razpis: 'https://example.com/notice', povezava_prijava: 'https://example.com/register' };
}

function additional(master_row: string, datum: string, naziv_prireditve: string, prijavnina_min_eur: string, prijavnina_max_eur: string, rok_prijave: string, rok_cenejse_prijave: string, prijave_na_dan_dogodka: string, visinski_m_plus: string, trasa_url: string) {
  const leto = datum.slice(0, 4);
  return { leto, master_sheet: leto, master_row, datum, naziv_prireditve, zanesljivost: 'visoka', prijavnina_min_eur, prijavnina_max_eur, rok_prijave, rok_cenejse_prijave, prijave_na_dan_dogodka, visinski_m_plus, trasa_url };
}

async function mockFinderApis(page: Page, masterRaces: { '2026': ReturnType<typeof race>[]; '2027': ReturnType<typeof race>[] } = { '2026': races2026, '2027': races2027 }) {
  const analytics: unknown[] = [];
  await page.route(`${API_HOST}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/additional') return route.fulfill({ json: { data: url.searchParams.get('year') === '2027' ? additional2027 : additional2026 } });
    if (url.pathname === '/top') return route.fulfill({ json: { data: [] } });
    return route.fulfill({ json: { data: masterRaces[url.searchParams.get('year') === '2027' ? '2027' : '2026'] } });
  });
  await page.route(`${ANALYTICS_HOST}/**`, async (route) => {
    const postData = route.request().postData();
    if (postData) analytics.push(JSON.parse(postData));
    return route.fulfill({ status: 204, body: '' });
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (value: string) => { (window as any).__copiedText = value; } } });
  });
  return analytics;
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

async function mockControlledFinderApis(page: Page, options: {
  additionalGate?: Promise<void>;
  failAdditional?: boolean;
  topGate?: Promise<void>;
  failTop?: boolean;
} = {}) {
  const analytics: unknown[] = [];
  await page.route(`${API_HOST}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/additional') {
      if (options.additionalGate) await options.additionalGate;
      if (options.failAdditional) return route.fulfill({ status: 503, body: 'Unavailable' });
      return route.fulfill({ json: { data: url.searchParams.get('year') === '2027' ? additional2027 : additional2026 } });
    }
    if (url.pathname === '/top') {
      if (options.topGate) await options.topGate;
      if (options.failTop) return route.fulfill({ status: 503, body: 'Unavailable' });
      return route.fulfill({ json: { data: [] } });
    }
    return route.fulfill({ json: { data: url.searchParams.get('year') === '2027' ? races2027 : races2026 } });
  });
  await page.route(`${ANALYTICS_HOST}/**`, async (route) => {
    const postData = route.request().postData();
    if (postData) analytics.push(JSON.parse(postData));
    return route.fulfill({ status: 204, body: '' });
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: undefined });
  });
  return analytics;
}

async function freezeFinderDate(page: Page) {
  const clock = (page as Page & { clock?: { setFixedTime: (date: Date) => Promise<void> } }).clock;
  if (clock?.setFixedTime) {
    await clock.setFixedTime(new Date('2026-07-25T10:00:00+02:00'));
    return;
  }
  await page.addInitScript(() => {
    const fixed = new Date('2026-07-25T08:00:00.000Z').getTime();
    const RealDate = Date;
    class MockDate extends RealDate {
      constructor(...args: any[]) {
        if (args.length === 0) super(fixed);
        else super(args[0], args[1], args[2], args[3], args[4], args[5], args[6]);
      }
      static now() { return fixed; }
    }
    Object.defineProperty(window, 'Date', { configurable: true, value: MockDate });
  });
}

test.beforeEach(async ({ page }) => {
  await freezeFinderDate(page);
});

for (const { path, language } of [
  { path: '/iskalnik-tekov/', language: 'sl' },
  { path: '/en/find-races/', language: 'en' }
] as const) {
  for (const width of [390, 1366]) {
    test(`keeps the ${language} 2027 finder heading compact at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await mockFinderApis(page);
      await page.goto(`${path}?year=2027`);

      const hero = page.locator('.finder-hero');
      const notice = hero.locator('[data-year-notice]');
      const switcher = hero.locator('.year-switcher');
      await expect(page.locator('[data-year-link="2027"]')).toHaveAttribute('aria-current', 'page');
      await expect(notice).toBeVisible();
      const search = page.locator('[data-filter="search"]');
      await expect(search).toBeEditable();
      const searchMetrics = await search.evaluate(el => ({
        height: el.getBoundingClientRect().height,
        inset: Number.parseFloat(getComputedStyle(el).paddingInlineStart)
      }));
      expect(searchMetrics.height).toBeGreaterThanOrEqual(44);
      expect(searchMetrics.inset).toBeGreaterThanOrEqual(32); // Reserve space for the decorative search icon.
      expect(await hero.evaluate((element) => element.getBoundingClientRect().height)).toBeLessThan(width === 390 ? 190 : 165);

      const switcherBox = (await switcher.boundingBox())!;
      const noticeBox = (await notice.boundingBox())!;
      if (width === 390) {
        expect(noticeBox.y).toBeGreaterThanOrEqual(switcherBox.y + switcherBox.height - 1);
      } else {
        expect(Math.abs(noticeBox.y + noticeBox.height / 2 - switcherBox.y - switcherBox.height / 2)).toBeLessThan(8);
      }
      expect(await page.locator('body').evaluate((body) => body.scrollWidth)).toBeLessThanOrEqual(width);

      await page.locator('[data-year-link="2026"]').click();
      await expect(page.locator('[data-year-link="2026"]')).toHaveAttribute('aria-current', 'page');
      await expect(notice).toBeHidden();
    });
  }
}

type FinderLanguage = 'sl' | 'en';

const snapshotCases = [
  { path: '/iskalnik-tekov/', profilePrefix: '/tek', width: 390, count: '1 dogodek', title: 'Rezultati', unavailable: /Iskanje trenutno ni dosegljivo/ },
  { path: '/en/find-races/', profilePrefix: '/en/races', width: 1440, count: '1 race', title: 'Results', unavailable: /Live search is unavailable/ }
] as const;

const snapshotFor = (page: Page, year: string) => page.locator(`[data-finder-snapshot-year="${year}"]`);

test.describe('Finder without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  for (const { path, profilePrefix, width } of snapshotCases) {
    test(`serves both bounded year snapshots and working profiles at ${width}px for ${path}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const html = readFileSync(`dist${path}index.html`, 'utf8');
      const response = await page.goto(path);
      expect(await response?.text()).toBe(html);
      await expect(page.locator('[data-search-status]')).toContainText('JavaScript');
      await expect(page.locator('[data-result-count]')).toHaveText(/zadnji gradnji|Last build snapshot/);
      await expect(page.locator('[data-year-link="2026"]')).toHaveAttribute('href', `${path}?year=2026#finder-snapshot-2026`);
      await expect(page.locator('[data-year-link="2027"]')).toHaveAttribute('href', `${path}?year=2027#finder-snapshot-2027`);

      for (const year of ['2026', '2027']) {
        const snapshot = snapshotFor(page, year);
        await expect(snapshot.getByRole('heading')).toContainText(year);
        const entries = await snapshot.getByRole('listitem').all();
        expect(entries.length).toBeGreaterThan(0);
        expect(entries.length).toBeLessThanOrEqual(3);
        const hrefs = new Set<string>();
        for (const entry of entries) {
          const profile = entry.getByRole('link');
          const href = await profile.getAttribute('href');
          expect(href).toMatch(new RegExp(`^${profilePrefix}/${year}/r\\d{6}-[a-z0-9-]+/$`));
          expect(await profile.textContent()).toMatch(/\p{L}/u);
          await expect(entry.locator('time')).toHaveAttribute('datetime', new RegExp(`^${year}-\\d{2}-\\d{2}$`));
          await expect(entry.locator('time')).toHaveText(/\d/);
          await expect(entry.locator('.search-event-location')).toHaveText(/\p{L}/u);
          const profileResponse = await page.request.get(href!);
          expect(profileResponse.status()).toBe(200);
          hrefs.add(href!);
        }
        expect(hrefs.size).toBe(entries.length);
      }
      expect(await page.locator('body').evaluate((body) => body.scrollWidth)).toBeLessThanOrEqual(width);

      await page.locator('[data-year-link="2027"]').click();
      await expect(page).toHaveURL(`${path}?year=2027#finder-snapshot-2027`);
      await expect(snapshotFor(page, '2027').getByRole('heading')).toBeInViewport();
      await expect(snapshotFor(page, '2026').getByRole('heading')).toBeVisible();
      const profile = snapshotFor(page, '2027').getByRole('link').first();
      const title = (await profile.textContent())!.trim();
      await profile.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    });
  }
});

for (const { path, width, title, count, unavailable } of snapshotCases) {
  const year = path.startsWith('/en/') ? '2027' : '2026';
  const otherYear = year === '2027' ? '2026' : '2027';
  const yearQuery = year === '2027' ? 'year=2027&' : '';

  test(`uses canonical year links while Master is pending for ${path}`, async ({ page }) => {
    const master = deferred();
    await page.route((url) => url.origin === API_HOST && url.pathname === '/', async (route) => {
      await master.promise;
      await route.fulfill({ status: 503 });
    });

    try {
      await page.goto(year === '2027' ? `${path}?year=2027` : path);
      await expect(page.locator(`[data-year-link="${year}"]`)).toHaveAttribute('aria-current', 'page');
      await expect(page.locator('[data-year-link="2026"]')).toHaveAttribute('href', `${path}?year=2026`);
      await expect(page.locator('[data-year-link="2027"]')).toHaveAttribute('href', `${path}?year=2027`);
    } finally {
      master.resolve();
    }
  });

  test(`replaces the ${year} snapshot in place after the Master response for ${path}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockFinderApis(page);
    await page.route((url) => url.origin === API_HOST && url.pathname === '/additional', (route) => route.fulfill({ json: { data: [] } }));
    const master = deferred();
    const fixture = year === '2027' ? races2027[0] : races2026[0];
    await page.route((url) => url.origin === API_HOST && url.pathname === '/', async (route) => {
      await master.promise;
      expect(new URL(route.request().url()).searchParams.get('year')).toBe(year === '2027' ? year : null);
      await route.fulfill({ json: { data: [fixture] } });
    });

    await page.goto(year === '2027' ? `${path}?year=2027` : path);
    await expect(snapshotFor(page, year)).toBeVisible();
    await expect(snapshotFor(page, otherYear)).toBeHidden();
    await expect(page.locator('[data-result-count]')).toHaveText(/zadnji gradnji|Last build snapshot/);
    await expect(page.locator('[data-finder-controls]')).toHaveAttribute('inert', '');
    await expect(page.locator('[data-filter="sort"]')).toBeDisabled();
    const firstCard = page.locator('[data-search-results] .event-card').filter({ visible: true }).first();
    const before = (await firstCard.boundingBox())!;
    master.resolve();

    await expect(page.locator('#results-title')).toHaveText(title);
    await expect(page.locator('[data-result-count]')).toHaveText(count);
    await expect(page.locator('[data-finder-snapshot-year]')).toHaveCount(0);
    await expect(page.locator('[data-search-results] .event-card')).toHaveCount(1);
    await expect(firstCard.getByRole('heading')).toHaveText(fixture.naziv_prireditve);
    await expect(page.locator('[data-filter="search"]')).toBeEditable();
    await expect(page.locator('[data-finder-controls]')).not.toHaveAttribute('inert', '');
    await expect(page.locator('[data-filter="sort"]')).toBeEnabled();
    const after = (await firstCard.boundingBox())!;
    expect(after.x).toBeCloseTo(before.x, 0);
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(48);
  });

  test(`keeps only the ${year} snapshot visible when Master returns 503 for ${path}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route(`${API_HOST}/**`, (route) => route.fulfill({ status: 503, body: 'Unavailable' }));
    await page.goto(`${path}?${yearQuery}q=NoMatch`);
    await expect(page.locator('[data-search-status]')).toHaveText(unavailable);
    await expect(page.locator('[data-result-count]')).toHaveText(/zadnji gradnji|Last build snapshot/);
    await expect(snapshotFor(page, year).getByRole('link').first()).toBeVisible();
    await expect(snapshotFor(page, year).locator('.race-card-mark').first()).toBeVisible();
    await expect(snapshotFor(page, otherYear)).toBeHidden();
    await expect(page.locator('[data-search-results] .search-event-card')).toHaveCount(0);
    await expect(page.locator('[data-filter="sort"]')).toBeDisabled();
    await expect(page).toHaveURL(`${path}?${yearQuery}q=NoMatch`);
  });
}

async function openFinder(page: Page, path = '/en/find-races/', language: FinderLanguage = path.startsWith('/en/') ? 'en' : 'sl') {
  await mockFinderApis(page);
  await page.goto(path);
  const expectedCountPattern = language === 'en' ? /race/i : /dogodek|dogodka|dogodki|dogodkov|tek/i;
  await expect(page.locator('[data-result-count]')).toContainText(expectedCountPattern);
}

const chip = (page: Page, kind: string, value?: string) => {
  const selector = value
    ? `[data-remove-filter="${kind}"][data-remove-filter-value="${value}"]`
    : `[data-remove-filter="${kind}"]`;

  return page.locator(selector);
};


const storedPreferences = JSON.stringify({
  version: 1,
  distanceBuckets: ['over-5-to-10'],
  surfaceCategories: ['trail'],
  regions: [],
  familyFriendly: false,
  active: false
});

async function seedStoredPreferences(page: Page, active = false) {
  await page.addInitScript(({ value, active }) => {
    const parsed = JSON.parse(value);
    parsed.active = active;
    localStorage.setItem('stkRacePreferencesV1', JSON.stringify(parsed));
  }, { value: storedPreferences, active });
}


test('localizes single English result count as 1 race', async ({ page }) => {
  await openFinder(page, '/en/find-races/?q=Maribor', 'en');
  await expect(page.locator('[data-result-count]')).toHaveText('1 race');
});

test('localizes single Slovenian result count as 1 dogodek', async ({ page }) => {
  await openFinder(page, '/iskalnik-tekov/?q=Maribor', 'sl');
  await expect(page.locator('[data-result-count]')).toHaveText('1 dogodek');
});

test('renders Master results before delayed additional and top enrichment', async ({ page }) => {
  const additionalGate = deferred();
  const topGate = deferred();
  await mockControlledFinderApis(page, { additionalGate: additionalGate.promise, topGate: topGate.promise });
  await page.goto('/en/find-races/?q=Ljubljana&region=Osrednjeslovenska');

  const firstCard = page.locator('.search-event-card').first();
  await expect(firstCard).toContainText('Ljubljana 10K Trail');
  await expect(page.locator('[data-search-status]')).toHaveText('Loading registration, route and elevation details …');
  await expect(firstCard.locator('.event-chip-additional-price, .event-chip-additional-route')).toHaveCount(0);
  await expect(page.locator('[data-filter="search"]')).toHaveValue('Ljubljana');
  await expect(page.locator('[data-filter="region"]')).toHaveValue('Osrednjeslovenska');
  await firstCard.locator('[data-saved-race-button]').click();
  await expect(firstCard.locator('[data-saved-race-button]')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(1000);
  await expect(firstCard).toBeVisible();

  additionalGate.resolve();
  await expect(firstCard.locator('.event-chip-additional-price, .event-chip-additional-route')).not.toHaveCount(0);
  await expect(firstCard.locator('[data-saved-race-button]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-filter="search"]')).toHaveValue('Ljubljana');
  await expect(page).toHaveURL(/q=Ljubljana&region=Osrednjeslovenska/);
  topGate.resolve();
});

test('keeps Master results usable when additional and top enrichment fail', async ({ page }) => {
  await mockControlledFinderApis(page, { failAdditional: true, failTop: true });
  await page.goto('/iskalnik-tekov/?fee=20');

  await expect(page.locator('.search-event-card').first()).toBeVisible();
  await expect(page.locator('[data-search-results]')).toContainText('Ljubljana 10K Trail');
  await expect(page.locator('[data-filter="registration-fee"]')).toHaveValue('20');
  await expect(page.locator('[data-search-status]')).toHaveText('Dodatni podatki trenutno niso dosegljivi. Prikazani so teki, ki ustrezajo razpoložljivim filtrom.');
  await expect(page.locator('.search-empty-card')).toHaveCount(0);
});

test('defers an additional-dependent filter and sort without showing a false empty state', async ({ page }) => {
  const additionalGate = deferred();
  await mockControlledFinderApis(page, { additionalGate: additionalGate.promise });
  await page.goto('/iskalnik-tekov/?fee=20&sort=registration-min');

  await expect(page.locator('[data-filter="registration-fee"]')).toHaveValue('20');
  await expect(page.locator('[data-filter="sort"]')).toHaveValue('registration-min');
  await expect(chip(page, 'fee', '20')).toBeVisible();
  await expect(page.locator('.search-empty-card')).toHaveCount(0);
  await expect(page.locator('.search-event-card')).toHaveCount(4);
  await expect(page.locator('.search-event-card').first()).toContainText('Ljubljana 10K Trail');

  additionalGate.resolve();
  await expect(page.locator('.search-event-card')).toHaveCount(3);
  await expect(page.locator('.search-event-card').first()).toContainText('Maribor Road 5K');
  await expect(page.locator('[data-filter="registration-fee"]')).toHaveValue('20');
  await expect(page.locator('[data-filter="sort"]')).toHaveValue('registration-min');
});

test('preserves a user filter change and avoids duplicate search analytics during enrichment', async ({ page }) => {
  const additionalGate = deferred();
  const analytics = await mockControlledFinderApis(page, { additionalGate: additionalGate.promise });
  await page.goto('/iskalnik-tekov/');
  await expect(page.locator('.search-event-card').first()).toBeVisible();

  await page.locator('[data-filter="region"]').selectOption('Podravska');
  await expect(page.locator('[data-search-results]')).toContainText('Maribor Road 5K');
  await expect(page.locator('[data-search-results]')).not.toContainText('Ljubljana 10K Trail');
  await expect(page).toHaveURL(/region=Podravska/);
  await expect.poll(() => analytics.filter((event: any) => event.event_type === 'search_performed').length).toBe(1);

  additionalGate.resolve();
  await expect(page.locator('[data-search-results]')).toContainText('Maribor Road 5K');
  await expect(page.locator('[data-filter="region"]')).toHaveValue('Podravska');
  await expect(page).toHaveURL(/region=Podravska/);
  await page.waitForTimeout(800);
  expect(analytics.filter((event: any) => event.event_type === 'search_performed')).toHaveLength(1);
});

test('@smoke recovers from ordinary Slovenian no-results with one filter removal on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const analytics = await mockFinderApis(page);
  await page.goto('/iskalnik-tekov/');
  await expect(page.locator('.search-event-card').first()).toBeVisible();

  const mobilePanel = page.locator('[data-mobile-filter-panel]');
  await mobilePanel.locator(':scope > summary').click();
  await page.locator('[data-filter="region"]').selectOption('Podravska');
  await page.locator('[data-filter="distance"]').selectOption('over-5-to-10');
  await mobilePanel.locator(':scope > summary').click();

  const empty = page.locator('.search-empty-card');
  await expect(empty.getByRole('heading', { name: 'S trenutno kombinacijo filtrov ni zadetkov.' })).toBeVisible();
  await expect(empty).toContainText('Do rezultatov lahko pridete tako:');
  const recoveryActions = empty.locator('[data-recovery-actions] .empty-recovery-action');
  await expect(recoveryActions).toHaveCount(2);
  await expect(recoveryActions.nth(0)).toHaveText('Poskusite – Razdalja: Do 5 km · 1 dogodek');
  await expect(recoveryActions.nth(1)).toHaveText('Odstranite Regija: Podravska · 1 dogodek');
  await expect(mobilePanel).not.toHaveAttribute('open', '');
  await expect(mobilePanel.locator(':scope > summary')).toContainText('(2)');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  await expect.poll(() => analytics.filter((event: any) => event.event_type === 'search_performed').length).toBe(1);
  expect(analytics.filter((event: any) => event.event_type === 'no_results_search')).toHaveLength(1);

  await recoveryActions.nth(1).click();
  await expect(page).toHaveURL(/\/iskalnik-tekov\/\?distance=over-5-to-10$/);
  await expect(chip(page, 'region')).toHaveCount(0);
  await expect(chip(page, 'distance', 'over-5-to-10')).toBeVisible();
  await expect(mobilePanel.locator(':scope > summary')).toContainText('(1)');
  await expect(mobilePanel).not.toHaveAttribute('open', '');
  await expect(page.locator('.search-event-card')).toHaveCount(1);
  await expect(page.locator('.search-event-card')).toContainText('Ljubljana 10K Trail');
  await expect(page.locator('.search-detail-cta')).toHaveAttribute('href', /from=%2Fiskalnik-tekov%2F%3Fyear%3D2026%26distance%3Dover-5-to-10/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  await expect.poll(() => analytics.filter((event: any) => event.event_type === 'search_performed').length).toBe(2);
  expect(analytics.filter((event: any) => event.event_type === 'no_results_search')).toHaveLength(1);
});

test('localizes query-only recovery in English, escapes user text, and safely removes the query', async ({ page }) => {
  await openFinder(page, '/en/find-races/?q=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E', 'en');
  const empty = page.locator('.search-empty-card');
  await expect(empty.getByRole('heading', { name: 'No races match the current combination of filters.' })).toBeVisible();
  await expect(empty).toContainText('Try one of these changes:');
  const recovery = empty.locator('[data-remove-filter="q"]');
  await expect(recovery).toHaveText('Remove search "<img src=x onerror=alert(1)>" · 4 races');
  await expect(empty.locator('img')).toHaveCount(0);
  await recovery.click();
  await expect(page).toHaveURL(/\/en\/find-races\/$/);
  await expect(page.locator('[data-filter="search"]')).toHaveValue('');
  await expect(page.locator('.search-event-card')).toHaveCount(4);
});

test('removes a quick pick through recovery while preserving the remaining filter state', async ({ page }) => {
  await openFinder(page, '/en/find-races/?region=Podravska&quick=trail', 'en');
  const recovery = page.locator('.search-empty-card [data-remove-filter="quick"][data-remove-filter-value="trail"]');
  await expect(recovery).toHaveText('Remove "Trail challenges" · 1 race');
  await recovery.click();
  await expect(page).toHaveURL(/\/en\/find-races\/\?region=Podravska$/);
  await expect(page.locator('[data-quick-pick="trail"]')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-filter="region"]')).toHaveValue('Podravska');
  await expect(chip(page, 'region', 'Podravska')).toBeVisible();
  await expect(chip(page, 'quick', 'trail')).toHaveCount(0);
  await expect(page.locator('.search-event-card')).toContainText('Maribor Road 5K');
});

test('waits for additional readiness before showing quick-pick recovery', async ({ page }) => {
  const additionalGate = deferred();
  await mockControlledFinderApis(page, { additionalGate: additionalGate.promise });
  await page.goto('/iskalnik-tekov/?region=Podravska&quick=trail');

  await expect(page.locator('.search-event-card')).toContainText('Maribor Road 5K');
  await expect(page.locator('[data-recovery-actions]')).toHaveCount(0);
  await expect(page.locator('.search-empty-card')).toHaveCount(0);

  additionalGate.resolve();
  await expect(page.locator('.search-empty-card')).toBeVisible();
  await expect(page.locator('.search-empty-card [data-remove-filter="quick"][data-remove-filter-value="trail"]')).toHaveText('Odstranite "Trail izzivi" · 1 dogodek');
});

test('keeps the Races for me empty state separate from filter recovery', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('stkRacePreferencesV1', JSON.stringify({
      version: 1,
      distanceBuckets: [],
      surfaceCategories: [],
      regions: ['Gorenjska'],
      familyFriendly: false,
      active: true
    }));
  });
  await openFinder(page, '/en/find-races/', 'en');
  const empty = page.locator('.search-empty-card');
  await expect(empty.getByRole('heading', { name: 'No races match the selected preferences.' })).toBeVisible();
  await expect(empty.locator('[data-recovery-actions]')).toHaveCount(0);
  await expect(empty.getByRole('button', { name: 'Edit preferences' })).toBeVisible();
  await expect(empty.getByRole('button', { name: 'Show all races' })).toBeVisible();
});

test('offers deterministic recovery for a representative 2027 filter combination', async ({ page }) => {
  await openFinder(page, '/iskalnik-tekov/?year=2027&region=Podravska&distance=up-to-5', 'sl');
  const actions = page.locator('[data-recovery-actions] .empty-recovery-action');
  await expect(actions).toHaveCount(2);
  await expect(actions.nth(0)).toHaveText('Odstranite Regija: Podravska · 1 dogodek');
  await expect(actions.nth(1)).toHaveText('Odstranite Razdalja: Do 5 km · 1 dogodek');
});

test('@smoke restores shareable URL filters, chips and language/year links', async ({ page }) => {
  await openFinder(page, '/en/find-races/?q=Ljubljana&month=08&surface=trail&distance=over-5-to-10&quick=route');
  await expect(page.locator('[data-filter="search"]')).toHaveValue('Ljubljana');
  await expect(page.locator('[data-filter="month"]')).toHaveValue('08');
  await expect(page.locator('[data-quick-pick="route"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(page, 'q')).toContainText('Ljubljana');
  await expect(chip(page, 'month', '08')).toContainText('August');
  await expect(chip(page, 'surface', 'trail')).toContainText('Trail');
  await expect(chip(page, 'distance', 'over-5-to-10')).toContainText('Over 5 to 10 km');
  await expect(chip(page, 'quick', 'route')).toContainText('With route');
  await expect(page.locator('a[hreflang="sl"]')).toHaveAttribute('href', /\/iskalnik-tekov\/\?year=2026&q=Ljubljana/);
  await expect(page.locator('[data-year-link="2027"]')).toHaveAttribute('href', /year=2027/);
  await page.reload();
  await expect(page.locator('[data-filter="search"]')).toHaveValue('Ljubljana');
  await expect(chip(page, 'q')).toContainText('Ljubljana');
  await expect(chip(page, 'quick', 'route')).toContainText('With route');
});

test('removes individual chips and preserves direct filters distinct from quick picks', async ({ page }) => {
  await openFinder(page);
  const moreFilters = page.locator('[data-more-filters]');
  await moreFilters.locator('summary').click();
  await page.locator('[data-quick-pick="budget"]').click();
  await expect(page).toHaveURL(/quick=budget/);
  await expect(page.locator('[data-filter="registration-fee"]')).toHaveValue('20');
  await page.locator('[data-remove-filter="quick"][data-remove-filter-value="budget"]').click();
  await expect(page.locator('[data-filter="registration-fee"]')).toHaveValue('');

  await expect(moreFilters.locator('[data-filter="registration-fee"]')).toBeVisible();
  await moreFilters.locator('[data-filter="registration-fee"]').selectOption('20');
  await expect(page).toHaveURL(/fee=20/);
  await expect(page.locator('[data-quick-pick="budget"]')).toHaveAttribute('aria-pressed', 'false');
  await expect(chip(page, 'fee', '20')).toContainText('Up to €20');
  await moreFilters.locator('summary').click();
  await expect(moreFilters).not.toHaveAttribute('open', '');
  await expect(page.locator('[data-filter="registration-fee"]')).toHaveValue('20');
  await expect(chip(page, 'fee', '20')).toContainText('Up to €20');
});

test('exercises production additional-data fields for direct filters', async ({ page }) => {
  await freezeFinderDate(page);
  // A children's programme makes the aggregate gain ambiguous. Bind the gain to the adult course.
  await mockFinderApis(page, { '2026': [{ ...races2026[0], opombe_javne: races2026[0].opombe_javne +
    '\nProgram disciplin: Ljubljana 10K | 10 km | 2026-08-15 10:00 | 450 m+' }, ...races2026.slice(1)], '2027': races2027 });
  await page.goto('/en/find-races/?fee=20&deadline=within-14&raceDay=1&route=1&elevation=max-800');
  await expect(page.locator('[data-filter="registration-fee"]')).toHaveValue('20');
  await expect(page.locator('[data-filter="deadline"]')).toHaveValue('within-14');
  await expect(page.locator('[data-filter="day-of-registration"]')).toBeChecked();
  await expect(page.locator('[data-filter="route"]')).toBeChecked();
  await expect(page.locator('[data-filter="elevation"]')).toHaveValue('max-800');
  await expect(chip(page, 'fee', '20')).toContainText('Up to €20');
  await expect(chip(page, 'deadline', 'within-14')).toContainText('Deadline within 14 days');
  await expect(chip(page, 'raceDay')).toContainText('Race-day registration');
  await expect(chip(page, 'route')).toContainText('Has route / map');
  await expect(chip(page, 'elevation', 'max-800')).toContainText('Up to 800 m+');
  await expect(page.locator('[data-search-results]')).toContainText('Ljubljana 10K Trail');
});

for (const { path, language } of [
  { path: '/iskalnik-tekov/', language: 'sl' },
  { path: '/en/find-races/', language: 'en' }
] as const) {
  for (const width of [390, 1366]) {
    test(`searches exact region names independently of race names and filters (${language}, ${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await mockFinderApis(page);
      await page.goto(`${path}?year=2027`);
      const search = page.locator('[data-filter="search"]');
      const cards = page.locator('.search-event-card');
      await expect(cards).toHaveCount(3);
      await expect(search).toHaveAttribute('placeholder', language === 'sl' ? 'Ime teka, kraj ali regija' : 'Race, town or region');
      for (const query of ['Gorenjska', ...(language === 'en' ? ['Upper Carniola'] : []), 'Bled', 'Bled Family Run']) {
        await search.fill(query);
        await expect(cards).toHaveCount(1);
        await expect(cards.first()).toContainText('Bled Family Run');
      }
      await search.fill('obalno-kraska');
      await expect(cards).toHaveCount(1);
      await expect(cards.first()).toContainText('Koper Spring Run');
      if (language === 'en') {
        await search.fill('Coastal-Karst');
        await expect(cards).toHaveCount(1);
        await expect(cards.first()).toContainText('Koper Spring Run');
      }
      // Do not create a match across the boundary between the existing name/place text and a region.
      await search.fill('Bled Gorenjska');
      await expect(page.locator('.search-empty-card')).toBeVisible();
      await search.fill('Gorenjska');
      await expect(cards).toHaveCount(1);
      const mobilePanel = page.locator('[data-mobile-filter-panel]');
      if (width === 390) await mobilePanel.locator(':scope > summary').click();
      await page.locator('[data-filter="region"]').selectOption('Podravska');
      await expect(page.locator('.search-empty-card')).toBeVisible();
      // Text search must not silently overwrite the independent explicit region filter.
      await expect(page.locator('[data-filter="region"]')).toHaveValue('Podravska');
      await expect(search).toHaveValue('Gorenjska');
      await expect(page).toHaveURL(/q=Gorenjska/);
    });
  }
}

test('hydrates 2027 filters from a sparse future-year master payload', async ({ page }) => {
  await openFinder(page, '/en/find-races/?year=2027&month=06&region=Podravska&surface=trail');
  await expect(page.locator('[data-filter="month"]')).toHaveValue('06');
  await expect(page.locator('[data-filter="region"]')).toHaveValue('Podravska');
  await expect(page.locator('[data-filter="surface"]')).toHaveValue('trail');
  await expect(page.locator('[data-search-results]')).toContainText('Pohorje Trail');
  await expect(page.locator('[data-search-results]')).not.toContainText('Koper Spring Run');
});

test('preserves and applies additional-data filters for the 2027 Slovenian finder', async ({ page }) => {
  await openFinder(page, '/iskalnik-tekov/?year=2027&fee=20', 'sl');
  await expect(page).toHaveURL(/year=2027/);
  await expect(page).toHaveURL(/fee=20/);
  await expect(page.locator('[data-filter="registration-fee"]')).toHaveValue('20');
  await expect(page.locator('[data-search-results]')).toContainText('Koper Spring Run');
  await expect(page.locator('[data-search-results]')).not.toContainText('Pohorje Trail');
});

test('preserves 2027 additional quick picks through the shared English finder state', async ({ page }) => {
  await openFinder(page, '/en/find-races/?year=2027&quick=deadlines-soon,budget,route', 'en');
  await expect(page).toHaveURL(/year=2027/);
  await expect(page).toHaveURL(/quick=deadlines-soon%2Cbudget%2Croute/);
  for (const quick of ['deadlines-soon', 'budget', 'route']) {
    await expect(page.locator(`[data-quick-pick="${quick}"]`)).toHaveAttribute('aria-pressed', 'true');
  }
});

test('@smoke preserves English finder context through a detail opened in a new tab', async ({ page, context }) => {
  const masterRaces = {
    '2026': [
      race('123', '2026-08-15', 'Rožnik trail', 'Ljubljana', 'Osrednjeslovenska', 'trail', '10', 'družinam prijazno otroški tek'),
      race('102', '2026-09-20', 'Maribor Road 5K', 'Maribor', 'Podravska', 'cesta', '5', '')
    ],
    '2027': races2027
  };
  await mockFinderApis(page, masterRaces);
  await page.goto('/en/find-races/?q=Ro%C5%BEnik&region=Osrednjeslovenska&surface=trail&sort=registration-min&family=1&quick=trail,kids');
  await expect(page.locator('[data-result-count]')).toHaveText('1 race');

  const detailHref = await page.locator('.search-detail-cta').getAttribute('href');
  expect(detailHref).toContain('/en/races/2026/r000123-roznik-trail/?from=');
  const detailPage = await context.newPage();
  await freezeFinderDate(detailPage);
  await mockFinderApis(detailPage, masterRaces);
  await detailPage.goto(detailHref!);
  await expect(detailPage.locator('.event-detail-breadcrumb').getByRole('link', { name: 'Back to results' })).toBeInViewport();
  await expect(detailPage.locator('a[hreflang="sl"]').first()).toHaveAttribute('href', /\/tek\/2026\/r000123-roznik-trail\/\?from=%2Fiskalnik-tekov%2F/);
  await detailPage.reload();
  await expect(detailPage.locator('.event-detail-breadcrumb').getByRole('link', { name: 'Back to results' })).toBeInViewport();
  await expect(detailPage.locator('.event-detail-back').getByRole('link', { name: 'Back to results' })).toBeVisible();
  await detailPage.locator('.event-detail-breadcrumb').getByRole('link', { name: 'Back to results' }).click();

  await expect(detailPage).toHaveURL(/\/en\/find-races\/\?year=2026&q=Ro%C5%BEnik&region=Osrednjeslovenska&surface=trail&sort=registration-min&family=1&quick=trail%2Ckids/);
  await expect(detailPage.locator('[data-filter="search"]')).toHaveValue('Rožnik');
  await expect(detailPage.locator('[data-filter="region"]')).toHaveValue('Osrednjeslovenska');
  await expect(detailPage.locator('[data-filter="surface"]')).toHaveValue('trail');
  await expect(detailPage.locator('[data-filter="sort"]')).toHaveValue('registration-min');
  await expect(detailPage.locator('[data-filter="family"]')).toBeChecked();
  await expect(detailPage.locator('[data-quick-pick="trail"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(detailPage.locator('[data-quick-pick="kids"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(detailPage.locator('[data-search-results]')).toContainText('Rožnik trail');
  await expect(detailPage.locator('[data-search-results]')).not.toContainText('Maribor Road 5K');
});

test('@smoke preserves the 2027 Slovenian finder year and filters through detail navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const masterRaces = {
    '2026': races2026,
    '2027': [
      race('20', '2027-07-31', 'K24 Ultra Trail', 'Črna na Koroškem', 'Koroška', 'trail', '100', ''),
      race('201', '2027-05-01', 'Koper Spring Run', 'Koper', 'Obalno-kraška', 'cesta', '10', '')
    ]
  };
  await mockFinderApis(page, masterRaces);
  await page.goto('/iskalnik-tekov/?year=2027&q=K24&region=Koro%C5%A1ka&surface=trail&distance=ultra&quick=trail');
  await expect(page.locator('[data-result-count]')).toHaveText('1 dogodek');
  await page.locator('.search-event-title-link').click();
  await expect(page).toHaveURL(/\/tek\/2027\/r000020-k24-ultra-trail\/\?from=/);
  const back = page.locator('.event-detail-breadcrumb').getByRole('link', { name: 'Nazaj na rezultate' });
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(back).toBeInViewport();
    expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await expect(page.locator('.event-detail-back').getByRole('link', { name: 'Nazaj na rezultate' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 900 });
  await back.focus();
  await expect(back).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL(/\/iskalnik-tekov\/\?year=2027&q=K24&region=Koro%C5%A1ka&surface=trail&distance=ultra&quick=trail/);
  await expect(page.locator('[data-filter="search"]')).toHaveValue('K24');
  await expect(page.locator('[data-filter="region"]')).toHaveValue('Koroška');
  await expect(page.locator('[data-filter="surface"]')).toHaveValue('trail');
  await expect(page.locator('[data-filter="distance"]')).toHaveValue('ultra');
  await expect(page.locator('[data-quick-pick="trail"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-mobile-filter-panel]')).not.toHaveAttribute('open', '');
  await expect(page.locator('[data-active-filters]')).toBeVisible();
  await expect(page.locator('[data-search-results]')).toContainText('K24 Ultra Trail');
  await expect(page.locator('[data-search-results]')).not.toContainText('Koper Spring Run');
});

test('keeps direct and unsafe detail visits on the year-aware finder fallback', async ({ page }) => {
  for (const config of [
    { profile: '/en/races/2026/r000123-roznik-trail/', finder: '/en/find-races/', label: 'Race finder', footerLabel: 'Back to race finder', contextualLabel: 'Back to results' },
    { profile: '/tek/2026/r000123-roznik-trail/', finder: '/iskalnik-tekov/', label: 'Iskalnik tekov', footerLabel: 'Nazaj na iskalnik tekov', contextualLabel: 'Nazaj na rezultate' }
  ]) {
    for (const from of ['', `https://evil.example${config.finder}?q=secret`, `${config.finder}?year=2027`]) {
      await page.goto(from ? `${config.profile}?from=${encodeURIComponent(from)}` : config.profile);
      await expect(page.getByRole('link', { name: config.contextualLabel, exact: true })).toHaveCount(0);
      await expect(page.locator('.event-detail-breadcrumb').getByRole('link', { name: config.label, exact: true })).toHaveAttribute('href', `${config.finder}?year=2026`);
      await expect(page.locator('.event-detail-back').getByRole('link', { name: config.footerLabel, exact: true })).toHaveAttribute('href', `${config.finder}?year=2026`);
    }
  }
});


test('supports Back/Forward URL restoration without duplicate search analytics', async ({ page }) => {
  const analytics = await mockFinderApis(page);
  await page.goto('/en/find-races/?q=Ljubljana');
  await expect(page.locator('[data-result-count]')).toContainText(/race/i);

  const searchEventsBeforeNavigation = analytics.filter((event: any) => event.event_type === 'search_performed').length;

  await page.evaluate(() => {
    window.history.pushState({}, '', '/en/find-races/?q=Ljubljana&distance=over-5-to-10');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

  await expect(page.locator('[data-filter="search"]')).toHaveValue('Ljubljana');
  await expect(page.locator('[data-filter="distance"]')).toHaveValue('over-5-to-10');
  await expect(chip(page, 'q')).toContainText('Ljubljana');
  await expect(chip(page, 'distance', 'over-5-to-10')).toContainText('Over 5 to 10 km');
  await expect(page.locator('[data-search-results]')).toContainText('Ljubljana 10K Trail');

  await page.goBack();
  await expect(page.locator('[data-filter="search"]')).toHaveValue('Ljubljana');
  await expect(page.locator('[data-filter="distance"]')).toHaveValue('all');
  await expect(chip(page, 'distance', 'over-5-to-10')).toHaveCount(0);

  await page.goForward();
  await expect(page.locator('[data-filter="distance"]')).toHaveValue('over-5-to-10');
  await expect(chip(page, 'distance', 'over-5-to-10')).toContainText('Over 5 to 10 km');

  await expect.poll(() => analytics.filter((event: any) => event.event_type === 'search_performed').length).toBe(searchEventsBeforeNavigation);
});

test('keeps Races for me private while emitting only safe personalized analytics', async ({ page }) => {
  const analytics = await mockFinderApis(page);
  await page.goto('/en/find-races/?q=Ljubljana');
  await expect(page.locator('[data-result-count]')).toContainText(/race/i);
  await expect(page.locator('.search-event-card').first()).toHaveAttribute('data-analytics-placement', 'finder_results');
  await page.getByRole('button', { name: 'Set preferences' }).click();
  await page.locator('[data-preference-distance="over-5-to-10"]').check();
  await page.locator('[data-preference-surface="trail"]').check();
  await page.locator('[data-save-preferences]').click();
  await expect(page.locator('[data-filter="sort"]')).toHaveValue('my-races');
  await expect(page).not.toHaveURL(/my-races/);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('stkRacePreferencesV1') ?? '')).toContain('over-5-to-10');
  await expect(page.locator('.search-event-card').first()).toHaveAttribute('data-analytics-placement', 'personalized_results');
  await expect.poll(() => analytics.filter((event: any) => event.event_type === 'preference_mode_activated').length).toBe(1);
  const activation = analytics.find((event: any) => event.event_type === 'preference_mode_activated') as any;
  expect(activation).toEqual({
    event_type: 'preference_mode_activated',
    page_path: '/en/find-races/',
    language: 'en',
    user_agent_group: 'desktop',
    placement: 'personalized_results'
  });
  const personalizedCard = page.locator('.search-event-card').first();
  await personalizedCard.locator('[data-saved-race-button]').click();
  await personalizedCard.locator('[data-saved-race-button]').click();
  for (const selector of ['.search-event-title-link', 'a[href="https://example.com/register"]']) {
    const link = personalizedCard.locator(selector);
    await link.evaluate((element) => element.addEventListener('click', (event) => event.preventDefault(), { once: true }));
    await link.click();
  }
  for (const eventType of ['race_saved', 'race_unsaved', 'event_card_clicked', 'external_link_clicked']) {
    await expect.poll(() => analytics.find(event => typeof event === 'object' && event !== null && 'event_type' in event && event.event_type === eventType)).toMatchObject({ placement: 'personalized_results' });
  }
  await expect.poll(() => analytics.find((event: any) => event.event_type === 'personalized_results_used')).toBeTruthy();
  const personalized = analytics.find((event: any) => event.event_type === 'personalized_results_used') as any;
  expect(personalized.filters_json).not.toContain('Ljubljana');
  expect(personalized.filters_json).not.toContain('over-5-to-10');
});

test('tracks each real preference activation once without page-load, edit, render, filter, deactivation or reset false positives', async ({ page }) => {
  await seedStoredPreferences(page, true);
  const analytics = await mockFinderApis(page);
  await page.goto('/en/find-races/');
  await expect(page.locator('.search-event-card').first()).toHaveAttribute('data-analytics-placement', 'personalized_results');
  expect(analytics.filter((event: any) => event.event_type === 'preference_mode_activated')).toHaveLength(0);

  await page.goto('/iskalnik-tekov/?year=2027');
  await expect(page.locator('.search-event-card').first()).toHaveAttribute('data-analytics-placement', 'personalized_results');
  expect(analytics.filter((event: any) => event.event_type === 'preference_mode_activated')).toHaveLength(0);
  await page.goto('/en/find-races/');

  await page.getByRole('button', { name: 'Edit' }).click();
  await page.locator('[data-save-preferences]').click();
  await page.locator('[data-filter="region"]').selectOption('Osrednjeslovenska');
  await page.reload();
  await expect(page.locator('.search-event-card').first()).toHaveAttribute('data-analytics-placement', 'personalized_results');
  expect(analytics.filter((event: any) => event.event_type === 'preference_mode_activated')).toHaveLength(0);

  await page.getByRole('button', { name: 'Show all races' }).click();
  await expect(page.locator('.search-event-card').first()).toHaveAttribute('data-analytics-placement', 'finder_results');
  expect(analytics.filter((event: any) => event.event_type === 'preference_mode_activated')).toHaveLength(0);

  await page.getByRole('button', { name: 'Show races for me' }).click();
  await expect.poll(() => analytics.filter((event: any) => event.event_type === 'preference_mode_activated').length).toBe(1);
  await expect(page.locator('.search-event-card').first()).toHaveAttribute('data-analytics-placement', 'personalized_results');

  await page.locator('[data-filter="sort"]').selectOption('date');
  await page.locator('[data-filter="sort"]').selectOption('my-races');
  await expect.poll(() => analytics.filter((event: any) => event.event_type === 'preference_mode_activated').length).toBe(2);

  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('button', { name: 'Reset preference' }).click();
  expect(analytics.filter((event: any) => event.event_type === 'preference_mode_activated')).toHaveLength(2);
});



test('uses a desktop sidebar with separate results column and toolbar sort', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openFinder(page, '/en/find-races/', 'en');
  await expect(page.locator('.finder-workspace')).toBeVisible();
  await expect(page.locator('.finder-sidebar')).toBeVisible();
  await expect(page.locator('.finder-results-column')).toBeVisible();
  await expect(page.locator('.finder-results-toolbar [data-filter="sort"]')).toBeVisible();
  await expect(page.locator('[data-mobile-filter-panel]')).toHaveAttribute('open', '');
  await expect(page.locator('[data-mobile-filter-panel] > summary')).not.toBeVisible();
  await expect(page.locator('[data-filter="month"]')).toBeVisible();
  const sidebar = await page.locator('.finder-sidebar').boundingBox();
  const results = await page.locator('.finder-results-column').boundingBox();
  expect(sidebar).toBeTruthy();
  expect(results).toBeTruthy();
  expect(sidebar!.width).toBeGreaterThanOrEqual(280);
  expect(sidebar!.width).toBeLessThanOrEqual(340);
  expect(results!.x).toBeGreaterThan(sidebar!.x + sidebar!.width - 1);
});

test('stacks finder workspace on mobile without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await openFinder(page, '/en/find-races/', 'en');
  const sidebar = await page.locator('.finder-sidebar').boundingBox();
  const results = await page.locator('.finder-results-column').boundingBox();
  expect(sidebar).toBeTruthy();
  expect(results).toBeTruthy();
  expect(results!.y).toBeGreaterThan(sidebar!.y);
  await expect(page.locator('[data-filter="search"]')).toBeVisible();
  await expect(page.locator('[data-mobile-filter-panel]')).not.toHaveAttribute('open', '');
  await expect(page.locator('[data-filter="month"]')).not.toBeVisible();
  await expect(page.locator('#results-title')).toBeVisible();
  await expect(page.locator('[data-search-results] .event-card').first()).toBeVisible();
  const firstCard = await page.locator('[data-search-results] .event-card').first().boundingBox();
  expect(firstCard).toBeTruthy();
  expect(firstCard!.y).toBeLessThan(1000);
  await expect(page.locator('[data-more-filters]')).not.toHaveAttribute('open', '');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);

  await page.setViewportSize({ width: 768, height: 900 });
  await expect(page.locator('[data-mobile-filter-panel]')).not.toHaveAttribute('open', '');
  await expect(page.locator('[data-filter="month"]')).not.toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
});

test('keeps mobile filters accessible while active filters stay beside results in SL and EN', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  for (const [path, filterLabel, quickLabel] of [
    ['/iskalnik-tekov/', 'Filtri', 'S traso'],
    ['/en/find-races/', 'Filters', 'With route']
  ] as const) {
    await openFinder(page, path);
    const mobileFilters = page.locator('[data-mobile-filter-panel]');
    const mobileSummary = mobileFilters.locator(':scope > summary');
    await expect(mobileSummary).toContainText(filterLabel);
    await mobileSummary.click();
    await expect(mobileFilters).toHaveAttribute('open', '');
    await expect(mobileFilters.locator('[data-filter="month"]')).toBeVisible();
    await expect(mobileFilters.getByRole('button', { name: quickLabel })).not.toBeVisible();

    const moreFilters = mobileFilters.locator('[data-more-filters]');
    await moreFilters.locator('summary').click();
    await expect(moreFilters.locator('dialog:modal')).toBeVisible();
    await expect(moreFilters.locator('[data-filter="surface"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(moreFilters.locator('summary')).toBeFocused();
    await expect(moreFilters.locator('[data-filter="surface"]')).not.toBeVisible();

    await moreFilters.locator('summary').click();
    await mobileFilters.locator('[data-quick-pick="route"]').click();
    await expect(page).toHaveURL(/quick=route/);
    await moreFilters.locator('[data-close-advanced-dialog]').last().click();
    await expect(mobileSummary).toContainText('(1)');
    await mobileSummary.click();
    await expect(mobileFilters).not.toHaveAttribute('open', '');
    await expect(chip(page, 'quick', 'route')).toBeVisible();
    await page.locator('[data-active-filters] [data-clear-filters]').click();
    await expect(page).not.toHaveURL(/quick=route/);
    await expect(page.locator('[data-active-filters]')).not.toBeVisible();
    await expect(mobileSummary).not.toContainText('(1)');
  }
});

test('resets advanced mobile filters without clearing primary filters or closing the sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openFinder(page, '/en/find-races/?month=08&distance=up-to-5&fee=20&quick=trail', 'en');
  const panel = page.locator('[data-mobile-filter-panel]');
  const mobile = panel.locator(':scope > summary');
  const more = panel.locator('[data-more-filters]');
  const trigger = more.locator(':scope > summary');
  await expect(mobile).toContainText('(4)');
  await mobile.click();
  await trigger.click();
  const sheet = more.locator('dialog:modal');
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Clear additional filters' }).click();
  await expect(sheet).toBeVisible();
  await expect(page).not.toHaveURL(/fee=/);
  await expect(page).toHaveURL(/month=08.*distance=up-to-5.*quick=trail/);
  await sheet.getByRole('button', { name: 'Show races' }).click();
  await expect(trigger).toBeFocused();
  await mobile.click();
  await expect(panel).not.toHaveAttribute('open', '');
  await expect(chip(page, 'month', '08')).toBeVisible();
  await expect(chip(page, 'distance', 'up-to-5')).toBeVisible();
  await expect(chip(page, 'quick', 'trail')).toBeVisible();
});

test('shows primary filters and keeps optional filters in one disclosure', async ({ page }) => {
  await openFinder(page, '/iskalnik-tekov/', 'sl');
  await expect(page.locator('[data-filter="search"]')).toBeVisible();
  await expect(page.locator('.finder-primary-filters [data-filter="month"]')).toBeVisible();
  await expect(page.locator('.finder-primary-filters [data-filter="region"]')).toBeVisible();
  await expect(page.locator('.finder-primary-filters [data-filter="distance"]')).toBeVisible();
  const more = page.locator('[data-more-filters]');
  await expect(more).not.toHaveAttribute('open', '');
  await expect(more.locator('[data-filter="surface"]')).not.toBeVisible();
  await more.locator('summary').click();
  await expect(more.locator('[data-filter="surface"]')).toBeVisible();
  await expect(more.locator('[data-filter="registration-fee"]')).toBeVisible();
  await expect(more.locator('[data-filter="deadline"]')).toBeVisible();
  await expect(more.locator('[data-filter="sort"]')).toHaveCount(0);
  await expect(page.locator('.finder-results-toolbar [data-filter="sort"]')).toBeVisible();
  await expect(more.locator('[data-filter="family"]')).toBeVisible();
  await expect(more.locator('[data-filter="route"]')).toBeVisible();
  await expect(more.locator('[data-filter="elevation"]')).toBeVisible();
  await more.locator('[data-filter="registration-fee"]').selectOption('20');
  await expect(page).toHaveURL(/fee=20/);
  await expect(more.locator('summary')).toContainText('Več filtrov (1)');
  await expect(chip(page, 'fee', '20')).toContainText('Do 20 €');
  await more.locator('summary').click();
  await expect(more).not.toHaveAttribute('open', '');
  await expect(page.locator('[data-filter="registration-fee"]')).toHaveValue('20');
});

test('deduplicates secondary race actions by destination URL', async ({ page }) => {
  await openFinder(page, '/en/find-races/?q=Celje', 'en');
  const sameUrlCard = page.locator('.search-event-card').filter({ hasText: 'Celje City Run' });
  await sameUrlCard.locator('.search-event-more-menu summary').click();
  const sameMenu = sameUrlCard.locator('.search-event-more-menu-options');
  const official = sameMenu.getByRole('link', { name: 'Official info' });
  await expect(official).toHaveCount(1);
  await expect(official).toHaveAttribute('href', 'https://example.com/notice');
  await expect(official).toHaveAttribute('data-analytics-link-type', 'razpis');
  await expect(sameMenu.getByRole('link', { name: 'Route' })).toHaveCount(0);

  await page.goto('/en/find-races/?q=Ljubljana');
  await expect(page.locator('[data-result-count]')).toContainText(/race/i);
  const differentUrlCard = page.locator('.search-event-card').filter({ hasText: 'Ljubljana 10K Trail' });
  await differentUrlCard.locator('.search-event-more-menu summary').click();
  const differentMenu = differentUrlCard.locator('.search-event-more-menu-options');
  await expect(differentMenu.getByRole('link', { name: 'Official info' })).toHaveCount(1);
  await expect(differentMenu.getByRole('link', { name: 'Route' })).toHaveCount(1);
  await expect(differentMenu.getByRole('link', { name: 'Route' })).toHaveAttribute('href', 'https://example.com/route-ljubljana');
});

test('tracks localized finder registration links with the compatible writer contract', async ({ page }) => {
  for (const [path, language] of [['/iskalnik-tekov/?q=Ljubljana', 'sl'], ['/en/find-races/?q=Ljubljana', 'en']] as const) {
    const analytics = await mockFinderApis(page);
    await page.goto(path);
    await expect(page.locator('[data-result-count]')).toContainText(language === 'en' ? /race/i : /dogodek|tek/i);
    const registration = page.locator('.search-event-card a[href="https://example.com/register"]').first();
    await registration.evaluate((link) => link.addEventListener('click', (event) => event.preventDefault(), { once: true }));
    await registration.click();
    await expect.poll(() => analytics.find((event: any) => event.action_type === 'prijava')).toBeTruthy();
    const payload = analytics.find((event: any) => event.action_type === 'prijava') as any;
    expect(payload).toMatchObject({
      event_type: 'external_link_clicked', language, event_id: '101', event_year: '2026', event_key: '2026:101',
      target_url: 'https://example.com/register', target_domain: 'example.com', placement: 'finder_results'
    });
  }
});

test('shows only the no-saved-preferences state', async ({ page }) => {
  await openFinder(page, '/en/find-races/', 'en');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator('[data-result-count]')).toContainText(/race/i);
  await expect(page.getByRole('button', { name: 'Set preferences' })).toBeVisible();
  await expect(page.getByText('Choose your preferred distances, surfaces and regions. The information stays only in this browser.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show races for me' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Show all races' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Reset' })).toBeHidden();
  await expect(page.locator('[data-preferences-summary]')).toBeHidden();
  await expect(page.locator('[data-preferences-form]')).toBeHidden();
  const tabbableFormControls = await page.locator('[data-preferences-form] input, [data-preferences-form] button').evaluateAll((controls) => controls.filter((control) => (control as HTMLElement).tabIndex >= 0).length);
  expect(tabbableFormControls).toBe(0);
});

test('shows only the saved inactive race-preferences state', async ({ page }) => {
  await seedStoredPreferences(page, false);
  await openFinder(page, '/en/find-races/', 'en');
  await expect(page.locator('[data-preferences-compact]')).toContainText('Preferences are saved');
  await expect(page.locator('[data-preferences-summary]')).toContainText('5–10 km');
  await expect(page.locator('[data-preferences-summary]')).toContainText('Trail');
  await expect(page.getByRole('button', { name: 'Show races for me' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reset' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Set preferences' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Show all races' })).toBeHidden();
  await expect(page.locator('[data-preferences-form]')).toBeHidden();
});

test('shows only the active race-preferences state', async ({ page }) => {
  await seedStoredPreferences(page, true);
  await openFinder(page, '/en/find-races/', 'en');
  await expect(page.locator('[data-preferences-compact]')).toContainText('Filter by preferences is active');
  await expect(page.locator('[data-preferences-summary]')).toContainText('5–10 km');
  await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show all races' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Set preferences' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Show races for me' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Reset' })).toBeHidden();
  await expect(page.locator('[data-preferences-form]')).toBeHidden();
  await expect(page.locator('[data-filter="sort"]')).toHaveValue('my-races');
});

test('shows only the editing race-preferences state and restores compact state on cancel', async ({ page }) => {
  await seedStoredPreferences(page, false);
  await openFinder(page, '/en/find-races/', 'en');
  const apiBefore = await page.evaluate(() => performance.getEntriesByType('resource').filter((entry) => entry.name.includes('stk-master-api')).length);
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(page.locator('[data-preferences-form]')).toBeVisible();
  await expect(page.locator('[data-preferences-form-heading]')).toBeFocused();
  await expect(page.locator('[data-preferences-state-text]')).toBeHidden();
  await expect(page.locator('[data-preferences-summary]')).toBeHidden();
  await expect(page.locator('[data-preferences-compact]')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Save and show races for me' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel editing' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reset preference' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel editing' }).click();
  await expect(page.locator('[data-preferences-compact]')).toContainText('Preferences are saved');
  await expect(page.getByRole('button', { name: 'Edit' })).toBeFocused();
  const apiAfter = await page.evaluate(() => performance.getEntriesByType('resource').filter((entry) => entry.name.includes('stk-master-api')).length);
  expect(apiAfter).toBe(apiBefore);
});

test('keeps first-time race preferences compact until setup is requested', async ({ page }) => {
  const analytics = await mockFinderApis(page);
  await page.goto('/en/find-races/');
  await expect(page.locator('[data-result-count]')).toContainText(/race/i);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator('[data-preferences-form]')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Set preferences' })).toBeVisible();
  await expect(page.getByText('Choose your preferred distances, surfaces and regions. The information stays only in this browser.')).toHaveCount(1);
  const apiBefore = await page.evaluate(() => performance.getEntriesByType('resource').filter((entry) => entry.name.includes('stk-master-api')).length);
  await page.getByRole('button', { name: 'Set preferences' }).click();
  await expect(page.locator('[data-preferences-form]')).toBeVisible();
  await expect(page.locator('[data-preferences-form-heading]')).toBeFocused();
  await page.locator('[data-preference-distance="over-5-to-10"]').check();
  await page.locator('[data-preference-surface="trail"]').check();
  await page.locator('[data-save-preferences]').click();
  await expect(page.locator('[data-preferences-form]')).toBeHidden();
  await expect(page.locator('[data-preferences-compact]')).toContainText('Filter by preferences is active');
  await expect(page.locator('[data-preferences-summary]')).toContainText('5–10 km');
  await expect(page.locator('[data-preferences-summary]')).toContainText('Trail');
  await expect(page.locator('[data-filter="sort"]')).toHaveValue('my-races');
  await expect(page.getByRole('button', { name: 'Show all races' })).toBeVisible();
  await page.getByRole('button', { name: 'Show all races' }).click();
  await expect(page.locator('[data-preferences-compact]')).toContainText('Preferences are saved');
  await expect(page.getByRole('button', { name: 'Show races for me' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reset' })).toBeVisible();
  await page.getByRole('button', { name: 'Show races for me' }).click();
  await expect(page.locator('[data-filter="sort"]')).toHaveValue('my-races');
  await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(page.locator('[data-preferences-form]')).toBeVisible();
  const apiAfter = await page.evaluate(() => performance.getEntriesByType('resource').filter((entry) => entry.name.includes('stk-master-api')).length);
  expect(apiAfter).toBe(apiBefore);
  expect(analytics.some((event: any) => JSON.stringify(event).includes('over-5-to-10'))).toBeFalsy();
});

test('renders compact race facts and separates primary and secondary actions', async ({ page }) => {
  await openFinder(page, '/en/find-races/?q=Ljubljana', 'en');
  const card = page.locator('.search-event-card').first();
  await expect(card.locator('.search-event-location')).toContainText('Ljubljana · Osrednjeslovenska');
  await expect(card.locator('.search-event-facts')).toContainText('Trail');
  await expect(card.locator('.search-event-facts')).toContainText('10 km');
  await expect(card.locator('.search-event-facts')).toContainText('start 10:00');
  await expect(card.locator('.search-event-primary-actions')).toContainText('Details');
  await expect(card.locator('.search-event-primary-actions')).toContainText('Registration');
  await expect(card.locator('[data-saved-race-button]')).toBeVisible();
  await card.locator('[data-saved-race-button]').click();
  await expect(card.locator('[data-saved-race-button]')).toHaveAttribute('aria-pressed', 'true');
  await expect(card.locator('.search-event-secondary-actions')).toContainText('More');
  await expect(card.locator('.calendar-menu')).toHaveCount(0);
  await expect(card.locator('details.search-event-more-menu')).toHaveCount(1);
  await card.locator('.search-event-more-menu summary').click();
  await expect(card.locator('.search-event-more-menu-options')).toContainText('Google Calendar');
  await expect(card.locator('.search-event-more-menu-options')).toContainText('Apple / iCal');
  await expect(card.locator('.search-event-more-menu-options')).toContainText('Outlook');
  await expect(card.locator('[data-analytics-calendar-type="google"]')).toHaveAttribute('href', /dates=20260815%2F20260816/);
  await expect(card).toHaveAttribute('data-analytics-placement', 'finder_results');
  await expect(card.locator('a[href="https://example.com/register"]')).toHaveCount(1);
  await expect(card.locator('a[href="https://example.com/notice"]')).toHaveCount(1);
});

for (const [language, path] of [['sl', '/iskalnik-tekov/'], ['en', '/en/find-races/']] as const) {
  test(`finder exports an unambiguous start in ${language}`, async ({ page }) => {
    await openFinder(page, `${path}?q=Maribor`, language);
    const card = page.locator('.search-event-card').filter({ hasText: 'Maribor Road 5K' });
    await card.locator('.search-event-more-menu summary').press('Enter');
    await expect(card.locator('[data-analytics-calendar-type="google"]')).toHaveAttribute('href', /dates=20260920T080000Z%2F20260920T090000Z/);
    const ics = await card.locator('[data-analytics-calendar-type="ics"]').getAttribute('href');
    expect(decodeURIComponent(ics!)).toContain('DTSTART:20260920T080000Z');
    await expect(card.locator('[data-analytics-calendar-type="outlook"]')).toHaveAttribute('href', /allday=false/);
  });
}

test('keeps compact finder labels localized in English', async ({ page }) => {
  await openFinder(page, '/en/find-races/', 'en');
  await expect(page.locator('[data-more-filters] summary')).toContainText('More filters');
  await expect(page.getByRole('button', { name: 'Set preferences' })).toBeVisible();
  await expect(page.getByText('Več filtrov')).toHaveCount(0);
  await expect(page.getByText('Nastavite preference')).toHaveCount(0);
  await page.locator('[data-search-results] .search-event-more-menu summary').first().click();
  await expect(page.locator('[data-search-results]')).toContainText('More');
  await expect(page.locator('[data-search-results]')).toContainText('Details');
  await expect(page.locator('[data-search-results]')).toContainText('Google Calendar');
});


for (const language of ['sl', 'en'] as const) {
  for (const year of ['2026', '2027'] as const) {
    test(`matches Slovene carons without widening eligibility or filters (${language}, ${year})`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      page.on('requestfailed', request => {
        // Rapid URL navigations can cancel the previous page's mocked analytics POST.
        if (request.url().startsWith(ANALYTICS_HOST) && request.failure()?.errorText === 'net::ERR_ABORTED') return;
        // Filtering out cards can also cancel their in-flight lazy thumbnails.
        if (request.resourceType() === 'image' && request.failure()?.errorText === 'net::ERR_ABORTED') return;
        errors.push(`${request.url()}: ${request.failure()?.errorText}`);
      });
      page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
      await page.clock.setFixedTime(new Date(`${year}-07-25T10:00:00+02:00`));
      const masterRaces = {
        '2026': [] as ReturnType<typeof race>[],
        '2027': [] as ReturnType<typeof race>[]
      };
      masterRaces[year] = [
        race('901', `${year}-10-24`, 'Čaven Vertikal & Trail', 'Lokavec', 'Goriška', 'trail', '10', ''),
        race('902', `${year}-10-17`, 'Sabotin Trail Evening', 'Šmaver', 'Goriška', 'trail', '10', ''),
        race('903', `${year}-01-01`, 'Čaven pretekli tek', 'Lokavec', 'Goriška', 'trail', '10', ''),
        { ...race('904', `${year}-10-24`, 'Čaven skriti tek', 'Lokavec', 'Goriška', 'trail', '10', ''), vidno_v_javnem_koledarju: 'NE' },
        { ...race('905', `${year}-10-24`, 'Čaven nepotrjeni tek', 'Lokavec', 'Goriška', 'trail', '10', ''), status_dogodka: 'nepotrjeno' },
        race('906', `${year === '2026' ? '2027' : '2026'}-10-24`, 'Čaven drugo leto', 'Lokavec', 'Goriška', 'trail', '10', ''),
        race('907', `${year}-11-24`, 'Road Run', 'Celje', 'Savinjska', 'cesta', '5', 'družinam prijazno')
      ];
      const analytics = await mockFinderApis(page, masterRaces);
      const path = language === 'sl' ? '/iskalnik-tekov/' : '/en/find-races/';
      const input = page.locator('[data-filter="search"]');
      const cards = page.locator('.search-event-card');
      await page.goto(`${path}?${new URLSearchParams({ year, q: 'Caven', month: '10', region: 'Goriška', surface: 'trail' })}`);
      await expect(cards).toHaveCount(1);
      await expect(cards).toContainText('Čaven Vertikal & Trail');
      await expect(input).toHaveValue('Caven');
      await expect(page.locator('a[data-language-switch]').first()).toHaveAttribute('href', /q=Caven/);
      await page.reload();
      await expect(cards).toHaveCount(1);

      for (const query of ['Čaven', 'CAVEN', 'Šmaver', 'Smaver']) {
        await input.fill(query);
        await expect(cards).toHaveCount(1);
        await expect(cards).toContainText(query.toLowerCase().includes('maver') ? 'Sabotin' : 'Čaven');
        await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe(query);
      }
      for (const query of ['Cavet', 'Konjiški otroški tej', 'Konjiški otroški tek', 'Slovenija', 'Bled']) {
        await input.fill(query);
        await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe(query);
        await expect(cards).toHaveCount(0);
        await expect(page.locator('.search-empty-card')).toBeVisible();
      }

      const blockedFilters: Record<string, string>[] = [
        { month: '11' }, { region: 'Savinjska' }, { distance: 'up-to-5' },
        { family: '1' }, { fee: '20' }, { route: '1' }, { quick: 'kids' }
      ];
      for (const blocked of blockedFilters) {
        await page.goto(`${path}?${new URLSearchParams({ year, q: 'Caven', ...blocked })}`);
        const kind = Object.keys(blocked)[0];
        const replacement = kind === 'month' ? '10' : kind === 'distance' ? 'over-5-to-10' : null;
        const action = page.locator(replacement
          ? `.search-empty-card [data-replace-recovery-filter="${kind}"][data-replace-recovery-value="${replacement}"]`
          : `.search-empty-card [data-remove-filter="${kind}"]`);
        await expect(action).toBeVisible();
        await expect(action).toContainText(language === 'sl' ? '1 dogodek' : '1 race');
        await expect(cards).toHaveCount(0);
        await action.click();
        await expect(cards).toHaveCount(1);
        await expect(cards).toContainText('Čaven Vertikal & Trail');
        await expect(input).toHaveValue('Caven');
        await expect.poll(() => new URL(page.url()).searchParams.get('year')).toBe(year);
        if (replacement) await expect.poll(() => new URL(page.url()).searchParams.get(kind)).toBe(replacement);
      }
      await page.goto(`${path}?${new URLSearchParams({ year, q: 'Caven', month: '11', surface: 'cesta' })}`);
      await expect(page.locator('.search-empty-card')).toBeVisible();
      await expect(page.locator('.search-empty-card [data-remove-filter="q"]')).toBeVisible();
      // Dropping only month or surface still gives zero, so neither is suggested.
      await expect(page.locator('.search-empty-card [data-remove-filter="month"], .search-empty-card [data-replace-recovery-filter="month"], .search-empty-card [data-remove-filter="surface"]')).toHaveCount(0);

      // Recovery uses the folded query too, and requires an explicit filter removal.
      await page.goto(`${path}?${new URLSearchParams({ year, q: 'Caven', month: '10', region: 'Goriška', surface: 'cesta' })}`);
      await expect(cards).toHaveCount(0);
      const recovery = page.locator('.search-empty-card [data-remove-filter="surface"]');
      await expect(recovery).toHaveText(language === 'sl' ? 'Odstranite Podlaga: Cesta · 1 dogodek' : 'Remove Surface: Road · 1 race');
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(recovery).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
      }
      await recovery.click();
      await expect(cards).toHaveCount(1);
      await expect(input).toHaveValue('Caven');
      await expect(page.locator('[data-filter="month"]')).toHaveValue('10');
      await expect(page.locator('[data-filter="region"]')).toHaveValue('Goriška');
      await expect.poll(() => new URL(page.url()).searchParams.get('surface')).toBe(null);
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(cards).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
      }
      await input.fill('Čaven');
      await expect.poll(() => analytics.some((event: any) => event.event_type === 'search_performed' && event.search_query === 'Čaven' && event.results_count === 1 && JSON.parse(event.filters_json).search === 'čaven')).toBe(true);
      expect(errors).toEqual([]);
    });
  }
}

for (const { path, label, badge, width } of [
  { path: '/iskalnik-tekov/', label: 'Prikaži tudi pretekle teke', badge: 'Preteklo', width: 390 },
  { path: '/en/find-races/', label: 'Include past races', badge: 'Past', width: 1440 }
]) {
  test(`includes past public races on request and preserves finder behavior at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date('2026-10-15T12:00:00+02:00'));
    const excluded = [
      { ...races2026[0], row: '505', vidno_v_javnem_koledarju: 'NE' },
      { ...races2026[0], row: '506', status_dogodka: 'nepotrjeno' },
      { ...races2026[0], row: '507', datum: '2025-08-15' }
    ];
    const archiveRaces = races2026.map((race) => race.row === '101' ? { ...race, povezava_razpis: race.povezava_prijava } : race);
    await mockFinderApis(page, { '2026': [...archiveRaces, ...excluded], '2027': races2027 });
    let masterRequests = 0;
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.origin === API_HOST && url.pathname === '/') masterRequests++;
    });
    await page.goto(path);
    const toggle = page.locator('[data-filter="past"]');
    const cards = page.locator('.search-event-card');
    const past = cards.filter({ has: page.locator('[data-past-race]') });
    const search = page.locator('[data-filter="search"]');
    const panel = page.locator('[data-mobile-filter-panel]');
    const more = page.locator('[data-more-filters]');
    await expect(page.locator('[data-finder-controls]')).not.toHaveAttribute('inert', '');
    const openAdvanced = () => more.locator('summary').click();
    const closeOnMobile = async () => {
      if (width < 960) await more.locator('[data-close-advanced-dialog]').last().click();
    };
    await expect(toggle).toBeVisible();
    await expect(toggle).not.toBeChecked();
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText('Celje City Run');
    await expect(page.locator('[data-filter="month"] option[value="08"]')).toHaveCount(0);

    await toggle.check();
    await expect(page).toHaveURL(/\?past=1$/);
    await expect(cards).toHaveCount(4);
    await expect(cards.locator('h3')).toHaveText(races2026.map((race) => race.naziv_prireditve));
    await expect(past.locator('[data-past-race]')).toHaveText([badge, badge, badge]);
    await expect(past.locator('[data-analytics-link-type="prijava"], [data-analytics-calendar-type], a[href="https://example.com/register"]')).toHaveCount(0);
    await expect(past.locator('.search-detail-cta')).toHaveCount(3);
    await expect(past.locator('a[href="https://example.com/notice"]')).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    await page.goBack();
    await expect(toggle).not.toBeChecked();
    await expect(cards).toHaveCount(1);
    await page.goForward();
    await expect(toggle).toBeChecked();
    await expect(cards).toHaveCount(4);

    if (width < 960) await panel.locator(':scope > summary').click();
    await page.locator('[data-filter="month"]').selectOption('10');
    await page.locator('[data-filter="region"]').selectOption('Goriška');
    await page.locator('[data-filter="distance"]').selectOption('ultra');
    await search.fill('Soca');
    await expect(cards).toHaveCount(1);
    await expect(past).toContainText('Soča Mountain Ultra');
    await expect(page.locator('[data-result-count]')).toContainText('1');
    await page.locator('[data-copy-link]').click();
    await expect.poll(() => page.evaluate(() => (window as any).__copiedText)).toContain('past=1');
    const detailHref = await past.locator('.search-detail-cta').getAttribute('href');
    expect(new URL(new URL(detailHref!, page.url()).searchParams.get('from')!, page.url()).searchParams.get('past')).toBe('1');

    await page.locator('form .clear-filters-button').click();
    await expect(toggle).not.toBeChecked();
    await expect(page).not.toHaveURL(/past=/);
    await expect(cards).toHaveCount(1);

    await toggle.check();
    await openAdvanced();
    await page.locator('[data-quick-pick="deadlines-soon"]').click();
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText('Celje City Run');
    await expect(past).toHaveCount(0);
    await expect(page.locator('[data-quick-pick="deadlines-soon"]')).toHaveAttribute('aria-pressed', 'true');
    await closeOnMobile();
    await toggle.uncheck();
    await toggle.check();
    if (width < 960) await openAdvanced();
    await expect(page.locator('[data-quick-pick="deadlines-soon"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-quick-pick="deadlines-soon"]').click();
    await expect(cards).toHaveCount(4);
    const advanced = page.locator('[data-filter="day-of-registration"]');

    await expect(past.getByText(/Tudi na dan tekme|Also on race day/)).toHaveCount(0);
    await advanced.check();
    await expect(cards).toHaveCount(0);
    await advanced.uncheck();
    await expect(cards).toHaveCount(4);
    expect(masterRequests).toBe(1);
    await closeOnMobile();

    const languageLink = page.locator('a[data-language-switch]').first();
    const languageHref = await languageLink.getAttribute('href');
    await page.goto(languageHref!);
    await expect(page.locator('[data-filter="past"]')).toBeChecked();
    await expect(cards).toHaveCount(4);
    await page.locator('[data-year-link="2027"]').click();
    await expect(page).toHaveURL(/year=2027&past=1$/);
    await expect(page.locator('[data-filter="past"]')).toBeChecked();
    await expect(cards).toHaveCount(3);
    await expect(past).toHaveCount(0);
    await page.goBack();
    await expect(page.locator('[data-filter="past"]')).toBeChecked();
    await expect(cards).toHaveCount(4);
  });
}

test('nearby controls remain unavailable in public SL/EN Finder even with URL flags', async ({ page }) => {
  await mockFinderApis(page);
  for(const path of ['/iskalnik-tekov/?nearby=1&radius=10', '/en/find-races/?nearby=1&radius=100']) {
    await page.goto(path);
    const panel=page.locator('[data-nearby-panel]');
    await expect(panel).toHaveCount(1);
    await expect(panel).toBeHidden();
    await expect(panel.locator('[data-nearby-fields]')).toHaveAttribute('disabled', '');
    await expect(panel.locator('[data-nearby-apply]')).toBeDisabled();
    await expect(panel.locator('[data-nearby-radius] option')).toHaveText(['10 km','25 km','50 km','100 km']);
    await expect(page.locator('[data-search-results]')).toBeVisible();
    await expect(page).not.toHaveURL(/nearby=1.*year=/);
  }
});

for (const language of ['sl', 'en'] as const) for (const width of [390, 768, 1440]) {
  test(`U14 ${language} card hierarchy, deadlines and keyboard at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const fixtures = [
      { ...races2026[1], naziv_prireditve: 'U14 open' },
      { ...races2026[0], naziv_prireditve: 'U14 expired deadline' },
      { ...races2026[2], naziv_prireditve: 'U14 notice only', povezava_prijava: '' },
      { ...races2026[3], naziv_prireditve: 'U14 no links', povezava_prijava: '', povezava_razpis: '' },
      { ...races2026[2], row: '105', naziv_prireditve: 'U14 invalid', povezava_prijava: 'javascript:alert(1)' },
      { ...races2026[2], row: '106', naziv_prireditve: 'U14 combined', povezava_prijava: 'https://example.com/notice' },
      { ...races2026[2], row: '107', datum: '2026-06-01', naziv_prireditve: 'U14 past' }
    ];
    const analytics = await mockFinderApis(page, { '2026': fixtures, '2027': races2027 });
    await page.route(`${API_HOST}/additional**`, route => route.fulfill({ json: { data: [
      additional('101', '2026-08-15', 'U14 expired deadline', '', '', '2026-07-24', '', '', '', ''),
      // A cheaper-registration deadline must not demote a still-available registration link.
      additional('102', '2026-09-20', 'U14 open', '', '', '', '2026-07-24', '', '', '')
    ] } }));
    const path = language === 'en' ? '/en/find-races/' : '/iskalnik-tekov/';
    await page.goto(`${path}?past=1`);
    const card = (name: string) => page.locator('.search-event-card').filter({ has: page.getByRole('heading', { name, exact: true }) });
    const open = card('U14 open');
    await expect(open.locator('[data-analytics-link-type="prijava"]')).toHaveClass(/button-primary/);
    await expect(card('U14 expired deadline').locator('[data-analytics-link-type="prijava"]')).not.toHaveClass(/button-primary/);
    await expect(card('U14 expired deadline')).toContainText(language === 'en' ? /deadline/i : 'Rok');
    for (const name of ['U14 notice only', 'U14 no links', 'U14 invalid', 'U14 past']) {
      await expect(card(name)).toBeVisible();
      await expect(card(name).locator('.button-primary')).toHaveCount(0);
      await expect(card(name).locator('[data-analytics-link-type="prijava"]')).toHaveCount(0);
    }
    await expect(card('U14 combined').locator('[data-analytics-link-type="prijava"]')).toHaveText(language === 'en' ? 'Official info and registration' : 'Razpis in prijava');
    const details = open.locator('.search-detail-cta');
    await expect(details).toHaveText(language === 'en' ? 'Details' : 'Podrobnosti');
    await expect(details).not.toHaveClass(/button-primary/);
    await expect(details).toHaveAttribute('href', new RegExp(language === 'en' ? '^/en/races/2026/r000102-' : '^/tek/2026/r000102-'));
    for (const control of await open.locator('.search-event-row-actions :is(a,button,summary):visible').all()) {
      const size = await control.boundingBox();
      expect(size!.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const registration = open.locator('[data-analytics-link-type="prijava"]');
    expect((await details.boundingBox())!.y).toBe((await registration.boundingBox())!.y);
    expect((await details.boundingBox())!.x).toBeLessThan((await registration.boundingBox())!.x);
    expect(await details.evaluate(e => getComputedStyle(e).borderColor)).toBe(await card('U14 notice only').locator('.search-detail-cta').evaluate(e => getComputedStyle(e).borderColor));
    const save = open.locator('.race-card-title-row > [data-saved-race-button]');
    await expect(save.locator('svg')).toHaveCount(1);
    expect((await save.boundingBox())!.width).toBeGreaterThanOrEqual(43.999);
    await open.locator('.search-event-title-link').focus();
    await page.keyboard.press('Tab');
    await expect(save).toBeFocused();
    expect(await save.evaluate(el => getComputedStyle(el).outlineStyle)).toBe('solid');
    await page.keyboard.press('Enter');
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => analytics.some((event: any) => event.event_type === 'race_saved')).toBe(true);
    await open.screenshot({ path: `/tmp/stk-u14-${language}-${width}.png` });
    await page.reload();
    await expect(card('U14 open').locator('[data-saved-race-button]')).toHaveAttribute('aria-pressed', 'true');
    await card('U14 notice only').locator('.search-event-more-menu summary').press('Enter');
    await expect(card('U14 notice only').locator('[data-analytics-link-type="razpis"]')).toBeVisible();
  });
}


for (const { path, language } of [{ path: '/iskalnik-tekov/', language: 'sl' }, { path: '/en/find-races/', language: 'en' }] as const) {
  for (const width of [390, 1440]) {
    test(`nearby distance recovery keeps year and region: ${language} ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openFinder(page, path + '?year=2026&region=Podravska&distance=over-5-to-10', language);
      const replacement = page.locator('[data-replace-recovery-filter="distance"]');
      await expect(replacement).toHaveAttribute('data-replace-recovery-value', 'up-to-5');
      await expect(replacement).toContainText(language === 'sl' ? '1 dogodek' : '1 race');
      expect(new URL(page.url()).searchParams.get('distance')).toBe('over-5-to-10');
      await replacement.click();
      await expect(page.locator('.search-event-card')).toHaveCount(1);
      expect(new URL(page.url()).searchParams.get('distance')).toBe('up-to-5');
      expect(new URL(page.url()).searchParams.get('region')).toBe('Podravska');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }
}

for (const fail of [false, true]) {
  test(`2027 finder settles Additional before a delayed Master (failure=${fail})`, async ({ page }) => {
    const gate = deferred();
    const errors: string[] = [];
    const calls: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
    await page.route(`${API_HOST}/**`, async route => {
      const url = new URL(route.request().url());
      calls.push(url.pathname + url.search);
      if (url.pathname === '/additional') {
        return fail ? route.abort() : route.fulfill({ json: { data: additional2027 } });
      }
      await gate.promise;
      return route.fulfill({ json: { data: races2027 } });
    });
    try {
      await page.goto('/en/find-races/?year=2027&fee=20');
      await expect.poll(() => calls.slice().sort()).toEqual(['/?year=2027', '/additional?year=2027']);
      await expect(page.locator('[data-finder-controls]')).toHaveAttribute('inert', '');
    } finally {
      gate.resolve();
    }
    await expect(page.locator('[data-finder-controls]')).not.toHaveAttribute('inert');
    await expect(page.locator('.search-event-card').first()).toContainText('Koper Spring Run');
    await expect(page.locator('.search-event-card')).toHaveCount(fail ? 3 : 1);
    expect(calls).toHaveLength(2);
    expect(errors).toEqual([]);
  });
}

for (const { path, language, width } of [
  { path: '/iskalnik-tekov/', language: 'sl', width: 390 },
  { path: '/en/find-races/', language: 'en', width: 1440 }
] as const) {
  test(`offers specific date and region alternatives to a dry search: ${language} ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockFinderApis(page, { '2026': races2026, '2027': [
      race('401', '2027-03-13', 'Trail Celje', 'Celje', 'Savinjska', 'trail', '8', ''),
      race('402', '2027-03-20', 'Trail Mozirje', 'Mozirje', 'Savinjska', 'trail', '9', ''),
      race('403', '2027-04-04', 'Trail Maribor', 'Maribor', 'Podravska', 'trail', '7', ''),
      race('404', '2027-03-21', 'Trail Ultra Celje', 'Celje', 'Savinjska', 'trail', '55', '')
    ] });
    await page.goto(`${path}?year=2027&q=Trail&month=03&region=Podravska&surface=trail&distance=over-5-to-10`);
    const empty = page.locator('.search-empty-card');
    const choices = empty.locator('[data-replace-recovery-filter]');
    await expect(choices).toHaveCount(2);
    const regional = empty.locator('[data-replace-recovery-filter="region"]');
    await expect(regional).toHaveAttribute('data-replace-recovery-value', 'Savinjska');
    await expect(regional).toContainText(language === 'sl' ? '2 dogodka' : '2 races');
    await expect(empty.locator('[data-replace-recovery-filter="month"]')).toHaveAttribute('data-replace-recovery-value', '04');
    await expect(chip(page, 'region', 'Podravska')).toBeVisible();
    await regional.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#results-title')).toBeFocused();
    const results = page.locator('.search-event-card');
    await expect(results).toHaveCount(2);
    await expect(results).toContainText(['Trail Celje', 'Trail Mozirje']);
    const params = new URL(page.url()).searchParams;
    expect(Object.fromEntries(params)).toMatchObject({ year: '2027', q: 'Trail', month: '03', region: 'Savinjska', surface: 'trail', distance: 'over-5-to-10' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.goBack();
    await expect(regional).toBeVisible();
    await expect(chip(page, 'region', 'Podravska')).toBeVisible();
  });
}

for (const language of ['sl', 'en'] as const) for (const width of [320, 1440]) {
  test(`keeps finder facts quieter than actions and shows one family label: ${language} ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const path = language === 'sl' ? '/iskalnik-tekov/' : '/en/find-races/';
    const familyOnly = { ...races2026[1], opombe_javne: 'družinam prijazno' };
    await mockFinderApis(page, { '2026': [races2026[0], familyOnly, races2026[2]], '2027': races2027 });
    await page.route(`${API_HOST}/additional**`, route => route.fulfill({ json: { data: additional2026.slice(0, 2) } }));
    await page.clock.setFixedTime(new Date('2026-07-26T09:00:00Z'));
    await page.goto(`${path}?year=2026`);
    const cards = page.locator('.search-event-card');
    const kids = cards.filter({ hasText: 'Ljubljana 10K Trail' });
    const badge = kids.locator('.search-event-family-badge');
    await expect(badge).toHaveText(language === 'sl' ? 'Otroški teki' : 'Kids’ races');
    await expect(kids.locator('.pill-family, .event-chip-additional-family')).toHaveCount(1);
    await expect(cards.filter({ hasText: 'Maribor Road 5K' }).locator('.search-event-family-badge')).toHaveText(language === 'sl' ? 'Družinam prijazno' : 'Family-friendly');
    await expect(cards.filter({ hasText: 'Soča Mountain Ultra' }).locator('.event-additional-chips, .search-event-family-badge')).toHaveCount(0);

    const facts = kids.locator('.event-additional-chips > span');
    await expect(facts.nth(0)).toContainText(language === 'sl' ? 'Startnina' : 'Entry fee');
    await expect(facts.nth(1)).toHaveText('+450 m');
    await expect(facts.nth(0).locator('svg')).toHaveAttribute('aria-hidden', 'true');
    await expect(facts.nth(1).locator('svg')).toHaveAttribute('aria-hidden', 'true');
    await expect(facts.nth(0)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(kids.locator('.search-detail-cta')).toHaveCSS('border-top-color', 'rgb(52, 96, 105)');
    const more = kids.locator('.search-event-more-menu > summary');
    await expect(more).toHaveCSS('border-top-color', 'rgb(113, 142, 145)');
    await more.press('Enter');
    await expect(kids.locator('.search-event-more-menu [data-analytics-link-type="razpis"]')).toBeVisible();
    await expect(kids.locator('.search-event-more-menu [data-analytics-calendar-type="ics"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const path of ['/iskalnik-tekov/', '/en/find-races/']) for (const width of [320, 390, 1440]) {
  test(`${path} aligns a decorative STK mark and date at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const event = race('998', '2026-09-20', 'Primer brez slike', 'Skorba', 'Podravska', 'cesta', '5', '');
    await mockFinderApis(page, { '2026': [event], '2027': [] });
    await page.goto(`${path}?year=2026&q=Skorba`);
    const card = page.locator('[data-search-results] .search-event-card').first();
    await expect(card.locator('h3')).toHaveText('Primer brez slike');
    const mark = card.locator('.finder-race-mark');
    await expect(mark).toHaveAttribute('aria-hidden', 'true');
    await expect(card.locator('time')).toHaveAttribute('datetime', '2026-09-20');
    await expect(card.locator('h3 a')).toHaveAttribute('href', /r000998-/);
    const box = (await mark.boundingBox())!;
    const date = (await card.locator('time').boundingBox())!;
    expect(Math.abs(box.width - box.height)).toBeLessThan(1);
    expect(box.x + box.width).toBeLessThanOrEqual(date.x + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const lang of ['sl', 'en'] as const) test(`preserves Show more and exact clicked race position on ${lang} finder Back`, async ({ page }) => {
  const finder = lang === 'sl' ? '/iskalnik-tekov/' : '/en/find-races/';
  await page.setViewportSize({ width: lang === 'sl' ? 390 : 1440, height: 844 });
  const before = Array.from({ length: 34 }, (_, index) => race(String(300 + index), '2027-01-02', `Trail warmup ${String(index).padStart(2, '0')}`, 'Bovec', 'Goriška', 'trail', '10', ''));
  const real = race('20', '2027-07-31', 'K24 Ultra Trail', 'Črna na Koroškem', 'Koroška', 'trail', '100', '');
  await mockFinderApis(page, { '2026': races2026, '2027': [...before, real] });
  await page.goto(`${finder}?year=2027&surface=trail`);
  await expect(page.locator('.search-event-card')).toHaveCount(30);
  await page.locator('[data-show-more]').click();
  await expect(page.locator('.search-event-card')).toHaveCount(35);
  const clicked = page.locator('.search-event-title-link').filter({ hasText: 'K24 Ultra Trail' });
  await clicked.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const top = await clicked.evaluate(el => el.getBoundingClientRect().top);
  await clicked.click();
  const back = page.locator('.context-back-nav .context-back-link');
  await expect(back).toHaveText(lang === 'sl' ? /Nazaj na rezultate/ : /Back to results/);
  await expect(back).toHaveAttribute('data-context-back-active', 'true');
  await back.click();
  await expect(page).toHaveURL(new RegExp(`${finder}\\?year=2027&surface=trail$`));
  await expect(page.locator('.search-event-card')).toHaveCount(35);
  await expect(page.locator('[data-filter="surface"]')).toHaveValue('trail');
  await expect.poll(async () => Math.abs(await clicked.evaluate(el => el.getBoundingClientRect().top) - top)).toBeLessThan(35);
});


for (const { path, width, lang } of [
  { path: '/iskalnik-tekov/', width: 390, lang: 'sl' },
  { path: '/en/find-races/', width: 1440, lang: 'en' }
]) {
  test(`verified results scope and card actions ${lang} ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date('2026-03-01T10:00:00+01:00'));
    const verified = race('7', '2026-01-10', 'Knap trail 2026 (Slovenski zimski trail)', 'Trbovlje', 'Zasavska', 'trail', '10', '');
    const another = race('25', '2026-02-14', 'Parenzana Ultra Trail', 'Portorož', 'Obalno-kraška', 'trail', '10', '');
    const mismatch = race('22', '2026-02-08', 'Wrong edition', 'Solkan', 'Goriška', 'trail', '10', '');
    const future = race('99', '2026-04-04', 'Future race', 'Kranj', 'Gorenjska', 'trail', '10', '');
    await mockFinderApis(page, { '2026': [verified, another, mismatch, future], '2027': races2027 });
    await page.route('**/api/site-event', r => r.fulfill({ status: 204, body: '' }));
    await page.goto(path + '?year=2026&results=1');
    const cards = page.locator('.search-event-card');
    const results = page.locator('[data-filter="results"]');
    const past = page.locator('[data-filter="past"]');
    await expect(results).toBeChecked();
    await expect(past).toBeChecked();
    await expect(cards).toHaveCount(2);
    await expect(cards.locator('[data-official-results]')).toHaveCount(2);
    const link = cards.filter({ hasText: 'Knap trail' }).locator('a[data-analytics-link-type="official_results_click"]');
    await expect(link).toHaveAttribute('href', 'https://my.raceresult.com/357451/results');
    await expect(link).toHaveAttribute('data-analytics-placement', 'finder_results');
    await expect(cards.locator('[data-analytics-link-type="prijava"]')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await results.uncheck();
    await expect(page).toHaveURL(/past=1$/);
    await expect(cards).toHaveCount(4);
    await expect(cards.locator('[data-official-results]')).toHaveCount(2);
    await past.uncheck();
    await expect(cards).toHaveCount(1);
    await expect(cards.locator('[data-official-results]')).toHaveCount(0);
    await results.check();
    await expect(cards).toHaveCount(2);
    await page.reload();
    await expect(results).toBeChecked();
    await expect(cards).toHaveCount(2);
    await page.goto(path + '?year=2027&results=1');
    await expect(results).toBeChecked();
    await expect(cards).toHaveCount(0);
    await expect(page.locator('[data-search-status]')).toContainText(lang === 'en' ? 'No verified results' : 'še ni preverjenih rezultatov');
  });
}

for (const width of [390, 1440]) {
  test(`English surface labels preserve raw Finder and planner filters at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
    await mockFinderApis(page, { '2026': races2026, '2027': [
      race('241', '2027-04-04', 'Track test race', 'Koper', 'Obalno-kraška', 'stadion', '10', ''),
      race('242', '2027-04-25', 'Mountain trail test race', 'Kranj', 'Gorenjska', 'gorski/trail', '10', ''),
      race('243', '2027-05-09', 'Mountain test race', 'Kranj', 'Gorenjska', 'gorski', '10', '')
    ] });
    await page.goto('/en/find-races/?year=2027&surface=stadion');
    const filter = page.locator('[data-filter="surface"]');
    await expect(filter.locator('option[value="stadion"]')).toHaveText('Track');
    await expect(filter.locator('option[value="gorski/trail"]')).toHaveText('Mountain/trail');
    await expect(filter).toHaveValue('stadion');
    const cards = page.locator('[data-search-results] .search-event-card');
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('Track test race');
    await expect(chip(page, 'surface', 'stadion')).toContainText('Track');
    await expect(page).toHaveURL(/surface=stadion/);

    await page.goto('/en/my-races/?view=planner&plannerFrom=finder&year=2027&surface=stadion');
    const planner = page.locator('#my-races-planner-panel');
    await expect(planner.locator('.sp-choices summary')).toContainText('Track');
    const plannerSurface = planner.locator('select[name="surface"]');
    await expect(plannerSurface.locator('option[value="stadion"]')).toHaveText('Track');
    await expect(plannerSurface.locator('option[value="gorski/trail"]')).toHaveText('Mountain/trail');
    await expect(plannerSurface.locator('option[value="gorski"]')).toHaveText('Mountain');
    await expect(plannerSurface).toHaveValue('stadion');

    await page.goto('/iskalnik-tekov/?year=2027&surface=stadion');
    await expect(page.locator('[data-filter="surface"] option[value="stadion"]')).toHaveText('Stadion');
    await expect(page.locator('[data-filter="surface"]')).toHaveValue('stadion');
    await expect(page.locator('[data-search-results] .search-event-card')).toHaveCount(1);
  });
}

// Regression for an explicit race name plus wrong month: the named match stays first.
for (const [path, language] of [['/iskalnik-tekov/', 'sl'], ['/en/find-races/', 'en']] as const) {
  test(`named race intent comes before broad text removal (${language})`, async ({ page }) => {
    await mockFinderApis(page, { '2026': races2026, '2027': [
      race('401', '2027-03-13', 'Trail Celje', 'Celje', 'Savinjska', 'trail', '8', ''),
      race('402', '2027-03-20', 'Trail Mozirje', 'Mozirje', 'Savinjska', 'trail', '9', ''),
      race('403', '2027-08-04', 'Bled Family Run', 'Bled', 'Gorenjska', 'cesta', '7', '')
    ] });
    await page.goto(`${path}?year=2027&q=Bled&month=03`);
    const buttons = page.locator('.search-empty-card [data-recovery-actions] button');
    await expect(buttons).toHaveCount(2);
    await expect(buttons.nth(0)).toHaveAttribute('data-remove-filter', 'month');
    await expect(buttons.nth(1)).toHaveAttribute('data-remove-filter', 'q');
    await buttons.nth(0).click();
    await expect(page.locator('.search-event-card')).toHaveCount(1);
    await expect(page.locator('.search-event-card')).toContainText('Bled Family Run');
    expect(new URL(page.url()).searchParams.get('q')).toBe('Bled');
    expect(new URL(page.url()).searchParams.has('month')).toBe(false);
  });
}

for (const path of ['/en/find-races/', '/iskalnik-tekov/']) {
  test('matches gain and start on the same course ' + path, async ({page}) => {
    const festival = race('289', '2027-06-30', 'Two days', 'Kranj', 'Gorenjska', 'trail', '10;30',
      'Štarti: Dolga | 30 km | 2027-06-30 08:00 | 1700 m+; Kratka | 10 km | 2027-07-01 09:00 | 200 m+');
    await mockFinderApis(page, {'2026':races2026, '2027':[festival, ...races2027]});
    const url = path + '?year=2027&distance=over-5-to-10&month=07&elevation=';
    await page.goto(url + 'max-300');
    const card = page.locator('[data-event-row="289"] [data-course-match]');
    await expect(card).toContainText('Kratka');
    await expect(card).toContainText('200 m+');
    await expect(card).toContainText('09:00');
    const row = page.locator('[data-event-row="289"]');
    await expect(row.locator('time.event-card-date')).toHaveAttribute('datetime','2027-07-01');
    const ics = await row.locator('[data-analytics-calendar-type="ics"]').first().getAttribute('href');
    expect(decodeURIComponent(ics!)).toContain('DTSTART:20270701T070000Z');
    await page.goto(url + 'over-1500');
    await expect(page.locator('[data-search-results] .search-empty-card')).toBeVisible();
    await expect(card).toHaveCount(0);
  });
}
