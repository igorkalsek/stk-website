import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const API_HOST = 'https://stk-master-api.igor-kalsek.workers.dev';
const SAVED = 'stkSavedRacesV2';
const SNAPSHOTS = 'stkCompletedRaceSnapshotsV1';
const saved = [
  { version: 2, eventId: 'r000101', year: '2026', date: '2026-08-15', title: 'Ljubljana Test Run', status: 'completed', completedKm: 10.4 },
  { version: 2, eventId: 'r000102', year: '2027', date: '2027-09-20', title: 'Jesenski tek', status: 'registered' }
];
const snapshot = { version: 1, eventId: 'r000101', year: '2026', date: '2026-08-15', title: 'Ljubljana Test Run', place: 'Ljubljana', region: 'Osrednjeslovenska', surface: 'cesta' };
const records = {
  '2026': [{ row: '101', datum: '2026-08-15', naziv_prireditve: 'Ljubljana Test Run', kraj: 'Ljubljana', regija: 'Osrednjeslovenska', tip_podlage: 'cesta', status_dogodka: 'potrjeno', vidno_v_javnem_koledarju: 'DA' }],
  '2027': [{ row: '102', datum: '2027-09-20', naziv_prireditve: 'Jesenski tek', kraj: 'Kranj', regija: 'Gorenjska', tip_podlage: 'trail', status_dogodka: 'potrjeno', vidno_v_javnem_koledarju: 'DA' }]
};

const mock = async (page: Page) => {
  await page.clock.setFixedTime(new Date('2026-11-29T12:00:00Z'));
  await page.route(`${API_HOST}/**`, route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/additional') return route.fulfill({ json: { data: [] } });
    if (url.pathname === '/recent_updates' || url.pathname === '/deadlines') return route.fulfill({ json: { ok: true, data: [] } });
    return route.fulfill({ json: records[url.searchParams.get('year') as '2026' | '2027'] ?? [] });
  });
  await page.route('https://script.google.com/**', route => route.fulfill({ status: 204, body: '' }));
};

for (const language of ['sl', 'en'] as const) for (const width of [390, 1440]) {
  test(`exports and restores statuses plus My season without uploading data (${language}, ${width}px)`, async ({ page, browser }) => {
    await page.setViewportSize({ width, height: 900 });
    const path = language === 'sl' ? '/moji-teki/' : '/en/my-races/';
    await mock(page);
    await page.addInitScript(({ savedKey, snapshotKey, races, oldSnapshot }) => {
      localStorage.setItem(savedKey, JSON.stringify({ version: 2, races }));
      localStorage.setItem(snapshotKey, JSON.stringify({ version: 1, snapshots: [oldSnapshot] }));
    }, { savedKey: SAVED, snapshotKey: SNAPSHOTS, races: saved, oldSnapshot: snapshot });
    await page.goto(path);
    await page.locator('[data-my-races-backup] summary').click();
    const downloadPromise = page.waitForEvent('download');
    await page.locator('[data-backup-export]').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^stk-my-races-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const exported = JSON.parse(await readFile(await download.path(), 'utf-8'));
    expect(exported.savedRaces.races.map((item: { status: string }) => item.status)).toEqual(['completed', 'registered']);
    expect(exported.savedRaces.races[0].completedKm).toBe(10.4);
    expect(exported.completedSnapshots.snapshots).toEqual([snapshot]);

    const targetContext = await browser.newContext({ viewport: { width, height: 900 } });
    try {
      const target = await targetContext.newPage();
      await mock(target);
      await target.goto(path);
      await target.locator('[data-my-races-backup] summary').click();
      const before = await target.evaluate(key => localStorage.getItem(key), SAVED);
      await target.locator('[data-backup-file]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exported)) });
      await expect(target.locator('[data-backup-preview]')).toBeVisible();
      await expect(target.locator('[data-backup-preview-text]')).toContainText(language === 'sl' ? '2 novih tekov' : '2 new races');
      expect(await target.evaluate(key => localStorage.getItem(key), SAVED)).toBe(before);
      await target.locator('[data-backup-confirm]').click();
      await expect.poll(async () => target.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null')?.races?.length, SAVED)).toBe(2);
      expect(await target.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null'), SNAPSHOTS)).toEqual(exported.completedSnapshots);
      expect(await target.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null').races.map((race: { status: string }) => race.status), SAVED)).toEqual(['completed', 'registered']);
      await target.locator('[data-my-races-tab="season"]').click();
      const summary = target.locator('[data-my-races-stats]');
      await expect(summary.locator('dl > div').nth(1).locator('dd')).toHaveText('1');
      await expect(summary.locator('dl > div').nth(2)).toContainText(language === 'sl' ? '10,4 km' : '10.4 km');
      expect(await target.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    } finally { await targetContext.close(); }
  });
}

test('preview keeps existing statuses and invalid files never change storage', async ({ page }) => {
  await mock(page);
  await page.addInitScript(({ key, races }) => {
    localStorage.setItem(key, JSON.stringify({ version: 2, races: [{ ...races[0], status: 'planning' }] }));
  }, { key: SAVED, races: saved });
  await page.goto('/moji-teki/');
  await page.locator('[data-my-races-backup] summary').click();
  const before = await page.evaluate(key => localStorage.getItem(key), SAVED);
  await page.locator('[data-backup-file]').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{invalid') });
  await expect(page.locator('[data-backup-feedback]')).toContainText('ni veljavna');
  expect(await page.evaluate(key => localStorage.getItem(key), SAVED)).toBe(before);
  const payload = { kind: 'stk-my-races-backup', version: 1, exportedAt: new Date().toISOString(), savedRaces: { version: 2, races: saved }, completedSnapshots: { version: 1, snapshots: [snapshot] } };
  await page.locator('[data-backup-file]').setInputFiles({ name: 'valid.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(payload)) });
  await expect(page.locator('[data-backup-preview-text]')).toContainText('1 že shranjenih');
  await page.locator('[data-backup-confirm]').click();
  const restored = await page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null'), SAVED);
  expect(restored.races).toHaveLength(2);
  expect(restored.races.find((race: { eventId: string }) => race.eventId === 'r000101').status).toBe('planning');
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null'), SNAPSHOTS)).toEqual({ version: 1, snapshots: [] });
});

test('corrupted destination state blocks a valid restore before writing', async ({ page }) => {
  await mock(page);
  await page.addInitScript(({ key, races }) => {
    localStorage.setItem(key, JSON.stringify({ version: 2, races: [{ ...races[0], status: 'unsupported' }] }));
  }, { key: SAVED, races: saved });
  await page.goto('/moji-teki/');
  await page.locator('[data-my-races-backup] summary').click();
  const before = await page.evaluate(key => localStorage.getItem(key), SAVED);
  const payload = { kind: 'stk-my-races-backup', version: 1, exportedAt: new Date().toISOString(), savedRaces: { version: 2, races: [saved[1]] }, completedSnapshots: { version: 1, snapshots: [] } };
  await page.locator('[data-backup-file]').setInputFiles({ name: 'valid.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(payload)) });
  await expect(page.locator('[data-backup-feedback]')).toContainText('ni mogoče varno obnoviti');
  await expect(page.locator('[data-backup-preview]')).toBeHidden();
  expect(await page.evaluate(key => localStorage.getItem(key), SAVED)).toBe(before);
});
