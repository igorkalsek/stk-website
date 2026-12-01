import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyFeatureHintState, getSavedRaceDiscoveryCandidates, parseFeatureHintState, selectFeatureDiscoveryHint } from '../.cache/dist-test/feature-discovery-events.js';

const day = 86400000;
const now = 100 * day;
test('highest priority, one day cooldown, 30 day dismissal, and used target', () => {
  const state = emptyFeatureHintState();
  const candidates = ['backup', 'saved', 'season', 'registered'];
  assert.equal(selectFeatureDiscoveryHint(candidates, state, now), 'registered');
  state.lastShown = now - day + 1;
  assert.equal(selectFeatureDiscoveryHint(candidates, state, now), undefined);
  state.lastShown = now - day;
  state.dismissed.registered = now - 29 * day;
  state.used.season = true;
  assert.equal(selectFeatureDiscoveryHint(candidates, state, now), 'backup');
  assert.equal(selectFeatureDiscoveryHint(['completed'], state, now), undefined);
  state.dismissed.registered = now - 30 * day;
  assert.equal(selectFeatureDiscoveryHint(candidates, state, now), 'registered');
});
test('only fixed feature preferences are restored and malformed state is rejected', () => {
  assert.equal(parseFeatureHintState('{'), null);
  assert.deepEqual(parseFeatureHintState(JSON.stringify({lastShown: 10, dismissed: { backup: 1, unknown: 5 }, used: { season: true, unknown: true } })), {lastShown: 10, dismissed: {backup: 1}, used: {season: true}});
});
test('saved race discovery is based on actual local counts and future season', () => {
  const race = (eventId, date, status = 'following') => ({version: 2, year: date.slice(0,4), eventId, title: 'test', date, status});
  assert.deepEqual(getSavedRaceDiscoveryCandidates([race('1','2026-12-10')], '2026-12-01'), ['saved']);
  assert.deepEqual(getSavedRaceDiscoveryCandidates([race('1','2026-12-10'),race('2','2027-01-03')], '2026-12-01'), ['season']);
  assert.deepEqual(getSavedRaceDiscoveryCandidates([race('1','2026-10-10','completed'),race('2','2026-11-10'),race('3','2027-01-03')], '2026-12-01'), ['backup']);
});
