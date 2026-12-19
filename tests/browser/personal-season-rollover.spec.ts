import { expect, test, type Page } from '@playwright/test';

const API = 'https://stk-master-api.igor-kalsek.workers.dev';
const STORAGE_KEY = 'stkSavedRacesV2';
const beforeMidnight = new Date('2026-12-31T22:59:50Z');
const afterMidnight = new Date('2026-12-31T23:00:01Z');
const race = (row: number, date: string, title: string, region: string) => ({
  row, datum: date, naziv_prireditve: title, kraj: 'Ljubljana', regija: region,
  tip_podlage: 'cesta', status_dogodka: 'potrjeno', vidno_v_javnem_koledarju: 'DA'
});
const masters = {
  '2026': [race(101, '2026-08-15', 'Arhivski tek', 'Osrednjeslovenska'), race(102, '2026-09-20', 'Drugi arhivski tek', 'Gorenjska')],
  '2027': [race(101, '2027-01-01', 'Novoletni tek', 'Savinjska'), race(103, '2027-01-03', 'Prihodnji tek', 'Podravska'),
    race(104, '2027-02-01', 'Tek s kratko oznako', 'Jugovzhodna'), race(105, '2027-02-02', 'Tek z daljšo oznako', 'Jugovzhodna Slovenija'),
    { ...race(106, '2027-02-03', 'Nepotrjen tek', 'Zasavska'), status_dogodka: 'predvideno' },
    { ...race(107, '2027-02-04', 'Skrit tek', 'Pomurska'), vidno_v_javnem_koledarju: 'NE' }]
};
const saved = [
  { version: 2, eventId: 'r000101', year: '2026', date: '2026-08-15', title: 'Arhivski tek', status: 'completed' },
  { version: 2, eventId: 'r000102', year: '2026', date: '2026-09-20', title: 'Drugi arhivski tek', status: 'completed' },
  { version: 2, eventId: 'r000101', year: '2027', date: '2027-01-01', title: 'Novoletni tek', status: 'completed' },
  { version: 2, eventId: 'r000103', year: '2027', date: '2027-01-03', title: 'Prihodnji tek', status: 'planning' }
];
const initialStorage = JSON.stringify({ version: 2, races: saved });

async function setup(page: Page) {
  await page.clock.setFixedTime(beforeMidnight);
  await page.addInitScript(({ key, value }) => {
    localStorage.setItem('stkAnalyticsOptOut', 'true');
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, { key: STORAGE_KEY, value: initialStorage });
  await page.route(`${API}/**`, route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/') return route.fulfill({ json: { data: masters[url.searchParams.get('year') === '2027' ? '2027' : '2026'] } });
    if (url.pathname === '/additional') return route.fulfill({ json: { data: [] } });
    return route.fulfill({ status: 503, json: { ok: false } });
  });
}

test.use({ timezoneId: 'Europe/Ljubljana' });

for (const [language, path, home] of [
  ['sl', '/moji-teki/', '/'],
  ['en', '/en/my-races/', '/en/']
] as const) for (const width of [390, 1440]) {
  test(`${language} ${width}px: switches personal season, retains 2026 archive and saved plan`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);

    await page.goto(`${path}?view=season`);
    await expect(page.locator('#my-season-title')).toHaveText(language === 'en' ? 'My season' : 'Moja sezona');
    await expect(page.locator('#my-season-title')).toHaveAttribute('aria-label', language === 'en' ? 'My 2026 season' : 'Moja sezona 2026');
    await expect(page.locator('[data-my-season-year]')).toHaveValue('2026');
    await expect(page.locator('[data-my-season-year] option[value="2026"]')).toHaveText('2026');
    await expect(page.locator('[data-my-season-year]')).toHaveAccessibleName(language === 'en' ? 'Season year' : 'Leto sezone');
    await expect(page.locator('.season-stamp')).toHaveCount(2);

    await page.clock.setFixedTime(afterMidnight);
    await page.reload();
    await expect(page.locator('#my-season-title')).toHaveText(language === 'en' ? 'My season' : 'Moja sezona');
    await expect(page.locator('#my-season-title')).toHaveAttribute('aria-label', language === 'en' ? 'My 2027 season' : 'Moja sezona 2027');
    await expect(page.locator('[data-my-season-year]')).toHaveValue('2027');
    await expect(page.locator('[data-my-season-year] option[value="2026"]')).toHaveText(language === 'en' ? '2026 · archive' : '2026 · arhiv');
    await expect(page.locator('.season-stamp')).toHaveCount(1);
    await expect(page.locator('.season-stamp')).toContainText('Novoletni tek');
    await expect(page.locator('[data-my-races-stats] dl > div').nth(1).locator('dd')).toHaveText('1');

    await page.locator('[data-my-season-year]').selectOption('2026');
    await expect(page).toHaveURL(`${path}?view=season&year=2026`);
    await expect(page.locator('#my-season-title')).toHaveAttribute('aria-label', language === 'en' ? 'My 2026 season' : 'Moja sezona 2026');
    await expect(page.locator('.season-stamp')).toHaveCount(2);
    await expect(page.locator('.season-passport')).not.toContainText('Novoletni tek');
    await page.reload();
    await expect(page.locator('[data-my-season-year]')).toHaveValue('2026');
    await expect(page.locator('.season-stamp')).toHaveCount(2);
    await page.locator('[data-toggle-past-races]').click();
    await expect(page.locator('.past-race-result')).toHaveCount(2);

    await page.locator('[data-my-season-year]').selectOption('2027');
    await expect(page).toHaveURL(`${path}?view=season&year=2027`);
    await expect(page.locator('.season-stamp')).toHaveCount(1);
    await page.locator('[data-toggle-past-races]').click();
    await expect(page.locator('.past-race-result')).toHaveCount(1);
    await expect(page.locator('.past-race-result')).toContainText('Novoletni tek');
    await page.locator('[data-my-races-tab="plan"]').click();
    await expect(page.locator('[data-my-race-status-select]')).toHaveCount(4);
    await expect(page.locator('[data-key="2027:r000103"]')).toContainText('Prihodnji tek');
    expect(await page.evaluate(key => localStorage.getItem(key), STORAGE_KEY)).toBe(initialStorage);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await page.goto(home);
    await expect(page.locator('.my-stk-dashboard .eyebrow')).toContainText([language === 'en' ? 'My next race' : 'Naslednji moj tek', language === 'en' ? 'My 2027 season' : 'Moja sezona 2027', language === 'en' ? 'Exploring Slovenia' : 'Odkrivam Slovenijo']);
    await expect(page.locator('.my-stk-dashboard a[href*="view=season"]')).toHaveAttribute('href', `${path}?view=season&year=2027`);
    expect(await page.evaluate(key => localStorage.getItem(key), STORAGE_KEY)).toBe(initialStorage);
  });

  test(`${language} ${width}px: opens a verified unvisited region from the archive`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await setup(page);
    await page.clock.setFixedTime(new Date('2027-01-02T10:00:00+01:00'));
    const requests: string[] = [];
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.origin === API) requests.push(url.pathname);
    });
    await page.goto(`${path}?view=season&year=2026`);
    await expect(page.locator('.season-stamp')).toHaveCount(2);
    await expect(page.locator('[data-achievement="debut"]')).toHaveAttribute('data-achievement-state', 'achieved');
    await expect(page.locator('.slovenia-map-region[data-visited="true"]')).toHaveCount(2);
    await expect(page.locator('[data-my-races-update-status]')).toHaveCount(0);
    const disclosure = page.locator('.season-regions-disclosure');
    const summary = disclosure.locator('summary');
    await expect(summary).toHaveText(language === 'sl' ? 'Razišči regije' : 'Explore regions');
    await expect(page.locator('.season-map-cta')).toHaveCount(0);
    if (width === 390) await summary.click();
    else {
      await summary.focus();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
      await expect(disclosure.getByRole('link').first()).toBeFocused();
    }
    await expect(disclosure).toHaveAttribute('open', '');
    const links = disclosure.locator('a.season-region-link');
    await expect(links).toHaveCount(3);
    await expect(disclosure.locator('a.season-region-planner')).toHaveCount(3);
    expect(await links.evaluateAll(elements => elements.map(element => {
      const query = new URL((element as HTMLAnchorElement).href).searchParams;
      return [query.get('year'), query.get('region')];
    }))).toEqual([['2027', 'Podravska'], ['2027', 'Jugovzhodna'], ['2027', 'Jugovzhodna Slovenija']]);
    const alias = links.nth(width === 390 ? 1 : 2);
    await expect(alias).toHaveAccessibleName(`${language === 'sl' ? 'Prihodnji teki' : 'Upcoming races'}: Jugovzhodna${width === 390 ? '' : ' Slovenija'}`);
    expect((await alias.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await disclosure.locator('.season-region strong').evaluateAll(labels =>
      labels.every(label => label.scrollWidth <= label.clientWidth)
    )).toBe(true);
    expect(requests.sort()).toEqual(['/', '/', '/additional', '/additional', '/deadlines', '/recent_updates']);
    if (width === 390) await alias.click();
    else {
      for (let count = 0; count < 4; count++) await page.keyboard.press('Tab');
      await expect(alias).toBeFocused();
      await page.keyboard.press('Enter');
    }
    const finderPath = language === 'sl' ? '/iskalnik-tekov/' : '/en/find-races/';
    await expect(page).toHaveURL(`${finderPath}?year=2027&region=Jugovzhodna${width === 390 ? '' : '+Slovenija'}`);
    await expect(page.locator('.search-event-card')).toHaveCount(1);
    await expect(page.locator('.search-event-card')).toContainText(width === 390 ? 'Tek s kratko oznako' : 'Tek z daljšo oznako');
  });
}

test('empty archived season uses a neutral current-year link and only loads Master on request', async ({ page }) => {
  await page.clock.setFixedTime(afterMidnight);
  const requests: string[] = [];
  await page.route(`${API}/**`, route => {
    const url = new URL(route.request().url());
    requests.push(url.pathname + url.search);
    return route.fulfill({ json: { data: masters['2026'] } });
  });
  await page.goto('/moji-teki/?view=season&year=2026');
  const fallback = page.getByRole('link', { name: 'Poišči prihodnje teke' });
  await expect(fallback).toHaveAttribute('href', '/iskalnik-tekov/?year=2027');
  await expect(page.locator('.season-region-link')).toHaveCount(0);
  await expect(page.locator('.slovenia-map-region[data-visited="true"]')).toHaveCount(0);
  expect(requests).toEqual([]);
  await page.locator('[data-toggle-past-races]').click();
  await expect(page.locator('.past-race-result')).toHaveCount(2);
  await expect(fallback).toHaveAttribute('href', '/iskalnik-tekov/?year=2027');
  await expect(page.locator('.season-region-link')).toHaveCount(0);
  expect(requests).toEqual(['/']);
});

test('reuses an empty plan’s current-year Master after opening the past race picker', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-02T10:00:00+01:00'));
  const requests: string[] = [];
  await page.route(`${API}/**`, route => {
    requests.push(new URL(route.request().url()).search);
    return route.fulfill({ json: { data: masters['2027'] } });
  });
  await page.goto('/en/my-races/?view=season');
  await expect(page.getByRole('link', { name: 'Find upcoming races' })).toBeVisible();
  expect(requests).toEqual([]);
  await page.locator('[data-toggle-past-races]').click();
  await expect(page.locator('.past-race-result')).toHaveCount(1);
  await page.locator('#my-season-title').focus();
  await page.locator('[data-my-races-tab="season"]').focus();
  const summary = page.locator('.season-regions-disclosure summary');
  await expect(summary).toHaveText('Explore regions');
  await summary.click();
  await expect(page.getByRole('link', { name: 'Upcoming races: Drava region' })).toHaveAttribute('href', '/en/find-races/?year=2027&region=Podravska');
  expect(requests).toEqual(['?year=2027']);
});

test('shows no regional links while a saved-year Master is pending or unavailable', async ({ page }) => {
  await setup(page);
  await page.clock.setFixedTime(afterMidnight);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(`${API}/?year=2027`, async route => {
    await gate;
    await route.fulfill({ status: 503, json: { ok: false } });
  });
  try {
    await page.goto('/en/my-races/?view=season&year=2026');
    const fallback = page.getByRole('link', { name: 'Find upcoming races' });
    await expect(fallback).toHaveAttribute('href', '/en/find-races/?year=2027');
    await expect(page.locator('.season-region-link')).toHaveCount(0);
    release();
    await expect(page.locator('[data-my-races-update-status]')).toHaveCount(0);
    await expect(page.locator('.season-stamp')).toHaveCount(2);
    await expect(page.locator('.season-region-link')).toHaveCount(0);
    await expect(fallback).toBeVisible();
  } finally {
    release();
  }
});

for (const [language, path] of [['sl', '/moji-teki/'], ['en', '/en/my-races/']] as const) {
  test(`${language}: completes Phoenix by adding the tenth archived month`, async ({ page }) => {
    const en = language === 'en';
    const monthly = Array.from({ length: 10 }, (_, index) =>
      race(index + 2, `2026-${String(index + 1).padStart(2, '0')}-15`, `Mesečni tek ${index + 1}`, 'Gorenjska'));
    await page.clock.setFixedTime(new Date('2027-01-03T10:00:00+01:00'));
    await page.addInitScript(({ key, races }) => {
      localStorage.setItem('stkAnalyticsOptOut', 'true');
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 2, races }));
    }, { key: STORAGE_KEY, races: monthly.slice(0, 9).map(event => ({
      version: 2, year: '2026', eventId: `r${String(event.row).padStart(6, '0')}`,
      date: event.datum, title: event.naziv_prireditve, status: 'completed'
    })) });
    await page.route(`${API}/**`, route => {
      const url = new URL(route.request().url());
      return route.fulfill({ json: { data: url.pathname === '/' && url.searchParams.get('year') !== '2027' ? monthly : [] } });
    });
    await page.goto(`${path}?view=season&year=2026`);
    await page.locator('.mr-other-achievements > summary').click();
    const badge = page.getByRole('article', { name: en ? 'Phoenix' : 'Feniks' });
    await expect(badge).toHaveAttribute('data-achievement-state', 'active');
    await expect(badge).toContainText(en ? '9/10 months' : '9/10 mesecev');
    await expect(badge.getByRole('progressbar')).toHaveAccessibleName(en
      ? 'At least one completed race in 10 different months of the calendar year'
      : 'Vsaj en opravljen tek v 10 različnih mesecih koledarskega leta');
    const months = badge.getByRole('list');
    await expect(months.getByRole('listitem')).toHaveCount(12);
    await expect(months.getByRole('listitem').nth(9)).toContainText(en ? 'October: No completed race' : 'oktober: Brez opravljenega teka');
    await expect(badge.locator('.achievement-status')).toHaveClass(/sr-only/);

    await page.locator('[data-toggle-past-races]').click();
    await page.locator('[data-past-race-search]').fill('Mesečni tek 10');
    await page.locator('[data-add-past-race="2026:r000011"]').click();
    await expect(badge).toHaveAttribute('data-achievement-state', 'achieved');
    await expect(badge.locator('.achievement-status')).toHaveText(en ? 'Achieved' : 'Osvojeno');
    await expect(badge).toContainText(en ? '10/10 months' : '10/10 mesecev');
    await expect(page.locator('[data-my-races-completion]')).toContainText(en ? 'Phoenix' : 'Feniks');
    await expect(months.getByRole('listitem').nth(9)).toContainText(en ? 'October: Completed' : 'oktober: Opravljen tek');
    await expect(page.locator('[data-achievement]')).toHaveCount(6);
    await expect(page.locator('[data-achievement="veteran"]')).toHaveCount(0);
  });
}
