import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, statSync } from 'node:fs';
import { resolveAutomaticPlaceAiId, resolveExactPlaceAiEditionId, selectApprovedPlaceAi, selectRacePlaceAi } from '../.cache/dist-test/utils-place-photo.js';
import { NEARBY_EDITION_BINDINGS } from '../.cache/dist-test/data/nearby-geography.js';
import { NEARBY_EDITION_LOCATIONS } from '../.cache/dist-test/finder/nearby-production-index.js';

const catalogue = JSON.parse(readFileSync(new URL('../src/data/place-ai-pilot.json', import.meta.url), 'utf8'));
const expected = ['Q1010', 'Q1012', 'Q1021', 'Q12803854', 'Q1378440', 'Q15930', 'Q1944509', 'Q3500293', 'Q392333', 'Q437', 'Q4779331', 'Q631387', 'Q8011202', 'Q903426'];
const imageOnlyBindings = JSON.parse(readFileSync(new URL('../src/data/place-ai-edition-bindings.json', import.meta.url), 'utf8'));

test('198 approved place illustrations have local WebP pairs and valid release status', () => {
  assert.equal(catalogue.releaseStatus, 'PENDING_RELEASE_REVIEW');
  assert.equal(catalogue.entries.length, 198);
  assert.equal(new Set(catalogue.entries.map(entry => entry.placeId)).size, 198);
  assert.equal(new Set(catalogue.entries.map(entry => entry.assetPath)).size, 198);
  const legacy = catalogue.entries.filter(entry => entry.status === 'OWNER_APPROVED_DRAFT_PILOT');
  assert.deepEqual(legacy.map(entry => entry.placeId).sort(), [...expected, 'Q15886'].sort());
  const revised = new Map([['Q1021', 'V2'], ['Q3500293', 'V3'], ['Q4779331', 'V3'], ['Q2409039', 'V2'],
    ['Q3437943', 'V2'], ['Q6290738', 'V2'], ['Q4489175', 'V2'], ['Q15870', 'V2']]);
  for (const entry of catalogue.entries) {
    const sl = selectApprovedPlaceAi(entry.placeId, catalogue.entries, 'sl', 'edition');
    const en = selectApprovedPlaceAi(entry.placeId, catalogue.entries, 'en', 'edition');
    assert.equal(sl?.src, entry.assetPath);
    assert.equal(sl?.alt, entry.altSl);
    assert.equal(en?.alt, entry.altEn);
    if (entry.status === 'OWNER_APPROVED_SELECTION') {
      assert.equal(selectApprovedPlaceAi(entry.placeId, catalogue.entries, 'sl'), null);
    }
    if (revised.has(entry.placeId)) assert.equal(entry.selectedVersion, revised.get(entry.placeId));
    if (entry.selectedVersion) {
      assert.deepEqual(sl.responsive, { thumbnail: entry.thumbnailPath, width: 960, height: 540 });
    }
    for (const [path, maxBytes] of [[entry.assetPath, 210_000], [entry.thumbnailPath, 24_000]]) {
      const asset = new URL(`../public${path}`, import.meta.url);
      const bytes = readFileSync(asset);
      assert.equal(bytes.subarray(0, 4).toString(), 'RIFF');
      assert.equal(bytes.subarray(8, 12).toString(), 'WEBP');
      assert.ok(statSync(asset).size < maxBytes, `${entry.place} exceeds asset budget`);
    }
  }
});

test('Col V2 is approved for the actual Goriška settlement but fails closed on the current wrong Master region', () => {
  const entry = catalogue.entries.find(item => item.placeId === 'Q2409039');
  assert.equal(entry?.place, 'Col');
  assert.equal(entry?.masterRegion, 'Goriška');
  assert.equal(entry?.status, 'OWNER_APPROVED_SELECTION');
  assert.equal(entry?.reviewedOn, '2026-12-01');
  assert.equal(entry?.selectedVersion, 'V2');
  assert.equal(entry?.assetPath, '/images/places/ai/col-ajdovscina-aerial.webp');
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Col', region: 'Goriška' }, catalogue.entries), 'Q2409039');

  const masterSnapshot = { year: '2026', row: '109', date: '2026-05-24',
    rawTitle: '22. Bubin spominski tek na Javornik', place: 'Col', region: 'Primorsko-notranjska' };
  for (const lang of ['sl', 'en']) {
    assert.equal(selectRacePlaceAi(masterSnapshot, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS,
      catalogue.entries, lang, imageOnlyBindings.entries), null,
    'Wrong Master region must never silently receive the Col image');
    const corrected = { ...masterSnapshot, region: 'Goriška' };
    const selection = selectRacePlaceAi(corrected, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS,
      catalogue.entries, lang, imageOnlyBindings.entries);
    assert.equal(selection?.placeId, 'Q2409039');
    assert.equal(selection?.match, 'place');
    assert.deepEqual(selection?.image.responsive, { thumbnail: entry.thumbnailPath, width: 960, height: 540 });
    assert.ok(selection?.image.alt.includes(lang === 'sl'
      ? 'ne prikazuje štarta ali trase teka' : 'not the race start or route'));
  }
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Col', region: 'Primorsko-notranjska' }, catalogue.entries), null);
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Col pri Idriji', region: 'Goriška' }, catalogue.entries), null);
});

test('Farbanca V1 depicts the verified hut and serves only exact Savinjska locality matches', () => {
  const entry = catalogue.entries.find(item => item.placeId === 'Q105739506');
  assert.equal(entry?.place, 'Farbanca (Nazarje)');
  assert.equal(entry?.masterRegion, 'Savinjska');
  assert.equal(entry?.status, 'OWNER_APPROVED_SELECTION');
  assert.equal(entry?.selectedVersion, 'V1');
  assert.equal(entry?.assetPath, '/images/places/ai/farbanca-nazarje-hut.webp');
  assert.equal(entry?.thumbnailPath, '/images/places/ai/farbanca-nazarje-hut-thumb.webp');
  const editions = [
    { year: '2026', row: '15', date: '2026-01-24', rawTitle: 'Pol šihta na Farbanco 2026' },
    { year: '2027', row: '81', date: '2027-01-30', rawTitle: 'Pol šihta na Farbanco 2027' }
  ];
  for (const edition of editions) {
    const race = { ...edition, place: entry.place, region: entry.masterRegion };
    for (const lang of ['sl', 'en']) {
      const selected = selectRacePlaceAi(race, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS,
        catalogue.entries, lang, imageOnlyBindings.entries);
      assert.equal(selected?.placeId, 'Q105739506');
      assert.equal(selected?.match, 'place');
      assert.equal(selected?.image.src, entry.assetPath);
      assert.equal(selected?.image.alt, lang === 'sl' ? entry.altSl : entry.altEn);
      assert.deepEqual(selected?.image.responsive, { thumbnail: entry.thumbnailPath, width: 960, height: 540 });
    }
    assert.equal(resolveAutomaticPlaceAiId({ ...race, region: 'Podravska' }, catalogue.entries), null);
    assert.equal(resolveAutomaticPlaceAiId({ ...race, place: 'Nazarje' }, catalogue.entries), null);
    assert.equal(resolveAutomaticPlaceAiId({ ...race, place: 'Dom na Čreti' }, catalogue.entries), null);
  }
});

test('five December owner-approved panoramas match only their Master locality/region and preserve Mozirska koča', () => {
  const expected = [
    ['2027', '73', '2027-05-22', '4. Drau Drava Run', 'Lavamünd (Avstrija)', 'Koroška', 'Q875816', 'lavamuend-aerial.webp'],
    ['2026', '122', '2026-05-31', '23. Tek na Špičasti vrh', 'Zadlog pri Črnem Vrhu', 'Goriška', 'Q2854992', 'zadlog-aerial.webp'],
    ['2026', '194', '2026-08-29', '3. Trail tek Zelene doline', 'Golte', 'Savinjska', 'Q923063', 'golte-aerial.webp'],
    ['2027', '87', '2027-01-09', 'Tek z Burjo 2027', 'Tržaški zaliv (IT/SI)', 'Obalno-kraška', 'Q209757', 'trzaski-zaliv-aerial.webp'],
    ['2026', '167', '2026-06-28', '16. Tek čez Veliko Gradišče', 'Vrhpolje pri Kozini', 'Obalno-kraška', 'Q33347', 'vrhpolje-pri-kozini-aerial.webp'],
  ];
  for (const [year, row, date, rawTitle, place, region, id, filename] of expected) {
    const race = { year, row, date, rawTitle, place, region };
    const entry = catalogue.entries.find(item => item.placeId === id);
    assert.equal(entry?.reviewedOn, '2026-12-01');
    assert.equal(entry.status, 'OWNER_APPROVED_SELECTION');
    assert.equal(entry.assetPath, `/images/places/ai/${filename}`);
    assert.equal(resolveAutomaticPlaceAiId(race, catalogue.entries), id);
    for (const lang of ['sl', 'en']) {
      const selected = selectRacePlaceAi(race, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS,
        catalogue.entries, lang, imageOnlyBindings.entries);
      assert.equal(selected?.placeId, id);
      assert.equal(selected?.match, 'place');
      assert.equal(selected.image.src, entry.assetPath);
      assert.ok(selected.image.alt.includes(lang === 'sl' ? 'AI-upodobitev' : 'AI '));
      assert.ok(selected.image.alt.includes(lang === 'sl' ? 'ne prikazuje štarta ali trase teka' : 'not the race start or route'));
      assert.deepEqual(selected.image.responsive, {
        thumbnail: entry.thumbnailPath, width: 960, height: 540
      });
    }
    for (const incorrect of [
      { ...race, region: 'Druga regija' },
      { ...race, place: `${place} – drugo prizorišče` },
    ]) {
      assert.equal(selectRacePlaceAi(incorrect, [], [], catalogue.entries, 'sl', []), null);
    }
  }
  const prior = { year: '2026', row: '3', date: '2026-01-04',
    rawTitle: 'Mozirska liga na Mozirsko kočo 25/26', place: 'Žekovec (Mozirska koča)', region: 'Savinjska' };
  const preserved = selectRacePlaceAi(prior, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS,
    catalogue.entries, 'sl', imageOnlyBindings.entries);
  assert.equal(preserved?.image.src, '/images/places/ai/golte-zekovec.webp');
  assert.equal(preserved?.placeId, 'Q12797073');
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Vrhpolje', region: 'Goriška' }, catalogue.entries), null,
    'Vrhpolje near Vipava must not inherit the Vrhpolje pri Kozini photo');
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Vrhpolje', region: 'Obalno-kraška' }, catalogue.entries), null,
    'the generic place name must not bypass the exact approved locality');
});

test('six new DEV-061 places inherit only by exact locality and region, also for future years', () => {
  const newPlaces = [
    ['Križ pri Sežani', 'Obalno-kraška', 'Q554106'],
    ['Spodnje Gameljne', 'Osrednjeslovenska', 'Q2137130'],
    ['Senožeče', 'Obalno-kraška', 'Q1005169'],
    ['Bohinjska Bistrica', 'Gorenjska', 'Q684125'],
    ['Preddvor', 'Gorenjska', 'Q1970070'],
    ['Cerkno', 'Goriška', 'Q143742'],
  ];
  const added = catalogue.entries.filter(item => item.reviewedOn === '2026-11-23');
  assert.equal(added.length, 6);
  for (const [place, region, placeId] of newPlaces) {
    const matches = added.filter(entry => entry.placeId === placeId && entry.place === place);
    assert.equal(matches.length, 1, `${place} must be a unique real settlement`);
    assert.equal(matches[0].masterRegion, region);
    assert.equal(matches[0].status, 'OWNER_APPROVED_SELECTION');
    assert.equal(resolveAutomaticPlaceAiId({ place, region }, catalogue.entries), placeId);
    assert.equal(resolveAutomaticPlaceAiId({ place, region: 'Napačna regija' }, catalogue.entries), null);
    assert.equal(selectApprovedPlaceAi(placeId, catalogue.entries, 'sl'), null, 'new place is not an implicit DEV-056 location');
    for (const lang of ['sl', 'en']) {
      const image = selectApprovedPlaceAi(placeId, catalogue.entries, lang, 'edition');
      assert.ok(image?.src.endsWith('.webp'));
      assert.deepEqual(image?.responsive, {
        thumbnail: image.src.replace(/\.webp$/, '-thumb.webp'), width: 960, height: 540
      });
    }
  }
  for (const [place, region] of [
    ['Križe', 'Obalno-kraška'], ['Križ pri Sežani', 'Gorenjska'],
    ['Srednje Gameljne', 'Osrednjeslovenska'], ['Zgornje Gameljne', 'Osrednjeslovenska'],
    ['Senožeti', 'Obalno-kraška'], ['Bohinj', 'Gorenjska'],
    ['Mače pri Preddvoru', 'Osrednjeslovenska'], ['Porezen', 'Goriška']
  ]) {
    assert.ok(!newPlaces.some(([, , id]) => id === resolveAutomaticPlaceAiId({ place, region }, catalogue.entries)),
      `${place}/${region} must not inherit a newly added image`);
  }
});

test('three 2027 approved locality illustrations match only their exact Master place and region', () => {
  const reviewed = [
    { row: '84', date: '2027-06-05', rawTitle: 'Maraton Savinja 2027', place: 'Mozirje', region: 'Savinjska', id: 'Q2354085' },
    { row: '6', date: '2027-03-28', rawTitle: 'AC Frimobil 16. Velikonočni tek okrog Šmartinskega jezera', place: 'Celje – Šmartinsko jezero', region: 'Savinjska', id: 'Q19938123' },
    { row: '82', date: '2027-03-20', rawTitle: '19. Pomladni tek Jesenice 2027', place: 'Jesenice – Stara Sava', region: 'Gorenjska', id: 'Q7427655' }
  ];
  for (const { id, ...edition } of reviewed) {
    const item = catalogue.entries.find(entry => entry.placeId === id);
    assert.equal(item?.status, 'OWNER_APPROVED_SELECTION');
    assert.equal(resolveAutomaticPlaceAiId(edition, catalogue.entries), id);
    assert.equal(resolveAutomaticPlaceAiId({ ...edition, region: 'Druga regija' }, catalogue.entries), null);
    assert.equal(resolveAutomaticPlaceAiId({ ...edition, place: `${edition.place} – drug kraj` }, catalogue.entries), null);
    for (const lang of ['sl', 'en']) {
      const selection = selectRacePlaceAi({ year: '2027', ...edition }, [], [], catalogue.entries, lang, []);
      assert.equal(selection?.placeId, id);
      assert.equal(selection?.match, 'place');
      assert.deepEqual(selection?.image.responsive, { thumbnail: item.thumbnailPath, width: 960, height: 540 });
    }
  }
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Celje', region: 'Savinjska' }, catalogue.entries), 'Q1012');
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Jesenice', region: 'Gorenjska' }, catalogue.entries), 'Q4165497');
});

test('five first-series 2026 places use only their own approved illustration and region', () => {
  const reviewed = [
    { row: '152', date: '2026-06-13', rawTitle: 'Tek pod Krnom', place: 'Drežnica', region: 'Goriška', id: 'Q1892993' },
    { row: '214', date: '2026-09-13', rawTitle: '40. Kostanjeviški tek in memorial Poldeta Bučarja', place: 'Kostanjevica na Krki', region: 'Posavska', id: 'Q15885' },
    { row: '259', date: '2026-11-07', rawTitle: 'Tekaški pozdrav jeseni', place: 'Lipica', region: 'Obalno-kraška', id: 'Q556339' },
    { row: '49', date: '2026-03-28', rawTitle: 'Kras Trail 2026', place: 'Divača', region: 'Obalno-kraška', id: 'Q1230519' },
    { row: '2', date: '2026-01-03', rawTitle: '3. zimska liga Sv. Primož nad Kamnikom 2025/26', place: 'Stahovica', region: 'Gorenjska', id: 'Q2632742' }
  ];
  for (const { id, ...edition } of reviewed) {
    const item = catalogue.entries.find(entry => entry.placeId === id);
    assert.equal(item?.status, 'OWNER_APPROVED_SELECTION');
    assert.equal(resolveAutomaticPlaceAiId(edition, catalogue.entries), id);
    for (const lang of ['sl', 'en']) {
      const actual = selectRacePlaceAi({ year: '2026', ...edition }, [], [], catalogue.entries, lang, []);
      assert.equal(actual?.placeId, id);
      assert.equal(actual?.match, 'place');
      assert.deepEqual(actual?.image.responsive, { thumbnail: item.thumbnailPath, width: 960, height: 540 });
      assert.equal(selectRacePlaceAi({ year: '2026', ...edition, region: 'Druga regija' }, [], [], catalogue.entries, lang, []), null);
      assert.equal(selectRacePlaceAi({ year: '2026', ...edition, place: `${edition.place} – drug kraj` }, [], [], catalogue.entries, lang, []), null);
    }
  }
});

test('12 approved 2026 places from series 15/16 match only their checked locality/region', () => {
  const reviewed = [
    ['75', '2026-04-25', 'Tek na Petelinjek', 'Gabrovka', 'Zasavska', 'Q5516135'],
    ['81', '2026-05-02', 'Tek Drenov grič - Lesno brdo', 'Drenov grič', 'Osrednjeslovenska', 'Q3228082'],
    ['51', '2026-03-29', 'Najnaj21 2026', 'Zminc', 'Gorenjska', 'Q2758752'],
    ['239', '2026-10-04', '38. Tek za krof', 'Krašnja', 'Osrednjeslovenska', 'Q4520619'],
    ['242', '2026-10-10', 'Ponikva4trail', 'Ponikva pri Žalcu', 'Savinjska', 'Q3136579'],
    ['300', '2026-10-03', 'Tek Barje 2026', 'Dol pri Borovnici', 'Osrednjeslovenska', 'Q2380765'],
    ['252', '2026-10-24', 'Vipavskih nočnih 7 – 2026', 'Vipava', 'Goriška', 'Q2527695'],
    ['247', '2026-10-11', 'Tek po Rakovem Škocjanu', 'Rakov Škocjan', 'Primorsko-notranjska', 'Q1401302'],
    ['154', '2026-06-14', '18. Gorski tek na Malo goro', 'Kamnje', 'Goriška', 'Q372981'],
    ['89', '2026-05-10', 'Gorski tek na Obretanovo', 'Kotlje', 'Koroška', 'Q2306502'],
    ['273', '2026-12-25', 'Tek Dobenski hram - Mengeška koča', 'Dobeno', 'Osrednjeslovenska', 'Q5286571'],
    ['279', '2026-09-20', '23. tek okoli Gradiškega jezera', 'Gradišče pri Lukovici', 'Osrednjeslovenska', 'Q2185061']
  ];
  for (const [row, date, rawTitle, place, region, id] of reviewed) {
    const edition = { year: '2026', row, date, rawTitle, place, region };
    const item = catalogue.entries.find(entry => entry.placeId === id);
    assert.equal(item?.status, 'OWNER_APPROVED_SELECTION', place);
    assert.equal(resolveAutomaticPlaceAiId(edition, catalogue.entries), id, place);
    assert.equal(resolveAutomaticPlaceAiId({ ...edition, region: 'Napačna regija' }, catalogue.entries), null);
    assert.equal(resolveAutomaticPlaceAiId({ ...edition, place: `${place} / drug kraj` }, catalogue.entries), null);
    for (const lang of ['sl', 'en']) {
      const selected = selectRacePlaceAi(edition, [], [], catalogue.entries, lang, []);
      assert.equal(selected?.placeId, id, place);
      assert.equal(selected?.match, 'place');
      assert.deepEqual(selected?.image.responsive, { thumbnail: item.thumbnailPath, width: 960, height: 540 });
    }
  }
  assert.equal(catalogue.entries.find(item => item.placeId === 'Q2758752')?.place, 'Zminec');
  assert.deepEqual(catalogue.entries.find(item => item.placeId === 'Q2758752')?.masterLocalityAliases, ['Zminc']);
});

test('12 approved 2026 places from series 17/18 have exact Master locality and verified region', () => {
  const reviewed = [
    ['128', '2026-06-06', '1. Trail Tek Peče', 'Peče pri Moravčah', 'Osrednjeslovenska', 'Q2838623'],
    ['297', '2026-09-05', '12. Tek po poti treh zvonov', 'Sebenje (Tržič)', 'Gorenjska', 'Q2307927'],
    ['107', '2026-05-23', '3. dobrodelni tek Tečem, da pomagam', 'Podgorje pri Kamniku', 'Osrednjeslovenska', 'Q2619397'],
    ['54', '2026-04-04', 'Zaplana trail', 'Zaplana', 'Osrednjeslovenska', 'Q2118934'],
    ['245', '2026-10-11', '30. Tek po vinski cesti', 'Bušeča vas', 'Posavska', 'Q2180138'],
    ['121', '2026-05-31', '27. Tek na Krim', 'Vrbljene', 'Osrednjeslovenska', 'Q2605095'],
    ['180', '2026-08-15', 'Tek po sledeh medveda', 'Retje (Loški Potok)', 'Jugovzhodna', 'Q1807158'],
    ['229', '2026-09-26', '21. Tek po polhovih stopinjah', 'Kozarišče', 'Primorsko-notranjska', 'Q3500220'],
    ['171', '2026-07-05', 'Tek po Šentviški planoti', 'Ponikve', 'Goriška', 'Q1621934'],
    ['216', '2026-09-06', '16. Tek po Blokah', 'Volčje (Bloke)', 'Primorsko-notranjska', 'Q2387006'],
    ['124', '2026-06-05', 'Gozdni tek po Rašici', 'Selo pri Vodicah', 'Osrednjeslovenska', 'Q2735840'],
    ['16', '2026-01-25', 'KZTL - Kališče 2025/26 3. krog', 'Kališče', 'Gorenjska', 'Q1034938'],
  ];
  for (const [row, date, rawTitle, place, region, id] of reviewed) {
    const edition = { year: '2026', row, date, rawTitle, place, region };
    const item = catalogue.entries.find(entry => entry.placeId === id);
    assert.equal(item?.status, 'OWNER_APPROVED_SELECTION', place);
    assert.equal(resolveAutomaticPlaceAiId(edition, catalogue.entries), id, place);
    assert.equal(resolveAutomaticPlaceAiId({ ...edition, region: 'Napačna regija' }, catalogue.entries), null);
    assert.equal(resolveAutomaticPlaceAiId({ ...edition, place: `${place} / drug kraj` }, catalogue.entries), null);
    for (const lang of ['sl', 'en']) {
      const selected = selectRacePlaceAi(edition, [], [], catalogue.entries, lang, []);
      assert.equal(selected?.placeId, id, place);
      assert.equal(selected?.match, 'place');
      assert.deepEqual(selected?.image.responsive, { thumbnail: item.thumbnailPath, width: 960, height: 540 });
    }
  }
  for (const [place, region] of [
    ['Ponikve', 'Posavska'], ['Ponikve', 'Osrednjeslovenska'], ['Zaplana', 'Gorenjska'],
    ['Volčje', 'Primorsko-notranjska'], ['Retje', 'Jugovzhodna'], ['Sebenje', 'Gorenjska'],
    ['Podgorje', 'Gorenjska'], ['Kališče', 'Osrednjeslovenska'],
  ]) {
    assert.equal(resolveAutomaticPlaceAiId({ place, region }, catalogue.entries), null,
      `${place}/${region} must not inherit a similar place photo`);
  }
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Retje (Loški Potok)', region: 'Jugovzhodna Slovenija' }, catalogue.entries), 'Q1807158');
});

test('12 approved 2026 landscape motifs from series 19/20 match exact Master aliases and regions', () => {
  const reviewed = [
    ['120', '2026-05-30', '39. Petelinjski tek', 'Petelinje', 'Primorsko-notranjska', 'Q630154'],
    ['42', '2026-03-14', '8 ur Sv. Ane 2026', 'Sv. Ana (Ribnica)', 'Jugovzhodna', 'Q31529418'],
    ['138', '2026-06-07', 'Kunigundanje trail tek', 'Šmartno v Rožni dolini / Gora (Kunigunda)', 'Savinjska', 'Q2335833'],
    ['207', '2026-09-12', 'Tek na Svetino', 'Štore / Svetina', 'Savinjska', 'Q2656824'],
    ['278', '2026-09-06', 'Tečem in hodim, da pomagam 2026', 'Terme Čatež', 'Posavska', 'Q12806903'],
    ['298', '2026-10-03', '15. rekreacijski tek in pohod ob ribnikih v Dragi pri Igu', 'Draga', 'Osrednjeslovenska', 'Q15215020'],
    ['97', '2026-05-16', 'Lončarija teče 2026', 'Dolenja vas', 'Jugovzhodna', 'Q2651963'],
    ['99', '2026-05-16', 'Šentjurski vzpon na Krvavico 2026', 'Loke', 'Savinjska', 'Q2410316'],
    ['118', '2026-05-30', 'Stražunsko dvoriščkanje', 'Pobrežje', 'Podravska', 'Q7206238'],
    ['8', '2026-01-11', 'KZTL - Sv. Mohor 2025/26 2. krog', 'Sv. Mohor', 'Gorenjska', 'Q3437373'],
    ['29', '2026-02-15', 'KZTL - Sv. Mohor 2025/26 3. krog', 'Mohor', 'Gorenjska', 'Q3437373'],
    ['181', '2026-08-15', '25. Vzpon na Široko', 'Tolminski Lom', 'Goriška', 'Q1965553'],
    ['18', '2026-02-01', 'KZTL - Sv. Jošt nad Kranjem 2025/26 3. krog', 'Kranj / Sv. Jošt', 'Gorenjska', 'Q3264249'],
  ];
  for (const [row, date, rawTitle, place, region, id] of reviewed) {
    const edition = { year: '2026', row, date, rawTitle, place, region };
    const item = catalogue.entries.find(entry => entry.placeId === id);
    assert.equal(item?.status, 'OWNER_APPROVED_SELECTION', place);
    assert.equal(resolveAutomaticPlaceAiId(edition, catalogue.entries), id, place);
    assert.equal(resolveAutomaticPlaceAiId({ ...edition, region: 'Napačna regija' }, catalogue.entries), null);
    assert.equal(resolveAutomaticPlaceAiId({ ...edition, place: `${place} / drug kraj` }, catalogue.entries), null);
    for (const lang of ['sl', 'en']) {
      const selected = selectRacePlaceAi(edition, [], [], catalogue.entries, lang, []);
      assert.equal(selected?.placeId, id, place);
      assert.equal(selected?.match, 'place');
      assert.deepEqual(selected?.image.responsive, { thumbnail: item.thumbnailPath, width: 960, height: 540 });
    }
  }
  for (const [place, region] of [
    ['Petelinje', 'Obalno-kraška'], ['Sveta Ana', 'Jugovzhodna'], ['Štore', 'Savinjska'],
    ['Loke', 'Gorenjska'], ['Draga', 'Jugovzhodna'], ['Sveti Mohor', 'Gorenjska'],
    ['Pobrežje', 'Pomurska'], ['Kranj / Sv. Jošt', 'Osrednjeslovenska'],
  ]) {
    assert.equal(resolveAutomaticPlaceAiId({ place, region }, catalogue.entries), null,
      `${place}/${region} must not inherit a similarly named motif`);
  }
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Kranj', region: 'Gorenjska' }, catalogue.entries), 'Q1021');
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Sv. Ana (Ribnica)', region: 'Jugovzhodna Slovenija' }, catalogue.entries), 'Q31529418');
});

test('nine new landscape motifs from series 21/22 match exact Master locations without replacing generic city art', () => {
  const reviewed = [
    ['2026', '3', '2026-01-04', 'Mozirska liga na Mozirsko kočo 25/26', 'Žekovec (Mozirska koča)', 'Savinjska', 'Q12797073'],
    ['2026', '174', '2026-07-19', '20. Gorski tek na Bevkov vrh – trail 2026', 'Gorenje Jazne', 'Goriška', 'Q5240065'],
    ['2026', '246', '2026-10-11', '5. Tek na Bibo planino 2026', 'Biba planina', 'Osrednjeslovenska', 'Q20521401'],
    ['2026', '277', '2026-09-05', 'Tek dvojk na 4. Ljubljanskem festivalu športa', 'Park Tivoli, Ljubljana', 'Osrednjeslovenska', 'Q2428528'],
    ['2026', '280', '2026-10-09', '16. Nočni tek na Kalvarijo', 'Kalvarija, Maribor', 'Podravska', 'Q6354732'],
    ['2026', '248', '2026-10-17', '4. Sabotin Trail Evening', 'Šmaver', 'Goriška', 'Q1971365'],
    ['2027', '8', '2027-04-23', 'UTVV I Feel Slovenia 2027', 'Vipavska dolina', 'Goriška', 'Q2625492'],
    ['2026', '119', '2026-05-30', 'Kočevsko Outdoor Festival', 'Kočevje – Rudniško jezero', 'Jugovzhodna', 'Q12800527'],
    ['2026', '226', '2026-09-26', '1. Mastodontov tek okoli Škalskih jezer', 'Velenje – Vista Park', 'Savinjska', 'Q18119923'],
  ];
  for (const [year, row, date, rawTitle, place, region, id] of reviewed) {
    const race = { year, row, date, rawTitle, place, region };
    const item = catalogue.entries.find(entry => entry.placeId === id);
    assert.equal(item?.status, 'OWNER_APPROVED_SELECTION', place);
    assert.equal(resolveAutomaticPlaceAiId(race, catalogue.entries), id, place);
    assert.equal(resolveAutomaticPlaceAiId({ ...race, region: 'Napačna regija' }, catalogue.entries), null);
    assert.equal(resolveAutomaticPlaceAiId({ ...race, place: `${place} / drug kraj` }, catalogue.entries), null);
    for (const lang of ['sl', 'en']) {
      const selected = selectRacePlaceAi(race, [], [], catalogue.entries, lang, []);
      assert.equal(selected?.placeId, id, place);
      assert.equal(selected?.match, 'place');
      assert.deepEqual(selected?.image.responsive, { thumbnail: item.thumbnailPath, width: 960, height: 540 });
    }
  }
  for (const [genericPlace, region, id] of [
    ['Ljubljana', 'Osrednjeslovenska', 'Q437'],
    ['Maribor', 'Podravska', 'Q1010'],
    ['Kočevje', 'Jugovzhodna', 'Q12958961'],
    ['Velenje', 'Savinjska', 'Q15928'],
  ]) {
    assert.equal(resolveAutomaticPlaceAiId({ place: genericPlace, region }, catalogue.entries), id,
      `${genericPlace} must keep its owner-approved generic motif`);
  }
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Šmaver', region: 'Jugovzhodna' }, catalogue.entries), null,
    'Šmaver in Trebnje must not inherit the Sabotin motif');
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Celje – Šmartinsko jezero', region: 'Savinjska' }, catalogue.entries), 'Q19938123');
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Jesenice – Stara Sava', region: 'Gorenjska' }, catalogue.entries), 'Q7427655');
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Zadlog pri Črnem Vrhu', region: 'Goriška' }, catalogue.entries), 'Q2854992',
    'owner-approved Zadlog panorama now matches only its specific Master locality');
  const utvv = { year: '2027', row: '8', date: '2027-04-23', rawTitle: 'UTVV I Feel Slovenia 2027',
    place: 'Vipavska dolina', region: 'Goriška' };
  assert.equal(NEARBY_EDITION_BINDINGS.find(item => item.year === '2027' && item.masterRow === 8)?.placeId, 'Q15854',
    'UTVV current-edition geography must keep its independent Ajdovščina reference');
  for (const lang of ['sl', 'en']) {
    const image = selectRacePlaceAi(utvv, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS,
      catalogue.entries, lang, imageOnlyBindings.entries);
    assert.equal(image?.placeId, 'Q2625492', 'exact image-only override separates regional scenery from start location');
    assert.equal(image?.match, 'edition');
  }
});

test('twelve older, already approved series 3/5 motifs match 2026 Master without cross-town or landmark confusion', () => {
  const reviewed = [
    ['73', '2026-04-25', 'Tek Petra Levca', 'Trzin', 'Osrednjeslovenska', 'Q14468504'],
    ['162', '2026-06-21', '45. Gozdni tek Mislinja in 24. Memorial Jožeta Tisnikarja', 'Mislinja', 'Koroška', 'Q1917707'],
    ['66', '2026-04-18', '20. Blaguški tek', 'Sveti Jurij ob Ščavnici', 'Pomurska', 'Q3443710'],
    ['206', '2026-09-12', 'UF PRO Striker Challenge 2026', 'Pokljuka', 'Gorenjska', 'Q843444'],
    ['235', '2026-10-03', 'Kras Kros Trail Run 11 vrhov', 'Cerje', 'Goriška', 'Q19933065'],
    ['74', '2026-04-25', 'Tek na Križno goro', 'Lož', 'Primorsko-notranjska', 'Q3445866'],
    ['87', '2026-05-10', '4. Vertikal Kucelj', 'Vrtovin', 'Goriška', 'Q607113'],
    ['169', '2026-07-04', '22. Gorski tek na Goro Oljko', 'Andraž nad Polzelo', 'Savinjska', 'Q729945'],
    ['175', '2026-07-24', '18. Aninski tek Cirkulane 2026', 'Cirkulane', 'Podravska', 'Q340205'],
    ['254', '2026-11-07', '4. Lahinja Trail', 'Dragatuš', 'Jugovzhodna', 'Q2658854'],
    ['251', '2026-11-21', 'Čaven Vertikal & Trail', 'Lokavec', 'Goriška', 'Q2736866'],
    ['129', '2026-06-06', 'Tek Bevke', 'Bevke', 'Osrednjeslovenska', 'Q4476885'],
  ];
  for (const [row, date, rawTitle, place, region, id] of reviewed) {
    const race = { year: '2026', row, date, rawTitle, place, region };
    const entry = catalogue.entries.find(item => item.placeId === id);
    assert.equal(entry?.status, 'OWNER_APPROVED_SELECTION', place);
    assert.equal(resolveAutomaticPlaceAiId(race, catalogue.entries), id, place);
    assert.equal(resolveAutomaticPlaceAiId({ ...race, region: 'Napačna regija' }, catalogue.entries), null);
    assert.equal(resolveAutomaticPlaceAiId({ ...race, place: `${place} / drug kraj` }, catalogue.entries), null);
    for (const lang of ['sl', 'en']) {
      const chosen = selectRacePlaceAi(race, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS,
        catalogue.entries, lang, imageOnlyBindings.entries);
      assert.equal(chosen?.placeId, id, place);
      assert.equal(chosen?.match, 'place');
      assert.deepEqual(chosen?.image.responsive, { thumbnail: entry.thumbnailPath, width: 960, height: 540 });
    }
  }
  // The invisible Oviratlon edition must not become public just because a Pokljuka image exists.
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Pokljuka', region: 'Gorenjska' }, catalogue.entries), 'Q843444');
  for (const [place, region] of [
    ['Trzin', 'Zasavska'], ['Lokavec', 'Podravska'], ['Cerje', 'Posavska'],
    ['Sveti Jurij', 'Pomurska'],
    ['Zajamniki', 'Gorenjska'], ['Andraž', 'Savinjska'],
  ]) assert.equal(resolveAutomaticPlaceAiId({ place, region }, catalogue.entries), null,
    `${place}/${region} must not inherit another locality or a nearby landmark illustration`);
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Stari trg pri Ložu', region: 'Primorsko-notranjska' }, catalogue.entries),
    'Q3437450', 'the existing approved Stari trg pri Ložu motif must not be replaced by Lož Castle');
});

test('sixteen approved older series 6/7/12 motifs match their exact 2026 locality/region without duplicating existing Golte or Col', () => {
  const reviewed = [
    ['153', '2026-06-13', '15. gozdni tek in pohod okoli Ajdovščine nad Dolom pri Ljubljani', 'Dol pri Ljubljani', 'Osrednjeslovenska', 'Q13377759'],
    ['204', '2026-09-05', '14. Dobrodelni Trimmigo', 'Mirna', 'Jugovzhodna', 'Q2219904'],
    ['145', '2026-06-13', '37. Mošenjski tek', 'Mošnje', 'Gorenjska', 'Q2264316'],
    ['186', '2026-08-29', 'Tek po lovskih stečinah', 'Trebelno', 'Jugovzhodna', 'Q2171660'],
    ['173', '2026-07-11', 'Gorišnica teče in hodi 2026', 'Gorišnica', 'Podravska', 'Q8009692'],
    ['301', '2026-09-26', 'Tek okoli jezera', 'Jezero pri Podpeči', 'Osrednjeslovenska', 'Q108135312'],
    ['103', '2026-05-17', 'Tek na stari Ljubelj 2026', 'Ljubelj', 'Gorenjska', 'Q569522'],
    ['215', '2026-09-13', '2. Trejl po Angelski gori', 'Otlica', 'Goriška', 'Q1966504'],
    ['57', '2026-04-06', '25. Gradiški gorski tek', 'Gradišče pri Vipavi', 'Goriška', 'Q3134177'],
    ['47', '2026-03-21', '24. gorski tek in pohod na Murovico', 'Dolsko', 'Osrednjeslovenska', 'Q1967199'],
    ['117', '2026-05-30', '6 ur Črete', 'Vransko - Čreta', 'Savinjska', 'Q2832434'],
    ['139', '2026-06-07', '10. Tek pod Pohorjem', 'Hoče', 'Podravska', 'Q2188414'],
    ['157', '2026-06-20', 'Vzpon na Boč 2026', 'Zg. Poljčane', 'Podravska', 'Q2031028'],
    ['185', '2026-08-22', 'Haloze trail', 'Majšperk', 'Podravska', 'Q1972051'],
    ['233', '2026-09-27', '2. Zlati tek – Zlatoličje 2026', 'Zlatoličje', 'Podravska', 'Q6962666'],
    ['241', '2026-10-10', '16. Dobrepoljski tek', 'Dobrepolje', 'Osrednjeslovenska', 'Q12787634'],
  ];
  for (const [row, date, rawTitle, place, region, id] of reviewed) {
    const race = { year: '2026', row, date, rawTitle, place, region };
    const entry = catalogue.entries.find(item => item.placeId === id);
    assert.equal(entry?.status, 'OWNER_APPROVED_SELECTION', place);
    assert.equal(resolveAutomaticPlaceAiId(race, catalogue.entries), id, place);
    assert.equal(resolveAutomaticPlaceAiId({ ...race, region: 'Napačna regija' }, catalogue.entries), null);
    assert.equal(resolveAutomaticPlaceAiId({ ...race, place: `${place} – sosednja vas` }, catalogue.entries), null);
    for (const lang of ['sl', 'en']) {
      const selected = selectRacePlaceAi(race, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS,
        catalogue.entries, lang, imageOnlyBindings.entries);
      assert.equal(selected?.placeId, id, place);
      assert.equal(selected?.match, 'place');
      assert.deepEqual(selected?.image.responsive, { thumbnail: entry.thumbnailPath, width: 960, height: 540 });
    }
  }
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Col', region: 'Primorsko-notranjska' }, catalogue.entries), null,
    'Col remains REVIEW because the photographed location is in Goriška');
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Golte', region: 'Savinjska' }, catalogue.entries), 'Q923063',
    'Golte has its own approved aerial motif');
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Žekovec (Mozirska koča)', region: 'Savinjska' }, catalogue.entries), 'Q12797073',
    'the existing Mozirska koča edition keeps its original image');
  assert.equal(catalogue.entries.find(entry => entry.placeId === 'Q12797073')?.assetPath,
    '/images/places/ai/golte-zekovec.webp');
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Mirna Peč', region: 'Jugovzhodna' }, catalogue.entries), 'Q3444661',
    'the existing Mirna Peč illustration must not be replaced by the Mirna photo');
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Gradišče pri Lukovici', region: 'Osrednjeslovenska' }, catalogue.entries),
    'Q2185061', 'the previously approved Gradišče pri Lukovici motif must remain untouched');
});

test('twelve selected originals from series 2/4 remain distinct from later duplicate variants and unrelated towns', () => {
  const reviewed = [
    ['62', '2026-04-11', 'Savinjski K6 trail', 'Griže', 'Savinjska', 'Q735853'],
    ['296', '2026-09-26', 'Tekaški kronometer – S športom, glasbo in ustvarjalnostjo', 'Griže', 'Savinjska', 'Q735853'],
    ['303', '2026-11-14', '11. Tek občine Mengeš 2026', 'Mengeš', 'Osrednjeslovenska', 'Q3499878'],
    ['238', '2026-10-04', '10. Prekmurski mali maraton', 'Moravske Toplice', 'Pomurska', 'Q678429'],
    ['159', '2026-06-21', '6. Tek po stopnicah na radgonski grad – #Norci na štengah', 'Gornja Radgona', 'Pomurska', 'Q15868'],
    ['209', '2026-09-12', '22. Krevsov tek in pohod po Polževski planoti', 'Višnja Gora', 'Osrednjeslovenska', 'Q15929'],
    ['70', '2026-04-19', '6. Ivankin tek', 'Ivančna Gorica', 'Osrednjeslovenska', 'Q923853'],
    ['292', '2026-09-12', 'Tek Slovenskih goric 2026', 'Lenart', 'Podravska', 'Q15889'],
    ['195', '2026-08-30', '15. Gorski tek na Koreno', 'Horjul', 'Osrednjeslovenska', 'Q5903623'],
    ['83', '2026-05-01', 'Tek na Slivnico', 'Grahovo', 'Primorsko-notranjska', 'Q5211853'],
    ['244', '2026-10-11', '28. Gorski tek v spomin na Fabjana Furlana na Nanos', 'Podnanos', 'Goriška', 'Q2401463'],
    ['208', '2026-09-12', '15. Jabolčni tek', 'Selnica ob Dravi', 'Podravska', 'Q12800872'],
    ['193', '2026-08-29', '39. Tek Borisa Keršbaumerja', 'Mežica', 'Koroška', 'Q15898'],
  ];
  for (const [row, date, rawTitle, place, region, id] of reviewed) {
    const race = { year: '2026', row, date, rawTitle, place, region };
    const entry = catalogue.entries.find(item => item.placeId === id);
    assert.equal(entry?.status, 'OWNER_APPROVED_SELECTION', place);
    assert.equal(resolveAutomaticPlaceAiId(race, catalogue.entries), id, place);
    assert.equal(resolveAutomaticPlaceAiId({ ...race, region: 'Druga regija' }, catalogue.entries), null);
    assert.equal(resolveAutomaticPlaceAiId({ ...race, place: `${place} – drugo naselje` }, catalogue.entries), null);
    for (const lang of ['sl', 'en']) {
      const chosen = selectRacePlaceAi(race, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS,
        catalogue.entries, lang, imageOnlyBindings.entries);
      assert.equal(chosen?.placeId, id, place);
      assert.equal(chosen?.match, 'place');
      assert.deepEqual(chosen?.image.responsive, { thumbnail: entry.thumbnailPath, width: 960, height: 540 });
    }
  }
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Griže', region: 'Podravska' }, catalogue.entries), null,
    'Griže near Žalec must not affect another region');
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Grahovo ob Bači', region: 'Goriška' }, catalogue.entries), null,
    'Grahovo near Cerknica must not affect a Goriška homonym');
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Dobeno', region: 'Osrednjeslovenska' }, catalogue.entries),
    'Q5286571', 'previously approved Dobeno near Mengeš must retain its own image');
  assert.equal(catalogue.entries.filter(item => item.place === 'Mengeš').length, 1,
    'later Mengeš variants must not create another selected record');
});

test('two final first-time series 13/14 motifs match Master 2026 without reselecting duplicates', () => {
  const reviewed = [
    ['184', '2026-08-18', 'Expano nočni glow tek', 'Murska Sobota', 'Pomurska', 'Q15899'],
    ['46', '2026-03-21', 'Rogaine Slovenija 2026', 'Štorje', 'Obalno-kraška', 'Q554024'],
  ];
  for (const [row, date, rawTitle, place, region, id] of reviewed) {
    const race = { year: '2026', row, date, rawTitle, place, region };
    const entry = catalogue.entries.find(item => item.placeId === id);
    assert.equal(entry?.status, 'OWNER_APPROVED_SELECTION', place);
    assert.equal(entry?.selectedVersion, 'V1', place);
    assert.equal(resolveAutomaticPlaceAiId(race, catalogue.entries), id, place);
    assert.equal(resolveAutomaticPlaceAiId({ ...race, region: 'Napačna regija' }, catalogue.entries), null);
    assert.equal(resolveAutomaticPlaceAiId({ ...race, place: `${place} – drugi kraj` }, catalogue.entries), null);
    for (const lang of ['sl', 'en']) {
      const chosen = selectRacePlaceAi(race, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS,
        catalogue.entries, lang, imageOnlyBindings.entries);
      assert.equal(chosen?.placeId, id, place);
      assert.deepEqual(chosen?.image.responsive, { thumbnail: entry.thumbnailPath, width: 960, height: 540 });
    }
  }
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Štore', region: 'Savinjska' }, catalogue.entries), null,
    'Štorje near Sežana must not match Štore in Savinjska');
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Golte', region: 'Savinjska' }, catalogue.entries), 'Q923063',
    'Golte is deliberately distinct from the existing Mozirska koča scenery');
  assert.equal(resolveAutomaticPlaceAiId({ place: 'Col', region: 'Primorsko-notranjska' }, catalogue.entries), null);
  assert.equal(catalogue.entries.filter(item => item.placeId === 'Q2854992').length, 1);
  assert.equal(catalogue.entries.filter(item => item.placeId === 'Q2198804').length, 1,
    'Križe pri Tržiču already has an earlier selected motif');
});

test('image-only bindings match full Master snapshots and fail closed without modifying DEV-056 locations', () => {
  const legacy = imageOnlyBindings.entries.slice(0, 19);
  assert.equal(imageOnlyBindings.entries.filter(item => item.placeId).length, 149);
  const allowed = new Map([['Krvavec', 'Q1378440'], ['Trboje', 'Q3500293'], ['Trbovlje', 'Q8011202'], ['Tacen (Ljubljana)', 'Q12803854']]);
  const seen = new Set();
  for (const item of imageOnlyBindings.entries) {
    const key = `${item.year}!${item.masterRow}`;
    assert.ok(!seen.has(key), `duplicate image-only binding ${key}`);
    seen.add(key);
    if (!item.placeId) assert.ok(item.reason, `missing exclusion reason for ${key}`);
    if (legacy.includes(item)) assert.equal(item.placeId, allowed.get(item.expectedPlace), `unexpected pilot association in ${key}`);
    const race = { year: item.year, row: String(item.masterRow), date: item.expectedDate,
      rawTitle: item.expectedTitle, place: item.expectedPlace, region: item.expectedRegion };
    assert.equal(resolveExactPlaceAiEditionId(race, imageOnlyBindings.entries, catalogue.entries), item.placeId);
    for (const change of [
      { year: '2028' }, { row: '999' }, { date: '2026-01-01' },
      { rawTitle: `${race.rawTitle} (druga prireditev)` }, { place: `${race.place} / drug kraj` }, { region: 'Druga regija' }
    ]) {
      assert.equal(resolveExactPlaceAiEditionId({ ...race, ...change }, imageOnlyBindings.entries, catalogue.entries), null);
    }
    assert.equal(resolveExactPlaceAiEditionId(race, [...imageOnlyBindings.entries, item], catalogue.entries), null);
    const wrongCatalogue = catalogue.entries.map(entry => entry.placeId === item.placeId ? { ...entry, place: 'Drug kraj', masterPlaceAliases: [] } : entry);
    assert.equal(resolveExactPlaceAiEditionId(race, imageOnlyBindings.entries, wrongCatalogue), null);
  }
  for (const [year, row] of [['2026', 106], ['2026', 141], ['2027', 35], ['2027', 43]]) {
    assert.ok(!seen.has(`${year}!${row}`), `review-only edition ${year}!${row} must have no automatic illustration`);
  }
  assert.equal(resolveExactPlaceAiEditionId({ year: '2026', row: '317', date: '2026-11-29',
    rawTitle: 'Zimska tekaška runda – Kanjon Kokre', place: 'Kranj', region: 'Gorenjska' },
    imageOnlyBindings.entries, catalogue.entries), 'Q1021');
  assert.ok(!seen.has('2026!320'), 'December edition inherits the Kranj image without a manual binding');
  assert.equal(resolveExactPlaceAiEditionId({ year: '2027', row: '4', date: '2027-03-06',
    rawTitle: 'Punce v jami 2027', place: 'Trbovlje–Hrastnik', region: 'Zasavska' },
    imageOnlyBindings.entries, catalogue.entries), null, 'multi-place trail must not inherit Trbovlje illustration');
  const kocevsko = imageOnlyBindings.entries.find(entry => entry.year === '2027' && entry.masterRow === 17);
  assert.equal(kocevsko.expectedDate, '2027-05-29');
  const edition = { year: '2027', row: '17', date: '2027-05-29', rawTitle: kocevsko.expectedTitle,
    place: kocevsko.expectedPlace, region: kocevsko.expectedRegion };
  assert.equal(resolveExactPlaceAiEditionId(edition, imageOnlyBindings.entries, catalogue.entries), kocevsko.placeId);
  assert.equal(resolveExactPlaceAiEditionId({ ...edition, date: '2027-05-28' }, imageOnlyBindings.entries, catalogue.entries), null);
});

test('December package illustrations only fill the reviewed edition snapshots', () => {
  const reviewed = [
    ['2026', 25, 'lucija'],
    ['2026', 44, 'lucija'],
    ['2026', 79, 'mekinje'],
    ['2026', 84, 'lisca'],
    ['2026', 276, 'zetale'],
    ['2026', 308, 'skalsko-jezero'],
    ['2027', 3, 'lucija'],
    ['2027', 5, 'lucija']
  ];
  for (const [year, row, asset] of reviewed) {
    const binding = imageOnlyBindings.entries.find(item => item.year === year && item.masterRow === row);
    assert.ok(binding, `missing image binding ${year}!${row}`);
    const identity = {
      year, row: String(row), date: binding.expectedDate, rawTitle: binding.expectedTitle,
      place: binding.expectedPlace, region: binding.expectedRegion
    };
    for (const lang of ['sl', 'en']) {
      const choose = (race, bindings = imageOnlyBindings.entries) => selectRacePlaceAi(
        race, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS, catalogue.entries, lang, bindings
      );
      const selected = choose(identity);
      assert.equal(selected?.match, 'edition');
      assert.equal(selected?.image.src, `/images/places/ai/${asset}-aerial.webp`);
      assert.equal(selected?.image.responsive?.thumbnail, `/images/places/ai/${asset}-aerial-thumb.webp`);
      assert.equal(choose({ ...identity, date: '2028-01-01' }), null);
      assert.equal(choose({ ...identity, region: 'Druga regija' }), null);
      assert.equal(choose(identity, [...imageOnlyBindings.entries, binding]), null);
      assert.notEqual(choose({ ...identity, year: '2028' })?.placeId, selected.placeId);
      assert.notEqual(choose({ ...identity, row: '9999' })?.placeId, selected.placeId);
    }
  }
});

test('Ribnica 2027!76 uses the verified Master region and preserves fail-closed matching', () => {
  const race = {
    year: '2027', row: '76', date: '2027-01-17', rawTitle: 'Zimska tekaška runda – Ribnica',
    place: 'Ribnica', region: 'Jugovzhodna'
  };
  const binding = imageOnlyBindings.entries.find(item => item.year === '2027' && item.masterRow === 76);
  assert.equal(binding?.expectedRegion, 'Jugovzhodna');
  assert.equal(resolveExactPlaceAiEditionId(race, imageOnlyBindings.entries, catalogue.entries), 'Q2596325');
  for (const lang of ['sl', 'en']) {
    const selection = selectRacePlaceAi(race, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS,
      catalogue.entries, lang, imageOnlyBindings.entries);
    assert.equal(selection?.placeId, 'Q2596325');
    assert.equal(selection?.match, 'edition');
    assert.equal(selection?.image?.src, '/images/places/ai/ribnica-aerial.webp');
  }
  assert.equal(resolveExactPlaceAiEditionId({ ...race, region: 'Jugovzhodna Slovenija' },
    imageOnlyBindings.entries, catalogue.entries), null, 'the current Master snapshot must match exactly');
  assert.equal(resolveExactPlaceAiEditionId({ ...race, date: '2027-01-18' },
    imageOnlyBindings.entries, catalogue.entries), null, 'a changed edition date must fail closed');
});

test('all five places pending edition review remain unbound across both image paths', () => {
  const heldPlaces = new Map([
    ['Q15906', 'Ptuj'], ['Q2198804', 'Križe (Tržič)'], ['Q8009642', 'Markovci'],
    ['Q15860', 'Cerknica'], ['Q15915', 'Sevnica']
  ]);
  for (const [placeId, place] of heldPlaces) {
    assert.equal(catalogue.entries.find(entry => entry.placeId === placeId)?.place, place);
    assert.ok(!imageOnlyBindings.entries.some(binding => binding.placeId === placeId), `${place} still requires edition review`);
    for (const language of ['sl', 'en']) {
      assert.equal(selectApprovedPlaceAi(placeId, catalogue.entries, language), null, `${place} must not render via DEV-056`);
    }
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
