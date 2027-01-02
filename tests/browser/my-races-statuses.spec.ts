import { text as readStreamText } from 'node:stream/consumers';
import { expect, test, type Page } from '@playwright/test';
import type { SavedRace, SavedRaceStatus } from '../../src/utils-saved-races';
import { decodeSharedRaceSelection } from '../../src/utils-shared-race-selection';

const API_HOST = 'https://stk-master-api.igor-kalsek.workers.dev';
const ANALYTICS_HOST = 'https://script.google.com';
const V1_KEY = 'stkSavedRacesV1';
const V2_KEY = 'stkSavedRacesV2';
const SNAPSHOT_KEY = 'stkCompletedRaceSnapshotsV1';

type SavedRaceFixture = { eventId: string; year: string; date: string; title: string; status?: SavedRaceStatus };

const races2026 = [
  {
    row: '101',
    datum: '2026-08-15',
    naziv_prireditve: 'Ljubljana Test Run',
    kraj: 'Ljubljana',
    regija: 'Osrednjeslovenska',
    tip_podlage: 'cesta',
    razdalje_km: '10',
    status_dogodka: 'potrjeno',
    vidno_v_javnem_koledarju: 'DA',
    povezava_razpis: 'https://example.com/notice-101',
    povezava_prijava: 'https://example.com/register-101'
  },
  {
    row: '102',
    datum: '2026-09-20',
    naziv_prireditve: 'Maribor Test Trail',
    kraj: 'Maribor',
    regija: 'Podravska',
    tip_podlage: 'trail',
    razdalje_km: '15',
    status_dogodka: 'potrjeno',
    vidno_v_javnem_koledarju: 'DA'
  },
  {
    row: '103',
    datum: '2026-10-10',
    naziv_prireditve: 'Celje Test Run',
    kraj: 'Celje',
    regija: 'Savinjska',
    tip_podlage: 'cesta',
    razdalje_km: '5',
    status_dogodka: 'potrjeno',
    vidno_v_javnem_koledarju: 'DA'
  },
  {
    row: '104',
    datum: '2026-01-10',
    naziv_prireditve: 'Past Test Run',
    kraj: 'Kranj',
    regija: 'Gorenjska',
    tip_podlage: 'cesta',
    razdalje_km: '10',
    status_dogodka: 'potrjeno',
    vidno_v_javnem_koledarju: 'DA'
  }
];

const additional2026 = [
  {
    leto: '2026',
    master_sheet: '2026',
    master_row: '101',
    datum: '2026-08-15',
    naziv_prireditve: 'Ljubljana Test Run',
    zanesljivost: 'visoka',
    rok_cenejse_prijave: '2026-07-18',
    rok_prijave: '2026-07-23'
  }
];


const statusFilterAdditional2026 = [
  {
    leto: '2026', master_sheet: '2026',
    master_row: '101',
    datum: '2026-08-15',
    naziv_prireditve: 'Ljubljana Test Run',
    zanesljivost: 'visoka',
    rok_cenejse_prijave: '2026-07-18',
    rok_prijave: '2026-07-24'
  },
  {
    leto: '2026', master_sheet: '2026',
    master_row: '102',
    datum: '2026-09-20',
    naziv_prireditve: 'Maribor Test Trail',
    zanesljivost: 'visoka',
    rok_cenejse_prijave: '2026-07-19',
    rok_prijave: '2026-07-25'
  },
  {
    leto: '2026', master_sheet: '2026',
    master_row: '103',
    datum: '2026-10-10',
    naziv_prireditve: 'Celje Test Run',
    zanesljivost: 'visoka',
    rok_cenejse_prijave: '2026-07-20',
    rok_prijave: '2026-07-26'
  }
];

const duplicateAdditional2026 = [
  {
    leto: '2026',
    master_sheet: '2026',
    master_row: '101',
    datum: '2026-08-15',
    naziv_prireditve: 'Ljubljana Test Run',
    zanesljivost: 'visoka',
    rok_cenejse_prijave: '2026-07-16',
    rok_prijave: '2026-07-16'
  }
];

const byId: Record<string, SavedRaceFixture> = {
  r000101: { eventId: 'r000101', year: '2026', date: '2026-08-15', title: 'Ljubljana Test Run' },
  r000102: { eventId: 'r000102', year: '2026', date: '2026-09-20', title: 'Maribor Test Trail' },
  r000103: { eventId: 'r000103', year: '2026', date: '2026-10-10', title: 'Celje Test Run' },
  r000104: { eventId: 'r000104', year: '2026', date: '2026-01-10', title: 'Past Test Run' },
  r000101_2027: { eventId: 'r000101', year: '2027', date: '2027-08-15', title: 'Ljubljana Future Run' }
};

const v2Race = (id: keyof typeof byId, status: SavedRaceStatus): SavedRace => ({ version: 2, ...byId[id], status });
const legacyRace = (id: keyof typeof byId) => ({ version: 1, ...byId[id] });
const card = (page: Page, key: string) => page.locator(`[data-key="${key}"]`);
const deadlineGroup = (page: Page, key: string) => card(page, key).locator('[data-my-race-deadlines]');
const count = (page: Page, status: SavedRaceStatus) => page.locator(`[data-my-races-status-count="${status}"]`);
const filter = (page: Page, status: SavedRaceStatus | 'all') => page.locator(`[data-my-races-status-filter="${status}"]`);

async function freezeLjubljanaDate(page: Page, todayIso = '2026-07-15') {
  const clock = (page as Page & { clock?: { setFixedTime: (date: Date) => Promise<void> } }).clock;
  if (clock?.setFixedTime) {
    await clock.setFixedTime(new Date(`${todayIso}T10:00:00+02:00`));
    return;
  }
  await page.addInitScript((iso) => {
    const fixed = new Date(`${iso}T08:00:00.000Z`).getTime();
    const RealDate = Date;
    class MockDate extends RealDate {
      constructor(...args: any[]) {
        if (args.length === 0) super(fixed);
        else super(args[0], args[1], args[2], args[3], args[4], args[5], args[6]);
      }
      static now() { return fixed; }
    }
    Object.defineProperty(window, 'Date', { configurable: true, value: MockDate });
  }, todayIso);
}

async function mockMyRacesApis(page: Page, options: { additional?: unknown[]; additional2027?: unknown[]; races2026?: unknown[]; races2027?: unknown[]; additionalStatus?: number; masterStatus?: number; masterFailures2026?: number; masterGate?: Promise<void>; master2026RetryGate?: Promise<void>; master2026Gate?: Promise<void>; master2027Gate?: Promise<void>; additionalGate?: Promise<void>; additional2026Gate?: Promise<void>; additional2027Gate?: Promise<void> } = {}) {
  const analytics: unknown[] = [];
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const isExpectedAdditionalFailure = Boolean(options.additionalStatus && options.additionalStatus >= 400) && msg.text().includes('Failed to load resource');
    if (!isExpectedAdditionalFailure) pageErrors.push(msg.text());
  });

  const requestCounts = { master2026: 0, master2027: 0, additional: 0, additional2026: 0, additional2027: 0 };
  await page.route(`${API_HOST}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/recent_updates' || url.pathname === '/deadlines') return route.fulfill({ json: { ok: false } });
    if (url.pathname === '/additional') {
      if (options.additionalGate) await options.additionalGate;
      const additionalYear = url.searchParams.get('year') === '2027' ? '2027' : '2026';
      if (additionalYear === '2027' && options.additional2027Gate) await options.additional2027Gate;
      if (additionalYear === '2026' && options.additional2026Gate) await options.additional2026Gate;
      requestCounts.additional += 1;
      requestCounts[additionalYear === '2027' ? 'additional2027' : 'additional2026'] += 1;
      if (options.additionalStatus && options.additionalStatus >= 400) return route.fulfill({ status: options.additionalStatus, contentType: 'application/json', body: JSON.stringify({ error: 'additional failed' }) });
      const rows = url.searchParams.get('year') === '2027' ? options.additional2027 ?? [] : options.additional ?? additional2026;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: rows }) });
    }

    if (options.masterGate) await options.masterGate;
    if (url.searchParams.get('year') === '2027') {
      requestCounts.master2027 += 1;
      if (options.master2027Gate) await options.master2027Gate;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(options.races2027 ?? []) });
    }

    requestCounts.master2026 += 1;
    if (requestCounts.master2026 > 1 && options.master2026RetryGate) await options.master2026RetryGate;
    else if (options.master2026Gate) await options.master2026Gate;
    if ((options.masterStatus && options.masterStatus >= 400) || requestCounts.master2026 <= (options.masterFailures2026 ?? 0)) return route.fulfill({ status: options.masterStatus ?? 503, contentType: 'application/json', body: JSON.stringify({ error: 'master failed' }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(options.races2026 ?? races2026) });
  });

  await page.route(`${ANALYTICS_HOST}/**`, async (route) => {
    const postData = route.request().postData();
    if (postData) {
      try { analytics.push(JSON.parse(postData)); } catch { analytics.push(postData); }
    }
    return route.fulfill({ status: 204, body: '' });
  });

  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: undefined });
  });

  return { analytics, pageErrors, requestCounts };
}

async function seedLegacySavedRaces(page: Page, races: ReturnType<typeof legacyRace>[]) {
  await page.addInitScript(({ key, racesToSeed }) => {
    const marker = 'stk-test-seeded-v1';
    if (sessionStorage.getItem(marker) === 'true') return;
    localStorage.clear();
    localStorage.setItem(key, JSON.stringify({ version: 1, races: racesToSeed }));
    sessionStorage.setItem(marker, 'true');
  }, { key: V1_KEY, racesToSeed: races });
}

async function seedV2SavedRaces(page: Page, races: SavedRace[]) {
  await page.addInitScript(({ key, racesToSeed }) => {
    const marker = 'stk-test-seeded-v2';
    if (sessionStorage.getItem(marker) === 'true') return;
    localStorage.clear();
    localStorage.setItem(key, JSON.stringify({ version: 2, races: racesToSeed }));
    sessionStorage.setItem(marker, 'true');
  }, { key: V2_KEY, racesToSeed: races });
}

async function readSavedRacesV2(page: Page) {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, V2_KEY);
}

async function readLegacySavedRaces(page: Page) {
  return page.evaluate((key) => localStorage.getItem(key), V1_KEY);
}

async function openMyRaces(page: Page, path = '/moji-teki/', todayIso = '2026-07-15') {
  await freezeLjubljanaDate(page, todayIso);
  await page.goto(path);
  await expect(page.locator('[data-my-races-app]')).not.toContainText(/Loading saved races|Nalagamo shranjene teke/);
}

async function expectNoUnexpectedErrors(pageErrors: string[]) {
  await expect.poll(() => pageErrors).toEqual([]);
}

test('renders a chronological, month-grouped agenda with one accessible next-race emphasis', async ({ page }) => {
  const sameMonthRace = { ...races2026[0], row: '105', datum: '2026-08-29', naziv_prireditve: 'Very Long Second August Race Name', kraj: 'A very long place name that must wrap safely' };
  const { pageErrors } = await mockMyRacesApis(page, { races2026: [races2026[2], sameMonthRace, races2026[0], races2026[1], races2026[3]] });
  await seedV2SavedRaces(page, [
    v2Race('r000103', 'planning'),
    { version: 2, eventId: 'r000105', year: '2026', date: '2026-08-29', title: sameMonthRace.naziv_prireditve, status: 'registered' },
    v2Race('r000101', 'following'),
    v2Race('r000102', 'registered'),
    v2Race('r000104', 'completed'),
    { version: 2, eventId: 'r999999', year: '2025', date: '2025-03-01', title: 'Legacy missing race', status: 'following' }
  ]);

  await openMyRaces(page);

  const upcomingAgenda = page.locator('.my-race-agenda').first();
  await expect(upcomingAgenda.locator('.my-race-card')).toHaveCount(4);
  expect(await upcomingAgenda.locator('.my-race-card').evaluateAll((cards) => cards.map((card) => card.getAttribute('data-key')))).toEqual(['2026:r000101', '2026:r000105', '2026:r000102', '2026:r000103']);
  await expect(upcomingAgenda.locator('[data-next-race="true"]')).toHaveCount(1);
  await expect(upcomingAgenda.locator('[data-next-race="true"]')).toHaveAccessibleName(/Naslednji shranjeni tek/);
  await expect(upcomingAgenda.locator('.my-race-month')).toHaveText(['avgust 2026', 'september 2026', 'oktober 2026']);
  await expect(page.locator('.my-races-secondary .my-race-card.is-completed')).toHaveCount(1);
  await expect(page.locator('.my-races-secondary [data-key="2025:r999999"]')).toContainText('Legacy missing race');
  expect(await page.locator('.my-race-axis-marker').evaluateAll((nodes) => nodes.every((node) =>
    node.getAttribute('aria-hidden') === 'true'
    && !node.hasAttribute('tabindex')
    && !node.matches('a, button, input, select, textarea')
  ))).toBe(true);
  await expectNoUnexpectedErrors(pageErrors);
});

test('shows a compact same-day note for planned/registered races and updates it with filters and statuses', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const sameDayRace = { ...races2026[0], row: '105', naziv_prireditve: 'Second August Race' };
  const { pageErrors } = await mockMyRacesApis(page, { races2026: [races2026[0], sameDayRace, races2026[1]] });
  await seedV2SavedRaces(page, [
    v2Race('r000101', 'planning'),
    { version: 2, eventId: 'r000105', year: '2026', date: '2026-08-15', title: 'Second August Race', status: 'registered' },
    v2Race('r000102', 'following')
  ]);
  await openMyRaces(page);
  const note = page.locator('[data-my-races-same-day]');
  await expect(note).toHaveCount(1);
  await expect(note).toContainText('2 teka na isti dan');
  await expect(note.locator('a')).toHaveCount(2);
  await expect(note.locator('a[href="#my-race-2026-r000101"]')).toHaveCount(1);
  await expect(note.locator('a[href="#my-race-2026-r000105"]')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await filter(page, 'registered').click();
  await expect(note).toHaveCount(0);
  await filter(page, 'all').click();
  await expect(note).toHaveCount(1);
  await card(page, '2026:r000101').locator('[data-my-race-status-select]').selectOption('following');
  await expect(note).toHaveCount(0);
  await expectNoUnexpectedErrors(pageErrors);
});

test('localizes the same-day note in English on a desktop without adding any alert to the season tab', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const sameDayRace = { ...races2026[0], row: '105', naziv_prireditve: 'Second August Race' };
  const { pageErrors } = await mockMyRacesApis(page, { races2026: [races2026[0], sameDayRace] });
  await seedV2SavedRaces(page, [
    v2Race('r000101', 'planning'),
    { version: 2, eventId: 'r000105', year: '2026', date: '2026-08-15', title: 'Second August Race', status: 'registered' }
  ]);
  await openMyRaces(page, '/en/my-races/');
  await expect(page.locator('[data-my-races-same-day]')).toContainText('2 races on the same day');
  await expect(page.locator('[data-my-races-same-day] a')).toHaveCount(2);
  await page.locator('[data-my-races-tab="season"]').click();
  await expect(page.locator('[data-my-races-panel="season"]')).toBeVisible();
  await expect(page.locator('[data-my-races-same-day]')).toBeHidden();
  await expectNoUnexpectedErrors(pageErrors);
});

for(const [language,width] of [['sl',390],['en',1440]] as const) test('guided same-day note compares exact public races without private statuses '+language,async({page})=>{
 const en=language==='en';await page.setViewportSize({width,height:900});
 const sameDayRace={...races2026[0],row:'105',naziv_prireditve:'Second August Race'};
 const {pageErrors}=await mockMyRacesApis(page,{races2026:[races2026[0],sameDayRace]});
 await seedV2SavedRaces(page,[v2Race('r000101','planning'),{version:2,eventId:'r000105',year:'2026',date:'2026-08-15',title:'Second August Race',status:'registered'}]);
 await openMyRaces(page,(en?'/en/my-races/':'/moji-teki/')+'?guided=1&year=2026');
 const note=page.locator('[data-my-races-same-day]');await expect(note).toBeVisible();await expect(note.locator('a[href^="#my-race-"]')).toHaveCount(2);
 const comparison=note.getByRole('link',{name:en?'Compare races →':'Primerjajte teke →',exact:true});await expect(comparison).toBeVisible();
 const url=new URL((await comparison.getAttribute('href'))!,page.url());expect(url.pathname).toBe(en?'/en/race-selection/':'/izbor-tekov/');expect(url.search).toBe('');
 const decoded=decodeSharedRaceSelection(url.hash.slice(3));expect(decoded?.map(x=>[x.year,x.eventId,x.date])).toEqual([['2026','r000101','2026-08-15'],['2026','r000105','2026-08-15']]);
 expect(decoded?.every(x=>Object.keys(x).sort().join(',')==='date,eventId,fingerprint,year')).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await expectNoUnexpectedErrors(pageErrors);
});

test('skips a completed race today and keeps the next-race summary aligned with the highlighted card', async ({ page }) => {
  const todayRace = { ...races2026[3], datum: '2026-07-15', naziv_prireditve: 'Completed Today Run' };
  const { pageErrors } = await mockMyRacesApis(page, { additional: [], races2026: [races2026[1], todayRace] });
  await seedV2SavedRaces(page, [
    { version: 2, eventId: 'r000104', year: '2026', date: '2026-07-15', title: todayRace.naziv_prireditve, status: 'completed' },
    v2Race('r000102', 'planning')
  ]);

  await openMyRaces(page);

  const completedToday = card(page, '2026:r000104');
  const nextRace = card(page, '2026:r000102');
  await expect(completedToday).toHaveClass(/is-completed/);
  await expect(completedToday).not.toHaveClass(/is-next/);
  await expect(completedToday).not.toHaveAttribute('data-next-race');
  await expect(nextRace).toHaveClass(/is-next/);
  await expect(nextRace).toHaveAttribute('data-next-race', 'true');
  await expect(page.locator('[data-next-race="true"]')).toHaveCount(1);
  const summary = page.locator('[data-next-race-step]');
  await expect(summary).toContainText('Maribor Test Trail');
  await expect(summary).toHaveAttribute('data-next-race','true');
  await expect(page.locator('[data-next-race-step]')).toHaveCount(1);
  await expectNoUnexpectedErrors(pageErrors);
});

test('does not mark a next race when every upcoming race is completed', async ({ page }) => {
  const todayRace = { ...races2026[3], datum: '2026-07-15', naziv_prireditve: 'Completed Today Run' };
  const { pageErrors } = await mockMyRacesApis(page, { additional: [], races2026: [races2026[1], todayRace] });
  await seedV2SavedRaces(page, [
    { version: 2, eventId: 'r000104', year: '2026', date: '2026-07-15', title: todayRace.naziv_prireditve, status: 'completed' },
    v2Race('r000102', 'completed')
  ]);

  await openMyRaces(page);

  await expect(page.locator('.my-race-card.is-completed')).toHaveCount(2);
  await expect(page.locator('.my-race-card.is-next')).toHaveCount(0);
  await expect(page.locator('[data-next-race="true"]')).toHaveCount(0);
  await expect(page.locator('[data-next-race-step]')).toHaveCount(0);
  await expectNoUnexpectedErrors(pageErrors);
});

test('attaches a 2027 deadline only to the matching 2027 saved race', async ({ page }) => {
  const race2027 = { ...races2026[0], datum: '2027-08-15', naziv_prireditve: 'Ljubljana Future Run' };
  const additional2027 = [{ ...additional2026[0], leto: '2027', master_sheet: '2027', datum: '2027-08-15', naziv_prireditve: 'Ljubljana Future Run', rok_cenejse_prijave: '', rok_prijave: '2027-08-01' }];
  const conflicting2026 = [{ ...additional2026[0], rok_prijave: '2026-07-23' }];
  const { pageErrors, requestCounts } = await mockMyRacesApis(page, { additional: conflicting2026, additional2027, races2027: [race2027] });
  await seedV2SavedRaces(page, [v2Race('r000101_2027', 'following')]);

  await openMyRaces(page);

  const raceCard = card(page, '2027:r000101');
  await expect(raceCard).toBeVisible();
  const registrationDeadline = raceCard.locator('[data-my-race-deadline][data-deadline-kind="registration"]');
  await expect(registrationDeadline).toHaveCount(1);
  await expect(registrationDeadline).toContainText('1. avgusta');
  await expect(raceCard).not.toContainText('23. julija');
  expect(requestCounts.additional2026).toBe(0);
  expect(requestCounts.additional2027).toBe(1);
  expect(requestCounts.master2026).toBe(0);
  expect(requestCounts.master2027).toBe(1);
  await expectNoUnexpectedErrors(pageErrors);
});

for (const firstYear of ['2026', '2027'] as const) {
  test(`keeps both years enriched when ${firstYear} resolves first`, async ({ page }) => {
    let releaseMaster2026!: () => void;
    let releaseMaster2027!: () => void;
    let releaseAdditional2026!: () => void;
    let releaseAdditional2027!: () => void;
    const master2026Gate = new Promise<void>((resolve) => { releaseMaster2026 = resolve; });
    const master2027Gate = new Promise<void>((resolve) => { releaseMaster2027 = resolve; });
    const additional2026Gate = new Promise<void>((resolve) => { releaseAdditional2026 = resolve; });
    const additional2027Gate = new Promise<void>((resolve) => { releaseAdditional2027 = resolve; });
    const race2027 = { ...races2026[0], datum: '2027-08-15', naziv_prireditve: 'Ljubljana Future Run' };
    const additional2027 = [{ ...additional2026[0], leto: '2027', master_sheet: '2027', datum: '2027-08-15', naziv_prireditve: 'Ljubljana Future Run', rok_cenejse_prijave: '', rok_prijave: '2027-08-01' }];
    const { requestCounts } = await mockMyRacesApis(page, { races2027: [race2027], additional2027, master2026Gate, master2027Gate, additional2026Gate, additional2027Gate });
    await seedV2SavedRaces(page, [v2Race('r000101', 'following'), v2Race('r000101_2027', 'following')]);
    await freezeLjubljanaDate(page);
    await page.goto('/moji-teki/');

    if (firstYear === '2026') {
      releaseMaster2026();
      releaseAdditional2026();
      releaseAdditional2027(); // Explicitly prove optional data may arrive before its master.
      releaseMaster2027();
    } else {
      releaseAdditional2027(); // Explicitly prove optional data may arrive before its master.
      releaseMaster2027();
      releaseMaster2026();
      releaseAdditional2026();
    }

    await expect(card(page, '2026:r000101')).toContainText('23. julija');
    await expect(card(page, '2027:r000101')).toContainText('1. avgusta');
    expect(requestCounts).toMatchObject({ master2026: 1, master2027: 1, additional2026: 1, additional2027: 1 });
  });
}

test('does not fetch race details for an empty local dashboard and loads the past calendar only on demand', async ({ page }) => {
  const { requestCounts } = await mockMyRacesApis(page);
  await seedV2SavedRaces(page, []);
  await openMyRaces(page, '/moji-teki/?view=season');
  expect(requestCounts).toMatchObject({ master2026: 0, master2027: 0, additional2026: 0, additional2027: 0 });
  await page.getByRole('button', { name: 'Dodajte pretekli tek' }).click();
  await expect.poll(() => requestCounts.master2026).toBe(1);
  expect(requestCounts).toMatchObject({ master2027: 0, additional2026: 0, additional2027: 0 });
});

test('finishes the past-race picker with a localized error while preserving the local dashboard', async ({ page }) => {
  await mockMyRacesApis(page, { masterStatus: 503 });
  await seedV2SavedRaces(page, [v2Race('r000101', 'following')]);
  await openMyRaces(page, '/moji-teki/?view=season');
  await page.getByRole('button', { name: 'Dodajte pretekli tek' }).click();
  await expect(page.getByText('Preteklih tekov trenutno ni bilo mogoče naložiti.')).toBeVisible();
  await expect(page.locator('[data-past-race-results]').getByRole('status')).toHaveCount(0);
  await expect(page.locator('[data-my-season-app]')).toBeVisible();
  const localCard = card(page, '2026:r000101');
  await expect(localCard).toContainText(byId.r000101.title);
  await expect(localCard).toContainText('15. 8. 2026');
  await expect(localCard.locator('[data-my-race-status-select]')).toHaveAttribute('data-event-date', '2026-08-15');
  await expect(localCard).toHaveAttribute('data-key', '2026:r000101');
  await expect(localCard.locator('[data-my-race-status-select]')).toHaveAttribute('data-event-id', 'r000101');
  await expect(localCard.getByLabel('Moj status')).toHaveValue('following');
});

test('keeps the global status tied to required 2027 requests while the separate 2026 picker loads locally', async ({ page }) => {
  let releaseAdditional2027!: () => void;
  let releaseMaster2026!: () => void;
  const additional2027Gate = new Promise<void>((resolve) => { releaseAdditional2027 = resolve; });
  const master2026Gate = new Promise<void>((resolve) => { releaseMaster2026 = resolve; });
  const race2027 = { ...races2026[0], datum: '2027-08-15', naziv_prireditve: 'Ljubljana Future Run' };
  const past2026 = { ...races2026[0], datum: '2026-01-10', naziv_prireditve: 'Ljubljana Winter Run' };
  const { requestCounts } = await mockMyRacesApis(page, { races2026: [past2026], races2027: [race2027], additional2027Gate, master2026Gate });
  await seedV2SavedRaces(page, [v2Race('r000101_2027', 'following')]);
  await openMyRaces(page, '/moji-teki/?view=season', '2026-07-15');
  const globalStatusMount = page.locator('[data-my-races-update-status-mount]');
  await expect(globalStatusMount.getByRole('status')).toHaveText('Posodabljamo podatke …');
  await expect.poll(() => requestCounts.master2027).toBe(1);
  expect(requestCounts.additional2026).toBe(0);

  releaseAdditional2027();
  await expect(globalStatusMount.getByRole('status')).toHaveCount(0);
  await page.getByRole('button', { name: 'Dodajte pretekli tek' }).click();
  const pickerStatusMount = page.locator('[data-past-race-results]');
  await expect(pickerStatusMount.getByRole('status')).toHaveText('Nalagamo pretekle teke …');
  await expect(globalStatusMount.getByRole('status')).toHaveCount(0);
  await expect.poll(() => requestCounts.master2026).toBe(1);

  releaseMaster2026();
  await expect(pickerStatusMount.getByRole('status')).toHaveCount(0);
  await expect(page.locator('.past-race-result')).toContainText('Ljubljana Winter Run');
  await expect(globalStatusMount.getByRole('status')).toHaveCount(0);
  expect(requestCounts).toMatchObject({ master2026: 1, master2027: 1, additional2026: 0, additional2027: 1 });
});

test('retries a transient past-race master failure once after closing and reopening the picker', async ({ page }) => {
  let releaseRetry!: () => void;
  const master2026RetryGate = new Promise<void>((resolve) => { releaseRetry = resolve; });
  const { requestCounts } = await mockMyRacesApis(page, { masterFailures2026: 1, master2026RetryGate });
  await seedV2SavedRaces(page, []);
  await openMyRaces(page, '/moji-teki/?view=season', '2026-07-15');
  const toggle = page.getByRole('button', { name: 'Dodajte pretekli tek' });
  const pickerResults = page.locator('[data-past-race-results]');

  await toggle.click();
  await expect(pickerResults.getByText('Preteklih tekov trenutno ni bilo mogoče naložiti.')).toBeVisible();
  expect(requestCounts.master2026).toBe(1);
  await toggle.click();
  await toggle.click();
  await expect(pickerResults.getByRole('status')).toHaveText('Nalagamo pretekle teke …');
  await expect.poll(() => requestCounts.master2026).toBe(2);
  await toggle.click();
  await toggle.click();
  expect(requestCounts.master2026).toBe(2);

  releaseRetry();
  await expect(pickerResults.getByRole('status')).toHaveCount(0);
  await expect(page.locator('.past-race-result').first()).toBeVisible();
  expect(requestCounts.master2026).toBe(2);
  await expect(page.locator('[data-my-season-app]')).toBeVisible();
});

test('keeps one picker listener and one master request while a pending picker is closed and reopened', async ({ page }) => {
  let releaseMaster!: () => void;
  const master2026Gate = new Promise<void>((resolve) => { releaseMaster = resolve; });
  const { requestCounts } = await mockMyRacesApis(page, { master2026Gate });
  await seedV2SavedRaces(page, []);
  await openMyRaces(page, '/moji-teki/?view=season');
  const toggle = page.getByRole('button', { name: 'Dodajte pretekli tek' });
  const picker = page.locator('[data-past-race-picker]');

  await toggle.click();
  await expect(picker).toBeVisible();
  const pickerStatus = page.locator('[data-past-race-results]').getByRole('status');
  await expect(pickerStatus).toHaveCount(1);
  await expect(pickerStatus).toHaveText('Nalagamo pretekle teke …');
  await expect(pickerStatus).not.toHaveAttribute('aria-hidden');
  await expect.poll(() => requestCounts.master2026).toBe(1);
  await toggle.click();
  await expect(picker).toBeHidden();
  await toggle.click();
  await expect(picker).toBeVisible();
  expect(requestCounts.master2026).toBe(1);
  releaseMaster();
  await expect(page.locator('.past-race-result').first()).toBeVisible();
  expect(requestCounts.master2026).toBe(1);
  await expect(page.locator('[data-past-race-results]').getByRole('status')).toHaveCount(0);
});

function expectNoPersonalStatusInAnalytics(analytics: unknown[]) {
  const serialized = JSON.stringify(analytics);
  expect(serialized).not.toMatch(/following|planning|registered|completed|status/);
}

test('uses one compact status control and a progressive calendar menu on a race card', async ({ page }) => {
  const { pageErrors } = await mockMyRacesApis(page);
  await seedV2SavedRaces(page, [v2Race('r000101', 'registered')]);

  await openMyRaces(page);

  const raceCard = card(page, '2026:r000101');
  const status = raceCard.getByLabel('Moj status');
  await expect(status).toHaveValue('registered');
  expect(await status.locator('option').evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))).toEqual(['', 'following', 'planning', 'registered', 'completed']);
  await expect(raceCard.locator('[data-race-status-badge]')).toHaveCount(0);

  const primaryActions = raceCard.locator('.my-race-actions-primary');
  await expect(primaryActions.getByRole('link', { name: /Prijava/ })).toBeVisible();
  await expect(primaryActions.getByRole('link', { name: /Podrobnosti/ })).toBeVisible();
  const extraActions = raceCard.locator('.mr-race-more');
  await extraActions.locator(':scope > summary').click();
  await expect(extraActions.getByRole('link', { name: /Razpis/ })).toBeVisible();
  await expect(primaryActions.locator('.my-race-action-registration')).toHaveCount(1);

  const calendar = raceCard.locator('[data-race-calendar-menu]');
  await expect(calendar).not.toHaveAttribute('open', '');
  await expect(calendar.locator('.race-calendar-actions a')).toHaveCount(3);
  await calendar.locator('summary').click();
  await expect(calendar).toHaveAttribute('open', '');
  await expect(calendar.locator('.race-calendar-actions')).toContainText('Google koledar');
  await expect(calendar.locator('.race-calendar-actions')).toContainText('Apple/iCal');
  await expect(calendar.locator('.race-calendar-actions')).toContainText('Outlook');
  await expect(raceCard.locator('.my-race-remove')).toHaveText('Odstranite');
  await expectNoUnexpectedErrors(pageErrors);
});

test('integrates verified deadlines into the saved race card and summarizes the nearest one', async ({ page }) => {
  await freezeLjubljanaDate(page);
  const { pageErrors } = await mockMyRacesApis(page);
  await seedV2SavedRaces(page, [v2Race('r000101', 'following')]);

  await openMyRaces(page);

  const raceCard = card(page, '2026:r000101');
  await expect(raceCard).toBeVisible();
  await expect(page.locator('[data-my-races-status-summary]')).toHaveCount(0);
  await expect(raceCard.locator('[data-my-race-deadlines]')).toHaveCount(1);
  await expect(raceCard.locator('[data-my-race-deadline]')).toHaveCount(2);
  await expect(raceCard.locator('[data-my-race-deadline][data-deadline-kind="early"]')).toContainText('Cenejša prijava · 18. julija · še 3 dni');
  await expect(raceCard.locator('[data-race-calendar-menu]')).toHaveCount(1);

  const summary = page.locator('[data-next-registration-deadline]');
  await expect(summary).toContainText('Naslednji prijavni rok');
  await expect(summary.locator('xpath=..')).toContainText('Ljubljana Test Run');
  await expect(summary).toContainText('Cenejša prijava do 18. julija · čez 3 dni');
  await expect(summary.locator('.deadline-calendar-menu')).toHaveCount(0);
  await expect(summary.locator('a[href="#my-race-2026-r000101"]')).toHaveCount(1);

  for (const deadline of [
    { kind: 'early', googleDate: '20260718', outlookDate: '2026-07-18' },
    { kind: 'registration', googleDate: '20260723', outlookDate: '2026-07-23' }
  ]) {
    const item = raceCard.locator(`[data-my-race-deadline][data-deadline-kind="${deadline.kind}"]`);
    await expect(item.locator('summary')).toHaveText('Dodajte rok v koledar');
    const hrefs = await item.locator('.deadline-calendar-actions a').evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
    expect(hrefs).toHaveLength(3);
    expect(hrefs.find((href) => href.includes('calendar.google.com'))).toContain(deadline.googleDate);
    expect(hrefs.find((href) => href.startsWith('data:text/calendar'))).toContain(deadline.googleDate);
    expect(hrefs.find((href) => href.includes('outlook.live.com'))).toContain(encodeURIComponent(deadline.outlookDate));
    expect(hrefs.join(' ')).not.toContain('20260815');
  }

  await expectNoUnexpectedErrors(pageErrors);
});

test('deduplicates identical early and final deadline dates', async ({ page }) => {
  await freezeLjubljanaDate(page);
  const { pageErrors } = await mockMyRacesApis(page, { additional: duplicateAdditional2026 });
  await seedV2SavedRaces(page, [v2Race('r000101', 'following')]);

  await openMyRaces(page);

  const raceCard = card(page, '2026:r000101');
  await expect(raceCard.locator('[data-my-race-deadline]')).toHaveCount(1);
  await expect(raceCard.locator('[data-my-race-deadline][data-deadline-kind="registration"]')).toContainText('Prijava · 16. julija · jutri');

  await expect(page.locator('[data-next-registration-deadline]')).toContainText('Prijave do 16. julija · jutri');
  await expect(raceCard.locator('.deadline-calendar-menu')).toHaveCount(1);
  await expectNoUnexpectedErrors(pageErrors);
});


test('future completion is disabled and defensively does not change storage or season', async ({ page }) => {
  const { pageErrors } = await mockMyRacesApis(page);
  await seedV2SavedRaces(page, [v2Race('r000101', 'planning')]);
  await openMyRaces(page, '/moji-teki/?view=season');
  const select = card(page, '2026:r000101').getByLabel('Moj status');
  await expect(select.locator('option[value="completed"]')).toBeDisabled();
  await select.evaluate((element: HTMLSelectElement) => { element.value = 'completed'; element.dispatchEvent(new Event('change', { bubbles: true })); });
  await expect(select).toHaveValue('planning');
  expect((await readSavedRacesV2(page)).races[0].status).toBe('planning');
  await expect(page.locator('[data-my-season-app] .season-metric').first()).toContainText('0');
  await expect(page.locator('.season-stamp')).toHaveCount(0);
  await expectNoUnexpectedErrors(pageErrors);
});

test('completion is enabled on the event date', async ({ page }) => {
  const todayRace = { ...races2026[0], datum: '2026-07-15' };
  await mockMyRacesApis(page, { races2026: [todayRace] });
  await seedV2SavedRaces(page, [{ ...v2Race('r000101', 'planning'), date: '2026-07-15' }]);
  await openMyRaces(page, '/moji-teki/', '2026-07-15');
  const select = card(page, '2026:r000101').getByLabel('Moj status');
  await expect(select.locator('option[value="completed"]')).toBeEnabled();
  await select.selectOption('completed');
  await expect(select).toHaveValue('completed');
  expect((await readSavedRacesV2(page)).races[0].status).toBe('completed');
});

test('updates the next deadline summary eligibility when saved status changes without API refetches', async ({ page }) => {
  await freezeLjubljanaDate(page);
  const todayRace = { ...races2026[0], datum: '2026-07-15' };
  const todayAdditional = [{ ...additional2026[0], datum: '2026-07-15', rok_cenejse_prijave: '', rok_prijave: '2026-07-15' }];
  const { pageErrors, requestCounts } = await mockMyRacesApis(page, { races2026: [todayRace, ...races2026.slice(1)], additional: todayAdditional });
  await seedV2SavedRaces(page, [{ ...v2Race('r000101', 'planning'), date: '2026-07-15' }]);

  await openMyRaces(page);
  await expect(page.locator('[data-next-registration-deadline]')).toHaveCount(1);
  expect(requestCounts.additional2026).toBe(1);
  expect(requestCounts.additional2027).toBe(0);
  expect(requestCounts.master2026).toBe(1);
  expect(requestCounts.master2027).toBe(0);

  await card(page, '2026:r000101').getByLabel('Moj status').selectOption('completed');
  await expect(page.locator('[data-next-registration-deadline]')).toHaveCount(0);
  await expect(card(page, '2026:r000101').locator('[data-my-race-deadlines]')).toHaveCount(1);
  expect(requestCounts.additional2026).toBe(1);
  expect(requestCounts.additional2027).toBe(0);
  expect(requestCounts.master2026).toBe(1);
  expect(requestCounts.master2027).toBe(0);

  const completedStatus = card(page, '2026:r000101').getByLabel('Moj status');
  page.once('dialog', async dialog => { await dialog.dismiss(); });
  await completedStatus.selectOption('following');
  await expect(completedStatus).toHaveValue('completed');
  await expect(page.locator('[data-next-registration-deadline]')).toHaveCount(0);
  page.once('dialog', async dialog => { await dialog.accept(); });
  await card(page, '2026:r000101').getByLabel('Moj status').selectOption('following');
  await expect(page.locator('[data-next-registration-deadline]')).toHaveCount(1);
  expect(requestCounts.additional2026).toBe(1);
  expect(requestCounts.additional2027).toBe(0);
  expect(requestCounts.master2026).toBe(1);
  expect(requestCounts.master2027).toBe(0);
  await expectNoUnexpectedErrors(pageErrors);
});


test('filters deadline groups together with race cards', async ({ page }) => {
  await freezeLjubljanaDate(page);
  const todayRaces = races2026.map((race) => race.row === '104' ? race : { ...race, datum: '2026-07-15' });
  const todayDeadlines = statusFilterAdditional2026.map((row) => ({ ...row, datum: '2026-07-15', rok_cenejse_prijave: '', rok_prijave: '2026-07-15' }));
  const { pageErrors, requestCounts } = await mockMyRacesApis(page, { races2026: todayRaces, additional: todayDeadlines });
  await seedV2SavedRaces(page, [
    { ...v2Race('r000101', 'following'), date: '2026-07-15' },
    { ...v2Race('r000102', 'planning'), date: '2026-07-15' },
    { ...v2Race('r000103', 'registered'), date: '2026-07-15' }
  ]);

  await openMyRaces(page, '/moji-teki/', '2026-07-15');

  await expect(filter(page, 'all')).toHaveAttribute('aria-pressed', 'true');
  for (const key of ['2026:r000101', '2026:r000102', '2026:r000103']) {
    await expect(card(page, key)).toBeVisible();
    await expect(deadlineGroup(page, key)).toBeVisible();
  }
  expect(requestCounts.additional2026).toBe(1);
  expect(requestCounts.additional2027).toBe(0);
  expect(requestCounts.master2026).toBe(1);
  expect(requestCounts.master2027).toBe(0);

  await filter(page, 'planning').click();
  await expect(filter(page, 'planning')).toHaveAttribute('aria-pressed', 'true');
  await expect(filter(page, 'following')).toHaveAttribute('aria-pressed', 'false');
  await expect(filter(page, 'registered')).toHaveAttribute('aria-pressed', 'false');
  await expect(filter(page, 'completed')).toHaveAttribute('aria-pressed', 'false');
  await expect(card(page, '2026:r000102')).toBeVisible();
  await expect(deadlineGroup(page, '2026:r000102')).toBeVisible();
  await expect(card(page, '2026:r000101')).toHaveCount(0);
  await expect(card(page, '2026:r000103')).toHaveCount(0);
  await expect(deadlineGroup(page, '2026:r000101')).toHaveCount(0);
  await expect(deadlineGroup(page, '2026:r000103')).toHaveCount(0);

  await filter(page, 'all').click();
  await expect(card(page, '2026:r000102')).toBeVisible();
  await card(page, '2026:r000102').getByLabel('Moj status').selectOption('following');
  await filter(page, 'planning').click();
  await expect(card(page, '2026:r000102')).toHaveCount(0);
  await expect(deadlineGroup(page, '2026:r000102')).toHaveCount(0);
  await expect(filter(page, 'planning')).toHaveAttribute('aria-pressed', 'true');
  await expect(count(page, 'planning')).toHaveText('0');
  await expect(filter(page, 'planning')).toContainText('Planiram 0');

  await filter(page, 'following').click();
  await expect(card(page, '2026:r000101')).toBeVisible();
  await expect(card(page, '2026:r000102')).toBeVisible();
  await expect(deadlineGroup(page, '2026:r000101')).toBeVisible();
  await expect(deadlineGroup(page, '2026:r000102')).toBeVisible();
  await expect(card(page, '2026:r000103')).toHaveCount(0);
  await expect(deadlineGroup(page, '2026:r000103')).toHaveCount(0);

  await filter(page, 'registered').click();
  await expect(card(page, '2026:r000103')).toBeVisible();
  await expect(deadlineGroup(page, '2026:r000103')).toBeVisible();
  await expect(card(page, '2026:r000101')).toHaveCount(0);
  await expect(card(page, '2026:r000102')).toHaveCount(0);
  await expect(deadlineGroup(page, '2026:r000101')).toHaveCount(0);
  await expect(deadlineGroup(page, '2026:r000102')).toHaveCount(0);

  await filter(page, 'completed').click();
  await expect(page.getByText('V tem statusu ni shranjenih tekov.')).toBeVisible();
  await expect(page.locator('[data-key]')).toHaveCount(0);
  await expect(page.locator('[data-next-registration-deadline]')).toHaveCount(0);

  await filter(page, 'all').click();
  for (const key of ['2026:r000101', '2026:r000102', '2026:r000103']) {
    await expect(card(page, key)).toBeVisible();
    await expect(deadlineGroup(page, key)).toBeVisible();
  }

  expect(requestCounts.additional2026).toBe(1);
  expect(requestCounts.additional2027).toBe(0);
  expect(requestCounts.master2026).toBe(1);
  expect(requestCounts.master2027).toBe(0);
  await expectNoUnexpectedErrors(pageErrors);
});

test('keeps My races usable when optional additional API fails', async ({ page }) => {
  await freezeLjubljanaDate(page);
  const { pageErrors } = await mockMyRacesApis(page, { additionalStatus: 500 });
  await seedV2SavedRaces(page, [v2Race('r000101', 'following'), v2Race('r000102', 'planning')]);

  await openMyRaces(page);

  await expect(card(page, '2026:r000101')).toBeVisible();
  await expect(card(page, '2026:r000102')).toBeVisible();
  await expect(page.locator('[data-next-registration-deadline]')).toHaveCount(0);
  await expect(page.getByText('API trenutno ni dosegljiv')).toHaveCount(0);
  await filter(page, 'planning').click();
  await expect(card(page, '2026:r000102')).toBeVisible();
  await expect(card(page, '2026:r000101')).toHaveCount(0);
  await expectNoUnexpectedErrors(pageErrors);
});

test('migrates V1 saved races to V2 and preserves the race', async ({ page }) => {
  const { pageErrors } = await mockMyRacesApis(page);
  await seedLegacySavedRaces(page, [legacyRace('r000101')]);

  await openMyRaces(page);

  const migratedCard = card(page, '2026:r000101');
  await expect(migratedCard).toBeVisible();
  await expect(migratedCard.getByRole('link', { name: 'Ljubljana Test Run' })).toBeVisible();
  await expect(migratedCard.getByLabel('Moj status')).toHaveValue('following');
  await expect(migratedCard.locator('[data-race-status-badge]')).toHaveCount(0);
  await expect(migratedCard.getByLabel('Moj status')).toHaveAttribute('data-race-status', 'following');
  await expect(count(page, 'following')).toHaveText('1');
  await expect(filter(page, 'following')).toContainText('Spremljam 1');

  const migrated = await readSavedRacesV2(page);
  expect(migrated.version).toBe(2);
  expect(migrated.races).toHaveLength(1);
  expect(migrated.races[0].status).toBe('following');
  await expect.poll(() => readLegacySavedRaces(page)).toBeNull();
  await expectNoUnexpectedErrors(pageErrors);
});

test('filters races, changes status and preserves it after reload', async ({ page }) => {
  const { pageErrors } = await mockMyRacesApis(page);
  await seedV2SavedRaces(page, [
    v2Race('r000101', 'following'),
    v2Race('r000102', 'planning'),
    v2Race('r000103', 'registered'),
    v2Race('r000104', 'completed')
  ]);

  await openMyRaces(page);

  await expect(count(page, 'following')).toHaveText('1');
  await expect(filter(page, 'following')).toContainText('Spremljam 1');
  await expect(count(page, 'planning')).toHaveText('1');
  await expect(filter(page, 'planning')).toContainText('Planiram 1');
  await expect(count(page, 'registered')).toHaveText('1');
  await expect(filter(page, 'registered')).toContainText('Prijavljen 1');
  await expect(count(page, 'completed')).toHaveText('1');
  await expect(filter(page, 'completed')).toContainText('Opravljen 1');
  await expect(filter(page, 'all')).toHaveAttribute('aria-pressed', 'true');

  await filter(page, 'registered').click();
  await expect(filter(page, 'registered')).toHaveAttribute('aria-pressed', 'true');
  await expect(card(page, '2026:r000103')).toBeVisible();
  await expect(card(page, '2026:r000101')).toHaveCount(0);
  await expect(card(page, '2026:r000102')).toHaveCount(0);
  await expect(card(page, '2026:r000104')).toHaveCount(0);

  await card(page, '2026:r000103').getByLabel('Moj status').selectOption('planning');
  await expect(card(page, '2026:r000103')).toHaveCount(0);
  await expect(page.getByText('V tem statusu ni shranjenih tekov.')).toBeVisible();
  await expect(count(page, 'registered')).toHaveText('0');
  await expect(filter(page, 'registered')).toContainText('Prijavljen 0');
  await expect(count(page, 'planning')).toHaveText('2');
  await expect(filter(page, 'planning')).toContainText('Planiram 2');
  await expect(filter(page, 'registered')).toHaveAttribute('aria-pressed', 'true');

  await page.reload();
  await expect(count(page, 'planning')).toHaveText('2');
  await expect(filter(page, 'planning')).toContainText('Planiram 2');
  const state = await readSavedRacesV2(page);
  expect(state.races.filter((race: any) => race.eventId === 'r000103')).toHaveLength(1);
  expect(state.races.find((race: any) => race.eventId === 'r000103').status).toBe('planning');
  await expectNoUnexpectedErrors(pageErrors);
});

test('removes a race when status is changed to Not in My races', async ({ page }) => {
  const { analytics, pageErrors } = await mockMyRacesApis(page);
  await seedV2SavedRaces(page, [v2Race('r000102', 'planning')]);

  await openMyRaces(page);
  await expect(card(page, '2026:r000102')).toBeVisible();
  await expect(filter(page, 'all')).toContainText('1');

  await card(page, '2026:r000102').getByLabel('Moj status').selectOption('');

  await expect(card(page, '2026:r000102')).toHaveCount(0);
  await expect(page.getByText('Začnite svojo tekaško sezono')).toBeVisible();
  await expect(page.locator('[data-race-status-badge]')).toHaveCount(0);
  const state = await readSavedRacesV2(page);
  expect(state.races.some((race: any) => race.eventId === 'r000102')).toBe(false);

  await expect.poll(() => analytics.filter((event: any) => event.event_type === 'race_unsaved').length).toBe(1);
  expectNoPersonalStatusInAnalytics(analytics);
  await expectNoUnexpectedErrors(pageErrors);
});

test('does not emit save or unsave analytics for a status-only change', async ({ page }) => {
  const { analytics, pageErrors } = await mockMyRacesApis(page);
  await seedV2SavedRaces(page, [v2Race('r000101', 'following')]);

  await openMyRaces(page);
  await card(page, '2026:r000101').getByLabel('Moj status').selectOption('registered');

  const state = await readSavedRacesV2(page);
  expect(state.races.find((race: any) => race.eventId === 'r000101').status).toBe('registered');
  await page.waitForTimeout(100);
  expect(analytics.filter((event: any) => event.event_type === 'race_saved')).toHaveLength(0);
  expect(analytics.filter((event: any) => event.event_type === 'race_unsaved')).toHaveLength(0);
  expectNoPersonalStatusInAnalytics(analytics);
  await expectNoUnexpectedErrors(pageErrors);
});

test('supports English labels, filters and persistence', async ({ page }) => {
  const todayRaces = races2026.map((race) => race.row === '104' ? race : { ...race, datum: '2026-07-15' });
  const todayDeadlines = statusFilterAdditional2026.map((row) => ({ ...row, datum: '2026-07-15', rok_cenejse_prijave: '', rok_prijave: '2026-07-15' }));
  const { pageErrors } = await mockMyRacesApis(page, { races2026: todayRaces, additional: todayDeadlines });
  await seedV2SavedRaces(page, [
    { ...v2Race('r000101', 'following'), date: '2026-07-15' },
    { ...v2Race('r000102', 'planning'), date: '2026-07-15' },
    { ...v2Race('r000103', 'registered'), date: '2026-07-15' }
  ]);

  await openMyRaces(page, '/en/my-races/', '2026-07-15');

  await expect(count(page, 'following')).toHaveText('1');
  await expect(filter(page, 'following')).toContainText('Following 1');
  await expect(count(page, 'planning')).toHaveText('1');
  await expect(filter(page, 'planning')).toContainText('Planning 1');
  await expect(count(page, 'registered')).toHaveText('1');
  await expect(filter(page, 'registered')).toContainText('Registered 1');
  await expect(count(page, 'completed')).toHaveText('0');
  await expect(filter(page, 'completed')).toContainText('Completed 0');
  await expect(filter(page, 'all')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Saved in this browser. Saving is not registration.')).toBeVisible();
  await expect(deadlineGroup(page, '2026:r000101')).toBeVisible();
  await expect(deadlineGroup(page, '2026:r000102')).toBeVisible();
  await expect(deadlineGroup(page, '2026:r000103')).toBeVisible();

  const optionText = await page.locator('[data-race-status-control]').evaluateAll((controls) => controls.flatMap((control) => Array.from((control as HTMLSelectElement).options).map((option) => option.textContent || '')).join(' '));
  expect(optionText).not.toMatch(/Spremljam|Planiram|Prijavljen|Opravljen|Ni v Mojih tekih/);

  await filter(page, 'planning').click();
  await expect(card(page, '2026:r000102')).toBeVisible();
  await expect(deadlineGroup(page, '2026:r000102')).toBeVisible();
  await expect(deadlineGroup(page, '2026:r000101')).toHaveCount(0);
  await expect(deadlineGroup(page, '2026:r000103')).toHaveCount(0);

  await filter(page, 'following').click();
  await expect(card(page, '2026:r000101')).toBeVisible();
  await expect(deadlineGroup(page, '2026:r000101')).toBeVisible();
  await expect(deadlineGroup(page, '2026:r000102')).toHaveCount(0);

  await filter(page, 'registered').click();
  await expect(filter(page, 'registered')).toHaveAttribute('aria-pressed', 'true');
  await expect(card(page, '2026:r000103')).toBeVisible();
  await expect(deadlineGroup(page, '2026:r000103')).toBeVisible();
  await expect(deadlineGroup(page, '2026:r000101')).toHaveCount(0);
  await card(page, '2026:r000103').getByLabel('My status').selectOption('completed');

  await expect(page.getByText('There are no saved races with this status.')).toBeVisible();
  await expect(page.getByText('V tem statusu ni shranjenih tekov.')).toHaveCount(0);
  await expect(page.locator('[data-next-registration-deadline]')).toHaveCount(0);
  await expect(count(page, 'registered')).toHaveText('0');
  await expect(filter(page, 'registered')).toContainText('Registered 0');
  await expect(count(page, 'completed')).toHaveText('1');
  await expect(filter(page, 'completed')).toContainText('Completed 1');

  await page.reload();
  const state = await readSavedRacesV2(page);
  expect(state.races.find((race: any) => race.eventId === 'r000103').status).toBe('completed');

  const ids = await page.locator('[data-race-status-control]').evaluateAll((controls) => controls.map((control) => (control as HTMLSelectElement).id));
  expect(new Set(ids).size).toBe(ids.length);
  await expectNoUnexpectedErrors(pageErrors);
});

test('opens plan by default and supports the shared season deep link and accessible tab navigation', async ({ page }) => {
  await mockMyRacesApis(page);
  await seedV2SavedRaces(page, [{ version: 2, eventId: '104', year: '2026', date: '2026-01-10', title: 'Past Test Run', status: 'completed' }]);

  await openMyRaces(page, '/moji-teki/');
  await expect(page.getByRole('tab', { name: 'Moj načrt', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-my-races-panel="plan"]')).toBeVisible();
  await expect(page.locator('[data-my-races-panel="season"]')).toBeHidden();

  await openMyRaces(page, '/moji-teki/?view=season');
  const slSeason = page.getByRole('tab', { name: 'Moja sezona' });
  await expect(slSeason).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-my-races-panel="season"]')).toBeVisible();
  await page.reload();
  await expect(slSeason).toHaveAttribute('aria-selected', 'true');
  await slSeason.press('ArrowLeft');
  const slPlanner = page.getByRole('tab', { name: 'Načrtovalnik' });
  await expect(slPlanner).toHaveAttribute('aria-selected', 'true');
  await slPlanner.press('End');
  await expect(slSeason).toHaveAttribute('aria-selected', 'true');
  await slSeason.press('Home');
  expect(new URL(page.url()).searchParams.has('view')).toBe(false);
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Moj načrt', exact: true })).toHaveAttribute('aria-selected', 'true');
  await slSeason.click();
  await expect(page.locator('[data-my-races-panel="season"]')).toBeVisible();

  await openMyRaces(page, '/en/my-races/');
  await expect(page.getByRole('tab', { name: 'My plan', exact: true })).toHaveAttribute('aria-selected', 'true');
  await openMyRaces(page, '/en/my-races/?view=season');
  await expect(page.getByRole('tab', { name: 'My season' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-my-races-panel="season"]')).toBeVisible();
  await expect(page.getByText('Moja sezona', { exact: true })).toHaveCount(0);
  await expect(page.locator('[data-my-races-panel="season"]')).toContainText('Upper Carniola');
  await expect(page.locator('[data-my-races-panel="season"]')).toContainText('Road');
  await expect(page.locator('[data-my-races-panel="season"]')).not.toContainText('Gorenjska');

  await page.setViewportSize({ width: 390, height: 844 });
  const overflows = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflows).toBe(false);
});

for (const statusCase of [
  { path: '/moji-teki/', text: 'Posodabljamo podatke …' },
  { path: '/moji-teki/?view=season', text: 'Posodabljamo podatke …' },
  { path: '/en/my-races/', text: 'Updating race details …' },
  { path: '/en/my-races/?view=season', text: 'Updating race details …' }
]) {
  test(`exposes one update status in the active view at ${statusCase.path}`, async ({ page }) => {
    let releaseMaster!: () => void;
    const masterGate = new Promise<void>((resolve) => { releaseMaster = resolve; });
    await mockMyRacesApis(page, { masterGate });
    await seedV2SavedRaces(page, [v2Race('r000101', 'following')]);
    await page.goto(statusCase.path);
    const statusMount = page.locator('[data-my-races-update-status-mount]');
    const status = statusMount.getByRole('status');
    await expect(status).toHaveCount(1);
    await expect(status).toHaveText(statusCase.text);
    await expect(status).not.toHaveAttribute('aria-hidden');
    releaseMaster();
    await expect(statusMount.getByRole('status')).toHaveCount(0);
  });
}

test('renders local plan and season before controlled API promises resolve, then enriches progressively', async ({ page }) => {
  let releaseMaster!: () => void;
  let releaseAdditional!: () => void;
  const masterGate = new Promise<void>((resolve) => { releaseMaster = resolve; });
  const additionalGate = new Promise<void>((resolve) => { releaseAdditional = resolve; });
  await mockMyRacesApis(page, { masterGate, additionalGate });
  await seedV2SavedRaces(page, [v2Race('r000101', 'completed')]);
  await page.addInitScript(() => localStorage.setItem('stkCompletedRaceSnapshotsV1', JSON.stringify({ version: 1, snapshots: [{ version: 1, eventId: 'r000101', year: '2026', date: '2026-08-15', title: 'Local snapshot race', place: 'Ljubljana', region: 'Gorenjska', surface: 'Cesta' }] })));
  await freezeLjubljanaDate(page, '2026-09-01');
  await page.goto('/moji-teki/?view=season');

  const localCard = card(page, '2026:r000101');
  await expect(localCard).toContainText(byId.r000101.title);
  await expect(localCard).toContainText('15. 8. 2026');
  await expect(localCard.locator('[data-my-race-status-select]')).toHaveAttribute('data-event-date', '2026-08-15');
  await expect(localCard).toHaveAttribute('data-key', '2026:r000101');
  await expect(localCard.locator('[data-my-race-status-select]')).toHaveAttribute('data-event-id', 'r000101');
  await expect(localCard.getByLabel('Moj status')).toHaveValue('completed');
  await expect(page.locator('[data-my-season-app]')).toContainText('Local snapshot race');
  await expect(page.locator('[data-my-races-panel="season"]')).not.toHaveAttribute('aria-busy');
  await expect(page.locator('.season-loading-skeleton')).toHaveCount(0);
  await expect(page.locator('[data-my-races-update-status-mount]').getByRole('status')).toHaveText('Posodabljamo podatke …');
  releaseMaster();
  releaseAdditional();
  await expect(page.locator('[data-my-races-update-status]')).toHaveCount(0);
  await expect(localCard.locator('h3 a')).toHaveText(byId.r000101.title);
  await expect(localCard).toContainText('Ljubljana, Osrednjeslovenska');
});

test('hides a cached Master warning after the last saved race for that year is removed', async ({ page }) => {
  const { requestCounts } = await mockMyRacesApis(page, { masterStatus: 503 });
  await seedV2SavedRaces(page, [v2Race('r000101', 'following')]);
  await page.goto('/moji-teki/');

  const savedCard = card(page, '2026:r000101');
  await expect(savedCard).toContainText(byId.r000101.title);
  await expect(page.getByText('API trenutno ni dosegljiv. Prikazane so osnovne shranjene reference.')).toBeVisible();
  await savedCard.getByRole('button', { name: `Odstranite: ${byId.r000101.title}` }).click();

  await expect(savedCard).toHaveCount(0);
  await expect(page.getByText('API trenutno ni dosegljiv. Prikazane so osnovne shranjene reference.')).toHaveCount(0);
  expect(requestCounts.master2026).toBe(1);
});

test('clears progressive status and aria-busy for English success and master failure', async ({ page }) => {
  let releaseMaster!: () => void;
  const masterGate = new Promise<void>((resolve) => { releaseMaster = resolve; });
  await mockMyRacesApis(page, { masterGate });
  await seedV2SavedRaces(page, [v2Race('r000101', 'following')]);
  await page.goto('/en/my-races/?view=season');
  await expect(page.locator('[data-my-races-update-status-mount]').getByRole('status')).toHaveText('Updating race details …');
  await expect(page.locator('[data-my-races-panel="season"]')).not.toHaveAttribute('aria-busy');
  releaseMaster();
  await expect(page.locator('[data-my-races-update-status]')).toHaveCount(0);

  await page.unrouteAll({ behavior: 'wait' });
  await mockMyRacesApis(page, { masterStatus: 503 });
  await page.reload();
  await expect(page.locator('[data-my-races-update-status]')).toHaveCount(0);
  await expect(page.locator('[data-my-races-panel="season"]')).not.toHaveAttribute('aria-busy');
  await expect(page.locator('.my-season')).toBeVisible();
});

test('lets runners record distance for a completed race no longer in the public calendar', async ({ page }) => {
  await mockMyRacesApis(page);
  await seedV2SavedRaces(page, [
    { version: 2, year: '2026', eventId: 'r999999', date: '2026-05-01', title: 'Arhivski tek brez profila', status: 'completed', plannedKm: 30 }
  ]);
  await openMyRaces(page, '/moji-teki/?view=season&year=2026');
  const summary = page.locator('[data-my-races-stats]');
  await expect(summary).toContainText('1 tek brez razdalje');
  await expect(summary).not.toContainText('30 km');
  const stamp = page.locator('.mr-passport-entry').filter({ hasText: 'Arhivski tek brez profila' });
  await stamp.locator('.mr-completed-distance > summary').click();
  await stamp.locator('[data-completed-distance] input').fill('12.25');
  await stamp.locator('[data-completed-distance]').getByRole('button', { name: 'Shranite' }).click();
  await expect(summary).toContainText('12,25 km');
  await page.reload();
  await expect(summary).toContainText('12,25 km');
});

test('keeps season regions, achievements and stamps compact and accessible', async ({ page }) => {
  await mockMyRacesApis(page);
  await seedV2SavedRaces(page, [v2Race('r000104', 'completed')]);
  await openMyRaces(page, '/moji-teki/?view=season', '2026-07-15');

  await expect(page.locator('.season-regions-visited .season-region')).toHaveCount(1);
  const disclosure = page.locator('.season-regions-disclosure');
  await expect(disclosure.locator('summary')).toHaveText('Razišči regije');
  await disclosure.locator('summary').focus();
  await disclosure.locator('summary').press('Enter');
  await expect(disclosure).toHaveAttribute('open', '');
  await expect(disclosure.locator('.season-region')).toHaveCount(12);
  await expect(page.locator('.slovenia-map')).not.toHaveAttribute('tabindex');

  const ordinaryAchievement = page.locator('[data-achievement="five"]');
  await expect(ordinaryAchievement.locator('.achievement-value')).toHaveText('1/5');
  await expect(ordinaryAchievement.locator('p')).toHaveCount(0);
  await expect(page.locator('[data-achievement="all-terrain"] p')).toContainText(/Cesta.*Trail.*Gorski/);

  const stamp = page.locator('.season-stamp');
  expect(await stamp.evaluate((element) => element.getBoundingClientRect().width)).toBeLessThanOrEqual(380);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await stamp.evaluate((element) => element.getBoundingClientRect().right <= document.documentElement.clientWidth)).toBe(true);
});

test('refreshes the homepage My STK component after save and unsave without reloading', async ({ page }) => {
  await freezeLjubljanaDate(page);
  await mockMyRacesApis(page);
  await page.addInitScript(([v1, v2]) => { localStorage.removeItem(v1); localStorage.removeItem(v2); }, [V1_KEY, V2_KEY]);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Ustvarite svojo tekaško sezono' })).toBeVisible();
  const saveButton = page.locator('[data-saved-race-button]').first();
  await expect(saveButton).toBeVisible();

  await saveButton.click();
  await expect(page.locator('[data-my-stk] .my-stk-dashboard')).toBeVisible();
  expect(await readSavedRacesV2(page)).toMatchObject({ version: 2, races: [v2Race('r000101', 'following')] });

  await saveButton.click();
  await expect(page.getByRole('heading', { name: 'Ustvarite svojo tekaško sezono' })).toBeVisible();
  expect(await readSavedRacesV2(page)).toMatchObject({ version: 2, races: [] });
});

test('backfills a resolved legacy completion when the user opens only the homepage', async ({ page }) => {
  await freezeLjubljanaDate(page, '2026-07-15');
  await mockMyRacesApis(page);
  await seedV2SavedRaces(page, [v2Race('r000104', 'completed')]);
  await page.goto('/');
  await expect(page.locator('[data-my-stk] .my-stk-dashboard')).toBeVisible();
  const snapshots = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{"snapshots":[]}').snapshots, SNAPSHOT_KEY);
  expect(snapshots).toHaveLength(1);
  expect(snapshots[0]).toMatchObject({ eventId: 'r000104', title: 'Past Test Run', place: 'Kranj', region: 'Gorenjska', surface: 'cesta' });
});


// DEV-050 regression: an empty upcoming agenda must not mean an empty saved list.
const dev050OtherSaved: SavedRace[] = [
  v2Race('r000104', 'completed'),
  { version: 2, eventId: 'r999999', year: '2025', date: '2025-02-01', title: 'Unresolved saved race', status: 'following' as const }
];

for (const locale of [
  { path: '/moji-teki/', empty: 'Začnite svojo tekaško sezono', filtered: 'V tem statusu ni shranjenih tekov.', apiError: 'API trenutno ni dosegljiv. Prikazane so osnovne shranjene reference.' },
  { path: '/en/my-races/', empty: 'Start your running season', filtered: 'There are no saved races with this status.', apiError: 'The API is currently unavailable. Basic saved references are shown below.' }
]) {
  test('DEV-050 regression: preserves past and unresolved saved races without upcoming (' + locale.path + ')', async ({ page }) => {
    await page.setViewportSize({ width: locale.path.startsWith('/en/') ? 390 : 1280, height: 844 });
    await mockMyRacesApis(page);
    await seedV2SavedRaces(page, dev050OtherSaved);
    await openMyRaces(page, locale.path, '2026-11-06');

    await expect(filter(page, 'all')).toContainText('2');
    await expect(page.locator('.my-races-secondary .my-race-card')).toHaveCount(2);
    await expect(card(page, '2026:r000104')).toBeVisible();
    const unresolvedCard = card(page, '2025:r999999');
    await expect(unresolvedCard).toBeVisible();
    await expect(unresolvedCard.locator('.my-race-main p')).toHaveText(locale.path.startsWith('/en/') ? '1 February 2025' : '1. 2. 2025');
    await expect(unresolvedCard.getByText(/r999999|2025-02-01/)).toHaveCount(0);
    await expect(unresolvedCard.locator('[data-remove-saved-race]')).toHaveAttribute('data-event-id', 'r999999');
    await expect(unresolvedCard.locator('[data-remove-saved-race]')).toHaveAttribute('data-event-date', '2025-02-01');
    await expect(page.locator('[data-my-races-app]').getByText(locale.empty)).toHaveCount(0);

    const before = await page.evaluate((key) => localStorage.getItem(key), V2_KEY);
    await filter(page, 'registered').click();
    await expect(page.locator('[data-my-races-app]').getByText(locale.filtered)).toBeVisible();
    await expect(page.locator('[data-my-races-app]').getByText(locale.empty)).toHaveCount(0);
    await filter(page, 'all').click();
    await expect(page.locator('.my-races-secondary .my-race-card')).toHaveCount(2);
    expect(await page.evaluate((key) => localStorage.getItem(key), V2_KEY)).toBe(before);
    if (locale.path.startsWith('/en/')) {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    }
  });

  test('DEV-050 regression: genuinely empty saved list shows global empty copy (' + locale.path + ')', async ({ page }) => {
    await mockMyRacesApis(page);
    await seedV2SavedRaces(page, []);
    await openMyRaces(page, locale.path, '2026-11-06');
    await expect(page.locator('[data-my-races-stats] dd')).toHaveText(['0', '0', /–/]);
    await expect(filter(page, 'all')).toHaveCount(0);
    await expect(page.locator('[data-my-races-app]').getByText(locale.empty)).toBeVisible();
    await expect(page.locator('.my-race-card')).toHaveCount(0);
    await expect(page.locator('[data-download-registered-races-ics]')).toHaveCount(0);
  });

  test('DEV-050 regression: unresolved and past races persist during slow Master (' + locale.path + ')', async ({ page }) => {
    let releaseMaster!: () => void;
    const masterGate = new Promise<void>((resolve) => { releaseMaster = resolve; });
    await mockMyRacesApis(page, { masterGate });
    await seedV2SavedRaces(page, dev050OtherSaved);
    await openMyRaces(page, locale.path, '2026-11-06');
    await expect(page.locator('.my-races-secondary .my-race-card')).toHaveCount(2);
    await expect(page.locator('[data-my-races-app]').getByText(locale.empty)).toHaveCount(0);
    await expect(page.locator('[data-my-races-update-status]')).toBeVisible();
    releaseMaster();
    await expect(page.locator('[data-my-races-update-status]')).toHaveCount(0);
    await expect(page.locator('.my-races-secondary .my-race-card')).toHaveCount(2);
    await expect(page.locator('[data-my-races-app]').getByText(locale.empty)).toHaveCount(0);
  });

  test('DEV-050 regression: Master failure retains saved references (' + locale.path + ')', async ({ page }) => {
    await mockMyRacesApis(page, { masterStatus: 503 });
    await seedV2SavedRaces(page, dev050OtherSaved);
    await openMyRaces(page, locale.path, '2026-11-06');
    await expect(page.locator('[data-my-races-app]').getByText(locale.apiError)).toBeVisible();
    await expect(page.locator('.my-races-secondary .my-race-card')).toHaveCount(2);
    await expect(filter(page, 'all')).toContainText('2');
    await expect(page.locator('[data-my-races-app]').getByText(locale.empty)).toHaveCount(0);
  });
}

for (const [language, path] of [['sl', '/moji-teki/'], ['en', '/en/my-races/']]) {
  test(`downloads individual and mixed bulk race calendars in ${language}`, async ({ page }) => {
    await mockMyRacesApis(page, {
      races2026: [
        { ...races2026[0], datum: '2026-12-31', cas_zacetka: '14:00' },
        { ...races2026[1], cas_zacetka: '09:00', razdalje_km: '10;15' }
      ],
      races2027: [{ ...races2026[0], datum: '2027-08-15', naziv_prireditve: byId.r000101_2027.title, cas_zacetka: '09:00' }]
    });
    await seedV2SavedRaces(page, [
      { ...v2Race('r000101', 'planning'), date: '2026-12-31' },
      v2Race('r000102', 'following'),
      v2Race('r000101_2027', 'registered')
    ]);
    await openMyRaces(page, path);
    const menu = card(page, '2026:r000101').locator('[data-race-calendar-menu]');
    await menu.locator('summary').press('Enter');
    await expect(menu).toHaveAttribute('open', '');
    const params = async (host: string) => new URL((await menu.locator(`a[href*="${host}"]`).getAttribute('href'))!).searchParams;
    expect((await params('calendar.google.com')).get('dates')).toBe('20261231T130000Z/20261231T140000Z');
    expect((await params('outlook.live.com')).get('startdt')).toBe('2026-12-31T13:00:00Z');

    const singleDownload = page.waitForEvent('download');
    await menu.locator('a[download]').press('Enter');
    const singleStream = await (await singleDownload).createReadStream();
    const singleIcs = await readStreamText(singleStream);
    expect(singleIcs).toContain('DTSTART:20261231T130000Z\r\nDTEND:20261231T140000Z');

    await expect(card(page, '2027:r000101')).toBeVisible();
    const bulkDownload = page.waitForEvent('download');
    await page.locator('.my-races-tools summary').click();
    await page.locator('[data-download-upcoming-races-ics]').press('Enter');
    const bulkStream = await (await bulkDownload).createReadStream();
    const bulkIcs = await readStreamText(bulkStream);
    expect(bulkIcs).toContain('DTSTART;VALUE=DATE:20260920\r\nDTEND;VALUE=DATE:20260921');
    expect(bulkIcs).toContain('UID:2026-r000101-20261231@slovenski-tekaski-koledar');
    expect(bulkIcs).toContain('DTSTART:20261231T130000Z\r\nDTEND:20261231T140000Z');
    expect(bulkIcs).toContain('DTSTART:20270815T070000Z\r\nDTEND:20270815T080000Z');
    expect(bulkIcs.match(/BEGIN:VEVENT/g)).toHaveLength(3);
  });
}

for (const locale of [
  { path: '/moji-teki/', label: 'Prenesite prijavljene (.ics)', note: /Enkraten uvoz.*brez sinhronizacije.*javni koledar STK.*dvakrat/, filename: 'prijavljeni-teki.ics' },
  { path: '/en/my-races/', label: 'Download registered (.ics)', note: /One-time import.*without sync.*public STK calendar.*twice/, filename: 'registered-races.ics' }
]) for (const width of [390, 1440]) {
  test(`downloads just upcoming registered races and keeps the bulk export at ${width}px (${locale.path})`, async ({ page }) => {
    await page.setViewportSize({ width: width, height: 900 });
    const { analytics, pageErrors } = await mockMyRacesApis(page, {
      additional: [],
      races2026: [
        { ...races2026[0], datum: '2026-12-31', cas_zacetka: '14:00' },
        { ...races2026[1], datum: '2026-12-20' },
        { ...races2026[2], datum: '2026-12-22' },
        races2026[3],
        { ...races2026[3], row: '105', datum: '2026-11-21', naziv_prireditve: 'Completed Test Run' }
      ],
      races2027: [{ ...races2026[0], datum: '2027-08-15', naziv_prireditve: byId.r000101_2027.title, cas_zacetka: '09:00' }]
    });
    const winterRace = { ...v2Race('r000101', 'planning'), date: '2026-12-31' };
    const summerRace = v2Race('r000101_2027', 'registered');
    await seedV2SavedRaces(page, [
      winterRace,
      { ...v2Race('r000102', 'following'), date: '2026-12-20' },
      { ...v2Race('r000103', 'planning'), date: '2026-12-22' },
      v2Race('r000104', 'registered'),
      { ...v2Race('r000104', 'completed'), eventId: 'r000105', date: '2026-11-21', title: 'Completed Test Run' },
      summerRace,
      summerRace
    ]);
    await openMyRaces(page, locale.path, '2026-11-30');
    const registered = page.getByRole('button', { name: locale.label, exact: true });
    const all = page.locator('[data-download-upcoming-races-ics]');
    const getUids = (ics: string) => [...ics.matchAll(/^UID:(.+)\r$/gm)].map((match) => match[1]);
    const uid = (edition: string) => `${edition}@slovenski-tekaski-koledar`;
    const winterUid = uid('2026-r000101-20261231');
    const summerUid = uid('2027-r000101-20270815');
    const downloadIcs = async (button: typeof registered, filename?: string) => {
      const filePromise = page.waitForEvent('download');
      await button.press('Enter');
      const file = await filePromise;
      if (filename) expect(file.suggestedFilename()).toBe(filename);
      return readStreamText(await file.createReadStream());
    };

    await page.locator('.my-races-tools summary').click();
    await expect(registered).toHaveAccessibleDescription(locale.note);
    await expect(page.locator('[data-my-races-update-status]')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect((await registered.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await all.focus();
    await page.keyboard.press('Tab');
    await expect(registered).toBeFocused();
    await expect(registered).toHaveCSS('outline-style', 'solid');
    expect(getUids(await downloadIcs(registered, locale.filename))).toEqual([summerUid]);
    await filter(page, 'completed').click();
    await expect(all).toHaveCount(0);
    await expect(registered).toBeVisible();
    await filter(page, 'all').click();

    const winterStatus = card(page, '2026:r000101').locator('[data-my-race-status-select]');
    const summerStatus = card(page, '2027:r000101').locator('[data-my-race-status-select]');
    await winterStatus.selectOption('registered');
    await expect(winterStatus).toHaveValue('registered');
    const ics = await downloadIcs(registered, locale.filename);
    expect(ics).toMatch(/^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/);
    expect(ics).toMatch(/END:VCALENDAR\r\n$/);
    expect(ics).not.toMatch(/(?<!\r)\n/);
    expect(ics.match(/BEGIN:VEVENT\r\n/g)).toHaveLength(2);
    expect(ics.match(/END:VEVENT\r\n/g)).toHaveLength(2);
    expect(getUids(ics)).toEqual([winterUid, summerUid]);
    expect(ics).toContain('DTSTART:20261231T130000Z\r\nDTEND:20261231T140000Z');
    expect(ics).toContain('DTSTART:20270815T070000Z\r\nDTEND:20270815T080000Z');

    await winterStatus.selectOption('planning');
    await expect(winterStatus).toHaveValue('planning');
    expect(getUids(await downloadIcs(registered))).toEqual([summerUid]);
    await summerStatus.selectOption('following');
    await expect(registered).toHaveCount(0);
    await expect(all).toBeVisible();

    const bulkEvents = () => analytics.filter((event: any) => event.event_type === 'my_races_bulk_ics_exported');
    expect(bulkEvents()).toHaveLength(0);
    const bulkIcs = await downloadIcs(all, locale.path.startsWith('/en/') ? 'my-races.ics' : 'moji-teki.ics');
    expect(getUids(bulkIcs)).toEqual([uid('2026-r000102-20261220'), uid('2026-r000103-20261222'), winterUid, summerUid]);
    await expect.poll(bulkEvents).toMatchObject([{ results_count: 4, calendar_type: 'ics', placement: 'my_races' }]);
    expectNoPersonalStatusInAnalytics(analytics);
    await expectNoUnexpectedErrors(pageErrors);
  });
}

for (const language of ['sl', 'en'] as const) for (const width of [390, 1440]) {
  const path = language === 'sl' ? '/moji-teki/' : '/en/my-races/';

  test(`first visit opens the existing picker on demand and records a debut (${language}, ${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { requestCounts, pageErrors } = await mockMyRacesApis(page);
    await openMyRaces(page, path);
    const empty = page.locator('[data-my-races-empty]');
    await expect(empty.getByRole('link')).toHaveAttribute('href', language === 'sl' ? '/iskalnik-tekov/' : '/en/find-races/');
    expect(requestCounts.master2026).toBe(0);
    expect(requestCounts.additional).toBe(0);
    const add = empty.locator('[data-start-past-race]');
    await add.focus();
    await page.keyboard.press('Enter');
    const search = page.locator('[data-past-race-search]');
    await expect(search).toBeFocused();
    await search.fill('Kranj');
    await page.locator('[data-add-past-race="2026:r000104"]').click();
    await expect(page.locator('[data-my-races-completion]')).toBeVisible();
    await expect(page.locator('[data-my-races-completion-status]')).toContainText(language === 'sl' ? 'Osvojeno · Debi' : 'Unlocked · Debut');
    await expect(page.locator('[data-my-races-tab="season"]')).toHaveAttribute('aria-selected', 'true');
    await expect(search).toHaveValue('Kranj');
    await expect(search).toBeFocused();
    await expect(page.locator('[data-add-past-race="2026:r000104"]')).toBeDisabled();
    await expect(page.locator('[data-achievement="debut"]')).toHaveAttribute('data-achievement-state', 'achieved');
    await expect(page.locator('[data-feature-action-hint]:visible')).toHaveCount(0);
    expect(requestCounts.master2026).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expectNoUnexpectedErrors(pageErrors);
  });

  test(`separates plan groups and confirms both card completion actions (${language}, ${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const otherPast = { ...races2026[3], row: '105', datum: '2026-03-10', naziv_prireditve: 'Another Past Race', razdalje_km: '5;10' };
    const future = Array.from({ length: 20 }, (_, i) => ({ ...races2026[1], row: String(200 + i), naziv_prireditve: `Future Trail ${i + 1}` }));
    const { pageErrors } = await mockMyRacesApis(page, { races2026: [...races2026, ...future, otherPast] });
    await seedV2SavedRaces(page, [
      v2Race('r000101', 'registered'), v2Race('r000104', 'planning'),
      ...[otherPast, ...future].map<SavedRace>((event, i) => ({
        version: 2, year: '2026', status: (i % 2 ? 'following' : 'planning') as SavedRaceStatus,
        date: event.datum, title: event.naziv_prireditve, eventId: `r${event.row.padStart(6, '0')}`
      }))
    ]);

    await openMyRaces(page, path);
    const stats = page.locator('[data-my-races-stats] dd');
    await expect(stats).toHaveText(['21', '0', /–/]);
    await expect(page.locator('[data-next-race="true"]')).toHaveAttribute('data-key', '2026:r000101');
    await expect(page.locator('[data-next-registration-deadline]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(page.locator('[data-my-races-group="past"] .my-race-card')).toHaveCount(2);

    await page.locator('.mr-past-summary > summary').click();
    await card(page, '2026:r000104').locator('[data-mark-completed]').click();
    const status = page.locator('[data-my-races-completion-status]');
    await expect(status).toContainText(language === 'sl' ? 'Osvojeno · Debi' : 'Unlocked · Debut');
    await expect(page.locator('[data-my-races-tab="plan"]')).toHaveAttribute('aria-selected', 'true');
    const second = card(page, '2026:r000105').locator('select');
    await second.focus();
    await second.selectOption('completed');
    await expect(second).toBeFocused();
    await expect(status).toContainText(otherPast.naziv_prireditve);
    await expect(status).not.toContainText(/Osvojeno|Unlocked/);
    await expect(page.locator('[data-my-races-group="completed"] .my-race-card')).toHaveCount(2);
    await expect(stats).toHaveText(['21', '2', /10 km/]);
    await expect(page.locator('.mr-overview-note')).toHaveText(language === 'sl' ? '1 tek brez razdalje' : '1 race without a distance');
    await expect(card(page, '2026:r000104').locator('.my-race-action-details')).toHaveCount(0);
    await expect(card(page, '2026:r000104').locator('.mr-race-more > summary')).toBeVisible();
    await expect(card(page, '2026:r000104').locator('.mr-completed-distance > summary')).toContainText('10 km');
    await expect(card(page, '2026:r000105').locator('.mr-completed-distance > summary')).toContainText(language === 'sl' ? 'Vpišite pretečeno razdaljo' : 'Record distance');
    await page.locator('[data-my-races-completion-link]').click();
    await expect(page).toHaveURL(/view=season&year=2026/);
    await expect(page.locator('[data-my-season-year]')).toHaveValue('2026');
    await expect(page.locator('[data-my-races-stats]')).toBeVisible();
    await expect(page.locator('.season-summary .season-metric strong')).toHaveText(['1 / 12', '1']);
    await expect(page.locator('.season-stamp')).toHaveCount(2);
    const distance = page.locator('[data-my-season-app] .mr-completed-distance').first();
    await distance.locator('summary').click();
    await distance.locator('input').fill('10.4');
    await distance.locator('button').click();
    await expect(stats).toHaveText(['21', '2', /10[,.]4 km/]);
    await expect(page.locator('.mr-overview-note')).toHaveText(language === 'sl' ? '1 tek brez razdalje' : '1 race without a distance');
    await page.reload();
    await expect(stats).toHaveText(['21', '2', /10[,.]4 km/]);
    await expect(page.locator('.mr-overview-note')).toHaveText(language === 'sl' ? '1 tek brez razdalje' : '1 race without a distance');
    await expect(page.locator('[data-achievement]')).toHaveCount(6);
    await expectNoUnexpectedErrors(pageErrors);
  });

  test(`distinguishes an unreadable local list from the first visit (${language}, ${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { requestCounts } = await mockMyRacesApis(page);
    await page.addInitScript(() => {
      Storage.prototype.getItem = () => { throw new DOMException('Storage blocked', 'SecurityError'); };
    });
    await openMyRaces(page, path);
    await expect(page.locator('[data-my-races-app] .warning')).toBeVisible();
    await expect(page.locator('[data-my-races-empty]')).toHaveCount(0);
    await expect(page.locator('[data-my-races-stats] dd')).toHaveCount(0);
    await page.locator('[data-my-races-tab="season"]').click();
    await expect(page.locator('[data-my-season-app] .warning')).toBeVisible();
    expect(requestCounts.master2026 + requestCounts.master2027 + requestCounts.additional).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });

  test(`failed local write never confirms completion (${language}, ${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { pageErrors } = await mockMyRacesApis(page);
    await seedV2SavedRaces(page, [v2Race('r000104', 'planning')]);
    await openMyRaces(page, path);
    await page.locator('.mr-past-summary > summary').click();
    await expect(page.locator('[data-my-races-group="past"] [data-key="2026:r000104"]')).toBeVisible();
    await page.evaluate((key) => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === key) throw new DOMException('Storage write blocked', 'QuotaExceededError');
        return setItem.call(this, name, value);
      };
    }, V2_KEY);
    const race = card(page, '2026:r000104');
    await race.locator('[data-mark-completed]').click();
    await race.locator('select').selectOption('completed');
    await expect(race.locator('select')).toHaveValue('planning');
    await expect(page.locator('[data-my-races-completion]')).toBeHidden();
    await expect(page.locator('[data-my-races-completion-status]')).toBeEmpty();
    const saved = await readSavedRacesV2(page);
    expect(saved.races[0].status).toBe('planning');
    await expectNoUnexpectedErrors(pageErrors);
  });

  test(`blank counters during a slow Master request, then links to the completed 2027 edition (${language}, ${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let finishMaster!: () => void;
    const master2026Gate = new Promise<void>(resolve => { finishMaster = resolve; });
    const { pageErrors } = await mockMyRacesApis(page, {
      master2026Gate,
      races2026: [{ ...races2026[0], datum: '2026-12-31' }],
      races2027: [{ ...races2026[3], row: '101', datum: '2027-01-01', naziv_prireditve: byId.r000101_2027.title }]
    });
    await seedV2SavedRaces(page, [
      { ...v2Race('r000101', 'registered'), date: '2026-12-31' },
      { ...v2Race('r000101_2027', 'planning'), date: '2027-01-01' }
    ]);
    await openMyRaces(page, path, '2027-01-01');
    await expect(page.locator('[data-my-races-stats] dd').first()).toContainText(language === 'sl' ? 'Še ni preverjeno' : 'Not yet verified');
    await expect(page.locator('[data-my-races-group="unresolved"] [data-key="2026:r000101"]')).toBeVisible();
    await expect(page.locator('[data-my-races-group="past"]')).toHaveCount(0);
    await expect(page.locator('[data-my-races-empty]')).toHaveCount(0);
    const control = page.locator('[data-key="2027:r000101"]:not(.is-muted) select');
    await expect(control.locator('option[value="completed"]')).toBeEnabled();
    await control.selectOption('completed');
    await expect(page.locator('[data-my-races-completion-link]')).toHaveAttribute('href', /view=season&year=2027/);
    finishMaster();
    await page.locator('[data-my-races-completion-link]').click();
    await expect(page.locator('[data-my-season-year]')).toHaveValue('2027');
    await expect(page.locator('[data-my-season-year] option[value="2026"]')).toContainText(language === 'sl' ? 'arhiv' : 'archive');
    await expect(page.locator('.season-stamp')).toContainText(byId.r000101_2027.title);
    await expectNoUnexpectedErrors(pageErrors);
  });
}

for (const path of ['/moji-teki/', '/en/my-races/']) for (const width of [320, 390, 960, 1440]) {
  test(`keeps both personal views usable at ${width}px (${path})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const longTitle = 'Long race name ' + 'UnbrokenEventName'.repeat(7);
    await mockMyRacesApis(page, { races2026: [{ ...races2026[0], naziv_prireditve: longTitle }, ...races2026.slice(1)] });
    await seedV2SavedRaces(page, [
      { ...v2Race('r000101', 'registered'), title: longTitle },
      v2Race('r000102', 'planning'),
      v2Race('r000104', 'completed')
    ]);
    await openMyRaces(page, path);
    const plan = page.locator('#my-races-plan-tab');
    const season = page.locator('#my-races-season-tab');
    const planPanel = page.locator('#my-races-plan-panel');
    const seasonPanel = page.locator('#my-races-season-panel');
    const status = card(page, '2026:r000101').locator('[data-my-race-status-select]');
    const withinViewport = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
    await expect(page.locator('[data-my-races-stats] dd')).toHaveCount(3);
    await expect(status).toHaveValue('registered');
    await expect(plan).toHaveAttribute('aria-selected', 'true');
    for (const control of [plan, season, status]) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    expect(await withinViewport()).toBe(true);
    await plan.press('End');
    await expect(season).toBeFocused();
    await expect(season).toHaveAttribute('aria-selected', 'true');
    await expect(planPanel).toBeHidden();
    await expect(seasonPanel.locator('.season-stamp strong').first()).toHaveText('Past Test Run');
    expect(await withinViewport()).toBe(true);
    await season.press('Home');
    await expect(plan).toBeFocused();
    await expect(seasonPanel).toBeHidden();
    await expect(status).toHaveValue('registered');
  });
}

test.describe('season planner', () => {
  const starts = [
    { ...races2026[1], row:'401', datum:'2027-03-27', naziv_prireditve:'March Trail', razdalje_km:'10;29' },
    { ...races2026[1], row:'402', datum:'2027-04-17', naziv_prireditve:'April Trail', razdalje_km:'7;12' },
    { ...races2026[1], row:'403', datum:'2027-05-22', naziv_prireditve:'May Goal', kraj:'Posebni kraj', razdalje_km:'10;20' },
    { ...races2026[1], row:'404', datum:'2027-04-10', naziv_prireditve:'April Alternative', razdalje_km:'14' }
  ];
  async function setupPlanner(page:Page, move:{enabled:boolean}={enabled:false}){
    await page.clock.setFixedTime(new Date('2026-12-19T08:30:00+01:00'));
    await page.route(API_HOST+'/**',async (route)=>{
      const u=new URL(route.request().url());
      if(u.pathname==='/additional')return route.fulfill({ json:{data:[{leto:'2027',master_sheet:'2027',master_row:'401',datum:'2027-03-27',naziv_prireditve:'March Trail',zanesljivost:'visoka',rok_prijave:'2027-03-10'}]} });
      if(u.pathname!=='/')return route.fulfill({json:{data:[]}});
      const data=u.searchParams.get('year')==='2027'?starts.map((r)=>move.enabled&&r.row==='402'?{...r,datum:'2027-03-27'}:r):races2026;
      return route.fulfill({json:{data}});
    });
    await page.route(ANALYTICS_HOST+'/**',r=>r.fulfill({status:204,body:''}));
  }
  for (const [path, width, three, two, hint] of [
    ['/moji-teki/', 320, 'Dodajte 3 teke v načrt', 'Dodajte 2 teka v načrt', 'To ni prijava na tek.'],
    ['/moji-teki/', 390, 'Dodajte 3 teke v načrt', 'Dodajte 2 teka v načrt', 'To ni prijava na tek.'],
    ['/en/my-races/', 320, 'Add 3 races to plan', 'Add 2 races to plan', 'This does not register you for a race.'],
    ['/en/my-races/', 1440, 'Add 3 races to plan', 'Add 2 races to plan', 'This does not register you for a race.']
  ] as const) test(`save action remains legible and counts selected races ${path} ${width}px`, async ({page}) => {
    await setupPlanner(page);
    await page.setViewportSize({width,height:900});
    await page.goto(path+'?view=planner');
    const save=page.getByRole('button',{name:three,exact:true});
    await expect(save).toBeVisible();
    await expect(save).toHaveAccessibleDescription(hint);
    const planner=page.locator('.sp-surface');
    const first=planner.locator('.sp-race').first();
    const actions=first.locator('.sp-row-actions');
    await expect(planner.locator('[data-planner-action="save"]')).toHaveCount(1);
    await expect(actions.locator('button:visible')).toHaveCount(1); // Replace; rare actions stay in the disclosure.
    for (const control of [actions.locator('.sp-select-race'),actions.locator('.sp-replace'),actions.locator('.sp-more summary')]) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    if(width===390) {
      // Compact controls and a single action row, not several full-width buttons.
      expect((await first.boundingBox())!.y-(await planner.boundingBox())!.y).toBeLessThanOrEqual(265);
      expect((await first.boundingBox())!.height).toBeLessThanOrEqual(250);
    }
    if(width<570)expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const button=(await save.boundingBox())!;
    const container=(await page.locator('.sp-save').boundingBox())!;
    const note=(await page.locator('#sp-save-note').boundingBox())!;
    expect(button.height).toBeGreaterThanOrEqual(44);
    expect(button.height).toBeLessThanOrEqual(64);
    if(width<570) {
      expect(button.width).toBeGreaterThanOrEqual(container.width-28);
      expect(note.y).toBeGreaterThanOrEqual(button.y+button.height);
    }
    await page.locator('[data-sp-select]').first().uncheck();
    await expect(page.getByRole('button',{name:two,exact:true})).toBeEnabled();
    await page.getByRole('button',{name:two,exact:true}).click();
    await expect(page.locator('[data-sp-plan-feedback]')).toBeVisible();
    await expect(page.locator('[data-planned-distance]')).toHaveCount(2);
  });
  test('SL mobile locks a goal, confirms only one replacement, adds races without overwriting status and warns on revisit',async({page})=>{
    const moved={enabled:false};await setupPlanner(page,moved);
    await page.setViewportSize({width:390,height:900});
    await page.addInitScript(()=>{ if(!localStorage.getItem('stkSavedRacesV2'))localStorage.setItem('stkSavedRacesV2',JSON.stringify({version:2,races:[{version:2,eventId:'r000403',year:'2027',date:'2027-05-22',title:'May Goal',status:'registered',plannedKm:20}]})); });
    await page.goto('/moji-teki/');
    await expect(page.getByRole('tab',{name:'Moj načrt',exact:true})).toHaveAttribute('aria-selected','true');
    await page.getByRole('tab',{name:'Načrtovalnik'}).click();
    const planner=page.locator('#my-races-planner-panel');
    await expect(planner.locator('.sp-race')).toHaveCount(2);
    await expect(planner.locator('.sp-race').filter({hasText:'May Goal'})).toHaveCount(0);
    await expect(planner.getByText('Rok prijave:',{exact:false}).first()).toBeVisible();
    // Existing registered races are never automatic picks. Explicitly designate the goal.
    await planner.locator('.sp-quick-goal > summary').click();
    await planner.getByRole('searchbox',{name:'Poiščite tek po imenu ali kraju'}).fill('May Goal');
    await planner.getByRole('button',{name:'Zamenjajte glavni tek'}).click();
    const goal=planner.locator('.sp-race').filter({hasText:'May Goal'});
    await expect(goal.getByText('Glavni tek',{exact:true})).toBeVisible();
    await expect(goal.getByRole('button',{name:'Zamenjajte',exact:true})).toHaveCount(0);
    const april=planner.locator('.sp-race').filter({hasText:'April Trail'});
    await april.getByRole('button',{name:'Zamenjajte',exact:true}).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button',{name:'Zaprite',exact:true}).click();
    await expect(april).toBeVisible();
    await april.getByRole('button',{name:'Zamenjajte',exact:true}).click();
    await page.getByRole('radio',{name:/April Alternative/}).check();
    await page.getByRole('button',{name:'Potrdite zamenjavo'}).click();
    await expect(planner.getByRole('link',{name:'April Alternative'})).toBeVisible();
    await expect(planner.getByRole('link',{name:'March Trail'})).toBeVisible();
    await expect(goal.getByText('Glavni tek',{exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await planner.getByRole('button',{name:/^Dodajte(?: .*te[kv][a-z]*)? v načrt$/i}).click();
    const planPanel=page.locator('#my-races-plan-panel');
    await expect(page.getByRole('tab',{name:'Moj načrt',exact:true})).toHaveAttribute('aria-selected','true');
    await expect(planPanel.locator('[data-sp-plan-feedback]')).toBeVisible();
    await expect(planPanel.locator('[data-season-goal]')).toContainText('Glavni tek');
    await expect(planPanel.locator('[data-planned-distance]')).toHaveCount(3);
    const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races);
    expect(before.find((x:SavedRaceFixture)=>x.eventId==='r000403').plannedKm).toBe(20);
    expect(before.map((x:SavedRaceFixture)=>[x.eventId,x.status]).sort()).toEqual([['r000401','planning'],['r000403','registered'],['r000404','planning']]);
    // The chosen replacement is the race whose date changes.
    await page.route(API_HOST+'/?year=2027',r=>r.fulfill({json:{data:starts.map(x=>x.row==='404'?{...x,datum:'2027-03-27'}:x)}}));
    await page.goto('/moji-teki/?view=planner');
    await expect(planner.getByText('Načrt ni bil samodejno spremenjen',{exact:false})).toBeVisible();
    await expect(planner.getByRole('button',{name:/^Dodajte(?: .*te[kv][a-z]*)? v načrt$/i})).toHaveCount(0);
    expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races)).toEqual(before);
  });
  test('keeps an explicitly chosen distance when saving just one race',async({page})=>{
    await setupPlanner(page);
    await page.setViewportSize({width:320,height:900});
    await page.goto('/moji-teki/?view=planner');
    const planner=page.locator('#my-races-planner-panel');
    await expect(planner.locator('.sp-race')).toHaveCount(3);
    const goal=planner.locator('.sp-race').filter({hasText:'May Goal'});
    await goal.locator('[data-sp-distance]').selectOption('20');
    await goal.locator('.sp-more summary').click();
    await goal.getByRole('button',{name:'Določite kot glavni tek'}).click();
    for(const card of await planner.locator('.sp-race').all()) {
      if(!(await card.getByRole('link',{name:'May Goal'}).count()))await card.locator('[data-sp-select]').uncheck();
    }
    await expect(planner.locator('.sp-summary')).toContainText('1 tek');
    await expect(planner.locator('.sp-summary')).toContainText('20 km');
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await planner.getByRole('button',{name:/^Dodajte(?: .*te[kv][a-z]*)? v načrt$/i}).click();
    await expect(page.locator('[data-planned-distance]')).toHaveText('20 km');
    const races=await page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races);
    expect(races).toHaveLength(1);
    expect(races[0]).toMatchObject({title:'May Goal',plannedKm:20,seasonGoal:true,status:'planning'});
    await page.reload();
    await expect(page.locator('[data-planned-distance]')).toHaveText('20 km');
  });
  test('searches by place and will not save a withdrawn goal distance',async({page})=>{
    await setupPlanner(page);
    await page.goto('/moji-teki/?view=planner');
    const planner=page.locator('#my-races-planner-panel');
    await expect(planner.locator('.sp-race')).toHaveCount(3);
    await planner.locator('.sp-quick-goal > summary').click();
    await planner.getByRole('searchbox',{name:'Poiščite tek po imenu ali kraju'}).fill('posebni kraj');
    await expect(planner.locator('select[name="quickGoal"] option:checked')).toContainText('May Goal');
    await planner.getByRole('button',{name:'Zamenjajte glavni tek'}).click();
    const goal=planner.locator('.sp-race').filter({hasText:'May Goal'});
    await goal.locator('[data-sp-distance]').selectOption('20');
    await planner.getByRole('button',{name:/^Dodajte(?: .*te[kv][a-z]*)? v načrt$/i}).click();
    await expect(page.locator('[data-season-goal]')).toBeVisible();
    await page.route(API_HOST+'/?year=2027',r=>r.fulfill({json:{data:starts.map(x=>x.row==='403'?{...x,razdalje_km:'10'}:x)}}));
    await page.goto('/moji-teki/?view=planner');
    await expect(planner.getByText('Načrt ni bil samodejno spremenjen',{exact:false})).toBeVisible();
    await expect(planner.getByRole('button',{name:/^Dodajte(?: .*te[kv][a-z]*)? v načrt$/i})).toHaveCount(0);
    await planner.locator('.sp-quick-goal summary').click();
    await planner.getByRole('searchbox',{name:'Poiščite tek po imenu ali kraju'}).fill('posebni kraj');
    await planner.getByRole('button',{name:'Zamenjajte glavni tek'}).click();
    await expect(goal).toContainText('10 km');
    await expect(goal).not.toContainText('20 km');
    await planner.getByRole('button',{name:/^Dodajte(?: .*te[kv][a-z]*)? v načrt$/i}).click();
    await expect(page.locator('.my-race-card').filter({hasText:'May Goal'}).locator('[data-planned-distance]')).toHaveText('10 km');
  });
  test('keeps unsaved controls and their focus during a public calendar refresh',async({page})=>{
    await setupPlanner(page);
    await page.goto('/moji-teki/?view=planner');
    const planner=page.locator('#my-races-planner-panel');
    await expect(planner.locator('.sp-race')).toHaveCount(3);
    const choices=planner.locator('.sp-choices');
    await choices.locator('summary').click();
    const length=choices.locator('select[name="to"]');
    const monthly=choices.locator('input[name="monthly"]');
    await length.selectOption('4');
    await monthly.uncheck();
    await length.focus();
    const previousInput=await length.elementHandle();
    await page.clock.setFixedTime(new Date('2026-12-19T08:32:00+01:00'));
    const request=page.waitForResponse(r=>r.url().startsWith(API_HOST+'/?year=2027'));
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
    await request;
    await page.waitForFunction(old=>!old?.isConnected,previousInput);
    await expect.poll(()=>planner.locator('.sp-race').count()).toBe(3);
    await expect(choices).toHaveAttribute('open','');
    await expect(length).toHaveValue('4');
    await expect(monthly).not.toBeChecked();
    await expect(length).toBeFocused();
  });
  test('monthly mode shows all months, preserves the existing race and adds only checked suggestions',async({page})=>{
    await setupPlanner(page);
    await page.setViewportSize({width:320,height:900});
    await page.addInitScript(()=>{ if(!localStorage.getItem('stkSavedRacesV2'))localStorage.setItem('stkSavedRacesV2',JSON.stringify({version:2,races:[{version:2,eventId:'r000403',year:'2027',date:'2027-05-22',title:'May Goal',status:'registered'}]})); });
    await page.goto('/moji-teki/?view=planner');
    const planner=page.locator('#my-races-planner-panel');
    await expect(planner.getByText('Do trije teki, vključno z glavnim.',{exact:false})).toBeVisible();
    await planner.getByRole('button',{name:'Tek vsak mesec'}).click();
    await expect(planner.locator('[data-sp-month]')).toHaveCount(12);
    await expect(planner.locator('[data-sp-month="5"]')).toContainText('Že v Načrtu: May Goal');
    await expect(planner.locator('[data-sp-month="1"]')).toContainText('Ni ustreznega predloga');
    await expect(planner.locator('.sp-race')).toHaveCount(2);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await planner.locator('.sp-race').filter({hasText:'March Trail'}).getByRole('checkbox').uncheck();
    await planner.getByRole('button',{name:/^Dodajte(?: .*te[kv][a-z]*)? v načrt$/i}).click();
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races);
    expect(saved).toHaveLength(2);
    expect(saved.find((race:{eventId:string})=>race.eventId==='r000403').status).toBe('registered');
    await page.goto('/moji-teki/?view=planner');
    await expect(planner.getByRole('button',{name:'Tek vsak mesec'})).toHaveAttribute('aria-pressed','true');
    await expect(planner.locator('[data-sp-month="4"]')).toContainText('Že v Načrtu');
  });
  test('shows a live date change beside the next registration deadline without rewriting the saved date',async({page})=>{
    await setupPlanner(page,{enabled:true});
    await page.addInitScript(()=>localStorage.setItem('stkSavedRacesV2',JSON.stringify({version:2,races:[
      {version:2,eventId:'r000402',year:'2027',date:'2027-04-17',title:'April Trail',status:'planning'},
      {version:2,eventId:'r000401',year:'2027',date:'2027-03-27',title:'March Trail',status:'planning'}
    ]})));
    await page.goto('/moji-teki/');
    const note=page.locator('[data-my-races-date-change]');
    await expect(note).toContainText('Spremenjen datum');
    await expect(note.locator('del')).toContainText('17.');
    await expect(note.locator('time')).toHaveAttribute('datetime','2027-03-27');
    await expect(page.locator('[data-next-registration-deadline]').locator('xpath=..')).toContainText('March Trail');
    const storage=await page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races);
    expect(storage.find((r:{eventId:string})=>r.eventId==='r000402').date).toBe('2027-04-17');
  });
  test('English desktop separates the monthly plan from the short shortlist',async({page})=>{
    await setupPlanner(page);
    await page.setViewportSize({width:1440,height:940});
    await page.goto('/en/my-races/?view=planner');
    const planner=page.locator('#my-races-planner-panel');
    await expect(planner.getByRole('button',{name:'My main challenge'})).toHaveAttribute('aria-pressed','true');
    await planner.getByRole('button',{name:'A race every month'}).click();
    await expect(planner.locator('[data-sp-month]')).toHaveCount(12);
    await expect(planner.locator('[data-sp-month="12"]')).toContainText('No matching race');
    await planner.getByRole('button',{name:'My main challenge'}).click();
    await expect(planner.locator('.sp-race')).toHaveCount(3);
  });
  for(const [path,width,lang] of [['/moji-teki/',320,'sl'],['/en/my-races/',1440,'en']] as const)test(`premium planner individual proposal accept/remove preserves other suggestions ${lang}`,async({page})=>{
    await setupPlanner(page);await page.setViewportSize({width,height:900});
    await page.addInitScript(()=>localStorage.setItem('stkRacePreferencesV1',JSON.stringify({version:1,distanceBuckets:['over-5-to-10'],surfaceCategories:['trail'],regions:['Podravska'],familyFriendly:false,active:true})));
    await page.goto(path+'?view=planner');const planner=page.locator('#my-races-planner-panel');
    await expect(planner.locator('.sp-race')).toHaveCount(3);await expect(planner.locator('.sp-personal-hint')).toBeVisible();
    await expect(planner.locator('.sp-choices')).not.toHaveAttribute('open','');
    await expect(planner.locator('.sp-mode-button')).toHaveCount(2);await expect(planner.locator('.sp-photo')).toHaveCount(3);
    await expect(page.getByRole('link',{name:lang==='sl'?'Nazaj na moje teke':'Back to My races',exact:true})).toHaveCount(0);
    const links=()=>planner.locator('.sp-race h3 a').allTextContents();const before=await links();
    const first=planner.locator('.sp-race').first();
    await expect(first.getByRole('button',{name:lang==='sl'?'Dodajte samo ta tek':'Add only this race',exact:true})).toBeHidden();
    await first.locator('.sp-more summary').click();
    await first.getByRole('button',{name:lang==='sl'?'Dodajte samo ta tek':'Add only this race',exact:true}).click();
    await expect(planner.locator('.sp-accepted')).toHaveCount(1);expect(await links()).toEqual(before);
    expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races.length)).toBe(1);
    const second=planner.locator('.sp-race').nth(1);
    await expect(second.getByRole('button',{name:lang==='sl'?'Odstranite predlog':'Remove suggestion',exact:true})).toBeHidden();
    await second.locator('.sp-more summary').click();
    await second.getByRole('button',{name:lang==='sl'?'Odstranite predlog':'Remove suggestion',exact:true}).click();
    await expect(planner.locator('.sp-race')).toHaveCount(2);expect(await links()).toEqual([before[0],before[2]]);
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races);expect(saved).toHaveLength(1);expect(saved[0].status).toBe('planning');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
  for(const [path,width,lang] of [['/moji-teki/',390,'sl'],['/en/my-races/',1440,'en']] as const)test(`planner reuses approved profile thumbnails and keeps fallback ${lang}`,async({page})=>{
    await page.clock.setFixedTime(new Date('2026-12-27T08:30:00+01:00'));
    await page.setViewportSize({width,height:900});
    const entries=[
      {...races2026[1],row:'11',datum:'2027-05-15',naziv_prireditve:'45. Maraton treh src',kraj:'Radenci',regija:'Pomurska',tip_podlage:'cesta',razdalje_km:'5.316;10;21.098;42.195'},
      {...races2026[1],row:'13',datum:'2027-06-06',naziv_prireditve:'Tek štirih srčnih mož 2027',kraj:'Bohinj – Ribčev Laz',regija:'Gorenjska',tip_podlage:'cesta/trail',razdalje_km:'5;10;20'},
      {...races2026[1],row:'50',datum:'2027-07-03',naziv_prireditve:'Gas na Gače trail 2027',kraj:'Smučišče Gače',regija:'Jugovzhodna',razdalje_km:'15'},
      {...races2026[1],row:'999',datum:'2027-08-21',naziv_prireditve:'Unmapped race',kraj:'Unknown place',regija:'Podravska',razdalje_km:'10'}
    ];
    await page.route(API_HOST+'/**',r=>r.fulfill({json:{data:new URL(r.request().url()).pathname==='/'&&new URL(r.request().url()).searchParams.get('year')==='2027'?entries:[]}}));
    await page.route(ANALYTICS_HOST+'/**',r=>r.fulfill({status:204,body:''}));
    await page.goto(path+'?view=planner');const planner=page.locator('#my-races-planner-panel');
    await planner.getByRole('button',{name:lang==='sl'?'Tek vsak mesec':'A race every month',exact:true}).click();
    await expect(planner.locator('.sp-race')).toHaveCount(4);
    for(const [title,slug] of [['45. Maraton treh src','radenci'],['Tek štirih srčnih mož 2027','bohinj-ribcev-laz'],['Gas na Gače trail 2027','gace']]){
      const img=planner.locator('.sp-race').filter({hasText:title}).locator('.sp-photo img');
      await expect(img).toHaveAttribute('src',`/images/places/ai/${slug}-aerial-thumb.webp`);
      await expect(img).toHaveAttribute('alt',lang==='sl'?/AI/:/AI-generated/);
      await img.scrollIntoViewIfNeeded();
      await expect.poll(()=>img.evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth===320)).toBe(true);
    }
    await expect(planner.locator('.sp-race').filter({hasText:'Unmapped race'}).locator('.sp-photo-fallback img')).toHaveAttribute('src','/stk-icon-192.png');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
  test('monthly mode never substitutes another race for a saved goal on a reused calendar row',async({page})=>{
    await setupPlanner(page);
    await page.addInitScript(()=>localStorage.setItem('stkSeasonPlannerV1',JSON.stringify({v:1,pref:{
      year:'2027',from:1,to:12,surface:'',region:'',bucket:'all',maxKm:0,gap:14,monthly:true,mode:'calendar',family:false,query:''
    },anchor:'2027:r000403',picks:[{key:'2027:r000403',title:'Previous unrelated goal',date:'2027-05-22',km:20}]})));
    await page.goto('/moji-teki/?view=planner');
    const planner=page.locator('#my-races-planner-panel');
    await expect(planner.getByText('Načrt ni bil samodejno spremenjen',{exact:false})).toBeVisible();
    await expect(planner.getByRole('link',{name:'May Goal',exact:true})).toHaveCount(0);
    await expect(planner.getByRole('button',{name:/^Dodajte(?: .*te[kv][a-z]*)? v načrt$/i})).toHaveCount(0);
  });
  test('opens the planner from an unvisited region without writing saved races',async({page})=>{
    await setupPlanner(page);
    await page.setViewportSize({width:390,height:900});
    await seedV2SavedRaces(page, [{version:2,eventId:'r000401',year:'2027',date:'2027-03-27',title:'March Trail',status:'following'}]);
    await page.goto('/moji-teki/?view=season&year=2026');
    await expect(page.locator('.season-regions-disclosure summary')).toHaveText('Razišči regije');
    await page.locator('.season-regions-disclosure summary').click();
    const region=page.getByRole('link',{name:'Načrtujte tek v tej regiji: Podravska',exact:true});
    await expect(region).toHaveAttribute('href',/view=planner.*plannerFrom=season.*year=2027.*region=Podravska/);
    const before=await page.evaluate(()=>localStorage.getItem('stkSavedRacesV2'));
    await region.click();
    await expect(page.getByRole('tab',{name:'Načrtovalnik'})).toHaveAttribute('aria-selected','true');
    await expect(page.locator('.sp-choices summary')).toContainText('Podravska');
    expect(await page.evaluate(()=>localStorage.getItem('stkSavedRacesV2'))).toBe(before);
  });
  test('English mobile Finder hands only supported filters to planner and keeps normal tab as default',async({page})=>{
    await setupPlanner(page); await page.setViewportSize({width:320,height:900});
    await page.goto('/en/find-races/?year=2027&month=04&region=Podravska&surface=trail&distance=over-5-to-10',{waitUntil:'domcontentloaded'});
    const link=page.getByRole('link',{name:'Plan season',exact:true});
    await expect(link).toHaveAttribute('href',/plannerFrom=finder.*month=04.*region=Podravska.*surface=trail.*distance=over-5-to-10/);
    await link.click();
    await expect(page.getByRole('tab',{name:'Planner'})).toHaveAttribute('aria-selected','true');
    const planner=page.locator('#my-races-planner-panel');
    await expect(planner.locator('.sp-race')).toHaveCount(1);
    await expect(planner.locator('.sp-race')).toContainText('April Trail');
    await expect(planner.locator('.sp-race')).toContainText('7 km');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});


for (const [language, path, width] of [['sl', '/moji-teki/', 390], ['en', '/en/my-races/', 1440]] as const) {
  test(`uses the chosen distance and includes a single historic distance without editing the record (${language})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const planned = { ...v2Race('r000104', 'registered'), plannedKm: 5 };
    const priorCompleted = { ...v2Race('r000103', 'completed') };
    await mockMyRacesApis(page, { races2026: races2026.map(row =>
      row.row === '104' ? { ...row, razdalje_km: '5;10' } : row) });
    await seedV2SavedRaces(page, [planned, priorCompleted]);
    await openMyRaces(page, path, '2026-10-20');
    const historic = card(page, '2026:r000103');
    await expect(historic.locator('.mr-completed-distance > summary')).toContainText(language === 'sl' ? '5 km · S profila teka' : '5 km · From race profile');
    expect((await readSavedRacesV2(page)).races.find((row: SavedRaceFixture) => row.eventId === 'r000103').completedKm).toBeUndefined();
    await expect(page.locator('[data-my-races-stats] dd')).toHaveText(['0', '1', /5 km/]);
    await expect(page.locator('[data-my-races-stats]')).not.toContainText(/S profilov tekov|From race profiles/);

    await page.locator('.mr-past-summary > summary').click();
    await card(page, '2026:r000104').locator('[data-mark-completed]').click();
    await expect(card(page, '2026:r000104').locator('.mr-completed-distance > summary')).toContainText('5 km');
    const edit = historic.locator('.mr-completed-distance');
    await edit.locator('summary').click();
    await expect(edit.locator('input')).toHaveValue('5');
    await edit.locator('input').fill('6');
    await edit.locator('button').click();
    await expect(page.locator('[data-my-races-stats] dd')).toHaveText(['0', '2', /11 km/]);
    await expect(page.locator('[data-my-races-stats]')).not.toContainText(/S profilov tekov|From race profiles/);
    await page.reload();
    await expect(page.locator('[data-my-races-stats] dd')).toHaveText(['0', '2', /11 km/]);
  });
}

for (const [language,path] of [['sl','/moji-teki/'],['en','/en/my-races/']] as const) {
  test(`${language}: My season emits one view and no duplicate achievements view`,async({page})=>{
    const {analytics}=await mockMyRacesApis(page);
    await seedV2SavedRaces(page,[{version:2,eventId:'104',year:'2026',date:'2026-01-10',title:'Past Test Run',status:'completed'}]);
    const events=(type:string)=>analytics.filter((event:any)=>event.event_type===type);
    await page.setViewportSize({width:language==='sl'?390:1440,height:900});
    await openMyRaces(page,path);
    await expect(page.locator('[data-my-races-panel="plan"]')).toBeVisible();
    expect(events('season_viewed')).toHaveLength(0);
    await page.locator('[data-my-races-tab="season"]').click();
    await expect(page.locator('[data-my-races-panel="season"]')).toBeVisible();
    await expect(page.getByText(language==='sl'?'Moji dosežki':'My achievements',{exact:true})).toBeVisible();
    await expect.poll(()=>events('season_viewed').length).toBe(1);
    await page.locator('[data-my-races-tab="plan"]').click();
    await page.locator('[data-my-races-tab="season"]').click();
    await expect(page.locator('[data-my-races-panel="season"]')).toBeVisible();
    expect(events('season_viewed')).toHaveLength(1);
    await openMyRaces(page,path+'?view=season');
    await expect.poll(()=>events('season_viewed').length).toBe(2);
    expect(events('achievement_viewed')).toHaveLength(0);
  });
}

for(const language of ['sl','en'] as const)for(const width of [390,1440]){
 test(`premium local achievement image download, ${language} ${width}`, async ({page},testInfo)=>{
  await page.setViewportSize({width,height:900});
  await freezeLjubljanaDate(page);
  await mockMyRacesApis(page);
  await seedV2SavedRaces(page,[{...v2Race('r000104','completed'),completedKm:5}]);
  await page.goto(language==='sl'?'/moji-teki/?view=season&year=2026':'/en/my-races/?view=season&year=2026');
  const share=page.locator('[data-season-share-card="summary"]');
  await expect(share).toBeVisible();
  const before=await page.evaluate(()=>localStorage.getItem('stkSavedRacesV2'));
  await share.click();
  const dialog=page.locator('[data-season-share-dialog]');
  await expect(dialog).toBeVisible();
  const canvas=dialog.locator('canvas');
  expect(await canvas.evaluate((el:HTMLCanvasElement)=>[el.width,el.height])).toEqual([1080,1080]);
  const button=dialog.locator('[data-season-share-download]');
  await expect(button).toBeEnabled();
  await expect(canvas).toHaveAttribute('aria-label',/1 \/ 12/);
  const colors = await canvas.evaluate((el: HTMLCanvasElement) => {
    const ctx = el.getContext('2d')!;
    const sample = (x: number,y: number) => Array.from(ctx.getImageData(Math.round(225+x*1.4),Math.round(282+y*1.4),1,1).data).slice(0,3);
    return {visited:sample(125,110),unvisited:sample(386,42)};
  });
  expect(colors.visited).toEqual([81,172,114]);
  expect(colors.unvisited).toEqual([215,225,217]);
  await page.screenshot({path:testInfo.outputPath("share-card.png")});
  const downloading=page.waitForEvent('download');await button.click();
  expect((await downloading).suggestedFilename()).toBe('STK-2026-sezona.png');
  await dialog.locator('[data-share-close]').click();
  await expect(dialog).toHaveCount(0);
  await page.locator('.mr-other-achievements summary').click();
  const achievement=page.locator('[data-season-share-card="debut"]');
  await expect(achievement).toBeVisible();
  await achievement.click();
  const achievementDialog=page.locator('[data-season-share-dialog]');
  await expect(achievementDialog.locator('canvas')).toHaveAttribute('aria-label',/Debi|Debut/);
  await expect(achievementDialog.locator('[data-season-share-download]')).toBeEnabled();
  await achievementDialog.locator('[data-share-close]').click();
  expect(await page.evaluate(()=>localStorage.getItem('stkSavedRacesV2'))).toBe(before);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 });
}

test('saved multi-day race calendar persists the chosen discipline and both bulk exports',async({page})=>{
  await freezeLjubljanaDate(page);
  await mockMyRacesApis(page,{races2027:[{...races2026[0],datum:'2027-08-15',naziv_prireditve:byId.r000101_2027.title,razdalje_km:'10;20',opombe_javne:'Program disciplin: Prva | 10 km | 2027-08-15 09:00 | kraj: Ljubljana; Druga | 20 km | 2027-08-16 07:00 | kraj: Ljubljana'}]});
  await seedV2SavedRaces(page,[v2Race('r000101_2027','registered')]);
  await page.setViewportSize({width:390,height:844});
  await openMyRaces(page);
  const c=card(page,'2027:r000101'),menu=c.locator('[data-race-calendar-menu]');
  await menu.locator('summary').click();
  const select=menu.locator('[data-mr-calendar-choice]');
  await expect(select).toBeVisible();
  await select.selectOption('2');
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races[0])).toMatchObject({raceDayChoice:'2027-08-16|druga',plannedKm:20,date:'2027-08-15'});
  await expect(menu.locator('[data-mr-calendar-type="google"]')).toHaveAttribute('href',/20270816T050000Z/);
  const google=new URL((await menu.locator('[data-mr-calendar-type="google"]').getAttribute('href'))!);
  expect(google.searchParams.get('dates')).toBe('20270816T050000Z/20270816T060000Z');
  expect(google.searchParams.get('text')).toContain('Druga');
  const outlook=new URL((await menu.locator('[data-mr-calendar-type="outlook"]').getAttribute('href'))!);
  expect(outlook.searchParams.get('startdt')).toBe('2027-08-16T05:00:00Z');
  const ics=(await menu.locator('[data-mr-calendar-type="ics"]').getAttribute('href'))!;
  expect(decodeURIComponent(ics)).toContain('DTSTART:20270816T050000Z');
  await expect(c.locator('.my-race-date')).toContainText(/16\.\s*0?8\./);
  await page.reload();await expect(c).toBeVisible();await menu.locator('summary').click();
  await expect(select).toHaveValue('2');
  await expect(menu.locator('[data-mr-calendar-type="google"]')).toHaveAttribute('href',/20270816T050000Z/);
  await page.locator('.my-races-tools summary').click();
  for(const key of ['upcoming-races','registered-races']){
    const download=page.waitForEvent('download');
    await page.locator('[data-download-'+key+'-ics]').click();
    const text=await readStreamText(await (await download).createReadStream());
    expect(text).toContain('DTSTART:20270816T050000Z');
    expect(text).toContain('UID:2027-r000101-20270815@slovenski-tekaski-koledar');
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('unknown selected date disables personal calendar exports without inventing a first day',async({page})=>{
  await freezeLjubljanaDate(page);
  await mockMyRacesApis(page,{races2027:[{...races2026[0],datum:'2027-08-15',naziv_prireditve:byId.r000101_2027.title,razdalje_km:'10;20',opombe_javne:'Program disciplin: Prva | 10 km | 2027-08-15 09:00; Druga | 20 km | '} ]});
  await seedV2SavedRaces(page,[{...v2Race('r000101_2027','registered'),raceDayChoice:'undated|druga',plannedKm:20}]);
  await openMyRaces(page,'/en/my-races/');
  const c=card(page,'2027:r000101'),menu=c.locator('[data-race-calendar-menu]');
  await menu.locator('summary').click();
  await expect(c.locator('.my-race-date')).toContainText('Discipline date not confirmed');
  await expect(menu.locator('[data-mr-calendar-type="google"]')).toBeHidden();
  await expect(menu.locator('[data-mr-calendar-feedback]')).toContainText('not confirmed');
  await page.locator('.my-races-tools summary').click();
  await expect(page.locator('[data-calendar-export-omitted]')).toContainText('1');
  await expect(page.locator('[data-download-upcoming-races-ics]')).toHaveCount(0);
  await expect(page.locator('[data-download-registered-races-ics]')).toHaveCount(0);
  await menu.locator('[data-mr-calendar-choice]').selectOption('1');
  await expect(menu.locator('[data-mr-calendar-type="google"]')).toHaveAttribute('href',/20270815T070000Z/);
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races[0])).toMatchObject({raceDayChoice:'2027-08-15|prva',plannedKm:10});
});

for(const [path,width] of [['/moji-teki/',390],['/en/my-races/',1440]] as const){
 test('opt-in course comparison keeps the goal and only saves the chosen wave '+path,async({page})=>{
  await freezeLjubljanaDate(page,'2027-03-08');
  await page.setViewportSize({width,height:900});
  const fixture=(row:string,datum:string,km:number,gain:number)=>({...races2026[0],row,datum,
    naziv_prireditve:'Trail '+row,tip_podlage:'trail',razdalje_km:String(km),
    opombe_javne:`Program disciplin: Test | ${km} km | ${datum} 09:00 | ${gain} m+`});
  const fixtures=[fixture('610','2027-03-27',10,200),fixture('611','2027-09-19',17,583),fixture('612','2027-06-27',14,390)];
  fixtures[2].opombe_javne='Štarti: Blue – 1. val | 14 km | 2027-06-27 09:00 | 390 m+; Blue – 2. val | 14 km | 2027-06-27 09:30 | 390 m+';
  await mockMyRacesApis(page,{races2027:fixtures,additional2027:fixtures.map(e=>({leto:'2027',master_sheet:'2027',master_row:e.row,datum:e.datum,naziv_prireditve:e.naziv_prireditve,zanesljivost:'visoka'}))});
  await seedV2SavedRaces(page,fixtures.slice(0,2).map((e,i)=>({version:2,eventId:'r000'+e.row,year:'2027',date:e.datum,title:e.naziv_prireditve,status:'planning',...(i?{seasonGoal:true as const}:{})})));
  await page.goto(path+'?year=2027&plan=2');
  await expect(page.locator('[data-focus-planner]')).toHaveCount(0);
  await page.locator('[data-plan-gap] summary').click();
  await expect(page.locator('[data-add]')).toBeDisabled();
  await page.locator('[data-skip]').click();
  await expect(page.locator('[data-add]')).toHaveCount(0);
  await page.locator('[data-restore]').click();
  await page.locator('[data-wave]').selectOption('1');
  expect((await readSavedRacesV2(page)).races).toHaveLength(2);
  await page.locator('[data-add]').click();
  await expect(card(page,'2027:r000612')).toBeVisible();
  const saved=(await readSavedRacesV2(page)).races;
  expect(saved).toHaveLength(3);
  expect(saved[0].raceDayChoice).toBe('2027-06-27|blue – 2. val');
  expect(saved[2].seasonGoal).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
 });
}

test('pilot refuses a changed course between showing and confirming a suggestion', async ({page}) => {
  await freezeLjubljanaDate(page,'2027-03-08');
  const fixture=(row:string,datum:string,km:number,gain:number)=>({...races2026[0],row,datum,
    naziv_prireditve:'Trail '+row,tip_podlage:'trail',razdalje_km:String(km),
    opombe_javne:`Program disciplin: Test | ${km} km | ${datum} 09:00 | ${gain} m+`});
  const fixtures=[fixture('610','2027-03-27',10,200),fixture('611','2027-09-19',17,583),fixture('612','2027-06-27',14,390)];
  await mockMyRacesApis(page,{races2027:fixtures,additional2027:fixtures.map(e=>({leto:'2027',master_sheet:'2027',master_row:e.row,datum:e.datum,naziv_prireditve:e.naziv_prireditve,zanesljivost:'visoka'}))});
  await seedV2SavedRaces(page,fixtures.slice(0,2).map((e,i)=>({version:2,eventId:'r000'+e.row,year:'2027',date:e.datum,title:e.naziv_prireditve,status:'planning',...(i?{seasonGoal:true as const}:{})})));
  await page.goto('/moji-teki/?year=2027&plan=2');
  await page.locator('[data-plan-gap] summary').click();
  await expect(page.locator('[data-add]')).toBeEnabled();
  const before=await readSavedRacesV2(page);
  // The official programme changes after the comparison was rendered.
  fixtures[2].opombe_javne=fixtures[2].opombe_javne.replace('390 m+','480 m+');
  await page.locator('[data-add]').click();
  await expect(page.locator('[data-gap-feedback]')).toContainText('Shranitev ni potrjena');
  expect(await readSavedRacesV2(page)).toEqual(before);
});

for (const [path,width,explicitGoal] of [['/moji-teki/',390,true],['/en/my-races/',1440,false]] as const) {
  test('single road race pilot leads to the existing planner without saving '+path, async ({page}) => {
    await freezeLjubljanaDate(page,'2027-01-02');
    await page.setViewportSize({width,height:900});
    const race={...races2026[0],row:'610',datum:'2027-05-15',naziv_prireditve:'Test Road Marathon',tip_podlage:'cesta',razdalje_km:'42.2',opombe_javne:'Štarti: Marathon | 42.2 km | 2027-05-15 09:00'};
    await mockMyRacesApis(page,{races2027:[race]});
    await seedV2SavedRaces(page,[{version:2,eventId:'r000610',year:'2027',date:race.datum,title:race.naziv_prireditve,status:'planning',plannedKm:42.2,...(explicitGoal?{seasonGoal:true as const}:{})}]);
    await page.goto(path+'?year=2027');
    await expect(card(page,'2027:r000610')).toBeVisible();
    await expect(page.locator('[data-focus-planner]')).toHaveCount(0);
    await page.goto(path+'?year=2027&plan=2');
    const shortcut=page.locator('[data-focus-planner]');
    await expect(shortcut).toBeVisible();
    await expect(shortcut).toContainText(explicitGoal?'Načrtujte sezono okoli glavnega teka':'Plan around this race');
    await expect(shortcut).toHaveAttribute('href',/view=planner.*plannerFrom=saved-race.*year=2027.*goal=r000610.*goalDate=2027-05-15.*plan=2/);
    await expect(page.locator('[data-plan-gap]')).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    const before=await page.evaluate(()=>[localStorage.getItem('stkSavedRacesV2'),localStorage.getItem('stkSeasonPlannerV1')]);
    await shortcut.click();
    await expect(page.locator('.sp-quick-goal summary')).toContainText('Test Road Marathon');
    expect(await page.evaluate(()=>[localStorage.getItem('stkSavedRacesV2'),localStorage.getItem('stkSeasonPlannerV1')])).toEqual(before);
    expect(new URL(page.url()).searchParams.get('plan')).toBe('2');
    await page.locator('[data-my-races-tab="plan"]').click();
    await expect(shortcut).toBeVisible();
    expect(new URL(page.url()).searchParams.get('plan')).toBe('2');
  });
}
