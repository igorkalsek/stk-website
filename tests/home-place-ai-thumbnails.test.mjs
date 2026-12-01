import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { selectRacePlaceAi } from '../.cache/dist-test/utils-place-photo.js';
import { selectHomePlaceAiThumbnail, renderHomePlaceAiThumbnail } from '../.cache/dist-test/utils-home-place-ai.js';
import { NEARBY_EDITION_LOCATIONS } from '../.cache/dist-test/finder/nearby-production-index.js';
import { NEARBY_EDITION_BINDINGS } from '../.cache/dist-test/data/nearby-geography.js';

const catalogue = JSON.parse(readFileSync(new URL('../src/data/place-ai-pilot.json', import.meta.url), 'utf8'));
const imageOnlyBindings = JSON.parse(readFileSync(new URL('../src/data/place-ai-edition-bindings.json', import.meta.url), 'utf8'));
const kranj = { year: '2026', row: '261', date: '2026-11-22', rawTitle: 'KZTL 2026/27 – Sv. Jošt nad Kranjem (1. krog)', place: 'Kranj', region: 'Gorenjska' };
const binding = { year: '2026', masterRow: 261, expectedDate: kranj.date, expectedTitle: kranj.rawTitle, expectedPlace: kranj.place, expectedRegion: kranj.region, placeId: 'Q1021' };

test('a verified exact edition renders its approved thumbnail', () => {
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

test('Farbanca 2027 keeps the approved hut thumbnail in SL and EN without an edition override', () => {
  const race = { year: '2027', row: '81', date: '2027-01-30',
    rawTitle: 'Pol šihta na Farbanco 2027', place: 'Farbanca (Nazarje)', region: 'Savinjska' };
  const entry = catalogue.entries.find(item => item.placeId === 'Q105739506');
  assert.ok(entry);
  assert.ok(!imageOnlyBindings.entries.some(item => item.year === '2027' && item.masterRow === 81));
  for (const lang of ['sl', 'en']) {
    const selected = selectHomePlaceAiThumbnail(race, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS,
      catalogue.entries, lang, imageOnlyBindings.entries);
    assert.deepEqual(selected, { src: entry.thumbnailPath, alt: lang === 'sl' ? entry.altSl : entry.altEn });
    assert.match(renderHomePlaceAiThumbnail(selected, lang), /data-home-place-ai/);
  }
  assert.equal(selectHomePlaceAiThumbnail({ ...race, region: 'Gorenjska' }, NEARBY_EDITION_BINDINGS,
    NEARBY_EDITION_LOCATIONS, catalogue.entries, 'sl', imageOnlyBindings.entries), null);
});

test('fail closed on invalid edition keys, stale snapshots and ambiguous bindings', () => {
  for (const change of [
    { year: '28' }, { row: '' }, { date: '2026-11-29' },
    { rawTitle: 'KZTL 2026/27 - Sv. Jošt nad Kranjem (1. krog)' },
    { place: 'Kranj okolica' }, { region: 'Osrednjeslovenska' }
  ]) {
    assert.equal(selectHomePlaceAiThumbnail({ ...kranj, ...change }, [binding], NEARBY_EDITION_LOCATIONS, catalogue.entries, 'sl'), null);
  }
  assert.equal(selectHomePlaceAiThumbnail(kranj, [binding, binding], NEARBY_EDITION_LOCATIONS, catalogue.entries, 'sl'), null);
  assert.equal(selectHomePlaceAiThumbnail(kranj, [], NEARBY_EDITION_LOCATIONS, catalogue.entries, 'sl')?.src, catalogue.entries[0].thumbnailPath);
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

test('all explicit 16:9 local WebP thumbnails are smaller than 25 KB', () => {
  for (const entry of catalogue.entries) {
    assert.match(entry.thumbnailPath, /^\/images\/places\/ai\/[a-z0-9-]+-thumb\.webp$/);
    const file = new URL(`../public${entry.thumbnailPath}`, import.meta.url);
    const bytes = readFileSync(file);
    assert.ok(statSync(file).size <= 25_000, `${entry.place} thumbnail is too large`);
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  }
});

test('six existing DEV-056 bindings keep the same image as before', () => {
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
    assert.deepEqual(
      selectHomePlaceAiThumbnail({ ...race, row: '999999' }, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS, catalogue.entries, 'sl'),
      sample.expectedPlace === entry.place ? { src: entry.thumbnailPath, alt: entry.altSl } : null
    );
  }
});

test('image-only edition bindings give the four remaining places a thumbnail, preserving the distinct Krvavec illustration', () => {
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
      NEARBY_EDITION_LOCATIONS, catalogue.entries, 'sl', imageOnlyBindings.entries)?.src ?? null,
      placeId === 'Q1378440' ? null : entry.thumbnailPath);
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

test('Kranj editions and new rows use one selector with explicit overrides first', () => {
  const december = { ...kranj, row: '320', date: '2026-12-20', rawTitle: 'Zimska tekaška runda – Kanjon Kokre' };
  const november = { ...december, row: '317', date: '2026-11-29' };
  const resolve = (race, records = catalogue.entries, overrides = imageOnlyBindings.entries, lang = 'sl') =>
    selectRacePlaceAi(race, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS, records, lang, overrides);

  for (const lang of ['sl', 'en']) {
    assert.equal(resolve(november, undefined, undefined, lang)?.match, 'edition');
    assert.equal(resolve(december, undefined, undefined, lang)?.match, 'place');
    assert.deepEqual(resolve(november, undefined, undefined, lang)?.image, resolve(december, undefined, undefined, lang)?.image);
  }
  const future = { ...december, year: '2027', row: '9999', date: '2027-11-21', rawTitle: 'Nova izvedba' };
  assert.equal(resolve(future)?.placeId, 'Q1021');
  assert.equal(resolve({ ...future, region: 'Podravska' }), null);
  assert.equal(resolve({ ...future, region: '' }), null);
  assert.equal(resolve({ ...future, place: 'Kranj / Sv. Jošt' })?.placeId, 'Q3264249',
    'the newly owner-approved St Jošt motif is separate from generic Kranj');
  assert.equal(resolve({ ...future, place: 'Kranj / Sv. Jošt', region: 'Podravska' }), null);
  assert.equal(resolve({ ...future, place: 'Križe' }), null);
  assert.equal(resolve({ ...future, place: 'Markovci', region: 'Podravska' }), null);
  assert.equal(resolve({ ...future, place: 'Bohinj' }), null);
  assert.equal(resolve({ ...future, place: 'Sv. Andrej' }), null);
  assert.equal(resolve({ ...future, place: 'Ljubljana (Koseški bajer)', region: 'Osrednjeslovenska' })?.placeId, 'Q437');
  assert.equal(resolve({ ...future, place: 'Ljubljana (nepreverjen zapis)', region: 'Osrednjeslovenska' }), null);
  assert.equal(resolve(future, [...catalogue.entries, { ...catalogue.entries[0], placeId: 'Q99999' }]), null);

  const exclude = { year: '2026', masterRow: 320, expectedDate: december.date, expectedTitle: december.rawTitle,
    expectedPlace: december.place, expectedRegion: december.region, placeId: null, reason: 'Reviewed exception' };
  assert.equal(resolve(december, undefined, [exclude]), null);
  assert.equal(resolve({ ...december, date: '2026-12-21' }, undefined, [exclude]), null);
  assert.equal(resolve({ ...november, rawTitle: 'Različica z neusklajeno identiteto' }), null);
  const celje = catalogue.entries.find(item => item.place === 'Celje');
  const reviewed = { ...celje, masterPlaceAliases: ['Kranj'] };
  assert.equal(resolve(kranj, [catalogue.entries[0], reviewed], [
    { ...binding, placeId: celje.placeId }
  ])?.image.src, celje.assetPath);
});

test('a 2028 public edition inherits an approved image unless explicitly excluded', () => {
  const race = { ...kranj, year: '2028', row: '9999', date: '2028-11-19' };
  const resolve = (lang, overrides = imageOnlyBindings.entries) =>
    selectRacePlaceAi(race, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS, catalogue.entries, lang, overrides);
  const image = catalogue.entries.find(item => item.placeId === 'Q1021');

  for (const lang of ['sl', 'en']) {
    const selection = resolve(lang);
    assert.equal(selection?.match, 'place');
    assert.equal(selection.placeId, image.placeId);
    assert.equal(selection.image.src, image.assetPath);
    assert.equal(selection.image.alt, lang === 'sl' ? image.altSl : image.altEn);
  }

  const override = {
    year: race.year, masterRow: Number(race.row), expectedDate: race.date,
    expectedTitle: race.rawTitle, expectedPlace: race.place, expectedRegion: race.region,
    placeId: image.placeId
  };
  assert.equal(resolve('sl', [override])?.match, 'edition');
  assert.equal(resolve('sl', [{ ...override, placeId: null }]), null);
});
