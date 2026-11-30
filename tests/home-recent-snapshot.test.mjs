import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadHomepageRecentSnapshot } from '../.cache/dist-test/utils-home-recent-snapshot.js';

const today = '2026-11-30';
const entries = [
  { year: '2027', row: '37', datum: '2027-10-08', naziv_prireditve: 'Backyard', recent_update_date: today },
  { year: '2026', row: '39', datum: '2026-12-05', naziv_prireditve: 'Miklavžev tek', recent_update_date: '2026-11-29' }
];
const response = (overrides = {}) => ({
  ok: true,
  recent_updates_last_days: {
    years: ['2026', '2027'],
    period: { from: '2026-11-24', to: today, days: 7 },
    events: entries,
    ...overrides
  }
});

const fetchJson = (value) => async (url, options) => {
  assert.match(String(url), /\/recent_updates\?days=7&limit=4&years=2026,2027$/);
  assert.equal(options.headers.Accept, 'application/json');
  return { ok: true, json: async () => value };
};

test('build snapshot requires canonical order and a current seven-day window', async () => {
  assert.deepEqual(await loadHomepageRecentSnapshot(fetchJson(response()), today), {
    asOfDay: today,
    items: entries
  });
  for (const invalid of [
    response({ years: ['2026'] }),
    response({ period: { from: '2026-11-23', to: today, days: 7 } }),
    response({ period: { from: '2026-11-24', to: '2026-11-29', days: 7 } }),
    response({ events: [{ ...entries[0], recent_update_date: '2026-11-23' }] }),
    response({ events: [{ ...entries[0], recent_update_date: 'invalid' }] })
  ]) assert.equal(await loadHomepageRecentSnapshot(fetchJson(invalid), today), null);
});

test('empty canonical window is valid, failed API never blocks the build', async () => {
  assert.deepEqual(await loadHomepageRecentSnapshot(fetchJson(response({ events: [] })), today), {
    asOfDay: today, items: []
  });
  const unavailable = async () => { throw new Error('test outage'); };
  assert.equal(await loadHomepageRecentSnapshot(unavailable, today), null);
});
