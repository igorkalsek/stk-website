import races from '../fixtures/family-offers/public-events.json' with { type: 'json' };
import races2027 from '../fixtures/family-offers/public-events-2027.json' with { type: 'json' };
import { expect, test, type Page } from '@playwright/test';

// Public Worker snapshot, 2026-11-04; no live API dependency in regressions.
test.use({ timezoneId: 'America/Los_Angeles' });

type FamilyRace = typeof races[number];
function requiredRace(rows: FamilyRace[], row: number) {
  const race = rows.find(item => item.row === row);
  if (!race) throw new Error(`Missing family fixture row ${row}`);
  return race;
}
const api = 'https://stk-master-api.igor-kalsek.workers.dev';
const velenje = requiredRace(races, 267);
const menges = requiredRace(races, 303);
const extra = (row: number, overrides = {}) => ({ ...velenje, row, naziv_prireditve: `Excluded ${row}`, ...overrides });
const exclusions = [
  extra(901, { status_dogodka: 'neuradno' }),
  extra(902, { vidno_v_javnem_koledarju: 'NE' }),
  extra(903, { datum: '2027-12-05' }),
  extra(904, { opombe_javne: '', opombe: 'Otroški teki.', naziv_prireditve: 'Otroški tek samo v naslovu' }),
  extra(905, { opombe_javne: 'Brezplačna udeležba. Tek na 1 km.' }),
  extra(906, { opombe_javne: 'Ni družinam prijazno. Otroški teki niso predvideni.' }),
  extra(907, { datum: '2025-12-05' })
];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
});

// U07: keep the first real title reachable without hiding any filter.
async function checkCompactLayout(page: Page, width: number, lang: string) {
  const title = page.locator('.search-event-card h3').first();
  await page.evaluate(() => document.fonts.ready);
  if (width === 390) {
    expect(await title.evaluate(el => el.getBoundingClientRect().top + scrollY)).toBeLessThanOrEqual(750);
    const firstOffer = page.locator('.search-event-card').first().locator('.family-note-row');
    await expect(firstOffer).toBeVisible();
    expect(await firstOffer.evaluate(el => el.getBoundingClientRect().top + scrollY)).toBeLessThanOrEqual(800);
    await expect(page.locator('[data-filter="search"]')).toHaveCSS('font-size', '16px');
  }
  const controls = page.locator('[data-search-form] input, [data-search-form] select, [data-search-form] button');
  const boxes = [];
  for (const control of await controls.all()) {
    await expect(control).toBeVisible();
    const box = await control.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    boxes.push(box!);
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    expect(a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height).toBe(true);
  }
  const criteria = page.locator('.family-criteria');
  const summary = criteria.locator('summary');
  await expect(criteria).not.toHaveAttribute('open', '');
  await summary.focus();
  await summary.press('Enter');
  await expect(criteria).toHaveAttribute('open', '');
  await expect(criteria.locator('p').first()).toContainText(lang === 'sl' ? 'Kratka razdalja' : 'A short distance');
  const finder = criteria.getByRole('link');
  await expect(finder).toHaveAttribute('href', lang === 'sl' ? '/iskalnik-tekov/' : '/en/find-races/');
  await summary.press('Tab');
  await expect(finder).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await summary.focus();
  await summary.press('Space');
  await expect(criteria).not.toHaveAttribute('open', '');
  await summary.press('Tab');
  await expect(page.locator('[data-year-link="2026"]')).toBeFocused();
}

for (const lang of ['sl', 'en']) {
  const path = lang === 'sl' ? '/druzinam-prijazni-teki/' : '/en/family-friendly-races/';
  for (const width of [390, 768, 1440]) {
    for (const past of [false, true]) {
      test(`${lang} explicit family offers, filters and links at ${width}px (${past ? 'past fallback' : 'upcoming'})`, async ({ page }) => {
        await page.setViewportSize({ width, height: 1000 });
        // May keeps the adult-only race in range too: it must fail family semantics.
        await page.clock.install({ time: new Date(past ? '2026-12-31T12:00:00+01:00' : '2026-05-01T12:00:00+02:00') });
        const errors: string[] = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.route(`${api}/**`, route => {
          const url = new URL(route.request().url());
          return route.fulfill({ json: { data: url.pathname === '/' ? [...races, ...exclusions] : [] } });
        });
        await page.goto(path);
        const cards = page.locator('.search-event-card');
        await expect(cards.locator('h3')).toHaveText([menges.naziv_prireditve, velenje.naziv_prireditve]);
        await checkCompactLayout(page, width, lang);
        if (past) await expect(page.locator('[data-search-status]')).toContainText(lang === 'sl' ? 'Prikazani so pretekli' : 'Past confirmed public races are shown');
        const card = cards.filter({ hasText: velenje.naziv_prireditve });
        await expect(card.locator('.family-note-row')).toBeVisible();
        await expect(card.locator('h3 a')).toHaveAttribute('href', new RegExp(`^${lang === 'sl' ? '/tek' : '/en/races'}/2026/`));
        await expect(card.locator('a[data-analytics-link-type="prijava"]')).toHaveAttribute('href', velenje.povezava_prijava);
        await expect(card.locator('a[data-analytics-link-type="razpis"]')).toHaveAttribute('href', velenje.povezava_razpis);
        const register = card.locator('a[data-analytics-link-type="prijava"]');
        const notice = card.locator('a[data-analytics-link-type="razpis"]');
        if (past) {
          await expect(register).not.toHaveClass(/button-primary/);
        } else {
          await expect(register).toHaveCSS('background-color', 'rgb(240, 160, 48)');
          await expect(notice).toHaveCSS('background-color', 'rgb(247, 251, 249)');
        }
        await expect(card.locator('.calendar-menu')).toBeVisible();
        await expect(card.locator('[data-saved-race-button]')).toHaveAttribute('data-event-year', '2026');
        await page.locator('[data-filter="search"]').fill('Velenje');
        await expect(cards).toHaveCount(1);
        await page.locator('[data-clear-filters]').first().click();
        await expect(cards).toHaveCount(2);
        for (const [filter, value] of [['month', '11'], ['region', 'Osrednjeslovenska'], ['surface', 'trail']]) {
          await page.locator(`[data-filter="${filter}"]`).selectOption(value);
          await expect(cards).toHaveCount(1);
          await expect(cards.locator('h3')).toHaveText(filter === 'surface' ? velenje.naziv_prireditve : menges.naziv_prireditve);
          await page.locator('[data-clear-filters]').first().click();
        }
        await expect(cards).toHaveCount(2);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        expect(errors).toEqual([]);
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
        if (!past) await page.screenshot({ path: `/tmp/stk-family-${lang}-${width}.png`, fullPage: true });
      });
    }
  }
  test(`${lang} preserves today's cutoff and literal family marker`, async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-04T12:00:00+01:00') });
    await page.route(`${api}/**`, route => route.fulfill({ json: { data: new URL(route.request().url()).pathname === '/' ? [
      ...races, extra(908, { datum: '2026-05-20', naziv_prireditve: 'Past family race' }),
      extra(909, { datum: '2026-11-04', naziv_prireditve: 'Today family race', opombe_javne: 'Družinam prijazno.' })
    ] : [] } }));
    await page.goto(path);
    await expect(page.locator('.search-event-card h3')).toHaveText(['Today family race', menges.naziv_prireditve, velenje.naziv_prireditve]);
  });
  for (const failure of ['http', 'network', 'json']) {
    test(`${lang} API ${failure} failure stays localized and shows no races`, async ({ page }) => {
      await page.route(`${api}/**`, route => failure === 'network' ? route.abort() : route.fulfill({ status: failure === 'http' ? 503 : 200, body: '{', contentType: 'application/json' }));
      await page.goto(`${path}?year=2026`);
      await expect(page.locator('[data-result-count]')).toHaveText(lang === 'sl' ? 'Podatki niso dosegljivi' : 'Data unavailable');
      await expect(page.locator('.search-event-card')).toHaveCount(0);
      await expect(page.locator('[data-search-more]')).toBeHidden();
    });
  }
}

// Explicit expected set from the public snapshot, independent of the production heuristic.
const familyRows2027 = [6, 7, 8, 11, 13, 17, 19, 25, 33, 36, 45, 46, 49, 50];
const family2027 = races2027.filter(race => familyRows2027.includes(race.row))
  .sort((a, b) => a.datum.localeCompare(b.datum) || a.naziv_prireditve.localeCompare(b.naziv_prireditve, 'sl-SI'));
const collision2027 = { ...velenje, datum: '2027-12-05', naziv_prireditve: 'Family collision 2027' };
const invalid2027 = [
  { ...races[0], datum: '2027-05-17' },
  ...exclusions.filter(race => race.row !== 903).map(race => ({ ...race, datum: race.row === 907 ? '2025-12-05' : '2027-12-05' })),
  { ...collision2027, row: 910, datum: '2027-02-30' },
  { ...collision2027, row: 911, datum: '2027-13-01' },
  { ...collision2027, row: 912, datum: '2027-12-05garbage' }
];

for (const lang of ['sl', 'en']) {
  const path = lang === 'sl' ? '/druzinam-prijazni-teki/' : '/en/family-friendly-races/';
  for (const width of [390, 768, 1440]) {
    test(`${lang} 2027 snapshot, filters, year and language at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.clock.install({ time: new Date('2026-11-04T12:00:00+01:00') });
      const requests: string[] = [];
      await page.route(`${api}/**`, route => {
        const url = new URL(route.request().url());
        requests.push(url.pathname + url.search);
        return route.fulfill({ json: { data: url.pathname === '/' ? url.searchParams.get('year') === '2027'
          ? [...races2027, ...races, ...invalid2027] : races : [] } });
      });
      await page.goto(`${path}?year=2027`);
      const cards = page.locator('.search-event-card');
      await expect(cards.locator('h3')).toHaveText(family2027.map(r => r.naziv_prireditve));
      await checkCompactLayout(page, width, lang);
      await expect(page.locator('[data-year-link="2027"]')).toHaveAttribute('aria-current', 'page');
      await expect(page.locator('[data-search-status]')).toContainText('2027');
      expect(requests).toContain('/?year=2027');
      expect(requests).toContain('/additional?year=2027');
      expect(requests).not.toContain('/');
      for (const card of await cards.all()) {
        await expect(card.locator('h3 a')).toHaveAttribute('href', new RegExp(`^${lang === 'sl' ? '/tek' : '/en/races'}/2027/`));
        await expect(card.locator('[data-saved-race-button]')).toHaveAttribute('data-event-year', '2027');
      }
      await page.locator('[data-filter="search"]').fill('nonexistent');
      await expect(cards).toHaveCount(0);
      await expect(page.locator('.search-empty-card')).toContainText('2027');
      await page.locator('[data-clear-filters]').first().click();
      await expect(cards).toHaveCount(14);
      const target = requiredRace(family2027, 19);
      for (const [filter, value] of [['search', 'kraš'], ['month', '03'], ['region', target.regija], ['surface', target.tip_podlage]]) {
        const control = page.locator(`[data-filter="${filter}"]`);
        if (filter === 'search') await control.fill(value); else await control.selectOption(value);
        await expect(cards).toHaveCount(family2027.filter(r => filter === 'search' ? r.naziv_prireditve.toLowerCase().includes(value) : filter === 'month' ? r.datum.slice(5, 7) === value : r[filter === 'region' ? 'regija' : 'tip_podlage'] === value).length);
        await page.locator('[data-clear-filters]').first().click();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await expect(page.locator('footer a').filter({ hasText: lang === 'sl' ? 'English' : 'Slovenščina' })).toHaveAttribute('href', /year=2027/);
      await page.locator('.page-hero').screenshot({ path: `/tmp/stk-family-2027-hero-${lang}-${width}.png` });
      await page.screenshot({ path: `/tmp/stk-family-2027-${lang}-${width}.png`, fullPage: true });
      if (await page.locator('.nav-toggle').isVisible()) await page.locator('.nav-toggle').click();
      await page.locator('[data-language-switch]').click();
      await expect(page).toHaveURL(/year=2027/);
      await expect(cards).toHaveCount(14);
      await page.locator('[data-year-link="2026"]').click();
      await expect(page).toHaveURL(/year=2026/);
      await expect(cards).toHaveCount(2);
      await page.locator('[data-year-link="2027"]').click();
      await expect(cards).toHaveCount(14);
    });
  }

  for (const [instant, year] of [
    ['2026-12-31T22:59:59Z', '2026'],
    ['2026-12-31T23:00:00Z', '2027']
  ]) {
    test(`${lang} Ljubljana default at ${instant} in a different browser timezone`, async ({ page }) => {
      await page.clock.install({ time: new Date(instant) });
      await page.route(`${api}/**`, route => route.fulfill({ json: { data: [] } }));
      await page.goto(path);
      await expect(page.locator(`[data-year-link="${year}"]`)).toHaveAttribute('aria-current', 'page');
      await expect(page.locator('[data-search-status]')).toContainText(year);
      await expect(page.locator('.search-empty-card')).toContainText(year);
      if (await page.locator('.nav-toggle').isVisible()) await page.locator('.nav-toggle').click();
      await page.locator('[data-language-switch]').click();
      await expect(page).toHaveURL(new RegExp(`year=${year}`));
      // Explicit 2026 must remain selectable after the rollover.
      await page.goto(`${path}?year=2026`);
      await expect(page.locator('[data-year-link="2026"]')).toHaveAttribute('aria-current', 'page');
    });
  }

  test(`${lang} same Master row preserves profiles, saved identity, calendar and additional data without voting`, async ({ page }) => {
    await page.clock.install({ time: new Date('2026-05-01T10:00:00Z') });
    const vote = (race: FamilyRace) => ({ ...race, vote_url: `https://example.org/vote?date=${race.datum}&title=${encodeURIComponent(race.naziv_prireditve)}` });
    const additional = (race: FamilyRace, year: string, fee: string) => ({ leto: year, master_sheet: year, master_row: race.row, datum: race.datum, naziv_prireditve: race.naziv_prireditve, zanesljivost: 'visoka', prijavnina_min_eur: fee });
    let topRequests = 0;
    await page.route(`${api}/**`, route => {
      const url = new URL(route.request().url());
      const year = url.searchParams.get('year') || '2026';
      if (url.pathname === '/top') topRequests++;
      const data = url.pathname === '/' ? [vote(year === '2027' ? collision2027 : velenje)]
        : url.pathname === '/additional' ? [additional(velenje, '2026', '99'), additional(collision2027, '2027', '7')]
        : [vote(velenje), vote(collision2027)];
      return route.fulfill({ json: { data } });
    });
    await page.goto(`${path}?year=2026`);
    const card = page.locator('.search-event-card');
    await expect(card.locator('h3 a')).toHaveAttribute('href', /\/2026\/r000267-/);
    await expect(card.locator('[data-analytics-action="vote"]')).toHaveCount(0);
    await card.locator('[data-saved-race-button]').click();
    await expect(card.locator('[data-saved-race-button]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-year-link="2027"]').click();
    await expect(card.locator('h3 a')).toHaveAttribute('href', /\/2027\/r000267-/);
    await expect(card.locator('[data-saved-race-button]')).toHaveAttribute('aria-pressed', 'false');
    await expect(card).toContainText(lang === 'sl' ? '7 €' : '€7');
    await expect(card).not.toContainText(lang === 'sl' ? '99 €' : '€99');
    await expect(card.locator('[data-analytics-action="vote"]')).toHaveCount(0);
    await card.locator('.calendar-menu summary').click();
    await expect(card.locator('[data-analytics-calendar-type="google"]')).toHaveAttribute('href', /20271205/);
    await card.locator('[data-saved-race-button]').click();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('stkSavedRacesV2') || '{}'));
    expect(saved.races.map((r: { year: string; eventId: string }) => `${r.year}:${r.eventId}`).sort()).toEqual(['2026:r000267', '2027:r000267']);
    await page.locator('[data-year-link="2026"]').click();
    await expect(card.locator('[data-saved-race-button]')).toHaveAttribute('aria-pressed', 'true');
    expect(topRequests).toBe(0);
  });

  test(`${lang} 2027 pagination and reset`, async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-04T10:00:00Z') });
    await page.route(`${api}/**`, route => route.fulfill({ json: { data: new URL(route.request().url()).pathname === '/'
      ? Array.from({ length: 35 }, (_, i) => ({ ...collision2027, row: 1000 + i, naziv_prireditve: `Pagination ${i}` })) : [] } }));
    await page.goto(`${path}?year=2027`);
    const cards = page.locator('.search-event-card');
    await expect(cards).toHaveCount(30);
    await page.locator('[data-show-more]').click();
    await expect(cards).toHaveCount(35);
    await expect(page.locator('[data-search-more]')).toBeHidden();
    await page.locator('[data-filter="search"]').fill('Pagination 34');
    await expect(cards).toHaveCount(1);
    await page.locator('[data-clear-filters]').first().click();
    await expect(cards).toHaveCount(30);
  });

  for (const failure of ['http', 'network', 'json']) {
    test(`${lang} 2027 API ${failure} never falls back to 2026`, async ({ page }) => {
      const masterRequests: string[] = [];
      await page.route(`${api}/**`, route => {
        const url = new URL(route.request().url());
        if (url.pathname !== '/') return route.fulfill({ json: { data: [] } });
        masterRequests.push(url.search);
        if (url.searchParams.get('year') !== '2027') return route.fulfill({ json: { data: races } });
        return failure === 'network' ? route.abort() : route.fulfill({ status: failure === 'http' ? 503 : 200, body: '{', contentType: 'application/json' });
      });
      await page.goto(`${path}?year=2027`);
      await expect(page.locator('[data-result-count]')).toHaveText(lang === 'sl' ? 'Podatki niso dosegljivi' : 'Data unavailable');
      await expect(page.locator('[data-search-status]')).toContainText('2027');
      await expect(page.locator('.search-event-card')).toHaveCount(0);
      await expect(page.locator('[data-search-more]')).toBeHidden();
      expect(masterRequests).toEqual(['?year=2027']);
    });
  }
}

for (const lang of ['sl', 'en']) {
  const familyPath = lang === 'sl' ? '/druzinam-prijazni-teki/' : '/en/family-friendly-races/';
  const finderPath = lang === 'sl' ? '/iskalnik-tekov/' : '/en/find-races/';

  for (const year of ['2026', '2027']) {
    test(`${lang} ${year} With kids matches the upcoming family page by event identity on mobile`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.clock.setFixedTime(new Date('2026-11-06T12:00:00+01:00'));
      const fixture = year === '2026' ? races : races2027;
      const ineligible = [
        ...exclusions.filter(race => race.row !== 903 && race.row !== 907)
          .map(race => ({ ...race, datum: `${year}-12-05` })),
        extra(913, { datum: '2026-11-05' }),
        extra(914, { datum: `${year}-13-05` })
      ];
      await page.route(`${api}/**`, route => route.fulfill({
        json: { data: new URL(route.request().url()).pathname === '/' ? [...fixture, ...ineligible] : [] }
      }));

      const expectedRows = year === '2026' ? [267, 303] : familyRows2027;
      const cards = page.locator('.search-event-card');
      const readIdentities = () => cards.evaluateAll(elements => elements.map(card => {
        const { eventRow, analyticsEventYear, analyticsEventDate } = (card as HTMLElement).dataset;
        return `${analyticsEventYear}/${eventRow}/${analyticsEventDate}`;
      }).sort());
      const expected = fixture.filter(race => expectedRows.includes(race.row))
        .map(race => `${year}/${race.row}/${race.datum}`).sort();

      await page.goto(`${familyPath}?year=${year}`);
      await expect.poll(readIdentities).toEqual(expected);
      await page.goto(`${finderPath}?year=${year}`);
      await expect(cards.first()).toBeVisible();
      await page.locator('[data-mobile-filter-panel] > summary').click();
      const quickPick = page.locator('[data-quick-pick="kids"]');
      await quickPick.click();
      await expect(quickPick).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(readIdentities).toEqual(expected);
      await expect(cards.first().locator('h3 a')).toHaveAttribute('href',
        new RegExp(`^${lang === 'sl' ? '/tek' : '/en/races'}/${year}/`));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

      // A restored direct family filter uses the same classification.
      await page.goto(`${finderPath}?year=${year}&family=1`);
      await expect.poll(readIdentities).toEqual(expected);
    });
  }
}
