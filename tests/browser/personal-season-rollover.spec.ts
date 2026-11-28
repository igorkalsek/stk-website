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
  '2027': [race(101, '2027-01-01', 'Novoletni tek', 'Savinjska'), race(103, '2027-01-03', 'Prihodnji tek', 'Podravska')]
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
    await expect(page.locator('.season-summary .season-metric-primary strong')).toHaveText('1');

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
}
