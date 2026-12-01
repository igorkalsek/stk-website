import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildEventDetailSlug, mapPublicRaceEventForDetail, toApiRecords } from '../.cache/dist-test/utils-event-detail.js';
import { NEARBY_EDITION_BINDINGS } from '../.cache/dist-test/data/nearby-geography.js';
import { NEARBY_EDITION_LOCATIONS } from '../.cache/dist-test/finder/nearby-production-index.js';
import { selectRacePlaceAi } from '../.cache/dist-test/utils-place-photo.js';

const [baseline, preview, ...snapshots] = process.argv.slice(2);
const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const { entries: catalogue } = readJson(new URL('../src/data/place-ai-pilot.json', import.meta.url));
const { entries: overrides } = readJson(new URL('../src/data/place-ai-edition-bindings.json', import.meta.url));
const reviewPlace = reviewedPlaceLabels();

// Reuse the production selector for a lightweight check after each new public event.
// Neither mode writes data or requires a rendered site.
function imageCoverage(event) {
  const { year, row, date, rawTitle, place, region } = event;
  const key = `${year}!${row}`;
  if (!/^20\d{2}$/.test(year) || !/^[1-9]\d*$/.test(String(row)) ||
    !/^20\d{2}-\d{2}-\d{2}$/.test(date) || !date.startsWith(`${year}-`) ||
    !rawTitle || !place || !region) {
    return { key, place, region, PODOBA: 'REVIEW', reason: 'Nepopolna identiteta izvedbe.' };
  }
  const selection = selectRacePlaceAi(event, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS, catalogue, 'sl', overrides);
  if (selection) {
    const imagePath = selection.image.src;
    const thumbnailPath = selection.image.responsive?.thumbnail;
    const exists = existsSync(join(import.meta.dirname, '..', 'public', imagePath)) &&
      (!thumbnailPath || existsSync(join(import.meta.dirname, '..', 'public', thumbnailPath)));
    return exists
      ? { key, place, region, PODOBA: 'OBSTAJA', asset: imagePath }
      : { key, place, region, PODOBA: 'REVIEW', reason: 'V katalogu je povezava, datoteka pa manjka.' };
  }
  const hasBinding = overrides.some(item => item.year === year && item.masterRow === Number(row)) ||
    NEARBY_EDITION_BINDINGS.some(item => item.year === year && item.masterRow === Number(row));
  const name = place.trim().normalize('NFC').toLocaleLowerCase('sl-SI');
  const hasPotentialMatch = catalogue.some(item =>
    [item.place, ...(item.masterLocalityAliases ?? []), ...(item.masterPlaceAliases ?? [])]
      .some(label => label.trim().normalize('NFC').toLocaleLowerCase('sl-SI') === name));
  return hasBinding || hasPotentialMatch || reviewPlace.has(place)
    ? { key, place, region, PODOBA: 'REVIEW', reason: reviewPlace.get(place) ?? 'Neujemanje identitete, regije ali odobritve podobe.' }
    : { key, place, region, PODOBA: 'MANJKA', reason: 'Ni odobrene podobe za kraj.' };
}

if (baseline === '--new-event') {
  assert.ok(preview && snapshots.length === 0, 'Usage: --new-event JSON_EVENT_IDENTITY');
  process.stdout.write(JSON.stringify(imageCoverage(JSON.parse(preview)), null, 2) + '\n');
  process.exit(0);
}

if (baseline === '--missing-places') {
  assert.ok(preview && snapshots.length === 1, 'Usage: --missing-places MASTER_2026_JSON MASTER_2027_JSON');
  const places = new Map();
  for (const [year, file] of [['2026', preview], ['2027', snapshots[0]]]) {
    const payload = readJson(file);
    const records = toApiRecords(payload);
    assert.ok(payload.ok && records.length === payload.row_count, `Invalid Worker snapshot ${year}`);
    const rows = records.map(record => String(record.row));
    assert.equal(new Set(rows).size, rows.length, `Duplicate Master rows in ${year} require review`);
    for (const record of records) {
      const event = mapPublicRaceEventForDetail(record, year);
      if (!event) continue;
      const result = imageCoverage({ year, row: String(event.row), date: event.date,
        rawTitle: event.naziv_prireditve, place: event.place, region: event.region });
      const key = `${event.place.trim().toLocaleLowerCase('sl-SI')}|${event.region.trim().toLocaleLowerCase('sl-SI')}`;
      const previous = places.get(key);
      if (!previous) places.set(key, { place: event.place, region: event.region, PODOBA: result.PODOBA, editions: [result.key] });
      else {
        previous.editions.push(result.key);
        if (previous.PODOBA !== result.PODOBA) previous.PODOBA = 'REVIEW';
      }
    }
  }
  const grouped = [...places.values()].sort((a, b) => a.place.localeCompare(b.place, 'sl-SI'));
  const counts = Object.fromEntries(['OBSTAJA', 'MANJKA', 'REVIEW'].map(status =>
    [status, grouped.filter(item => item.PODOBA === status).length]));
  process.stdout.write(JSON.stringify({ uniquePlaces: grouped.length, counts,
    missingOrReview: grouped.filter(item => item.PODOBA !== 'OBSTAJA') }, null, 2) + '\n');
  process.exit(0);
}

assert.ok(baseline && preview && snapshots.length === 2,
  'After npm test: node scripts/dev061-place-photo-coverage.mjs BASELINE_DIST PREVIEW_DIST MASTER_2026_JSON MASTER_2027_JSON');

// Reviewed ambiguous labels in the November 2026 snapshot. These are audit categories, only.
function reviewedPlaceLabels() {
  return new Map([
  ['Brdo', 'Kraj ni enolično poimenovan.'],
  ['Sv. Mohor', 'Gorsko prizorišče, ki lahko pomeni več krajev.'],
  ['Mohor', 'Gorsko prizorišče, ki lahko pomeni več krajev.'],
  ['Kališče', 'Gorsko prizorišče, brez potrjene povezave z Mačami.'],
  ['Kranj / Sv. Jošt', 'Sestavljen zapis mesta in gorskega prizorišča.'],
  ['Sečovlje–Lazaret', 'Pot med dvema krajema.'],
  ['Bohinj', 'Širše območje, brez potrjene povezave z Ribčevim Lazom.'],
  ['Sv. Ana (Ribnica)', 'Samostojno prizorišče pri Ribnici.'],
  ['Portorož (kamp Lucija)', 'Kamp na Seči.'],
  ['Celje – Šmartinsko jezero', 'Prizorišče ob jezeru zunaj mesta.'],
  ['Križe', 'Razpis navaja Tržič in Zavetišče v Gozdu.'],
  ['Kamnik, Velika planina', 'Sestavljen zapis mesta in planine.'],
  ['Ljubljana–Kranj–Bled', 'Več ločenih krajev na trasi.'],
  ['Otočec–Šmarjeta', 'Več ločenih krajev na trasi.'],
  ['Poreč–Livade–Grožnjan–Portorož', 'Več ločenih krajev na čezmejni trasi.'],
  ['Parenzana – Hrvaška–Slovenija', 'Čezmejna trasa.'],
  ['Trbovlje–Hrastnik', 'Več ločenih krajev na trasi.'],
  ['Vipavska dolina', 'Širše območje.'],
  ['Bukovci (Markovci)', 'Bukovci so samostojno naselje v občini Markovci.']
  ]);
}

function renderedImage(dist, event, language) {
  const route = language === 'sl' ? 'tek' : 'en/races';
  const filename = join(dist, route, event.year, buildEventDetailSlug(event), 'index.html');
  const html = readFileSync(filename, 'utf8');
  const figure = html.match(/<figure\b[^>]*\bdata-stk-place-ai[^>]*>[\s\S]*?<\/figure>/)?.[0];
  const asset = figure?.match(/<img\b[^>]*\bsrc="([^"]+)"/)?.[1] ?? null;
  if (asset) assert.ok(existsSync(join(dist, asset)), `Missing WebP ${asset}`);
  return asset;
}

const years = ['2026', '2027'].map((year, index) => {
  const payload = readJson(snapshots[index]);
  const records = toApiRecords(payload);
  assert.ok(payload.ok && records.length === payload.row_count, `Invalid Worker snapshot ${year}`);
  const rows = records.map(record => String(record.row));
  assert.equal(new Set(rows).size, rows.length, `Duplicate Master rows in ${year} require review`);
  const editions = records.flatMap(record => {
    const event = mapPublicRaceEventForDetail(record, year);
    if (!event) return [];

    const { row, date, place, region, naziv_prireditve: rawTitle } = event;
    const key = `${year}!${row}`;
    const identity = { year, row, date, rawTitle, place, region };
    const before = renderedImage(baseline, event, 'sl');
    const after = renderedImage(preview, event, 'sl');
    assert.equal(renderedImage(baseline, event, 'en'), before, `Baseline SL/EN mismatch ${key}`);
    assert.equal(renderedImage(preview, event, 'en'), after, `Preview SL/EN mismatch ${key}`);

    const selection = selectRacePlaceAi(identity, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS, catalogue, 'sl', overrides);
    assert.equal(after, selection?.image.src ?? null, `Unexpected rendered photo ${key}`);
    if (before) assert.equal(after, before, `Previously published photo changed ${key}`);
    if (!before && after) assert.equal(selection.match, 'place', `Unexpected manual addition ${key}`);

    const override = overrides.find(item => item.year === year && item.masterRow === Number(row));
    const catalogueName = catalogue.some(item =>
      [item.place, ...(item.masterLocalityAliases ?? []), ...(item.masterPlaceAliases ?? [])]
        .some(label => label.toLocaleLowerCase('sl-SI') === place.toLocaleLowerCase('sl-SI')));
    const reason = after ? null : override?.reason ?? reviewPlace.get(place) ??
      (catalogueName || !place || !region ? 'Kraj ali regija zahteva pregled.' : 'Za navedeni kraj ni podobe.');
    const status = before ? 'existing' : after ? 'new' : reason === 'Za navedeni kraj ni podobe.' ? 'noPhoto' : 'review';
    return [{ key, date, rawTitle, place, region, status, before, after, match: selection?.match ?? null, reason }];
  });
  const counts = Object.fromEntries(['existing', 'new', 'review', 'noPhoto'].map(status =>
    [status, editions.filter(edition => edition.status === status).length]));
  return {
    year, generatedAt: payload.generated_at, inputRows: records.length, publicEditions: editions.length,
    before: counts.existing, after: counts.existing + counts.new, ...counts, editions
  };
});
process.stdout.write(JSON.stringify(years, null, 2) + '\n');
