import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { renderActionIcon } from '../.cache/dist-test/utils-action-icons.js';
import { buildEditionArrivalMapLink, EDITION_ARRIVAL_POINTS, buildEditionMultiStartMapLinks, buildNearbyMapLink } from '../.cache/dist-test/utils-nearby-index.js';
import { EDITION_MULTI_START_MAP } from '../.cache/dist-test/data/edition-multi-start-map.js';
import { NEARBY_EDITION_LOCATIONS as index } from '../.cache/dist-test/finder/nearby-production-index.js';
const events = JSON.parse(readFileSync(new URL('../docs/evidence/dev056-release/public-events.json', import.meta.url))).events;
const event = row => events.find(e => e.year === '2026' && e.row === row);
const query = link => new URL(link.url).searchParams.get('query');

for (const locale of ['sl', 'en']) {
  test(`profile map ${locale}: approved edition start, approximate reference and fallback`, () => {
    for (const [row, precision] of [['266', 'start'], ['260', 'settlement-approximate']]) {
      const race = event(row);
      const point = index.find(x => x.year === race.year && x.masterRow === Number(row));
      const link = buildNearbyMapLink(race, index, locale);
      assert.equal(query(link), `${point.latitude},${point.longitude}`);
      assert.equal(link.label, precision === 'start' ? (locale === 'sl' ? 'Potrjen štart' : 'Verified start')
        : (locale === 'sl' ? 'Približna lokacija' : 'Approximate location'));
      assert.equal(link.notice === null, precision === 'start');
      assert.equal(new URL(link.url).origin, 'https://www.google.com');
    }
    const fallback = buildNearbyMapLink(event('263'), index, locale);
    assert.equal(query(fallback), [event('263').place, event('263').region].join(', '));
    assert.equal(fallback.label, locale === 'sl' ? 'Iskanje kraja' : 'Search for place');
    assert.equal(fallback.notice, null);
  });
}

test('map rejects stale year, row, date, title, place or region and missing live identity', () => {
  const original = event('266');
  for (const change of [{year:'2027'}, {row:'999'}, {date:'2026-11-28'},
    {naziv_prireditve:'Drug tek'}, {place:'Drug kraj'}, {region:'Goriška'},
    {date:undefined}, {naziv_prireditve:undefined}]) {
    const race = {...original, ...change};
    assert.equal(query(buildNearbyMapLink(race, index, 'sl')), [race.place, race.region].filter(Boolean).join(', '));
  }
});

test('map fails closed on invalid approval, provenance, coordinates or duplicate index', () => {
  const race = event('266');
  const point = index.find(x => x.year === race.year && x.masterRow === Number(race.row));
  for (const entries of [[point,point], [{...point,approved_for_runtime:false}],
    [{...point,sourceEditionYear:2027}], [{...point,latitude:91}], [{...point,sourceUrl:'javascript:alert(1)'}]]) {
    assert.equal(query(buildNearbyMapLink(race, entries, 'sl')), `${race.place}, ${race.region}`);
  }
  assert.equal(buildNearbyMapLink({...race, place:'',region:''}, [], 'sl').url, '');
});

test('multi-start approximation stays approximate and multiple approved starts never invent a shared map pin', () => {
  const race = {...event('266'), startRoles:['adult','youth']};
  const point = index.find(x => x.year === race.year && x.masterRow === Number(race.row));
  const roles = race.startRoles.map((startRole, i) => ({...point,startRole,latitude:point.latitude + i / 100}));
  assert.equal(query(buildNearbyMapLink(race, roles, 'sl')), `${race.place}, ${race.region}`);
  const approximate = {...event('260'), startRoles:['adult','youth']};
  assert.equal(buildNearbyMapLink(approximate, index, 'sl').label, 'Približna lokacija');
});

test('2027 Mali kraški profile alone links both organiser-marked start points in SL/EN', () => {
  const race = events.find(e => e.year === '2027' && e.row === '22');
  assert.ok(race);
  for (const [locale, expectedLabels] of [
    ['sl', ['Štart odraslih tekov', 'Štart otroških tekov']],
    ['en', ['Adult races start', "Children's races start"]]
  ]) {
    const map = buildEditionMultiStartMapLinks(race, locale);
    assert.ok(map);
    assert.equal(map.sourceUrl, 'https://www.kraskimaraton.si/prizorisce/');
    assert.deepEqual(map.links.map(link => link.role), ['adult_start', 'youth_start']);
    assert.deepEqual(map.links.map(link => link.label), expectedLabels);
    assert.deepEqual(map.links.map(link => new URL(link.url).searchParams.get('query')),
      ['45.7061058,13.8700391', '45.7060532,13.8694383']);
    assert.ok(map.links.every(link => new URL(link.url).origin === 'https://www.google.com'));
    // This pilot must not modify DEV-056's approximate Finder reference.
    assert.equal(buildNearbyMapLink(race, index, locale).label,
      locale === 'sl' ? 'Približna lokacija' : 'Approximate location');
  }
  assert.equal(buildEditionMultiStartMapLinks({...race, row:'23'}, 'sl'), null);
});

test('2027 multi-start profile links fail closed on identity drift or incomplete/unsafe evidence', () => {
  const race = events.find(e => e.year === '2027' && e.row === '22');
  for (const change of [
    {year:'2026'}, {row:'222'}, {date:'2027-03-22'},
    {naziv_prireditve:'Drug tek'}, {place:'Drug kraj'}, {region:'Goriška'},
    {date:undefined}, {naziv_prireditve:undefined}
  ]) assert.equal(buildEditionMultiStartMapLinks({...race,...change}, 'sl'), null);
  const entry = EDITION_MULTI_START_MAP[0];
  for (const changed of [
    {...entry, sourceUrl:'http://www.kraskimaraton.si/prizorisce/'},
    {...entry, sourceCheckedOn:'not-a-date'},
    {...entry, starts:[entry.starts[0]]},
    {...entry, starts:[entry.starts[0], {...entry.starts[1],role:'adult_start'}]},
    {...entry, starts:[entry.starts[0], {...entry.starts[1],role:'other_start'}]},
    {...entry, starts:[{...entry.starts[0],role:'staff_start'}, {...entry.starts[1],role:'service_start'}]},
    {...entry, starts:[entry.starts[0], {...entry.starts[1],latitude:entry.starts[0].latitude,longitude:entry.starts[0].longitude}]},
    {...entry, starts:[entry.starts[0], {...entry.starts[1],latitude:91}]},
    {...entry, starts:[entry.starts[0], {...entry.starts[1],labelEn:''}]}
  ]) assert.equal(buildEditionMultiStartMapLinks(race, 'sl', [changed]), null);
  assert.equal(buildEditionMultiStartMapLinks(race, 'sl', [entry,entry]), null);
  assert.equal(buildEditionMultiStartMapLinks(race, 'sl', []), null);
});

test('Tek z Burjo 2027 links the two roadbook maps without assigning a Finder point', () => {
  const race = { year: '2027', row: '87', date: '2027-01-09', naziv_prireditve: 'Tek z Burjo 2027',
    place: 'Tržaški zaliv (IT/SI)', region: 'Obalno-kraška' };
  const pdf = 'https://www.s1trail.com/wp-content/uploads/2026/12/roadbook-corsa-della-bora-2027-en.pdf';
  for (const locale of ['sl', 'en']) {
    const map = buildEditionMultiStartMapLinks(race, locale);
    assert.deepEqual(map.links.map(link => link.url), [pdf + '#page=9', pdf + '#page=13']);
    assert.match(map.links[0].label, locale === 'sl' ? /Sobota.*ultra.*Piazza della Borsa, Trst/ : /Saturday.*ultra.*Piazza della Borsa, Trieste/);
    assert.match(map.links[1].label, locale === 'sl' ? /Nedelja.*Bora Village, PortoPiccolo/ : /Sunday.*Bora Village, PortoPiccolo/);
    assert.equal(query(buildNearbyMapLink(race, index, locale)), [race.place, race.region].join(', '));
    for (const key of Object.keys(race)) {
      for (const value of [undefined, 'changed']) {
        assert.equal(buildEditionMultiStartMapLinks({...race, [key]: value}, locale), null);
      }
    }
  }
  const entry = EDITION_MULTI_START_MAP.find(item => item.year === race.year && item.masterRow === 87);
  const [sat, sun] = entry.starts;
  for (const change of [
    {sourceUrl: 'http://example.org/book.pdf'}, {sourceUrl: pdf + '#page=1'},
    {starts: [sat]}, {starts: [sun, sat]}, {starts: [sat, {...sun, page: 9}]},
    {starts: [sat, {...sun, page: 0}]}, {starts: [sat, {...sun, labelSl: ''}]}
  ]) assert.equal(buildEditionMultiStartMapLinks(race, 'sl', [{...entry, ...change}]), null);
});


test('DEV-066: verified arrival navigation is edition-bound, bilingual and not a start pin', () => {
  assert.deepEqual(EDITION_ARRIVAL_POINTS.map(point => point.masterRow), [274,60,65,103,19,43,44,45,51,52,53,54,55,56,97,98]);
  const liveIdentityFixtures = [
    {year:'2026',row:'274',date:'2026-12-31',naziv_prireditve:'Silvestrski tek',place:'Ravne na Koroškem',region:'Koroška'},
    {year:'2027',row:'60',date:'2027-01-03',naziv_prireditve:'KZTL 2026/27 – Krvavec (2. krog)',place:'Krvavec',region:'Gorenjska'},
    {year:'2027',row:'65',date:'2027-02-07',naziv_prireditve:'KZTL 2026/27 – Krvavec (3. krog)',place:'Krvavec',region:'Gorenjska'},
    {year:'2027',row:'103',date:'2027-01-17',naziv_prireditve:'Mozirska liga na Mozirsko kočo 2026/27 – zaključni krog',place:'Žekovec (Mozirska koča)',region:'Savinjska'},
    {year:'2027',row:'19',date:'2027-03-07',naziv_prireditve:'4. Trail po kraških klancih 2027',place:'Križ pri Sežani',region:'Obalno-kraška'},
    {year:'2027',row:'43',date:'2027-03-19',naziv_prireditve:'Markoton Backyard Ultra 2027',place:'Bukovci (Markovci)',region:'Podravska'},
    {year:'2027',row:'44',date:'2027-03-27',naziv_prireditve:'Najnaj21 2027',place:'Sv. Andrej',region:'Gorenjska'},
    {year:'2027',row:'45',date:'2027-04-24',naziv_prireditve:'Markoton 2027',place:'Markovci',region:'Podravska'},
    {year:'2027',row:'51',date:'2027-01-03',naziv_prireditve:'SZTL 2026/2027 – 5. etapa: Plevno',place:'Žalec',region:'Savinjska'},
    {year:'2027',row:'52',date:'2027-01-17',naziv_prireditve:'SZTL 2026/2027 – 6. etapa: Mali krog kontra',place:'Žalec',region:'Savinjska'},
    {year:'2027',row:'53',date:'2027-02-07',naziv_prireditve:'SZTL 2026/2027 – 7. etapa: Veliki krog kontra',place:'Žalec',region:'Savinjska'},
    {year:'2027',row:'54',date:'2027-02-21',naziv_prireditve:'SZTL 2026/2027 – 8. etapa: Rinka kontra',place:'Žalec',region:'Savinjska'},
    {year:'2027',row:'55',date:'2027-03-07',naziv_prireditve:'SZTL 2026/2027 – 9. etapa: Plevno kontra',place:'Žalec',region:'Savinjska'},
    {year:'2027',row:'56',date:'2027-03-21',naziv_prireditve:'SZTL 2026/2027 – 10. etapa: Vrbensko jezero kontra',place:'Žalec',region:'Savinjska'},
    {year:'2027',row:'97',date:'2027-01-17',naziv_prireditve:'Tek od meje do meje',place:'Sečovlje–Lazaret',region:'Obalno-kraška'},
    {year:'2027',row:'98',date:'2027-04-04',naziv_prireditve:'Pohorski kerlc',place:'Maribor',region:'Podravska'}
  ];
  const expectedQueries = new Map([
    [274,'46.5435779,14.9706729'],
    [60,'46.2849476,14.4959366'],[65,'46.2849476,14.4959366'],[103,'46.3559778,14.9317608'],
    [19,'45.742036084511376,13.863233554890634'],
    [43,'46.379842,15.9634875'],
    [44,'46.1364073,14.3031364'],
    [45,'46.379842,15.9634875'],
    [51,'46.2554061,15.1635719'],
    [52,'46.2554061,15.1635719'],
    [53,'46.2554061,15.1635719'],
    [54,'46.2554061,15.1635719'],
    [55,'46.2554061,15.1635719'],
    [56,'46.2554061,15.1635719'],
    [97,'45.4763747,13.6183244'],
    [98,'46.5321082,15.6025039']
  ]);
  for (const race of liveIdentityFixtures) {
    const point = EDITION_ARRIVAL_POINTS.find(p => p.masterRow === Number(race.row));
    assert.ok(point);
    for (const locale of ['sl','en']) {
      const result = buildEditionArrivalMapLink(race,locale);
      assert.equal(result.kind,'arrival');
      assert.equal(result.label,locale==='sl'?'Potrjena točka prihoda':'Verified arrival point');
      assert.match(result.notice,locale==='sl'?/To ni natančno izmerjena štartna črta/:/not a surveyed start line/);
      assert.equal(query(result),expectedQueries.get(point.masterRow));
      assert.equal(new URL(result.url).origin,'https://www.google.com');
      assert.deepEqual(buildNearbyMapLink(race,index,locale),result);
      assert.equal(buildEditionMultiStartMapLinks(race,locale),null);
    }
    const finderPoint=index.find(location=>location.year===race.year&&location.masterRow===point.masterRow);
    if(point.masterRow===103) assert.equal(finderPoint,undefined);
    else if (finderPoint) assert.notEqual(finderPoint.precision,'start');
    for (const key of Object.keys(race)) {
      for (const value of [undefined,'changed']) {
        assert.equal(buildEditionArrivalMapLink({...race,[key]:value},'sl'),null);
      }
    }
    assert.equal(buildEditionArrivalMapLink(race,'sl',[point,point]),null);
    for(const change of [{latitude:91},{longitude:181},{sourceUrl:'javascript:alert(1)'},{venueSourceUrl:'http://example.org'},{labelEn:''},{sourceCheckedOn:'not-a-date'}]){
      assert.equal(buildEditionArrivalMapLink(race,'sl',[{...point,...change}]),null);
    }
  }
});

test('DEV-066: start, arrival, approximate, course and distance icons are distinct and decorative', () => {
  const icons = ['start','location','location-approximate','route','distances'].map(renderActionIcon);
  assert.equal(new Set(icons).size,5);
  for(const icon of icons){
    assert.match(icon,/aria-hidden="true"/);
    assert.match(icon,/focusable="false"/);
    assert.match(icon,/stroke="currentColor"/);
  }
  assert.match(icons[2],/stroke-dasharray/);
});
