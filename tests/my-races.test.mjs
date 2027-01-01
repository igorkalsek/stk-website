import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { countSavedRaceStatuses, filterSavedRaceResolutionsByStatus, groupPlannedRacesOnSameDay, resolveSavedRaces, sortResolvedSavedRaces } from '../.cache/dist-test/utils-my-races.js';
import { getExportableUpcomingRaceEvents, getStorage, initMyRacesPage, rebuildProgressiveRaceResolutions, removeSavedRaceFromMyRaces, renderPrimaryActionLinks, renderSameDayNotes, summarizeMyRaceDistances } from '../.cache/dist-test/my-races-client.js';
import { attachAdditionalDataByMasterRow } from '../.cache/dist-test/utils-additional.js';
import { getStableEventId } from '../.cache/dist-test/utils-event-detail.js';

const saved = (eventId, year = '2026', date = `${year}-05-10`, title = 'Testni tek', status = 'following') => ({ version: 2, eventId, year, date, title, status });
const apiEvent = ({ row = '173', year = '2026', date = `${year}-05-10`, title = 'Testni tek', status = 'potrjeno', visible = 'DA' } = {}) => ({ row, datum: date, naziv_prireditve: title, kraj: 'Kranj', regija: 'Gorenjska', status_dogodka: status, vidno_v_javnem_koledarju: visible, povezava_razpis: 'https://example.com/info', povezava_prijava: 'https://example.com/register' });

describe('my races resolver', () => {
  it('resolves saved year:eventId references from public master payloads', () => {
    const items = resolveSavedRaces([saved('r000173')], { 2026: [apiEvent()] }, '2026-01-01');
    assert.equal(items[0].event?.title, 'Testni tek');
    assert.equal(items[0].status, 'upcoming');
  });

  it('keeps unresolvable references removable as past-or-unresolved', () => {
    const items = resolveSavedRaces([saved('r999999')], { 2026: [apiEvent()] }, '2026-01-01');
    assert.equal(items[0].event, null);
    assert.equal(items[0].key, '2026:r999999');
    assert.equal(items[0].status, 'past-or-unresolved');
  });

  it('filters unconfirmed and hidden API events through the existing public event mapper', () => {
    const items = resolveSavedRaces([saved('r000173'), saved('r000174')], { 2026: [apiEvent({ row: '173', status: 'osnutek' }), apiEvent({ row: '174', visible: 'NE' })] }, '2026-01-01');
    assert.deepEqual(items.map((item) => item.event), [null, null]);
  });



  it('joins additional data back to saved-race resolutions with canonical stable event IDs', () => {
    const [item] = resolveSavedRaces([saved('r000101', '2026', '2026-08-15', 'Ljubljana Test Run')], { 2026: [apiEvent({ row: '101', date: '2026-08-15', title: 'Ljubljana Test Run' })] }, '2026-07-01');
    assert.equal(item.key, '2026:r000101');
    assert.equal(getStableEventId(item.event), 'r000101');
    const [attached] = attachAdditionalDataByMasterRow([item.event], [additional('2026-08-15', 'Ljubljana Test Run', '2026-07-23', '2026-07-18', 'visoka', '101')], '2026');
    const byKey = new Map([[`${attached.year}:${getStableEventId(attached)}`, attached]]);
    const enriched = byKey.has(item.key) ? { ...item, event: byKey.get(item.key) } : item;
    assert.equal(enriched.event.additionalData.registrationDeadline, '2026-07-23');
    assert.equal(enriched.event.additionalData.earlyRegistrationDeadline, '2026-07-18');
  });

  it('keeps 2026 and 2027 saved races separate', () => {
    const items = resolveSavedRaces([saved('r000173', '2026'), saved('r000173', '2027')], { 2026: [apiEvent({ year: '2026' })], 2027: [apiEvent({ year: '2027' })] }, '2026-01-01');
    assert.equal(items.filter((item) => item.event).length, 2);
  });

  it('sorts upcoming resolved races by date', () => {
    const items = resolveSavedRaces([saved('r000002','2026','2026-09-01','Race B'), saved('r000001','2026','2026-03-01','Race A')], { 2026: [apiEvent({ row: '2', date: '2026-09-01',title:'Race B' }), apiEvent({ row: '1', date: '2026-03-01',title:'Race A' })] }, '2026-01-01');
    assert.deepEqual(sortResolvedSavedRaces(items).map((item) => item.key), ['2026:r000001', '2026:r000002']);
  });

  it('rebuilds deterministically from every loaded master and additional year', () => {
    const races = [saved('r000101', '2026', '2026-08-15','Race 2026'), saved('r000201', '2027', '2027-08-15','Race 2027')];
    const payloads = { 2026: [apiEvent({ row: '101', date: '2026-08-15', title: 'Race 2026' })], 2027: [apiEvent({ row: '201', year: '2027', date: '2027-08-15', title: 'Race 2027' })] };
    const row2026 = additional('2026-08-15', 'Race 2026', '2026-07-23', '', 'visoka', '101');
    const row2027 = { ...additional('2027-08-15', 'Race 2027', '2027-08-01', '', 'visoka', '201'), year: '2027', masterSheet: '2027' };
    const forward = rebuildProgressiveRaceResolutions(races, payloads, { 2026: [row2026], 2027: [row2027] }, '2026-07-01');
    const reversePayloads = { 2027: payloads[2027], 2026: payloads[2026] };
    const reverse = rebuildProgressiveRaceResolutions(races, reversePayloads, { 2027: [row2027], 2026: [row2026] }, '2026-07-01');
    const deadlines = (items) => items.map((item) => item.event?.additionalData?.registrationDeadline);
    assert.deepEqual(deadlines(forward), ['2026-07-23', '2027-08-01']);
    assert.deepEqual(deadlines(reverse), deadlines(forward));
  });
});


describe('my races status helpers', () => {
  const items = [saved('a', '2026', '2026-01-01', 'A', 'following'), saved('b', '2026', '2026-01-02', 'B', 'registered'), saved('c', '2026', '2026-01-03', 'C', 'completed')].map((savedRace) => ({ savedRace, event: null, key: `${savedRace.year}:${savedRace.eventId}`, status: 'past-or-unresolved' }));
  it('counts statuses including unresolved references', () => assert.deepEqual(countSavedRaceStatuses(items), { following: 1, planning: 0, registered: 1, completed: 1 }));
  it('supports All and individual status filters', () => { assert.equal(filterSavedRaceResolutionsByStatus(items, 'all').length, 3); assert.deepEqual(filterSavedRaceResolutionsByStatus(items, 'registered').map((item) => item.savedRace.eventId), ['b']); });
});

describe('my races same-day advisory', () => {
  const records = [
    apiEvent({ row: '171', date: '2026-08-15', title: 'Alpha' }),
    apiEvent({ row: '172', date: '2026-08-15', title: 'Beta' }),
    apiEvent({ row: '173', date: '2026-08-15', title: 'Following' }),
    apiEvent({ row: '174', date: '2026-08-16', title: 'Next day' })
  ];

  it('groups only separately saved planning and registered races with the same verified future date', () => {
    const items = resolveSavedRaces([
      saved('r000172', '2026', '2026-08-15', 'Beta', 'registered'),
      saved('r000171', '2026', '2026-08-15', 'Alpha', 'planning'),
      saved('r000173', '2026', '2026-08-15', 'Following', 'following'),
      saved('r000174', '2026', '2026-08-16', 'Next day', 'planning')
    ], { 2026: records }, '2026-07-01');
    assert.deepEqual(groupPlannedRacesOnSameDay(items).map(({ date, races }) => ({ date, titles: races.map(race => race.event.title) })), [
      { date: '2026-08-15', titles: ['Alpha', 'Beta'] }
    ]);
  });

  it('ignores completed, past, stale-name and unresolved references instead of guessing conflicts', () => {
    const items = resolveSavedRaces([
      saved('r000171', '2026', '2026-08-15', 'Alpha', 'completed'),
      saved('r000172', '2026', '2026-08-15', 'Old title', 'registered'),
      saved('r000173', '2026', '2026-08-15', 'Following', 'planning'),
      saved('r999999', '2026', '2026-08-15', 'Unresolved', 'planning')
    ], { 2026: records }, '2026-07-01');
    assert.deepEqual(groupPlannedRacesOnSameDay(items), []);
    assert.deepEqual(groupPlannedRacesOnSameDay(resolveSavedRaces([
      saved('r000171', '2026', '2026-08-15', 'Alpha', 'planning'),
      saved('r000172', '2026', '2026-08-15', 'Beta', 'registered')
    ], { 2026: records }, '2026-09-01')), []);
  });

  it('deduplicates saved race keys and supports 2027 without carrying over 2026 identities', () => {
    const data2027 = [apiEvent({ row: '171', year: '2027', date: '2027-08-15', title: 'Alpha 2027' }), apiEvent({ row: '172', year: '2027', date: '2027-08-15', title: 'Beta 2027' })];
    const items = resolveSavedRaces([
      saved('r000171', '2026', '2026-08-15', 'Alpha', 'planning'),
      saved('r000171', '2026', '2026-08-15', 'Alpha', 'planning'),
      saved('r000171', '2027', '2027-08-15', 'Alpha 2027', 'registered'),
      saved('r000172', '2027', '2027-08-15', 'Beta 2027', 'planning')
    ], { 2026: records, 2027: data2027 }, '2026-07-01');
    assert.deepEqual(groupPlannedRacesOnSameDay(items).map(({ date, races }) => [date, races.length]), [['2027-08-15', 2]]);
  });

  it('renders concise SL/EN notes with links to existing cards and escapes race names', () => {
    const items = resolveSavedRaces([
      saved('r000171', '2026', '2026-08-15', 'Alpha', 'planning'),
      saved('r000172', '2026', '2026-08-15', 'Beta', 'registered')
    ], { 2026: records }, '2026-07-01');
    const sl = renderSameDayNotes(items, 'sl');
    assert.match(sl, /2 teka na isti dan/);
    assert.match(sl, /href="#my-race-2026-r000171"/);
    assert.match(sl, /href="#my-race-2026-r000172"/);
    assert.match(renderSameDayNotes(items, 'en'), /2 races on the same day/);
    assert.equal(renderSameDayNotes(items.slice(0, 1), 'sl'), '');

    const unsafe = { ...items[0], savedRace: { ...items[0].savedRace, title: '<test>' }, event: { ...items[0].event, title: '<test>' } };
    const html = renderSameDayNotes([unsafe, items[1]], 'en');
    assert.match(html, /&lt;test&gt;/);
    assert.doesNotMatch(html, /<test>/);
  });
});

describe('my races primary actions', () => {
  const event = (noticeUrl, registrationUrl) => ({ noticeUrl, registrationUrl });

  it('renders one combined action for equivalent notice and registration URLs', () => {
    const html = renderPrimaryActionLinks(event('https://example.com/race?b=2&a=1', 'https://example.com/race?a=1&b=2'), 'sl');
    assert.equal((html.match(/<a /g) ?? []).length, 1);
    assert.match(html, /Razpis in prijava/);
    assert.match(html, /rel="noopener noreferrer"/);
  });

  it('renders two actions for distinct notice and registration URLs', () => {
    const html = renderPrimaryActionLinks(event('https://example.com/info', 'https://example.com/register'), 'sl');
    assert.equal((html.match(/<a /g) ?? []).length, 2);
    assert.match(html, /Razpis/);
    assert.match(html, /Prijava/);
  });

  it('renders localized English labels for combined and distinct actions', () => {
    assert.match(renderPrimaryActionLinks(event('https://example.com/race', 'https://example.com/race/'), 'en'), /Official info and registration/);
    const distinct = renderPrimaryActionLinks(event('https://example.com/info', 'https://example.com/register'), 'en');
    assert.match(distinct, /Official info/);
    assert.match(distinct, /Registration/);
  });
});


describe('my races ICS export event selection', () => {
  it('includes only resolved upcoming events and excludes past or unresolved references', () => {
    const items = resolveSavedRaces([saved('r000173'), saved('r000174'), saved('r999999')], { 2026: [apiEvent({ row: '173', date: '2026-05-10' }), apiEvent({ row: '174', date: '2025-05-10' })] }, '2026-01-01');
    const exportable = getExportableUpcomingRaceEvents(items, 'sl');
    assert.deepEqual(exportable.map((event) => event.uid), ['2026-r000173-20260510@slovenski-tekaski-koledar']);
  });

  it('does not include hidden or unconfirmed events because they remain unresolved', () => {
    const items = resolveSavedRaces([saved('r000173'), saved('r000174')], { 2026: [apiEvent({ row: '173', visible: 'NE' }), apiEvent({ row: '174', status: 'osnutek' })] }, '2026-01-01');
    assert.deepEqual(getExportableUpcomingRaceEvents(items, 'en'), []);
  });

  it('excludes completed and past races while including active upcoming statuses and deduplicating', () => {
    const items = resolveSavedRaces([
      saved('r000171', '2026', '2026-05-08', 'Following Export Run', 'following'),
      saved('r000172', '2026', '2026-05-09', 'Planning Export Trail', 'planning'),
      saved('r000173', '2026', '2026-05-10', 'Registered Export Race', 'registered'),
      saved('r000174', '2026', '2026-05-11', 'Completed Export Race', 'completed'),
      saved('r000175', '2026', '2025-05-12', 'Past Export Race', 'following'),
      saved('r000172', '2026', '2026-05-09', 'Planning Export Trail', 'planning')
    ], { 2026: [
      apiEvent({ row: '171', date: '2026-05-08', title: 'Following Export Run' }),
      apiEvent({ row: '172', date: '2026-05-09', title: 'Planning Export Trail' }),
      apiEvent({ row: '173', date: '2026-05-10', title: 'Registered Export Race' }),
      apiEvent({ row: '174', date: '2026-05-11', title: 'Completed Export Race' }),
      apiEvent({ row: '175', date: '2025-05-12', title: 'Past Export Race' })
    ] }, '2026-01-01');
    assert.deepEqual(getExportableUpcomingRaceEvents(items, 'sl').map((event) => event.title), ['Following Export Run', 'Planning Export Trail', 'Registered Export Race']);
  });

  it('deduplicates by year:eventId and supports 2026 plus 2027 in one export list', () => {
    const items = resolveSavedRaces([saved('r000173', '2026'), saved('r000173', '2026'), saved('r000173', '2027')], { 2026: [apiEvent({ year: '2026', date: '2026-06-01' })], 2027: [apiEvent({ year: '2027', date: '2027-06-01' })] }, '2026-01-01');
    const exportable = getExportableUpcomingRaceEvents(items, 'sl');
    assert.deepEqual(exportable.map((event) => event.uid), ['2026-r000173-20260601@slovenski-tekaski-koledar', '2027-r000173-20270601@slovenski-tekaski-koledar']);
  });
});


describe('my races remove analytics', () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const storageWith = (races) => {
    let value = JSON.stringify({ version: 2, races: races.map((item) => ({ version: 2, ...item })) });
    return { getItem: () => value, setItem: (_key, next) => { value = next; }, removeItem() {} };
  };
  const installAnalyticsBrowser = () => {
    const payloads = [];
    globalThis.window = { location: { pathname: '/moji-teki/', search: '', href: 'https://tekaski-koledar.si/moji-teki/' }, localStorage: { getItem: () => null }, setTimeout: (callback) => { callback(); return 0; } };
    globalThis.document = { referrer: '', body: {} };
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'node-test', maxTouchPoints: 0, sendBeacon: (_url, blob) => { payloads.push(blob.text().then((text) => JSON.parse(text))); return true; } } });
    return payloads;
  };
  const restoreBrowser = () => {
    globalThis.window = originalWindow;
    globalThis.document = originalDocument;
    if (originalNavigatorDescriptor) Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
    else delete globalThis.navigator;
  };

  it('emits one race_unsaved after a successful local removal', async () => {
    const payloads = installAnalyticsBrowser();
    const storage = storageWith([saved('r000173', '2026', '2026-05-10', 'Saved title')]);
    assert.equal(removeSavedRaceFromMyRaces(storage, { eventId: 'r000173', year: '2026' }, { eventName: 'Resolved title', eventDate: '2026-05-10', language: 'sl' }), true);
    const sent = await Promise.all(payloads);
    assert.equal(sent.length, 1);
    assert.deepEqual({ event_type: sent[0].event_type, event_id: sent[0].event_id, event_name: sent[0].event_name, event_date: sent[0].event_date, event_year: sent[0].event_year, language: sent[0].language, placement: sent[0].placement }, { event_type: 'race_unsaved', event_id: 'r000173', event_name: 'Resolved title', event_date: '2026-05-10', event_year: '2026', language: 'sl', placement: 'my_races' });
    restoreBrowser();
  });

  it('does not emit race_unsaved for a missing saved race', async () => {
    const payloads = installAnalyticsBrowser();
    const storage = storageWith([saved('r000173')]);
    assert.equal(removeSavedRaceFromMyRaces(storage, { eventId: 'r999999', year: '2026' }, { language: 'sl' }), false);
    assert.equal((await Promise.all(payloads)).length, 0);
    restoreBrowser();
  });

  it('does not emit race_unsaved when storage write fails', async () => {
    const payloads = installAnalyticsBrowser();
    const storage = { getItem: () => JSON.stringify({ version: 2, races: [{ version: 2, ...saved('r000173') }] }), setItem: () => { throw new Error('blocked'); }, removeItem() {} };
    assert.equal(removeSavedRaceFromMyRaces(storage, { eventId: 'r000173', year: '2026' }, { language: 'sl' }), false);
    assert.equal((await Promise.all(payloads)).length, 0);
    restoreBrowser();
  });
});

describe('my races storage fallback', () => {
  const originalWindow = globalThis.window;
  const originalFetch = globalThis.fetch;

  it('returns null when window.localStorage access throws', () => {
    globalThis.window = Object.defineProperty({}, 'localStorage', { get() { throw new Error('blocked'); } });
    assert.equal(getStorage(), null);
    globalThis.window = originalWindow;
  });

  it('does not crash or render remove buttons when storage is blocked', async () => {
    globalThis.window = Object.defineProperty({}, 'localStorage', { get() { throw new Error('blocked'); } });
    globalThis.fetch = () => { throw new Error('fetch should not run without storage'); };
    const mount = { dataset: { language: 'en' }, innerHTML: '', querySelectorAll: () => [] };
    const root = { querySelector: (selector) => selector === '[data-my-races-app]' ? mount : null };
    await assert.doesNotReject(() => initMyRacesPage(root));
    assert.match(mount.innerHTML, /The browser currently does not allow access to saved races\./);
    assert.doesNotMatch(mount.innerHTML, /data-remove-saved-race/);
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
  });
});

describe('my races page source contract', () => {
  const sl = readFileSync(new URL('../src/pages/moji-teki.astro', import.meta.url), 'utf8');
  const en = readFileSync(new URL('../src/pages/en/my-races/index.astro', import.meta.url), 'utf8');
  const client = readFileSync(new URL('../src/my-races-client.ts', import.meta.url), 'utf8');
  const styles = readFileSync(new URL('../src/styles/global.css', import.meta.url), 'utf8');

  it('adds Slovenian and English routes', () => {
    assert.match(sl, /Moji teki/);
    assert.match(en, /My races/);
    assert.doesNotMatch(sl, /<p class="eyebrow">Moji teki/);
    assert.doesNotMatch(en, /<p class="eyebrow">My races/);
  });

  it('keeps full dashboards out of live regions while announcing only concise update statuses', () => {
    for (const page of [sl, en]) {
      assert.doesNotMatch(page, /data-my-races-app[^>]*aria-live/);
      assert.doesNotMatch(page, /data-my-season-app[^>]*aria-live/);
      assert.match(page, /<MyRacesHeader language=/);
      assert.match(page, /data-my-races-completion-status role="status"/);
    }
    for (const page of [sl, en]) {
      assert.ok(page.indexOf('data-my-races-update-status-mount') > page.indexOf('data-my-races-tab=\"season\"'));
      assert.ok(page.indexOf('data-mr-premium-next') > page.indexOf('data-my-races-tab=\"season\"'));
      assert.match(page, /data-my-races-update-status-mount/);
    }
    assert.match(client, /data-my-races-update-status[^>]*>\$\{escapeHtml\(labels\.updating\)\}/);
    assert.match(client, /role="status" aria-live="polite" data-my-races-update-status/);
    assert.match(client, /seasonMount\.removeAttribute\('aria-live'\)/);
  });
  it('uses the existing saved races storage key through utilities', () => assert.match(client, /readSavedRaces/));
  it('implements only upcoming local ICS export without changing storage', () => {
    assert.match(client, /data-download-upcoming-races-ics/);
    assert.match(client, /moji-teki\.ics/);
    assert.match(client, /my-races\.ics/);
    assert.match(client, /Blob\(\[ics\]/);
    assert.match(client, /URL\.createObjectURL/);
    assert.match(client, /URL\.revokeObjectURL/);
    assert.doesNotMatch(client, /allSaved|bulkIcs/i);
    assert.match(client, /my_races_bulk_ics_exported/);
    assert.match(client, /results_count: events.length/);
    assert.match(client, /addEventListener\('click', \(\) => downloadUpcomingRacesIcs\(exportableUpcoming/);
  });
  it('includes fallback copy for API outages and local-only storage', () => {
    assert.match(client, /API trenutno ni dosegljiv/);
    assert.match(client, /no account or cross-device sync/);
    assert.match(client, /Brskalnik trenutno ne dovoljuje dostopa do shranjenih tekov/);
  });

  it('keeps the card outer layout single-column while overview owns responsive columns', () => {
    assert.match(styles, /\.my-race-card\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);/s);
    assert.doesNotMatch(styles, /\.my-race-card\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto;/s);
    assert.match(styles, /@media \(min-width: 980px\)\s*\{[\s\S]*?\.my-race-overview\s*\{[^}]*grid-template-columns:\s*minmax\(7\.8rem,\s*9\.5rem\)\s+minmax\(18rem,\s*1fr\)\s+minmax\(10rem,\s*12rem\);/);
    assert.match(styles, /\.my-race-actions,\s*\.my-race-actions-primary\s*\{[^}]*width:\s*100%;[^}]*min-width:\s*0;/s);
  });

  it('protects title wrapping and keeps both locales on the shared card renderer', () => {
    assert.match(styles, /\.my-race-main h3,\s*\.my-race-main h3 a\s*\{[^}]*overflow-wrap:\s*normal;[^}]*word-break:\s*normal;[^}]*hyphens:\s*manual;/s);
    assert.doesNotMatch(styles, /\.my-race-main h3 a\s*\{[^}]*overflow-wrap:\s*anywhere;/s);
    assert.doesNotMatch(styles, /\.my-race-main h3 a\s*\{[^}]*word-break:\s*break-all;/s);
    assert.match(sl, /initMyRacesPage/);
    assert.match(en, /initMyRacesPage/);
  });

  it('uses one nearest-deadline summary and keeps all active deadlines on each race card', () => {
    assert.match(client, /data-next-registration-deadline/);
    assert.match(client, /data-my-race-deadlines/);
    assert.match(client, /data-my-race-deadline/);
    assert.match(client, /id="\$\{escapeHtml\(getRaceCardId\(item\.key\)\)\}"/);
    assert.match(client, /href="#\$\{escapeHtml\(getRaceCardId\(item\.key\)\)\}"/);
    assert.doesNotMatch(client, /renderUpcomingDeadlinesPanel/);
    assert.doesNotMatch(client, /data-upcoming-deadlines-panel/);
  });

  it('keeps the compact local-only note and card order localized', () => {
    assert.match(client, /Shranjeno v tem brskalniku\. Shranjen tek ni prijava\./);
    assert.match(client, /Saved in this browser\. Saving is not registration\./);
    assert.match(client, /Prihodnji teki/);
    assert.match(client, /Upcoming races/);
    assert.match(client, /Prikažite v načrtu/);
    assert.match(client, /Show in race plan/);
    assert.match(client, /my-race-card-status[\s\S]*renderRaceCardDeadlines\(event, detailPath, labels, language, todayIso\)[\s\S]*my-race-actions/);
  });
});

import { getUpcomingSavedRaceDeadlines } from '../.cache/dist-test/utils-my-races.js';

const withAdditional = (item, additionalData) => ({ ...item, event: item.event ? { ...item.event, additionalData } : null });
const additional = (date, title, registrationDeadline = '', earlyRegistrationDeadline = '', reliability = 'visoka', masterRow = '173') => ({ year: '2026', masterSheet: '2026', masterRow, masterRowNumber: Number(masterRow), reliability, date, eventTitle: title, registrationMinEur: '', registrationMaxEur: '', registrationDeadline, earlyRegistrationDeadline, dayOfRegistration: '', elevationGain: '', routeUrl: '' });

describe('my races upcoming registration deadlines', () => {
  it('selects active resolved saved race deadlines and excludes completed, unresolved, past and beyond window', () => {
    const base = resolveSavedRaces([
      saved('r000173', '2026', '2026-08-01', 'A', 'following'),
      saved('r000174', '2026', '2026-08-02', 'B', 'planning'),
      saved('r000175', '2026', '2026-08-03', 'C', 'registered'),
      saved('r000176', '2026', '2026-08-04', 'D', 'completed'),
      saved('r999999', '2026', '2026-08-05', 'Missing', 'following')
    ], { 2026: [
      apiEvent({ row: '173', date: '2026-08-01', title: 'A' }),
      apiEvent({ row: '174', date: '2026-08-02', title: 'B' }),
      apiEvent({ row: '175', date: '2026-08-03', title: 'C' }),
      apiEvent({ row: '176', date: '2026-08-04', title: 'D' })
    ] }, '2026-07-01');
    const items = [
      withAdditional(base[0], additional('2026-08-01', 'A', '2026-07-05')),
      withAdditional(base[1], additional('2026-08-02', 'B', '2026-06-30')),
      withAdditional(base[2], additional('2026-08-03', 'C', '2026-08-15')),
      withAdditional(base[3], additional('2026-08-04', 'D', '2026-07-05')),
      base[4]
    ];
    assert.deepEqual(getUpcomingSavedRaceDeadlines({ items, todayIso: '2026-07-01', windowDays: 30 }).map((item) => item.event.title), ['A']);
  });
  it('deduplicates same-date deadlines, sorts deterministically, limits to six and keeps escaped labels renderable', () => {
    const races = Array.from({ length: 8 }, (_, index) => saved(`r${String(200 + index).padStart(6, '0')}`, '2026', `2026-08-${String(index + 10).padStart(2, '0')}`, `<Race ${index}>`, 'following'));
    const payload = races.map((race, index) => apiEvent({ row: String(200 + index), date: race.date, title: race.title }));
    const resolved = resolveSavedRaces(races, { 2026: payload }, '2026-07-01').map((item, index) => withAdditional(item, additional(item.event.date, item.event.title, `2026-07-${String(10 + index).padStart(2, '0')}`, `2026-07-${String(10 + index).padStart(2, '0')}`)));
    const deadlines = getUpcomingSavedRaceDeadlines({ items: resolved, todayIso: '2026-07-01', limit: 6 });
    assert.equal(deadlines.length, 6);
    assert.deepEqual(deadlines.map((item) => item.deadline.kind), Array(6).fill('registration'));
    assert.ok(deadlines[0].event.title.includes('<Race'));
  });
});


it('does not count planned or unknown race distances as completed kilometres', () => {
  const planned = { ...saved('r000173'), plannedKm: 20 };
  const completed = { ...saved('r000174'), plannedKm: 25, completedKm: 10.4 };
  assert.deepEqual(summarizeMyRaceDistances([planned, completed], 'completedKm'), { km: 10.4, missing: 1 });
  assert.deepEqual(summarizeMyRaceDistances([planned], 'completedKm'), { km: null, missing: 1 });
  assert.deepEqual(summarizeMyRaceDistances([completed], 'plannedKm'), { km: 25, missing: 0 });
});

it('retains the original record when a row is reused; same-title unique rescheduling is display-only',()=>{
  const old=saved('r000173','2026','2026-05-10','Original','registered');
  const original={...old,plannedKm:20};
  const [mismatch]=resolveSavedRaces([original],{2026:[apiEvent({title:'Different',date:'2026-05-11'})]},'2026-01-01');
  assert.equal(mismatch.event,null);assert.equal(mismatch.ambiguousMasterIdentity,true);assert.deepEqual(mismatch.savedRace,original);
  const [postponed]=resolveSavedRaces([original],{2026:[apiEvent({title:'Original',date:'2026-06-11'})]},'2026-01-01');
  assert.equal(postponed.event.date,'2026-06-11');assert.equal(postponed.savedRace.date,old.date);
  const [ambiguous]=resolveSavedRaces([original],{2026:[apiEvent({title:'Original',date:'2026-06-11'}),apiEvent({row:'174',title:'Original',date:'2026-05-10'})]},'2026-01-01');
  assert.equal(ambiguous.event,null);
});
