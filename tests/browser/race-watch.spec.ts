import { expect, test, type Page } from '@playwright/test';
import fixture from '../fixtures/race-watch.json' with { type: 'json' };

const API = 'https://stk-master-api.igor-kalsek.workers.dev';
const KEY = 'stkSavedRacesV2';
const race = (row: number, year = '2026', status = 'following') => {
  const record = fixture.masters[year as '2026' | '2027'].data.find(item => Number(item.row) === row)!;
  return { version: 2, eventId: `r${String(row).padStart(6, '0')}`, year, date: record.datum, title: record.naziv_prireditve, status };
};
const defaults = [race(254), race(256, '2026', 'planning'), race(265, '2026', 'registered'), race(37, '2027')];

type Scenario = 'ready' | 'outage' | 'partial' | 'conflict' | 'ambiguous' | 'duplicate' | 'unresolved' | 'older-update';
async function setup(page: Page, scenario: Scenario = 'ready', saved = defaults, clockDate = '2026-10-19T10:00:00+02:00', show2027Deadline = false) {
  await page.clock.install({ time: new Date(clockDate) });
  const initial = JSON.stringify({ version: 2, races: saved });
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: KEY, value: initial });
  const requests: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route(`${API}/**`, route => {
    const url = new URL(route.request().url()); requests.push(url.pathname);
    if (scenario === 'outage') return route.fulfill({ status: 503, json: { ok: false } });
    if (url.pathname === '/recent_updates') {
      expect(url.searchParams.get('years')).toBe('2026,2027');
      expect(url.searchParams.get('days')).toBe('60');
      const payload = structuredClone(fixture.recent);
      if (show2027Deadline) {
        payload.recent_updates_last_days.period.from = '2026-10-02';
        payload.recent_updates_last_days.period.to = '2026-11-30';
      }
      if (scenario === 'older-update') payload.recent_updates_last_days.events[0].recent_update_date = '2026-10-01';
      if (scenario === 'partial') payload.recent_updates_last_days.stats.updated_events_total = 90;
      if (scenario === 'duplicate') payload.recent_updates_last_days.events.push(structuredClone(payload.recent_updates_last_days.events[0]));
      if (scenario === 'conflict') payload.recent_updates_last_days.events[0].row = '999';
      return route.fulfill({ json: payload });
    }
    if (url.pathname === '/deadlines') {
      if (url.searchParams.has('years')) {
        expect(url.searchParams.get('years')).toBe('2026,2027');
        expect(url.searchParams.get('contract')).toBeNull();
        const from = url.searchParams.get('from')!;
        const to = url.searchParams.get('to')!;
        expect(Date.parse(to) - Date.parse(from)).toBe(30 * 86400000);
        const event = fixture.masters[2027].data[0];
        const items = show2027Deadline ? [{ deadline_id: '2027|37|2026-12-15|cheaper', deadline_date: '2026-12-15', deadline_type: 'cheaper', deadline_label: 'Rok cenejše prijave', master_sheet: '2027', master_row: '37', datum: event.datum, naziv_prireditve: event.naziv_prireditve, kraj: event.kraj, zanesljivost: 'visoka', zadnja_preveritev: '2026-11-25', vir_dodatno: 'https://example.org/race-2027/' }] : [];
        return route.fulfill({ json: { ok: true, type: 'deadlines', period: { from, to }, filters: { kind: 'next', limit: 50 }, stats: { eligible_total: items.length, returned_total: items.length }, items } });
      }
      expect(url.searchParams.get('contract')).toBe('2');
      const from = url.searchParams.get('from')!;
      const to = url.searchParams.get('to')!;
      expect(from).toMatch(show2027Deadline ? /^2026-11-30$/ : /^2026-10-\d{2}$/);
      expect(Date.parse(to) - Date.parse(from)).toBe(30 * 86400000);
      const payload = structuredClone(fixture.deadlines);
      if (show2027Deadline) {
        payload.period.from = from;
        payload.period.to = to;
      }
      if (scenario === 'ambiguous') payload.items[1].deadline_components[0].type = 'registration';
      return route.fulfill({ json: payload });
    }
    if (url.pathname === '/additional') {
      const items = fixture.deadlines.items.filter(item => item.master_row === '254' || item.master_row === '256').map(item => ({
        leto: '2026', master_sheet: '2026', master_row: item.master_row, datum: item.datum,
        naziv_prireditve: item.naziv_prireditve, kraj: item.kraj, zanesljivost: 'visoka', rok_prijave: item.deadline_date,
        rok_cenejse_prijave: item.master_row === '256' ? item.deadline_date : ''
      }));
      return route.fulfill({ json: { data: url.searchParams.get('year') === '2027' ? [] : items } });
    }
    const year = url.searchParams.get('year') === '2027' ? '2027' : '2026';
    const master = structuredClone(fixture.masters[year]);
    if (scenario === 'unresolved' && year === '2026') { master.data.push(master.data[0]); master.row_count++; }
    return route.fulfill({ json: master });
  });
  await page.route('https://script.google.com/**', route => route.fulfill({ status: 204 }));
  return { initial, requests, errors };
}

for (const language of ['sl', 'en'] as const) for (const width of [390, 1440]) {
  test(`2027 v1 cheaper deadline: ${language} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const { initial, errors, requests } = await setup(page, 'ready', [race(37, '2027', 'planning')], '2026-11-30T10:00:00+01:00', true);
    await page.goto(language === 'sl' ? '/moji-teki/' : '/en/my-races/');
    const watch = page.locator('[data-watch-deadlines-2027]');
    await expect(watch.locator('[data-watch-deadline-2027]')).toHaveCount(1);
    await expect(watch).toContainText(language === 'sl' ? 'Rok cenejše prijave' : 'Cheaper registration deadline');
    await expect(watch.locator('time')).toHaveAttribute('datetime', '2026-12-15');
    await expect(watch.locator('a')).toHaveAttribute('href', language === 'sl' ? /^\/tek\/2027\/r000037-/ : /^\/en\/races\/2027\/r000037-/);
    await expect(page.locator('[data-race-watch-unavailable]')).toHaveCount(0);
    await expect(page.locator('[data-deadline-v2-id]')).toHaveCount(0); // never promotes legacy v1 to v2
    expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(initial);
    expect(requests.filter(path => path === '/deadlines')).toHaveLength(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('2027 v1 requests are skipped when only completed or registered races are saved', async ({ page }) => {
  const { requests } = await setup(page, 'ready', [race(37, '2027', 'registered')]);
  await page.goto('/en/my-races/');
  await expect(page.locator('[data-race-watch]')).toBeVisible();
  await expect(page.locator('[data-watch-deadlines-2027]')).toHaveCount(0);
  expect(requests.filter(path => path === '/deadlines')).toHaveLength(1);
});

for (const language of ['sl', 'en'] as const) for (const viewport of [{ name: 'mobile', width: 390, height: 844 }, { name: 'desktop', width: 1440, height: 1000 }]) {
  test(`${language} ${viewport.name}: keeps current updates accessible after the featured agenda and dates older updates`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const { errors } = await setup(page, 'older-update');
    await page.goto(language === 'sl' ? '/moji-teki/' : '/en/my-races/');
    const recent = page.locator('[data-watch-update="NEW"]');
    await expect(recent.locator('time')).toHaveAttribute('datetime', '2026-10-16');
    await expect(recent).toBeVisible();
    const watch = page.locator('[data-race-watch]');
    const firstRace = page.locator('[data-next-race]').first();
    expect((await watch.boundingBox())!.y).toBeGreaterThan((await firstRace.boundingBox())!.y);
    const older = page.locator('[data-my-races-disclosure="older-updates"]');
    await expect(older.locator('[data-watch-update="UPDATED"]')).toBeHidden();
    await older.locator('summary').press('Enter');
    await expect(older.locator('[data-watch-update="UPDATED"] time')).toHaveAttribute('datetime', '2026-10-01');
    await expect(older.locator('[data-watch-update="UPDATED"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
    expect(errors).toEqual([]);
  });

  test(`${language} ${viewport.name}: updates and verified deadlines share the existing plan`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    const { initial, errors } = await setup(page);
    await page.goto(language === 'sl' ? '/moji-teki/' : '/en/my-races/');
    const watch = page.locator('[data-race-watch]');
    await expect(watch.getByRole('heading', { level: 2 })).toHaveText(language === 'sl' ? 'Novosti pri mojih tekih' : 'Updates to my races');
    await expect(watch.locator('[data-watch-update="UPDATED"]')).toHaveCount(1);
    await expect(watch.locator('[data-watch-update="NEW"]')).toHaveCount(1);
    await expect(watch).toContainText(language === 'sl' ? 'Podatki teka so bili posodobljeni' : 'Race details have been updated');
    await expect(watch).toContainText(language === 'sl' ? 'ob obisku strani' : 'when you visit this page');
    await expect(watch.locator('[data-watch-deadlines] a')).toHaveCount(2);
    for (const link of await watch.locator('[data-watch-update] a, [data-watch-deadlines] a').all()) {
      await expect(link).toHaveAttribute('href', language === 'sl' ? /^\/tek\/(2026|2027)\/r\d+-/ : /^\/en\/races\/(2026|2027)\/r\d+-/);
    }
    const lah = page.locator('[data-key="2026:r000254"]');
    const go = page.locator('[data-key="2026:r000256"]');
    await expect(lah.locator('[data-deadline-v2-id]')).toHaveCount(1);
    await expect(lah.locator('[data-my-race-deadlines]')).toContainText(language === 'sl' ? 'Rok spletnih prijav' : 'Online registration deadline');
    await expect(go.locator('[data-my-race-deadline]')).toHaveCount(1);
    await expect(go.locator('[data-my-race-deadlines]')).toContainText(language === 'sl' ? 'Rok predprijav in rok cenejše prijave' : 'Advance registration deadline and cheaper registration deadline');
    await expect(page.locator('[data-next-registration-deadline]')).toContainText(language === 'sl' ? 'Rok predprijav' : 'Advance registration deadline');
    await expect(go.locator('[data-my-race-status-select]')).toHaveValue('planning');
    await expect(lah.locator('[data-deadline-v2-source]')).toHaveAttribute('href', /protime.si/);
    await expect(page.locator('[data-race-watch-unavailable]')).toHaveCount(0);
    expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(initial);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`${language}-${viewport.name}.png`), fullPage: true });
    await go.locator('.deadline-calendar-menu summary').click();
    await expect(go.locator('.deadline-calendar-actions a')).toHaveCount(3);
    const google = new URL(await go.locator('.deadline-calendar-actions a').first().getAttribute('href') ?? '');
    expect(google.searchParams.get('dates')).toBe('20261102/20261103');
    const download = page.waitForEvent('download');
    await page.locator('.my-races-tools summary').click();
    await page.locator('[data-download-upcoming-races-ics]').click();
    expect((await download).suggestedFilename()).toBe(language === 'sl' ? 'moji-teki.ics' : 'my-races.ics');
    expect(errors).toEqual([]);
  });
}

test('outage keeps saved statuses and references, without an absence-of-changes claim', async ({ page }) => {
  const { initial } = await setup(page, 'outage');
  await page.goto('/en/my-races/');
  await expect(page.locator('[data-race-watch-unavailable]')).toBeVisible();
  await expect(page.locator('[data-watch-update]')).toHaveCount(0);
  await expect(page.locator('[data-deadline-v2-id]')).toHaveCount(0);
  await expect(page.locator('[data-my-race-status-select]')).toHaveCount(4);
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(initial);
  await expect(page.locator('[data-race-watch]')).not.toContainText('no recent updates');
});

for (const scenario of ['partial', 'conflict', 'duplicate', 'unresolved', 'ambiguous'] as const) test(`${scenario}: incomplete or unprovable signals stay neutral`, async ({ page }) => {
  await setup(page, scenario); await page.goto('/en/my-races/');
  await expect(page.locator('[data-watch-update="NEW"]')).toHaveCount(1);
  await expect(page.locator('[data-watch-update="UPDATED"]')).toHaveCount(scenario === 'conflict' ? 0 : 1);
  const warning = page.locator('[data-race-watch-unavailable]');
  if (['partial', 'duplicate'].includes(scenario)) await expect(warning).toHaveText('Some updates cannot currently be verified.');
  if (['conflict', 'unresolved'].includes(scenario)) await expect(warning).toHaveText('Some updates could not be matched reliably to your saved races.');
  await expect(page.locator('[data-key="2026:r000254"] [data-deadline-v2-id]')).toHaveCount(['ambiguous', 'unresolved'].includes(scenario) ? 0 : 1);
});

test('evidence expires in an open tab and after visibility returns', async ({ page }) => {
  await setup(page); await page.goto('/en/my-races/');
  await expect(page.locator('[data-deadline-v2-id]')).toHaveCount(2);
  await page.clock.setFixedTime(new Date('2026-10-23T00:00:01+02:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('[data-deadline-v2-id]')).toHaveCount(0);
  await expect(page.locator('[data-watch-deadlines]')).toHaveCount(0);
  await expect(page.locator('[data-my-race-deadline]')).toHaveCount(2);
  await expect(page.locator('[data-race-watch-unavailable]')).toBeVisible();
  await expect(page.locator('[data-my-race-status-select]')).toHaveCount(4);
});

test('empty saved list has no alert section and makes no watch requests', async ({ page }) => {
  const { requests } = await setup(page, 'ready', []); await page.goto('/moji-teki/');
  await expect(page.locator('[data-my-races-empty]')).toBeVisible();
  await expect(page.locator('[data-race-watch]')).toHaveCount(0);
  expect(requests).not.toContain('/recent_updates'); expect(requests).not.toContain('/deadlines');
});


test('verified labels expire exactly at Ljubljana midnight without user interaction', async ({ page }) => {
  await setup(page, 'ready', defaults, '2026-10-22T23:59:58+02:00');
  await page.clock.pauseAt(new Date('2026-10-22T23:59:59+02:00'));
  // On October 22 the final November 20 deadline also enters the 30-day window.
  await page.goto('/en/my-races/');
  await expect(page.locator('[data-deadline-v2-id]')).toHaveCount(3);
  await page.clock.runFor(1100);
  await expect(page.locator('[data-deadline-v2-id]')).toHaveCount(0);
  await expect(page.locator('[data-watch-deadlines]')).toHaveCount(0);
});

async function revisitTab(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

// Refresh/cancellation tests below isolate the reviewed v2 stream; the added
// v1 calendar feed is independently mocked by setup() and must not inflate it.
const isV2WatchRoute = (url: URL) => url.pathname === '/recent_updates' ||
  (url.pathname === '/deadlines' && url.searchParams.get('contract') === '2');

for (const failure of ['503', 'timeout', 'invalid payload'] as const) test(`retries Race Watch after ${failure} on same-day tab return without changing saved races`, async ({ page }) => {
  const { initial } = await setup(page);
  const calls = { recent: 0, deadlines: 0 };
  const release: Array<() => void> = [];
  await page.route(isV2WatchRoute, async route => {
    const kind = new URL(route.request().url()).pathname === '/recent_updates' ? 'recent' : 'deadlines';
    calls[kind]++;
    if (calls[kind] === 1) {
      if (failure === '503') return route.fulfill({ status: 503, json: { ok: false } });
      if (failure === 'invalid payload') return route.fulfill({ json: { ok: true } });
      await new Promise<void>(resolve => release.push(resolve));
    }
    await route.fulfill({ json: fixture[kind] }).catch(() => { /* An expired request may already be aborted. */ });
  });
  await page.goto('/en/my-races/');
  await expect(page.locator('[data-race-watch-unavailable]')).toBeVisible({ timeout: 15_000 });
  expect(calls).toEqual({ recent: 1, deadlines: 1 });
  await revisitTab(page);
  await expect(page.locator('[data-deadline-v2-id]')).toHaveCount(2);
  await expect(page.locator('[data-watch-update]')).toHaveCount(2);
  expect(calls).toEqual({ recent: 2, deadlines: 2 });
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(initial);
  release.forEach(resolve => resolve());
});

test('refreshes both watch sources on day rollover with the new deadline range', async ({ page }) => {
  await setup(page, 'ready', defaults, '2026-10-19T23:59:58+02:00');
  await page.clock.pauseAt(new Date('2026-10-19T23:59:59+02:00'));
  const ranges: string[] = [];
  let recentCalls = 0;
  await page.route(isV2WatchRoute, route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/deadlines') {
      ranges.push(`${url.searchParams.get('from')}/${url.searchParams.get('to')}`);
      return route.fulfill({ json: fixture.deadlines });
    }
    const recent = structuredClone(fixture.recent);
    recentCalls++;
    if (recentCalls > 1) {
      recent.recent_updates_last_days.period.to = '2026-10-20';
      recent.recent_updates_last_days.period.from = '2026-08-22';
    }
    return route.fulfill({ json: recent });
  });
  await page.goto('/en/my-races/');
  await expect(page.locator('[data-watch-update]')).toHaveCount(2);
  await page.clock.runFor(1100);
  await expect(page.locator('[data-watch-update]')).toHaveCount(2);
  await expect.poll(() => ranges).toEqual(['2026-10-19/2026-11-18', '2026-10-20/2026-11-19']);
  expect(recentCalls).toBe(2);
  await expect(page.locator('[data-race-watch]')).toContainText('20 October 2026');
});

// Simulate a transport that ignores AbortSignal: the cache must still reject late results.
test('hidden midnight waits for a visit, coalesces concurrent visits and rejects older responses', async ({ page }) => {
  const { initial } = await setup(page, 'ready', defaults, '2026-10-19T23:59:58+02:00');
  await page.clock.pauseAt(new Date('2026-10-19T23:59:59+02:00'));
  await page.addInitScript(() => {
    const originalFetch = window.fetch;
    window.fetch = (input, init) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
      return originalFetch(input, ['/recent_updates', '/deadlines'].includes(url.pathname) ? { ...init, signal: undefined } : init);
    };
  });
  const calls = { recent: 0, deadlines: 0 };
  let releaseOld!: () => void;
  let releaseNew!: () => void;
  const oldGate = new Promise<void>(resolve => { releaseOld = resolve; });
  const newGate = new Promise<void>(resolve => { releaseNew = resolve; });
  await page.route(isV2WatchRoute, async route => {
    const url = new URL(route.request().url());
    const kind = url.pathname === '/recent_updates' ? 'recent' : 'deadlines';
    const attempt = ++calls[kind];
    await (attempt === 1 ? oldGate : newGate);
    const payload = structuredClone(fixture[kind]);
    if (attempt > 1 && kind === 'recent') {
      const recent = payload as typeof fixture.recent;
      recent.recent_updates_last_days.period.from = '2026-08-22';
      recent.recent_updates_last_days.period.to = '2026-10-20';
    }
    if (attempt > 1 && kind === 'deadlines') {
      const deadlines = payload as typeof fixture.deadlines;
      expect(url.searchParams.get('from')).toBe('2026-10-20');
      expect(url.searchParams.get('to')).toBe('2026-11-19');
      deadlines.items = [];
      deadlines.stats = { eligible_total: 0, returned_total: 0 };
      deadlines.period = { from: '2026-10-20', to: '2026-11-19' };
    }
    await route.fulfill({ json: payload });
  });
  await page.goto('/en/my-races/');
  await expect.poll(() => calls).toEqual({ recent: 1, deadlines: 1 });
  await page.evaluate(() => Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }));
  await page.clock.runFor(1100);
  expect(calls).toEqual({ recent: 1, deadlines: 1 });
  await revisitTab(page);
  await expect.poll(() => calls).toEqual({ recent: 2, deadlines: 2 });
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  releaseNew();
  await expect(page.locator('[data-watch-update]')).toHaveCount(2);
  await expect(page.locator('[data-deadline-v2-id]')).toHaveCount(0);
  const oldResponses = Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/recent_updates'),
    page.waitForResponse(response => new URL(response.url()).searchParams.get('from') === '2026-10-19')
  ]);
  releaseOld();
  await Promise.all((await oldResponses).map(response => response.finished()));
  await page.clock.runFor(32);
  await expect(page.locator('[data-watch-update]')).toHaveCount(2);
  await expect(page.locator('[data-race-watch]')).toContainText('20 October 2026');
  await expect(page.locator('[data-deadline-v2-id]')).toHaveCount(0);
  expect(calls).toEqual({ recent: 2, deadlines: 2 });
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(initial);
});

const recentForDay = (today: string, limited = false) => {
  const payload = structuredClone(fixture.recent);
  const block = payload.recent_updates_last_days;
  block.period = { from: '2026-11-17', to: today, days: 60 };
  block.events = limited ? [
    { ...block.events[0], recent_update_date: '2026-11-17' },
    { ...block.events[3], recent_update_date: '2026-11-18' },
    ...Array.from({ length: 98 }, (_, index) => ({
      ...block.events[1], row: String(1000 + index), master_row: String(1000 + index), recent_update_date: '2026-11-17'
    }))
  ] : [];
  block.stats = limited ? { new_events_total: 69, updated_events_total: 35, confirmed_events_total: 4 }
    : { new_events_total: 0, updated_events_total: 0, confirmed_events_total: 0 };
  return payload;
};

const emptyDeadlines = (url: URL) => ({
  ...fixture.deadlines, period: { from: url.searchParams.get('from'), to: url.searchParams.get('to') },
  stats: { eligible_total: 0, returned_total: 0 }, items: []
});

for (const [day, expectedTo] of [
  ['2026-11-30', '2026-12-30'], ['2026-12-01', '2026-12-31'],
  ['2026-12-02', '2026-12-31'], ['2026-12-31', '2026-12-31'], ['2027-01-01', null]
] as const) test(`requests applicable v2 dates on ${day} and accepts a complete empty summary`, async ({ page }) => {
  const { requests } = await setup(page, 'ready', [race(265)], `${day}T10:00:00+01:00`);
  const queries: string[] = [];
  await page.route(isV2WatchRoute, route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/recent_updates') return route.fulfill({ json: recentForDay(day) });
    queries.push(url.search);
    if (!expectedTo || url.searchParams.get('to')!.slice(0, 4) !== '2026') {
      return route.fulfill({ json: { ok: false, code: 'DEADLINE_YEAR_RANGE_MISMATCH' } });
    }
    return route.fulfill({ json: emptyDeadlines(url) });
  });
  await page.goto('/en/my-races/');
  const watch = page.locator('[data-race-watch]');
  await expect(watch.getByText('There are no recent updates in the available summary.')).toHaveCount(1);
  await expect(watch.locator('[data-race-watch-unavailable], [data-watch-update], [data-watch-deadlines]')).toHaveCount(0);
  await expect(watch).not.toContainText('up to 100 updates');
  expect(queries).toEqual(expectedTo ? [`?contract=2&year=2026&from=${day}&to=${expectedTo}&limit=100`] : []);
  expect(requests.filter(path => path === '/deadlines')).toHaveLength(0);
});

for (const language of ['sl', 'en'] as const) for (const width of [390, 1440]) {
  test(`108/100 preserves recent and older updates without a warning in ${language} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const { initial, errors, requests } = await setup(page, 'ready', defaults, '2026-12-02T10:00:00+01:00');
    const watchRequests: string[] = [];
    await page.route(isV2WatchRoute, route => {
      const url = new URL(route.request().url());
      watchRequests.push(url.pathname + url.search);
      return route.fulfill({ json: url.pathname === '/recent_updates' ? recentForDay('2026-12-02', true) : emptyDeadlines(url) });
    });
    await page.goto(language === 'sl' ? '/moji-teki/' : '/en/my-races/');
    const watch = page.locator('[data-race-watch]');
    const coverage = watch.locator('[data-my-races-disclosure="coverage"]');
    const limit = coverage.getByText(language === 'sl' ? /Koledar vrne največ 100 posodobitev/ : /The calendar returns up to 100 updates/);
    await expect(watch.getByRole('status')).toHaveCount(0);
    await expect(watch.locator('[data-race-watch-unavailable]')).toHaveCount(0);
    await expect(watch.locator('[data-watch-update="NEW"] time')).toHaveAttribute('datetime', '2026-11-18');
    await expect(watch.locator('[data-watch-update="NEW"]')).toBeVisible();
    await expect(limit).toBeHidden();
    await coverage.locator('summary').click();
    await expect(limit).toBeVisible();
    const older = watch.locator('[data-my-races-disclosure="older-updates"]');
    await expect(older.locator('[data-watch-update]')).toBeHidden();
    await older.locator('summary').click();
    await expect(older.locator('time')).toHaveAttribute('datetime', '2026-11-17');
    await expect(older.locator('time')).toBeVisible();
    expect(watchRequests.sort()).toEqual([
      '/deadlines?contract=2&year=2026&from=2026-12-02&to=2026-12-31&limit=100',
      '/recent_updates?years=2026,2027&days=60&limit=100'
    ]);
    expect(requests.filter(path => path === '/deadlines')).toHaveLength(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(initial);
    expect(errors).toEqual([]);
  });
}

test('limited summary with no newer matches uses a scoped empty message', async ({ page }) => {
  await setup(page, 'ready', [race(265)], '2026-12-02T10:00:00+01:00');
  await page.route(isV2WatchRoute, route => {
    const url = new URL(route.request().url());
    return route.fulfill({ json: url.pathname === '/recent_updates' ? recentForDay('2026-12-02', true) : emptyDeadlines(url) });
  });
  await page.goto('/moji-teki/');
  const watch = page.locator('[data-race-watch]');
  await expect(watch.getByText('V razpoložljivem povzetku ni novejših posodobitev.')).toHaveCount(1);
  await expect(watch.locator('[data-race-watch-unavailable]')).toHaveCount(0);
  await expect(watch.locator('[data-my-races-disclosure="older-updates"] [data-watch-update]')).toHaveCount(1);
});

test('open tab crosses Ljubljana New Year while the 2027 calendar deadline remains available', async ({ page }) => {
  await setup(page, 'ready', [race(37, '2027', 'planning')], '2026-12-31T23:59:58+01:00');
  await page.clock.pauseAt(new Date('2026-12-31T23:59:59+01:00'));
  const v2: string[] = [];
  const v1: string[] = [];
  const recent: string[] = [];
  await page.route(url => ['/recent_updates', '/deadlines'].includes(url.pathname), route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/recent_updates') {
      const today = recent.length ? '2027-01-01' : '2026-12-31';
      recent.push(url.search);
      return route.fulfill({ json: recentForDay(today) });
    }
    if (url.searchParams.get('contract') === '2') {
      v2.push(url.search);
      return route.fulfill({ json: emptyDeadlines(url) });
    }
    v1.push(url.search);
    const event = fixture.masters[2027].data[0];
    const deadline = { deadline_id: '2027|37|2027-01-10|cheaper', deadline_date: '2027-01-10', deadline_type: 'cheaper', deadline_label: 'Rok cenejše prijave', master_sheet: '2027', master_row: '37', datum: event.datum, naziv_prireditve: event.naziv_prireditve, kraj: event.kraj, zanesljivost: 'visoka', zadnja_preveritev: '2026-12-31', vir_dodatno: 'https://example.org/race-2027/' };
    return route.fulfill({ json: { ...emptyDeadlines(url), contract_version: 1, stats: { eligible_total: 1, returned_total: 1 }, items: [deadline] } });
  });
  await page.goto('/en/my-races/');
  const watch = page.locator('[data-race-watch]');
  await expect(watch.locator('[data-watch-deadline-2027] time')).toHaveAttribute('datetime', '2027-01-10');
  await expect(watch).toContainText('10 days');
  await page.clock.runFor(1100);
  await expect(watch).toContainText('9 days');
  await expect(watch.getByRole('status')).toHaveCount(0);
  await expect(watch.locator('[data-race-watch-unavailable], [data-watch-deadlines]')).toHaveCount(0);
  expect(v2).toEqual(['?contract=2&year=2026&from=2026-12-31&to=2026-12-31&limit=100']);
  expect(v1).toEqual([
    '?years=2026,2027&from=2026-12-31&to=2027-01-30&limit=50',
    '?years=2026,2027&from=2027-01-01&to=2027-01-31&limit=50'
  ]);
  expect(recent).toEqual(Array(2).fill('?years=2026,2027&days=60&limit=100'));
});

test('a same-day visit refreshes successful cached data once, with no polling', async ({ page }) => {
  await setup(page);
  const calls = { recent: 0, deadlines: 0 };
  await page.route(isV2WatchRoute, route => {
    const kind = new URL(route.request().url()).pathname === '/recent_updates' ? 'recent' : 'deadlines';
    calls[kind]++;
    const payload = structuredClone(fixture[kind]);
    if (kind === 'recent' && calls.recent > 1) (payload as typeof fixture.recent).recent_updates_last_days.events[0].update_type = 'confirmed';
    return route.fulfill({ json: payload });
  });
  await page.goto('/en/my-races/');
  await expect(page.locator('[data-watch-update="UPDATED"]')).toHaveCount(1);
  await expect(page.locator('[data-deadline-v2-id]')).toHaveCount(2);
  await page.clock.runFor(60_000);
  expect(calls).toEqual({ recent: 1, deadlines: 1 });
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect(page.locator('[data-watch-update="CONFIRMED"]')).toHaveCount(1);
  expect(calls).toEqual({ recent: 2, deadlines: 2 });
  await page.clock.runFor(60_000);
  expect(calls).toEqual({ recent: 2, deadlines: 2 });
});

for (const language of ['sl', 'en'] as const) for (const width of [390, 768, 1440]) {
  test(`U10 ${language} ${width}: one featured next race, deadline and compact updates`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const { initial, errors } = await setup(page);
    await page.goto(language === 'sl' ? '/moji-teki/' : '/en/my-races/');
    const next = page.locator('[data-next-race-step]');
    const deadline = page.locator('[data-next-registration-deadline]');
    const first = page.locator('[data-next-race]');
    await expect(next).toContainText('4. Lahinja Trail');
    await expect(deadline).toContainText('Go4trail');
    await expect(page.locator('.my-races-local-note')).toHaveCount(1);
    await expect(page.locator('.my-races-local-note')).toHaveText(language === 'sl'
      ? 'Shranjeno v tem brskalniku. Shranjen tek ni prijava.'
      : 'Saved in this browser. Saving is not registration.');
    await expect(first.locator('[data-my-race-status-select]')).toHaveValue('following');
    const layout = await page.evaluate(() => {
      const y = (selector: string) => document.querySelector(selector)!.getBoundingClientRect().top + scrollY;
      return { next: y('[data-next-race-step]'), deadline: y('[data-next-registration-deadline]'), first: y('[data-next-race]'), title: y('[data-next-race] h3'), watch: y('[data-race-watch]'), export: y('.my-races-toolbar'), overflow: document.documentElement.scrollWidth > innerWidth };
    });
    expect(layout.next).toEqual(layout.first);
    expect(layout.deadline).toBeLessThan(layout.first);
    expect(layout.first).toBeLessThan(layout.export);
    expect(layout.watch).toBeGreaterThan(layout.first);
    expect(layout.overflow).toBe(false);
    if (width === 390) expect(layout.title).toBeLessThanOrEqual(1000);
    await first.scrollIntoViewIfNeeded();
    await expect(first).toBeInViewport();
    const tabs = page.getByRole('tab');
    await tabs.first().focus();
    await page.keyboard.press('End');
    await expect(tabs.last()).toBeFocused();
    await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('[data-my-races-panel="season"]')).toBeVisible();
    await page.keyboard.press('Home');
    await expect(tabs.first()).toBeFocused();
    await expect(page.locator('[data-my-races-panel="plan"]')).toBeVisible();
    expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(initial);
    expect(errors).toEqual([]);
  });
}
