import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mapPublicRaceEvent } from '../.cache/dist-test/utils-event-detail.js';
import { initSharedRaceSelection } from '../.cache/dist-test/shared-race-selection-client.js';
import {
  MAX_SHARED_RACES, MIN_SHARED_RACES, decodeSharedRaceSelection, encodeSharedRaceSelection,
  resolveSharedRaceSelection, toSharedRaceSelectionEntry
} from '../.cache/dist-test/utils-shared-race-selection.js';

const apiRace = ({ year = '2027', row = '101', date = `${year}-08-15`, title = 'Poletni tek',
  place = 'Kranj', region = 'Gorenjska', status = 'potrjeno', visible = 'DA' } = {}) => ({
  row, datum: date, naziv_prireditve: title, kraj: place, regija: region,
  status_dogodka: status, vidno_v_javnem_koledarju: visible
});
const entryFor = (race, year = '2027') =>
  toSharedRaceSelectionEntry(mapPublicRaceEvent(race, year, 0));
const first = apiRace();
const second = apiRace({ row: '102', date: '2027-09-20', title: 'Jesenski trail' });
const entries = [entryFor(first), entryFor(second)];

describe('public race-selection link', () => {
  it('encodes only two to ten public event identities, not statuses or local-storage content', () => {
    assert.equal(MIN_SHARED_RACES, 2);
    assert.equal(MAX_SHARED_RACES, 10);
    const token = encodeSharedRaceSelection(entries);
    assert.match(token, /^[A-Za-z0-9_-]+$/);
    assert.deepEqual(decodeSharedRaceSelection(token), entries);
    const decodedPayload = atob(token.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - token.length % 4) % 4));
    for (const privateField of ['status', 'registered', 'planning', 'following', 'completed', 'email', 'name']) {
      assert.doesNotMatch(decodedPayload, new RegExp(`"${privateField}"`));
    }
    assert.equal(encodeSharedRaceSelection([entries[0]]), null);
    assert.equal(encodeSharedRaceSelection(Array.from({ length: 11 }, (_, n) => ({ ...entries[0], eventId: `r${String(n + 1).padStart(6, '0')}` }))), null);
  });

  it('rejects corrupt, oversized, duplicate, unsupported and invalid-date links without throwing', () => {
    assert.equal(encodeSharedRaceSelection([entries[0], entries[0]]), null);
    for (const token of ['', '!!!', 'A'.repeat(2049), btoa('not-json')]) assert.equal(decodeSharedRaceSelection(token), null);
    const invalid = [
      { v: 1, r: [[entries[0].year, entries[0].eventId, entries[0].date, entries[0].fingerprint]] },
      { v: 2, r: entries.map(e => [e.year, e.eventId, e.date, e.fingerprint]) },
      { v: 1, r: [['2028', 'r000101', '2028-08-15', 'aaaaaaaa'], ...entries.map(e => [e.year, e.eventId, e.date, e.fingerprint])] },
      { v: 1, r: [['2027', 'r000101', '2027-02-30', 'aaaaaaaa'], ['2027', 'r000102', '2027-09-20', 'bbbbbbbb']] },
      { v: 1, r: [['2027', 'r000101', '2027-08-15', 'aaaaaaaa'], ['2027', 'r000101', '2027-09-20', 'bbbbbbbb']] }
    ];
    for (const payload of invalid) assert.equal(decodeSharedRaceSelection(btoa(JSON.stringify(payload))), null);
  });

  it('preserves the sender order and resolves only exact current public identities', () => {
    const [newer, older] = [entries[1], entries[0]];
    const result = resolveSharedRaceSelection([newer, older], { 2027: [first, second] }, '2027-01-01');
    assert.equal(result.unavailable, 0);
    assert.deepEqual(result.events.map(e => e.row), ['102', '101']);
  });

  it('fails closed for unconfirmed, hidden, changed or cancelled records and reused rows', () => {
    const scenarios = [
      apiRace({ status: 'neuradno' }), apiRace({ visible: 'NE' }),
      apiRace({ title: 'Drug naziv' }), apiRace({ date: '2027-08-16' }),
      apiRace({ place: 'Novo mesto' }), apiRace({ region: 'Savinjska' }),
      apiRace({ status: 'odpovedano' })
    ];
    for (const changed of scenarios) {
      const result = resolveSharedRaceSelection(entries, { 2027: [changed, second] }, '2027-01-01');
      assert.deepEqual(result.events.map(e => e.row), ['102']);
      assert.equal(result.unavailable, 1);
    }
    assert.deepEqual(resolveSharedRaceSelection(entries, { 2027: [first, first, second] }, '2027-01-01').events.map(e => e.row), ['102']);
    assert.deepEqual(resolveSharedRaceSelection(entries, { 2027: [first, { ...first, vidno_v_javnem_koledarju: 'NE' }, second] }, '2027-01-01').events.map(e => e.row), ['102']);
  });

  it('excludes past races, including after the 2026 to 2027 season transition', () => {
    const prev = apiRace({ year: '2026', row: '101', date: '2026-12-31', title: 'Silvestrski tek' });
    const prevEntry = entryFor(prev, '2026');
    const result = resolveSharedRaceSelection([prevEntry, entries[0]], { 2026: [prev], 2027: [first] }, '2027-01-01');
    assert.deepEqual(result.events.map(e => `${e.year}:${e.row}`), ['2027:101']);
    assert.equal(result.unavailable, 1);
  });
});

describe('read-only shared-selection recipient', () => {
  it('renders with localStorage disabled, preserves the link on language switch and never sends the fragment to analytics', async () => {
    const originalWindow = globalThis.window;
    const originalDocument = globalThis.document;
    const originalFetch = globalThis.fetch;
    const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const token = encodeSharedRaceSelection(entries);
    const mount = { dataset: { language: 'sl' }, innerHTML: '' };
    const languageLink = { href: '/en/race-selection/', getAttribute: () => '/en/race-selection/' };
    const sent = [];
    globalThis.window = {
      location: { pathname: '/izbor-tekov/', hash: `#s=${token}`, search: '', href: `https://tekaski-koledar.si/izbor-tekov/#s=${token}` },
      get localStorage() { throw new Error('Storage forbidden'); }
    };
    globalThis.document = { body: {}, referrer: '' };
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
      userAgent: 'unit-test', sendBeacon: (_url, blob) => { sent.push(blob.text().then(JSON.parse)); return true; }
    } });
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ data: [first, second] }) });
    try {
      await initSharedRaceSelection({
        querySelector: () => mount,
        querySelectorAll: () => [languageLink]
      });
      assert.match(mount.innerHTML, /Poletni tek/);
      assert.match(mount.innerHTML, /Jesenski trail/);
      assert.match(languageLink.href, /^\/en\/race-selection\/#s=/);
      const analytics = await Promise.all(sent);
      assert.equal(analytics.length, 1);
      assert.equal(analytics[0].page_path, '/izbor-tekov/');
      assert.equal(analytics[0].results_count, 2);
      assert.doesNotMatch(JSON.stringify(analytics), /#s=|r000101|r000102|registered|planning/);
    } finally {
      globalThis.window = originalWindow;
      globalThis.document = originalDocument;
      globalThis.fetch = originalFetch;
      if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
      else delete globalThis.navigator;
    }
  });
});
