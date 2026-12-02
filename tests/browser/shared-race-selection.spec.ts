import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const API_HOST = 'https://stk-master-api.igor-kalsek.workers.dev';
const STORAGE_KEY = 'stkSavedRacesV2';
const future = [
  { row: '101', datum: '2027-08-15', naziv_prireditve: 'Poletni testni tek', kraj: 'Kranj', regija: 'Gorenjska',
    status_dogodka: 'potrjeno', vidno_v_javnem_koledarju: 'DA' },
  { row: '102', datum: '2027-09-20', naziv_prireditve: 'Jesenski testni trail', kraj: 'Celje', regija: 'Savinjska',
    status_dogodka: 'potrjeno', vidno_v_javnem_koledarju: 'DA' },
  { row: '103', datum: '2027-10-10', naziv_prireditve: 'Zaključen testni tek', kraj: 'Maribor', regija: 'Podravska',
    status_dogodka: 'potrjeno', vidno_v_javnem_koledarju: 'DA' }
];
const saved = future.map((race, i) => ({
  version: 2, year: '2027', eventId: `r${String(race.row).padStart(6, '0')}`,
  date: race.datum, title: race.naziv_prireditve, status: i === 2 ? 'completed' : i === 1 ? 'registered' : 'planning'
}));

async function mockApis(page: Page, overrides: { master2027?: unknown[]; status2027?: number; master2026?: unknown[] } = {}) {
  await page.route(`${API_HOST}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/additional') return route.fulfill({ json: { data: [] } });
    if (url.pathname === '/recent_updates' || url.pathname === '/deadlines') return route.fulfill({ json: { data: [] } });
    if (url.searchParams.get('year') === '2027') {
      if (overrides.status2027) return route.fulfill({ status: overrides.status2027, json: { error: 'unavailable' } });
      return route.fulfill({ json: overrides.master2027 ?? future });
    }
    return route.fulfill({ json: overrides.master2026 ?? [] });
  });
  await page.route('https://script.google.com/**', route => route.fulfill({ status: 204, body: '' }));
}

async function seedSender(page: Page, races = saved) {
  await page.addInitScript(({ key, value }) => {
    localStorage.setItem(key, JSON.stringify({ version: 2, races: value }));
    Object.defineProperty(navigator, 'clipboard', { configurable: true,
      value: { writeText: async (text: string) => { (window as any).__sharedLink = text; } }
    });
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
  }, { key: STORAGE_KEY, value: races });
}

test('shares only public upcoming races; recipient can view on mobile without saving or leaking statuses', async ({ page, browser }) => {
  await page.clock.setFixedTime(new Date('2026-11-28T12:00:00Z'));
  await mockApis(page);
  await seedSender(page);
  await page.goto('/moji-teki/');
  const shareButton = page.locator('[data-share-my-races]');
  await expect(page.locator('[data-calendar-export-status]')).toHaveCount(1);
  await expect(shareButton).toBeHidden();
  await page.locator('.my-races-tools summary').click();
  await expect(shareButton).toBeVisible();
  await shareButton.click();
  const link = await page.evaluate(() => (window as any).__sharedLink as string);
  expect(link).toMatch(/^http:\/\/127\.0\.0\.1:4321\/izbor-tekov\/#s=[A-Za-z0-9_-]+$/);
  expect(link).not.toMatch(/planning|registered|completed|following|stkSavedRaces/);
  await expect(page.locator('[data-my-races-share-status]')).toContainText('kopirana');

  const recipientContext: BrowserContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const recipient = await recipientContext.newPage();
    await recipient.clock.setFixedTime(new Date('2026-11-28T12:00:00Z'));
    await mockApis(recipient);
    await recipient.goto(link);
    await expect(recipient.locator('.shared-race-item')).toHaveCount(2);
    await expect(recipient.locator('.shared-race-item h2')).toHaveText(['Poletni testni tek', 'Jesenski testni trail']);
    await expect(recipient.locator('.shared-race-item a[href^="/tek/2027/"]')).toHaveCount(4);
    expect(await recipient.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBe(null);
    expect(await recipient.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await recipient.locator('.nav-toggle').click();
    await recipient.locator('[data-language-switch]').click();
    await expect(recipient).toHaveURL(/\/en\/race-selection\/#s=/);
    await expect(recipient.locator('.shared-race-item')).toHaveCount(2);
    await expect(recipient.locator('.shared-race-item a[href^="/en/races/2027/"]')).toHaveCount(4);
    expect(await recipient.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBe(null);
    expect(await recipient.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    await recipientContext.close().catch(() => {});
  }
});

test('fails closed for invalid link, hidden/changed events, and failed Master requests', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-28T12:00:00Z'));
  await mockApis(page);
  await page.goto('/izbor-tekov/#s=malformed');
  await expect(page.locator('[data-shared-race-selection]')).toContainText('ni veljavna');
  await expect(page.locator('.shared-race-item')).toHaveCount(0);

  // A correct link is made only from the active, verified sender list.
  await seedSender(page);
  await page.goto('/moji-teki/');
  await page.locator('.my-races-tools summary').click();
  await page.locator('[data-share-my-races]').click();
  const link = await page.evaluate(() => (window as any).__sharedLink as string);

  await page.unroute(`${API_HOST}/**`);
  await mockApis(page, { master2027: [{ ...future[0], vidno_v_javnem_koledarju: 'NE' }, { ...future[1], naziv_prireditve: 'Spremenjeno ime' }] });
  await page.goto(link);
  await expect(page.locator('.shared-race-item')).toHaveCount(0);
  await expect(page.locator('[data-shared-race-selection]')).toContainText('Nobenega');

  await page.unroute(`${API_HOST}/**`);
  await mockApis(page, { status2027: 503 });
  await page.reload();
  await expect(page.locator('[data-shared-race-selection]')).toContainText('trenutno ni mogoče preveriti');
});

test('does not offer sharing for one upcoming race and ignores completed saved races', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-28T12:00:00Z'));
  await mockApis(page);
  await seedSender(page, [saved[0], saved[2]]);
  await page.goto('/moji-teki/');
  await expect(page.locator('[data-share-my-races]')).toHaveCount(0);
  await page.locator('.my-races-tools summary').click();
  await expect(page.locator('[data-download-upcoming-races-ics]')).toBeVisible();
});
