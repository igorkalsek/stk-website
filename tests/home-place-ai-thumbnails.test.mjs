import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { selectHomePlaceAiThumbnail, renderHomePlaceAiThumbnail } from '../.cache/dist-test/utils-home-place-ai.js';
import { NEARBY_EDITION_LOCATIONS } from '../.cache/dist-test/finder/nearby-production-index.js';
import { NEARBY_EDITION_BINDINGS } from '../.cache/dist-test/data/nearby-geography.js';

const catalogue = JSON.parse(readFileSync(new URL('../src/data/place-ai-pilot.json', import.meta.url), 'utf8'));
const imageOnlyBindings = JSON.parse(readFileSync(new URL('../src/data/place-ai-edition-bindings.json', import.meta.url), 'utf8'));
const kranj = { year: '2026', row: '261', date: '2026-11-22', rawTitle: 'KZTL 2026/27 – Sv. Jošt nad Kranjem (1. krog)', place: 'Kranj', region: 'Gorenjska' };
const binding = { year: '2026', masterRow: 261, expectedDate: kranj.date, expectedTitle: kranj.rawTitle, expectedPlace: kranj.place, expectedRegion: kranj.region, placeId: 'Q1021' };

test('only a verified exact edition with an explicitly approved thumbnail can render', () => {
  for (const lang of ['sl', 'en']) {
    const image = selectHomePlaceAiThumbnail(kranj, [binding], NEARBY_EDITION_LOCATIONS, catalogue.entries, lang);
    assert.deepEqual(image, {
      src: '/images/places/ai/kranj-aerial-thumb.webp',
      alt: catalogue.entries[0][lang === 'sl' ? 'altSl' : 'altEn']
    });
    const html = renderHomePlaceAiThumbnail(image, lang);
    assert.match(html, /data-home-place-ai/);
    assert.match(html, /loading="lazy"/);
    assert.match(html, /decoding="async"/);
    assert.match(html, /width="320" height="180"/);
    assert.doesNotMatch(html, /<figcaption|>AI<\/figcaption>/, 'the image must remain visually clean');
    assert.match(html, /alt="AI-upodobitev|alt="AI depiction/, 'assistive text still identifies the image');
  }
});

test('fail closed on different year, row, date, raw title, place, region and ambiguous bindings', () => {
  for (const change of [
    { year: '2027' }, { row: '262' }, { row: '' }, { date: '2026-11-29' },
    { rawTitle: 'KZTL 2026/27 - Sv. Jošt nad Kranjem (1. krog)' },
    { place: 'Kranj okolica' }, { region: 'Osrednjeslovenska' }
  ]) {
    assert.equal(selectHomePlaceAiThumbnail({ ...kranj, ...change }, [binding], NEARBY_EDITION_LOCATIONS, catalogue.entries, 'sl'), null);
  }
  assert.equal(selectHomePlaceAiThumbnail(kranj, [binding, binding], NEARBY_EDITION_LOCATIONS, catalogue.entries, 'sl'), null);
  assert.equal(selectHomePlaceAiThumbnail(kranj, [], NEARBY_EDITION_LOCATIONS, catalogue.entries, 'sl'), null);
  assert.equal(selectHomePlaceAiThumbnail(kranj, [binding], [], catalogue.entries, 'sl'), null);
});

test('unapproved, ambiguous or missing thumbnail assets never appear', () => {
  const original = catalogue.entries[0];
  for (const altered of [
    { ...original, status: 'REVIEW' },
    { ...original, thumbnailPath: null },
    { ...original, thumbnailPath: '/images/places/ai/celje-aerial-thumb.webp' },
    { ...original, thumbnailPath: '/images/places/ai/../other.webp' },
    { ...original, thumbnailPath: 'https://example.com/ai.webp' }
  ]) {
    const records = [altered, ...catalogue.entries.slice(1)];
    assert.equal(selectHomePlaceAiThumbnail(kranj, [binding], NEARBY_EDITION_LOCATIONS, records, 'sl'), null);
  }
  assert.equal(selectHomePlaceAiThumbnail(kranj, [binding], NEARBY_EDITION_LOCATIONS, [original, original], 'sl'), null);
  assert.equal(renderHomePlaceAiThumbnail(null, 'sl'), '');
});

test('all fourteen explicit 16:9 local WebP thumbnails are smaller than 25 KB', () => {
  for (const entry of catalogue.entries) {
    assert.match(entry.thumbnailPath, /^\/images\/places\/ai\/[a-z0-9-]+-thumb\.webp$/);
    const file = new URL(`../public${entry.thumbnailPath}`, import.meta.url);
    const bytes = readFileSync(file);
    assert.ok(statSync(file).size <= 25_000, `${entry.place} thumbnail is too large`);
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  }
});

test('six new place images require existing exact DEV-056 edition bindings', () => {
  const newIds = ['Q631387', 'Q437', 'Q1010', 'Q903426', 'Q1944509', 'Q4779331'];
  for (const placeId of newIds) {
    const matches = NEARBY_EDITION_BINDINGS.filter(item => item.placeId === placeId);
    assert.ok(matches.length > 0, `no verified binding for ${placeId}`);
    const entry = catalogue.entries.find(item => item.placeId === placeId);
    assert.ok(entry, `missing AI record for ${placeId}`);
    const sample = matches[0];
    const race = {
      year: sample.year, row: String(sample.masterRow), date: sample.expectedDate,
      rawTitle: sample.expectedTitle, place: sample.expectedPlace, region: sample.expectedRegion
    };
    assert.deepEqual(
      selectHomePlaceAiThumbnail(race, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS, catalogue.entries, 'sl'),
      { src: entry.thumbnailPath, alt: entry.altSl }, `verified edition image missing for ${placeId}`
    );
    assert.equal(
      selectHomePlaceAiThumbnail({ ...race, row: '999999' }, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS, catalogue.entries, 'sl'),
      null
    );
  }
});

test('image-only edition bindings give the four remaining places a thumbnail, never by alias or approximate location', () => {
  const newIds = ['Q1378440', 'Q3500293', 'Q8011202', 'Q12803854'];
  for (const placeId of newIds) {
    const entry = catalogue.entries.find(item => item.placeId === placeId);
    const match = imageOnlyBindings.entries.find(item => item.placeId === placeId);
    assert.ok(entry && match, `missing image-only reference for ${placeId}`);
    const race = { year: match.year, row: String(match.masterRow), date: match.expectedDate,
      rawTitle: match.expectedTitle, place: match.expectedPlace, region: match.expectedRegion };
    assert.deepEqual(selectHomePlaceAiThumbnail(race, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS,
      catalogue.entries, 'sl', imageOnlyBindings.entries), { src: entry.thumbnailPath, alt: entry.altSl });
    assert.equal(selectHomePlaceAiThumbnail({ ...race, row: '999999' }, NEARBY_EDITION_BINDINGS,
      NEARBY_EDITION_LOCATIONS, catalogue.entries, 'sl', imageOnlyBindings.entries), null);
    assert.equal(selectHomePlaceAiThumbnail(race, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS,
      catalogue.entries, 'sl'), null, `must never infer an image from the DEV-056 location alone for ${placeId}`);
  }
  const krvavec = imageOnlyBindings.entries.find(item => item.year === '2026' && item.masterRow === 312);
  assert.equal(NEARBY_EDITION_BINDINGS.find(item => item.year === '2026' && item.masterRow === 312)?.placeId,
    'Q3660743', 'DEV-056 location must remain Grad for the lower cable-car station');
  const race = { year: krvavec.year, row: String(krvavec.masterRow), date: krvavec.expectedDate,
    rawTitle: krvavec.expectedTitle, place: krvavec.expectedPlace, region: krvavec.expectedRegion };
  assert.equal(selectHomePlaceAiThumbnail(race, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS,
    catalogue.entries, 'en', imageOnlyBindings.entries)?.src, '/images/places/ai/krvavec-aerial-thumb.webp');
  assert.equal(selectHomePlaceAiThumbnail({ ...race, rawTitle: 'Spremenjeno ime' }, NEARBY_EDITION_BINDINGS,
    NEARBY_EDITION_LOCATIONS, catalogue.entries, 'en', imageOnlyBindings.entries), null);
});
