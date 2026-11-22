import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, statSync } from 'node:fs';
import { resolveExactPlaceAiEditionId, selectApprovedPlaceAi } from '../.cache/dist-test/utils-place-photo.js';

const catalogue = JSON.parse(readFileSync(new URL('../src/data/place-ai-pilot.json', import.meta.url), 'utf8'));
const expected = ['Q1010', 'Q1012', 'Q1021', 'Q12803854', 'Q1378440', 'Q15930', 'Q1944509', 'Q3500293', 'Q392333', 'Q437', 'Q4779331', 'Q631387', 'Q8011202', 'Q903426'];
const imageOnlyBindings = JSON.parse(readFileSync(new URL('../src/data/place-ai-edition-bindings.json', import.meta.url), 'utf8'));

test('only fourteen owner-approved, locally hosted AI pilot assets are eligible', () => {
  assert.deepEqual(catalogue.entries.map(entry => entry.placeId).sort(), expected);
  for (const entry of catalogue.entries) {
    const sl = selectApprovedPlaceAi(entry.placeId, catalogue.entries, 'sl');
    const en = selectApprovedPlaceAi(entry.placeId, catalogue.entries, 'en');
    assert.deepEqual(sl, { src: entry.assetPath, alt: entry.altSl });
    assert.deepEqual(en, { src: entry.assetPath, alt: entry.altEn });
    const asset = new URL(`../public${entry.assetPath}`, import.meta.url);
    const bytes = readFileSync(asset);
    assert.equal(bytes.subarray(0, 4).toString(), 'RIFF');
    assert.equal(bytes.subarray(8, 12).toString(), 'WEBP');
    assert.ok(statSync(asset).size < 130_000, `${entry.place} exceeds pilot asset budget`);
  }
});

test('image-only bindings match full Master snapshots and fail closed without modifying DEV-056 locations', () => {
  assert.equal(imageOnlyBindings.entries.length, 19);
  const allowed = new Map([['Krvavec', 'Q1378440'], ['Trboje', 'Q3500293'], ['Trbovlje', 'Q8011202'], ['Tacen (Ljubljana)', 'Q12803854']]);
  const seen = new Set();
  for (const item of imageOnlyBindings.entries) {
    const key = `${item.year}!${item.masterRow}`;
    assert.ok(!seen.has(key), `duplicate image-only binding ${key}`);
    seen.add(key);
    assert.equal(item.placeId, allowed.get(item.expectedPlace), `unexpected place association in ${key}`);
    const race = { year: item.year, row: String(item.masterRow), date: item.expectedDate,
      rawTitle: item.expectedTitle, place: item.expectedPlace, region: item.expectedRegion };
    assert.equal(resolveExactPlaceAiEditionId(race, imageOnlyBindings.entries, catalogue.entries), item.placeId);
    for (const change of [
      { year: '2028' }, { row: '999' }, { date: '2026-01-01' },
      { rawTitle: `${race.rawTitle} (druga prireditev)` }, { place: 'Trbovlje–Hrastnik' }, { region: 'Druga regija' }
    ]) {
      assert.equal(resolveExactPlaceAiEditionId({ ...race, ...change }, imageOnlyBindings.entries, catalogue.entries), null);
    }
    assert.equal(resolveExactPlaceAiEditionId(race, [...imageOnlyBindings.entries, item], catalogue.entries), null);
    const wrongCatalogue = catalogue.entries.map(entry => entry.placeId === item.placeId ? { ...entry, place: 'Drug kraj' } : entry);
    assert.equal(resolveExactPlaceAiEditionId(race, imageOnlyBindings.entries, wrongCatalogue), null);
  }
  assert.equal(resolveExactPlaceAiEditionId({ year: '2027', row: '4', date: '2027-03-06',
    rawTitle: 'Punce v jami 2027', place: 'Trbovlje–Hrastnik', region: 'Zasavska' },
    imageOnlyBindings.entries, catalogue.entries), null, 'multi-place trail must not inherit Trbovlje illustration');
});

test('AI selector fails closed; it does not relax the photographic licensing gate', () => {
  const item = catalogue.entries[0];
  assert.equal(selectApprovedPlaceAi(undefined, catalogue.entries, 'sl'), null);
  assert.equal(selectApprovedPlaceAi('Q999999', catalogue.entries, 'sl'), null);
  assert.equal(selectApprovedPlaceAi(item.placeId, [item, item], 'sl'), null);
  for (const invalid of [
    { status: 'CANDIDATE' }, { status: 'PUBLISHED' }, { origin: 'WIKIMEDIA_COMMONS' },
    { reviewedOn: '' }, { assetPath: null }, { assetPath: 'https://example.org/image.webp' },
    { assetPath: '/images/places/ai/../../hidden.webp' }, { assetPath: '/images/places/photo.webp' },
    { altEn: '  ' }, { altSl: '' }
  ]) {
    assert.equal(selectApprovedPlaceAi(item.placeId, [{ ...item, ...invalid }], 'sl'), null);
  }
});
