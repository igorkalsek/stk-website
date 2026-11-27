import { expect, test } from '@playwright/test';

const api = 'https://stk-master-api.igor-kalsek.workers.dev';
const first2027Race = {
  row: 2,
  datum: '2027-01-05',
  naziv_prireditve: 'Novoletni testni tek',
  kraj: 'Zagorje ob Savi',
  regija: 'Zasavska',
  status_dogodka: 'potrjeno',
  vidno_v_javnem_koledarju: 'DA'
};

test.beforeEach(async ({ page }) => {
  // 2026-12-31 23:30 UTC is already 2027-01-01 in Ljubljana.
  await page.clock.setFixedTime(new Date('2026-12-31T23:30:00Z'));
  await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
  await page.route(`${api}/**`, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/stats') return route.fulfill({ json: { stats: { confirmed_public_events_total: 281, family_friendly_total: 138 } } });
    if (url.pathname === '/group-runs') return route.fulfill({ json: { row_count: 22 } });
    if (url.pathname === '/additional') return route.fulfill({ json: { data: [] } });
    if (url.pathname === '/' && url.searchParams.get('year') === '2027') return route.fulfill({ json: { data: [first2027Race] } });
    return route.fulfill({ json: { data: [] } });
  });
  await page.route('**/api/interest-preview*', (route) => route.fulfill({ json: { ok: true, type: 'interest_preview', items: [] } }));
});

for (const [lang, home, finder] of [
  ['sl', '/', '/iskalnik-tekov/'],
  ['en', '/en/', '/en/find-races/']
] as const) {
  for (const width of [390, 1280]) {
    test(`${lang} homepage starts with 2027 events and statistics at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(home);
      await expect(page.locator('[data-interest-year]')).toHaveValue('2027');
      await expect(page.locator('.home-stats-strip .home-year-stats').first()).toHaveAttribute('data-home-year-stats', '2027');
      await expect(page.locator('.home-stats-strip .home-year-stats').first()).toHaveClass(/home-year-stats-primary/);
      await expect(page.locator('[data-nearest-events] [data-analytics-event-year="2027"]')).toHaveCount(1);
      await expect(page.locator('[data-nearest-events] h3')).toContainText('Novoletni testni tek');
      await expect(page.locator('[data-nearest-events] .race-card-details')).toHaveAttribute('href', /2027/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }

  test(`${lang} finder defaults to 2027 and retains explicit 2026 archive`, async ({ page }) => {
    await page.goto(finder);
    await expect(page.locator('[data-year-link="2027"]')).toHaveClass(/is-active/);
    await page.goto(`${finder}?year=2026`);
    await expect(page.locator('[data-year-link="2026"]')).toHaveClass(/is-active/);
    await expect(page).toHaveURL(/year=2026/);
  });
}
