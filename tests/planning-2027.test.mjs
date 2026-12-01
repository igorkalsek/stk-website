import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { allPlanningWeekends, buildPlanningMonthSections, buildPlanningOverview, buildPlanningWeeks, fetchPlanning2027, filterPlanningEvents, filterPlanningWeekendOccupancyEvents, formatEventPlanningDate, formatPlanningEventCount, formatPlanningRange, formatPlanningRegion, formatPlanningSummaryLabel, formatPlanningSurface, formatPlanningUpdated, formatPlanningWeekEventCount, formatPlanningWeekendOccupancy, formatPlanningWeekStatus, hasPlanningMonthSection, hasPlanningWeekTarget, parsePlanningPayload, planningWeekendsForMonth, planningWeekTargetMatchesEvents } from '../.cache/dist-test/utils-planning-2027.js';
import { initializePlanning2027, setPlanningLoadState } from '../.cache/dist-test/planning-2027-client.js';

const row = (overrides = {}) => ({ naziv_prireditve: 'Testni tek', datum: '', predvideno_od: '', predvideno_do: '', kraj: 'Kraj', regija: 'Gorenjska', tip_podlage: 'cesta/trail', status: 'pričakovano', ...overrides });
const payload = (data) => ({ ok: true, type: 'planning_2027', source: 'tekaski-koledar-master', year: '2027', generated_at: '2026-08-10', row_count: data.length, columns: ['naziv_prireditve', 'datum', 'predvideno_od', 'predvideno_do', 'kraj', 'regija', 'tip_podlage', 'status'], data });

test('maps only the documented planning API contract and statuses', () => {
  const parsed = parsePlanningPayload(payload([row(), row({ naziv_prireditve: 'Potrjen', status: 'potrjeno', datum: '2027-05-15' }), row({ status: 'other' })]));
  assert.equal(parsed?.data.length, 2);
  assert.equal(parsed?.data[0].tip_podlage, 'cesta/trail');
  assert.equal(parsePlanningPayload({ ok: true, data: [] }), null);
});

test('confirmed dates and expected ranges produce calculated weekend counts and distinct known-window status', () => {
  const events = [
    row({ naziv_prireditve: 'Potrjen', status: 'potrjeno', datum: '2027-05-15' }),
    row({ naziv_prireditve: 'Pričakovan', predvideno_od: '2027-05-15', predvideno_do: '2027-05-16' }),
    row({ naziv_prireditve: 'Znan', status: 'termin_znan', predvideno_od: '2027-05-16', predvideno_do: '2027-05-16' })
  ];
  const overview = buildPlanningOverview(events);
  assert.deepEqual({ confirmed: overview.weekends[0].confirmed, expected: overview.weekends[0].expected, total: overview.weekends[0].total }, { confirmed: 1, expected: 2, total: 3 });
  assert.equal(overview.weekends[0].events[2].status, 'termin_znan');
  assert.equal(formatEventPlanningDate(events[0], 'sl'), '15. maja 2027');
  assert.equal(formatEventPlanningDate(events[1], 'en'), '15–16 May 2027');
});

test('a multi-week range overlaps each relevant weekend exactly once', () => {
  const event = row({ predvideno_od: '2027-05-14', predvideno_do: '2027-05-23' });
  const overview = buildPlanningOverview([event]);
  assert.deepEqual(overview.weekends.map(({ start }) => start), ['2027-05-15', '2027-05-22']);
  assert.ok(overview.weekends.every((weekend) => weekend.events.length === 1));
});

test('undated events stay out of weekends and in the separate unknown group', () => {
  const event = row(); const overview = buildPlanningOverview([event]);
  assert.equal(overview.weekends.length, 0);
  assert.deepEqual(overview.unknown, [event]);
  assert.equal(formatEventPlanningDate(event, 'sl'), 'Datum še ni znan');
  assert.equal(formatEventPlanningDate(event, 'en'), 'Date not yet known');
});

test('weekday-only expected ranges stay out of weekend counts and use their own group', () => {
  const event = row({ predvideno_od: '2027-05-17', predvideno_do: '2027-05-19' });
  const overview = buildPlanningOverview([event]);
  assert.equal(overview.weekends.length, 0);
  assert.deepEqual(overview.weekday, [event]);
  assert.equal(overview.unknown.length, 0);
  assert.equal(formatEventPlanningDate(event, 'sl'), '17.–19. maja 2027');
  assert.equal(formatEventPlanningDate(event, 'en'), '17–19 May 2027');
  const week = buildPlanningWeeks([event])[0];
  assert.equal(week.start, '2027-05-17');
  assert.deepEqual(week.weekdayEvents, [event]);
  assert.equal(week.weekendEvents.length, 0);
});

test('represents every 2027 Saturday and Sunday weekend including zero-event weekends', () => {
  const weekends = allPlanningWeekends();
  assert.equal(weekends.length, 52);
  assert.deepEqual([weekends[0].start, weekends.at(-1).start], ['2027-01-02', '2027-12-25']);
  assert.ok(weekends.every(({ start, end }) => new Date(`${start}T00:00:00Z`).getUTCDay() === 6 && new Date(`${end}T00:00:00Z`).getUTCDay() === 0));
});

test('week planner keeps ranges on each overlapping weekend week', () => {
  const event = row({ predvideno_od: '2027-05-14', predvideno_do: '2027-05-23' });
  assert.deepEqual(buildPlanningWeeks([event]).map(({ weekendStart }) => weekendStart), ['2027-05-15', '2027-05-22']);
});

test('a boundary week has one canonical month based on its Saturday', () => {
  const weekday = row({ naziv_prireditve: 'Ponedeljkov tek', predvideno_od: '2027-08-30', predvideno_do: '2027-08-30' });
  const weekend = row({ naziv_prireditve: 'Sobotni tek', predvideno_od: '2027-09-04', predvideno_do: '2027-09-04' });
  const weeks = buildPlanningWeeks([weekday, weekend]);
  assert.equal(weeks.length, 1);
  assert.equal(weeks[0].weekendStart, '2027-09-04');
  assert.deepEqual(weeks[0].weekdayEvents, [weekday]);
  assert.deepEqual(weeks[0].weekendEvents, [weekend]);
});

test('the final partial 2027 week stays in December and clamps its visible range', () => {
  const event = row({ predvideno_od: '2027-12-30', predvideno_do: '2027-12-30' });
  const sections = buildPlanningMonthSections([event]);
  assert.equal(sections.length, 1);
  assert.equal(sections[0].key, '12');
  assert.deepEqual({ start: sections[0].weeks[0].start, end: sections[0].weeks[0].end }, { start: '2027-12-27', end: '2027-12-31' });
  assert.equal(formatPlanningRange(sections[0].weeks[0].start, sections[0].weeks[0].end, 'en'), '27–31 December 2027');
});

test('month, region, and complete surface values filter locally', () => {
  const may = row({ naziv_prireditve: 'Maj', predvideno_od: '2027-05-15', predvideno_do: '2027-05-15' });
  const june = row({ naziv_prireditve: 'Junij', regija: 'Savinjska', tip_podlage: 'trail', predvideno_od: '2027-06-12', predvideno_do: '2027-06-12' });
  assert.deepEqual(filterPlanningEvents([may, june], { month: '05', region: 'Gorenjska', surface: 'cesta/trail' }), [may]);
});

test('month filtering uses actual event dates across weekend and month boundaries', () => {
  const sunday = row({ predvideno_od: '2027-08-01', predvideno_do: '2027-08-01' });
  const spanning = row({ naziv_prireditve: 'Čez mesec', predvideno_od: '2027-07-30', predvideno_do: '2027-08-02' });
  const filters = (month) => ({ month, region: '', surface: '' });
  assert.deepEqual(filterPlanningEvents([sunday], filters('08')), [sunday]);
  assert.deepEqual(filterPlanningEvents([spanning], filters('07')), [spanning]);
  assert.deepEqual(filterPlanningEvents([spanning], filters('08')), [spanning]);
  assert.deepEqual(filterPlanningEvents([sunday, spanning], filters('09')), []);
});

test('selected month sections retain only calendar weeks overlapping that month', () => {
  const spanning = row({ predvideno_od: '2027-07-01', predvideno_do: '2027-09-30' });
  const filtered = filterPlanningEvents([spanning], { month: '08', region: '', surface: '' });
  const sections = buildPlanningMonthSections(filtered, '08');
  assert.equal(sections.length, 1);
  assert.equal(sections[0].key, '08');
  assert.deepEqual(sections[0].weeks.map(({ start, end }) => [start, end]), [
    ['2027-07-26', '2027-08-01'],
    ['2027-08-02', '2027-08-08'],
    ['2027-08-09', '2027-08-15'],
    ['2027-08-16', '2027-08-22'],
    ['2027-08-23', '2027-08-29'],
    ['2027-08-30', '2027-09-05']
  ]);
  assert.equal(new Set(sections[0].weeks.map(({ key }) => key)).size, sections[0].weeks.length);
  assert.ok(sections[0].weeks.every(({ start, end }) => start <= '2027-08-31' && end >= '2027-08-01'));
});

test('boundary weekend occupancy stays complete across month views and respects taxonomy filters', () => {
  const saturday = row({ naziv_prireditve: 'Sobotni tek', status: 'potrjeno', datum: '2027-07-31', regija: 'Gorenjska', tip_podlage: 'trail' });
  const sunday = row({ naziv_prireditve: 'Nedeljski tek', status: 'potrjeno', datum: '2027-08-01', regija: 'Savinjska', tip_podlage: 'cesta' });
  const events = [saturday, sunday];
  const occupancyCount = (filters) => buildPlanningOverview(filterPlanningWeekendOccupancyEvents(events, filters)).weekends[0]?.total ?? 0;
  assert.ok(planningWeekendsForMonth('07').some(({ start }) => start === '2027-07-31'));
  assert.ok(planningWeekendsForMonth('08').some(({ start }) => start === '2027-07-31'));
  assert.equal(occupancyCount({ month: '07', region: '', surface: '' }), 2);
  assert.equal(occupancyCount({ month: '08', region: '', surface: '' }), 2);
  assert.equal(occupancyCount({ month: '08', region: 'Gorenjska', surface: '' }), 1);
  assert.equal(occupancyCount({ month: '07', region: '', surface: 'cesta' }), 1);
  const weekendEvents = buildPlanningOverview(filterPlanningWeekendOccupancyEvents(events, { month: '08', region: '', surface: '' })).weekends[0].events;
  assert.equal(new Set(weekendEvents).size, 2);
  for (const month of ['07', '08']) {
    const details = filterPlanningEvents(events, { month, region: '', surface: '' });
    const sections = buildPlanningMonthSections(details, month);
    assert.equal(planningWeekTargetMatchesEvents(sections, '2027-07-31', weekendEvents), false);
  }
  const gorenjskaOccupancy = buildPlanningOverview(filterPlanningWeekendOccupancyEvents(events, { month: '07', region: 'Gorenjska', surface: 'trail' })).weekends[0].events;
  const julyGorenjska = buildPlanningMonthSections(filterPlanningEvents(events, { month: '07', region: 'Gorenjska', surface: 'trail' }), '07');
  assert.equal(planningWeekTargetMatchesEvents(julyGorenjska, '2027-07-31', gorenjskaOccupancy), true);
  const augustGorenjska = buildPlanningMonthSections(filterPlanningEvents(events, { month: '08', region: 'Gorenjska', surface: 'trail' }), '08');
  assert.equal(planningWeekTargetMatchesEvents(augustGorenjska, '2027-07-31', gorenjskaOccupancy), false);
});

test('overview navigation exists only for rendered detail weeks and month sections', () => {
  assert.equal(hasPlanningMonthSection(buildPlanningMonthSections([]), '05'), false);
  const julyOnly = row({ status: 'potrjeno', datum: '2027-07-31', regija: 'Gorenjska' });
  const augustDetails = filterPlanningEvents([julyOnly], { month: '08', region: '', surface: '' });
  const augustSections = buildPlanningMonthSections(augustDetails, '08');
  assert.equal(buildPlanningOverview(filterPlanningWeekendOccupancyEvents([julyOnly], { month: '08', region: '', surface: '' })).weekends[0].total, 1);
  assert.equal(hasPlanningWeekTarget(augustSections, '2027-07-31'), false);
  assert.equal(hasPlanningMonthSection(augustSections, '08'), false);
  const taxonomyDetails = filterPlanningEvents([julyOnly], { month: '', region: 'Savinjska', surface: '' });
  assert.equal(hasPlanningMonthSection(buildPlanningMonthSections(taxonomyDetails), '07'), false);
});

test('weekend occupancy labels cover 0, 1, 2, and 3+ and linked targets are consistent', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(formatPlanningWeekendOccupancy), ['0', '1', '2', '3+', '3+']);
  const events = [
    row({ naziv_prireditve: 'A', status: 'potrjeno', datum: '2027-05-15' }),
    row({ naziv_prireditve: 'B', status: 'potrjeno', datum: '2027-05-15' }),
    row({ naziv_prireditve: 'C', status: 'potrjeno', datum: '2027-05-16' })
  ];
  const sections = buildPlanningMonthSections(events);
  const weekend = buildPlanningOverview(events).weekends[0];
  assert.equal(planningWeekTargetMatchesEvents(sections, weekend.start, weekend.events), true);
  assert.equal(hasPlanningWeekTarget(sections, weekend.start), true);
  assert.ok(sections.every((section) => hasPlanningMonthSection(sections, section.key)));
});

test('date formatters localize dates and ranges without exposing ISO values', () => {
  assert.equal(formatPlanningRange('2027-08-20', '2027-08-22', 'sl'), '20.–22. avgusta 2027');
  assert.equal(formatPlanningRange('2027-08-20', '2027-08-22', 'en'), '20–22 August 2027');
});

test('generated_at is displayed as a localized calendar date', () => {
  assert.equal(formatPlanningUpdated('2026-08-10T12:34:00Z', 'sl'), '10. avgusta 2026');
  assert.equal(formatPlanningUpdated('2026-08-10T12:34:00Z', 'en'), '10 August 2026');
  assert.equal(formatPlanningUpdated('', 'en'), '');
});

test('visible event counts use correct Slovene grammar', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 12].map((count) => formatPlanningEventCount(count, 'sl')), ['1 dogodek', '2 dogodka', '3 dogodki', '4 dogodki', '5 dogodkov', '12 dogodkov']);
  assert.deepEqual([1, 2].map((count) => formatPlanningEventCount(count, 'en')), ['1 event', '2 events']);
  assert.deepEqual([1, 2, 3, 4, 5].map((count) => formatPlanningEventCount(count, 'sl', 'show')), ['1 dogodek', '2 dogodka', '3 dogodke', '4 dogodke', '5 dogodkov']);
});

test('week event and status summaries use localized count grammar', () => {
  assert.deepEqual([1, 2, 3, 5].map((count) => formatPlanningWeekEventCount('weekend', count, 'sl')), ['Vikend: 1 dogodek', 'Vikend: 2 dogodka', 'Vikend: 3 dogodki', 'Vikend: 5 dogodkov']);
  assert.deepEqual([1, 2, 3, 5].map((count) => formatPlanningWeekEventCount('weekday', count, 'sl')), ['Med tednom: 1 dogodek', 'Med tednom: 2 dogodka', 'Med tednom: 3 dogodki', 'Med tednom: 5 dogodkov']);
  assert.deepEqual([1, 2, 3, 5].map((count) => formatPlanningWeekStatus('potrjeno', count, 'sl')), ['1 potrjen', '2 potrjena', '3 potrjeni', '5 potrjenih']);
  assert.deepEqual([1, 2, 3, 5].map((count) => formatPlanningWeekStatus('pričakovano', count, 'sl')), ['1 pričakovan', '2 pričakovana', '3 pričakovani', '5 pričakovanih']);
  assert.deepEqual([1, 2, 3, 5].map((count) => formatPlanningWeekStatus('termin_znan', count, 'sl')), ['1 z znanim terminom', '2 z znanim terminom', '3 z znanim terminom', '5 z znanim terminom']);
  assert.deepEqual([1, 2].map((count) => formatPlanningWeekEventCount('weekend', count, 'en')), ['Weekend: 1 event', 'Weekend: 2 events']);
  assert.deepEqual([1, 2].map((count) => formatPlanningWeekEventCount('weekday', count, 'en')), ['Weekday: 1 event', 'Weekday: 2 events']);
  assert.deepEqual([1, 2].map((count) => formatPlanningWeekStatus('potrjeno', count, 'en')), ['1 confirmed', '2 confirmed']);
});

test('English planning taxonomy localizes display labels without changing raw values', () => {
  const region = 'Osrednjeslovenska';
  const surface = 'cesta/trail';
  assert.equal(formatPlanningRegion(region, 'en'), 'Central Slovenia');
  assert.equal(formatPlanningSurface(surface, 'en'), 'Road/trail');
  assert.equal(formatPlanningRegion(region, 'sl'), region);
  assert.equal(formatPlanningSurface(surface, 'sl'), surface);
});

test('season summary labels follow English and Slovene count grammar', () => {
  assert.equal(formatPlanningSummaryLabel('confirmed', 1, 'en'), 'confirmed date');
  assert.equal(formatPlanningSummaryLabel('confirmed', 2, 'en'), 'confirmed dates');
  assert.equal(formatPlanningSummaryLabel('expected', 1, 'en'), 'expected event');
  assert.equal(formatPlanningSummaryLabel('known', 2, 'en'), 'events with a known date window');
  assert.deepEqual([1, 2, 3, 5].map((count) => formatPlanningSummaryLabel('confirmed', count, 'sl')), ['potrjen termin', 'potrjena termina', 'potrjeni termini', 'potrjenih terminov']);
  assert.deepEqual([1, 2, 4, 6].map((count) => formatPlanningSummaryLabel('expected', count, 'sl')), ['pričakovan dogodek', 'pričakovana dogodka', 'pričakovani dogodki', 'pričakovanih dogodkov']);
  assert.deepEqual([1, 2, 3, 5].map((count) => formatPlanningSummaryLabel('known', count, 'sl')), ['dogodek z znanim obdobjem', 'dogodka z znanim obdobjem', 'dogodki z znanim obdobjem', 'dogodkov z znanim obdobjem']);
});

test('planning fetch returns a safe null fallback for an unavailable or invalid API', async () => {
  assert.equal(await fetchPlanning2027(async () => { throw new Error('offline'); }), null);
  assert.equal(await fetchPlanning2027(async () => new Response('{}')), null);
});

test('planner distinguishes loading, ready and actual error states in both languages', async () => {
  const status = { dataset: {}, hidden: true, textContent: '' };
  const content = { hidden: true };
  const root = {
    querySelector: (selector) => selector === '[data-planning-status]' ? status : selector === '[data-planning-content]' ? content : null,
    querySelectorAll: () => []
  };

  setPlanningLoadState(root, 'loading', 'sl');
  assert.deepEqual([status.dataset.state, status.hidden, status.textContent, content.hidden], ['loading', false, 'Nalagamo termine …', true]);
  setPlanningLoadState(root, 'ready', 'en');
  assert.deepEqual([status.dataset.state, status.hidden, content.hidden], ['ready', true, false]);
  setPlanningLoadState(root, 'error', 'en');
  assert.deepEqual([status.dataset.state, status.hidden, status.textContent, content.hidden], ['error', false, 'The race date planner is temporarily unavailable. Please try again later.', true]);

  status.dataset = {};
  const transition = initializePlanning2027(root, null, 'sl', async () => new Response('{}'));
  assert.deepEqual([status.dataset.state, status.textContent], ['loading', 'Nalagamo termine …']);
  await transition;
  assert.deepEqual([status.dataset.state, status.textContent], ['error', 'Načrtovalnik terminov trenutno ni na voljo. Poskusite znova nekoliko pozneje.']);

  status.dataset = {};
  await initializePlanning2027(root, null, 'en', async () => new Response(JSON.stringify(payload([]))));
  assert.deepEqual([status.dataset.state, status.hidden, content.hidden], ['ready', true, false]);

  status.dataset = {};
  await initializePlanning2027(root, payload([]), 'sl', async () => new Response('{}'));
  assert.deepEqual([status.dataset.state, status.hidden, content.hidden], ['ready', true, false]);
});

test('pages remove demo data, provide localized labels and preserve responsive details and analytics contract', () => {
  const component = readFileSync('src/components/RaceDates2027Page.astro', 'utf8');
  const organizer = readFileSync('src/components/OrganizerPage.astro', 'utf8');
  const workflow = readFileSync('src/components/OrganizerWorkflow.astro', 'utf8');
  const styles = readFileSync('src/styles/global.css', 'utf8');
  assert.doesNotMatch(component, /DEMO 0|demonstracijski podatki|static examples|Srednje zaseden|Moderately busy/);
  for (const label of ['Potrjeno', 'Pričakovano', 'Termin znan', 'Confirmed', 'Expected', 'Date window known', 'Datum še ni znan', 'Date not yet known']) assert.match(component, new RegExp(label));
  assert.match(component, /data-planning-filter/);
  assert.match(component, /data-planning-fallback/);
  assert.match(component, /data-planning-status/);
  assert.match(component, /Nalagamo termine/);
  assert.match(component, /Loading race dates/);
  assert.match(component, /<OrganizerWorkflow \{lang\} active=\{1\} compact/);
  assert.match(component, /formatPlanningEventCount\(w\.events\.length,lang,'show'\)/);
  assert.match(component, /formatPlanningWeekEventCount\('weekend'/);
  assert.match(component, /formatPlanningWeekStatus\('potrjeno'/);
  assert.match(component, /<details/);
  assert.match(component, /0 dogodkov pomeni/);
  assert.match(component, /n>0&&planningWeekTargetMatchesEvents/);
  assert.doesNotMatch(component, /weekdayEvents\.some/);
  const client = readFileSync('src/planning-2027-client.ts', 'utf8');
  assert.match(client, /Števila prikazujejo dogodke, ki ustrezajo izbranim filtrom/);
  assert.match(client, /if\(selectedMonth&&selectedMonth!==month\)return''/);
  assert.match(client, /n>0&&planningWeekTargetMatchesEvents/);
  assert.match(client, /show:'Show'/);
  assert.match(client, /show:'Prikaži'/);
  assert.match(styles, /@media \(max-width: 520px\)/);
  assert.match(workflow, /check_2027_dates/);
  assert.doesNotMatch(organizer, /data-organizer-action="check_2027_dates"/);
  assert.doesNotMatch(organizer, /1\.248|384|127|82/);
});

test('production planning routes are included in sitemap with canonical and hreflang metadata', () => {
  const sitemap = [
    readFileSync('src/pages/sitemap.xml.ts', 'utf8'),
    readFileSync('src/utils-sitemap.ts', 'utf8'),
  ].join('\n');
  const sl = readFileSync('src/pages/za-organizatorje/termini-2027.astro', 'utf8');
  const en = readFileSync('src/pages/en/for-organizers/2027-race-dates.astro', 'utf8');
  assert.match(sitemap, /\/za-organizatorje\/termini-2027\//);
  assert.match(sitemap, /\/en\/for-organizers\/2027-race-dates\//);
  for (const page of [sl, en]) { assert.match(page, /canonicalPath=/); assert.match(page, /lang: 'x-default'/); }
});
