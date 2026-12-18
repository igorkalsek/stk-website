import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildMasterApiPath, getCurrentPublicYear, getPublicYearFromSearchParams } from '../.cache/dist-test/utils-public-year.js';
import { defaultFinderUrlState, parseFinderUrlState, serializeFinderUrlState } from '../.cache/dist-test/utils-finder-url-state.js';

const before = '2026-12-31';
const after = '2027-01-01';

test('public defaults roll over on January 1 in Ljubljana, but API routing does not', () => {
  assert.equal(getCurrentPublicYear(before), '2026');
  assert.equal(getCurrentPublicYear(after), '2027');
  assert.equal(getPublicYearFromSearchParams(new URLSearchParams(), before), '2026');
  assert.equal(getPublicYearFromSearchParams(new URLSearchParams(), after), '2027');
  assert.equal(getPublicYearFromSearchParams(new URLSearchParams('year=2026'), after), '2026');
  assert.equal(getPublicYearFromSearchParams(new URLSearchParams('year=2027'), before), '2027');
  assert.equal(getPublicYearFromSearchParams(new URLSearchParams('year=2028'), after), '2027');
  assert.equal(buildMasterApiPath('2026'), '/');
  assert.equal(buildMasterApiPath('2027'), '/?year=2027');
});

test('finder respects explicit 2026 archive links after rollover', () => {
  assert.equal(defaultFinderUrlState(after).year, '2027');
  assert.equal(parseFinderUrlState(new URLSearchParams(), after).year, '2027');
  assert.equal(parseFinderUrlState(new URLSearchParams('year=2026'), after).year, '2026');
  assert.equal(parseFinderUrlState(new URLSearchParams('year=2027'), before).year, '2027');
  assert.equal(serializeFinderUrlState({ year: '2026', q: 'Trail' }).toString(), 'year=2026&q=Trail');
  assert.equal(serializeFinderUrlState({ year: '2027', q: 'Trail' }).toString(), 'year=2027&q=Trail');
  assert.equal(serializeFinderUrlState({ year: '2027' }).toString(), 'year=2027');
});

test('both homepages prepare year-spanning static and live upcoming races', () => {
  for (const path of ['../src/pages/index.astro', '../src/pages/en/index.astro']) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    assert.match(source, /allUpcomingEvents = \[\.\.\.archiveData\.upcomingEvents, \.\.\.\(data2027\?\.upcomingEvents \?\? \[\]\)\]/);
    assert.match(source, /selectUpcomingHomepageEvents\(allUpcomingEvents\)/);
    assert.match(source, /Promise\.allSettled\(\[loadJson\(buildMasterApiPath\('2026'\)\), loadJson\(buildMasterApiPath\('2027'\)\)\]\)/);
    assert.match(source, /payloads\.flatMap\(\(result\) => result\.status === 'fulfilled' \? toArray\(result\.value\) : \[\]\)/);
    assert.match(source, /payloads\[getCurrentPublicYear\(requestDay\) === '2027' \? 1 : 0\]\.status !== 'fulfilled'/);
    assert.match(source, /data-analytics-event-year="\$\{escapeHtml\(getEventYear\(event\)\)\}"/);
    assert.match(source, /applyHomeYearRollover\(\);/);
    assert.match(source, /interestYear\.value = year/);
    assert.doesNotMatch(source, /stats\.prepend\(currentCard\)/, 'rollover cannot reorder or reset the visitor’s homepage year selection');
    assert.match(source, /if \(yearChanged\) \{[\s\S]*?void loadFutureYearStats\(\);/);
    assert.match(source, /loadJson\('\/additional\?year=2027',/);
    assert.match(source, /sort\(compareDeadlineCandidates\)\.slice\(0, 3\)/);
  }
});
