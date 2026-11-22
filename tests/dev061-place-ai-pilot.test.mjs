import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, statSync } from 'node:fs';
import { selectApprovedPlaceAi } from '../.cache/dist-test/utils-place-photo.js';

const catalogue = JSON.parse(readFileSync(new URL('../src/data/place-ai-pilot.json', import.meta.url), 'utf8'));
const expected = ['Q1010', 'Q1012', 'Q1021', 'Q15930', 'Q1944509', 'Q392333', 'Q437', 'Q4779331', 'Q631387', 'Q903426'];

test('only ten owner-approved, locally hosted AI pilot assets are eligible', () => {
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
