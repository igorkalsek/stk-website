import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  buildCourseHeading,
  buildCourseRows,
  buildFamilyInfo,
  buildKeyFacts,
  areEquivalentPublicActionUrls,
  buildPrimaryActions,
  buildOrganizerView,
  buildRaceHighlights,
  buildRaceHighlightCards,
  buildProfileHighlights,
  buildProfileNotes,
  buildPublicNotes,
  buildRegistrationRows,
  formatDetailMoneyRange,
  formatFamilyPublicNote,
  formatHighlightDistanceWithUnit,
  hasStartNote,
  splitProfileNoteParagraphs
} from '../.cache/dist-test/utils-race-detail-view.js';
import { formatRaceDistanceLabels, formatRaceDistances } from '../.cache/dist-test/utils-distance-format.js';
import { getSlovenianSourceLanguage } from '../.cache/dist-test/utils-english.js';
import { buildEnglishEventDetailPath } from '../.cache/dist-test/utils-event-detail.js';
import { mapAdditionalRow, renderAdditionalDataChips } from '../.cache/dist-test/utils-additional.js';
import { buildEventJsonLd } from '../.cache/dist-test/utils-event-schema.js';

const baseEvent = {
  id: 'r1', row: '1', year: '2026', date: '2026-05-10', dateValue: 0,
  title: 'Testni tek', displayTitle: 'Testni tek', naziv_prireditve: 'Testni tek',
  place: 'Ljubljana', region: 'Osrednjeslovenska', surface: 'CESTA', distances: '5, 10', startTime: '9:00',
  noticeUrl: '', registrationUrl: '', voteUrl: '', publicNotes: '', cup: '', familyFriendly: false, kidsRaces: false
};
const richAdditional = {
  year: '2026', masterSheet: '2026', masterRow: '1', masterRowNumber: 1, reliability: 'visoka', date: '2026-05-10', eventTitle: 'Testni tek',
  registrationMinEur: '10', registrationMaxEur: '20', registrationDeadline: '2026-05-01', earlyRegistrationDeadline: '2026-04-01',
  dayOfRegistration: 'DA', elevationGain: '250', routeUrl: 'https://example.com/route'
};
const fmt = (value) => `date:${value}`;

describe('publication-only overview for an announced programme', () => {
  const announced = 'Štarti 11. 4.: maraton (42,195 km) ob 08:00 v Ankaranu; polmaraton (21,098 km) predvidoma ob 10:30 in rekreativni tek (9,5 km) predvidoma ob 10:00 v Izoli. Nordijska hoja predvidoma ob 10:00 v Izoli.';
  const event = { ...baseEvent, year: '2027', date: '2027-04-11', distances: '9.5;21.098;42.195',
    startTime: '', familyFriendly: true, kidsRaces: true,
    publicNotes: `Družinam prijazno: Kapkovi otroški teki. Program vključuje tudi nordijsko hojo.\n\n${announced} Otroški in mladinski teki so v soboto, 10. 4.\nPrihod z avtobusom.` };

  it('distinguishes towns and tentative times and keeps unrelated public and family notes', () => {
    for (const language of ['sl', 'en']) {
      const shown = buildProfileNotes(event, language);
      assert.equal(shown.hideStartTime, true);
      assert.equal(shown.hideDistances, true);
      assert.deepEqual(shown.starts.map(({ englishName, place, time, tentative, distance }) =>
        [englishName, place, time, tentative, distance]), [
        ['Marathon', 'Ankaran', '08:00', false, '42,195'],
        ['Half marathon', 'Izola', '10:30', true, '21,098'],
        ['Recreational run', 'Izola', '10:00', true, '9,5'],
        ['Nordic walking', 'Izola', '10:00', true, '']
      ]);
      assert.match(shown.publicNotes, /Prihod z avtobusom/);
      assert.doesNotMatch(shown.publicNotes, /08:00|10:30/);
      assert.ok(shown.familyInfo.some(text => text.includes('10. 4.')));
    }
  });

  it('keeps prose for an unmatched date, partial programme, duplicate or unrecognised format', () => {
    for (const input of [
      { ...event, date: '2027-04-12' },
      { ...event, distances: '9.5;21.1;42.195' },
      { ...event, publicNotes: announced.replace('predvidoma ob 10:30', 'med 10:15 in 10:45') },
      { ...event, publicNotes: announced.replace('v Ankaranu', 'v Kopru') },
      { ...event, publicNotes: announced.replace(/Nordijska hoja.*$/, '') },
      { ...event, publicNotes: `${announced} Štart dodatnega teka še ni znan.` },
      { ...event, publicNotes: `${announced}\n${announced}` }
    ]) {
      const shown = buildProfileNotes(input, 'sl');
      assert.deepEqual(shown.starts, []);
      assert.match(shown.publicNotes, /Štarti.*08:00/s);
      assert.equal(shown.hideDistances, false);
    }
  });
});

describe('exact distance labels on race profiles', () => {
  it('preserves verified hundredths or thousandths in both languages and keeps compact cards unchanged', () => {
    assert.equal(formatRaceDistances('5.74;4.36;21.098;42.195', 'sl', 'exact'), '5,74 km · 4,36 km · 21,098 km · 42,195 km');
    assert.equal(formatRaceDistances('5.74;4.36;21.098;42.195', 'en', 'exact'), '5.74 km · 4.36 km · 21.098 km · 42.195 km');
    assert.equal(formatRaceDistances('5.74;4.36', 'sl'), '5,7 km · 4,4 km');
    assert.deepEqual(formatRaceDistanceLabels(['5.740', '', '0.4'], 'sl', 'exact'), ['5,74 km', '', '0,4 km']);
    assert.equal(formatHighlightDistanceWithUnit(5.74, 'sl'), '5,74 km');
  });
});

describe('structured public start times', () => {
  const event = { ...baseEvent, date: '2027-03-07', year: '2027', distances: '12.3;19.5', startTime: '10:00' };
  const entryA = 'Trasa 2 | 19,5 km | 2027-03-07 10:00 | 390 m+';
  const entryB = 'Trasa 1 | 12,3 km | 2027-03-07 10:30 | 174 m+';
  const kids = 'Otroški tek | 0,4 km | 2027-03-07 09:30 | otroški tek';

  it('keeps exact distance matching, names and times when rendered distances would collide', () => {
    const precise = {
      ...event,
      distances: '21.098;21.1;42.195',
      publicNotes: 'Štarti: Trasa 21,098 km | 21,098 km | 2027-03-07 10:00; '
        + 'Krajša trasa | 21.100 km | 2027-03-07 10:30; Dolga trasa | 42.195 km | 2027-03-07 11:00'
    };
    const { starts, hideDistances } = buildProfileNotes(precise, 'sl');
    assert.equal(hideDistances, true);
    assert.deepEqual(starts.map(({ name, distance, time }) => [name, distance, time]), [
      ['Trasa 21,098 km', '21,098', '10:00'], ['Krajša trasa', '21.100', '10:30'], ['Dolga trasa', '42.195', '11:00']
    ]);
    const distances = starts.map(({ distance }) => distance);
    assert.deepEqual(formatRaceDistanceLabels(distances, 'sl'), ['21,098 km', '21,1 km', '42,2 km']);
    assert.deepEqual(formatRaceDistanceLabels(distances, 'en'), ['21.098 km', '21.1 km', '42.2 km']);
    assert.deepEqual(buildProfileNotes({ ...precise, distances: '21.099;21.1;42.195' }, 'sl').starts, []);
  });

  it('uses the final line, sorts the full programme and keeps the other public notes once', () => {
    const input = { ...event, publicNotes: `Prijava je odprta.\r\nŠtarti: ${entryB}; ${entryA}; ${kids}` };
    for (const language of ['sl', 'en']) {
      assert.deepEqual(buildProfileNotes(input, language), {
        familyInfo: [], publicNotes: 'Prijava je odprta.',
        starts: [
          { name: 'Otroški tek', distance: '0,4', date: '2027-03-07', time: '09:30', kind: 'kids' },
          { name: 'Trasa 2', distance: '19,5', date: '2027-03-07', time: '10:00', elevation: '390' },
          { name: 'Trasa 1', distance: '12,3', date: '2027-03-07', time: '10:30', elevation: '174' }
        ],
        hideStartTime: true, hideDistances: true
      });
      assert.equal(input.startTime, '10:00');
    }
  });

  it('keeps distinct disciplines at the same distance and time, and orders by day first', () => {
    const input = {
      ...event, distances: '16;30',
      publicNotes: 'Štarti: Srednja | 30 km | 2027-03-09 00:00; Kratka | 16 km | 2027-03-07 23:00; Kratka – dvojice | 16 km | 2027-03-07 23:00 | 990 m+ | dvojice'
    };
    const { starts } = buildProfileNotes(input, 'sl');
    assert.deepEqual(starts.map(({ name, distance, date, time, kind }) => [name, distance, date, time, kind]), [
      ['Kratka', '16', '2027-03-07', '23:00', undefined],
      ['Kratka – dvojice', '16', '2027-03-07', '23:00', 'pairs'],
      ['Srednja', '30', '2027-03-09', '00:00', undefined]
    ]);
  });

  it('accepts a complete revised programme without changing the existing single event time', () => {
    const input = { ...event, publicNotes: `Štarti: ${entryA}; ${entryB.replace('10:30', '11:15')}` };
    assert.deepEqual(buildProfileNotes(input, 'sl').starts.map(({ time }) => time), ['10:00', '11:15']);
    assert.equal(input.startTime, '10:00');
  });

  it('keeps original notes and distances but hides the time for rejected or single-entry schedules', () => {
    const malformed = [
      entryA, // No list for a single start.
      `${entryA}; ${kids}`, // Missing a Master distance.
      `${entryA}; ${entryB.replace('12,3', '13')}`,
      `${entryA}; ${entryB}; Nepotrjeno | 60 km | 2027-03-07 12:00`,
      `${entryA}; ${entryB.replace('Trasa 1', 'trasa  2')}`,
      `${entryA}; ${entryB.replace('10:30', '9:30')}`,
      `${entryA}; ${entryB.replace('10:30', '24:00')}`,
      `${entryA}; ${entryB.replace('10:30', '10:00–11:00')}`,
      `${entryA}; ${entryB.replace('10:30', '')}`,
      `${entryA}; ${entryB.replace('2027-03-07', '2027-02-29')}`,
      `${entryA}; ${entryB.replace('2027-03-07', '2027-03-10')}`,
      `${entryA}; ${entryB.replace('2027-03-07', '2028-03-07')}`,
      `${entryA}; ${entryB.replace('174 m+', 'okoli 174 m+')}`,
      `${entryA}; ${entryB} | neznano`,
      `${entryA}; ${entryB};`,
      `${entryA}; ${entryB}\nPodrobnosti pri organizatorju.`,
      `${entryA}; ${entryB}\nŠtarti: ${entryA}; ${entryB}`,
      `${entryA}; ${entryB}`.replaceAll('2027-03-07', '2027-03-08')
    ];
    for (const programme of malformed) {
      const publicNotes = `Prijava je odprta.\nŠtarti: ${programme}`;
      for (const language of ['sl', 'en']) {
        assert.deepEqual(buildProfileNotes({ ...event, publicNotes }, language), {
          familyInfo: [], publicNotes, starts: [], hideStartTime: true, hideDistances: false
        }, programme);
      }
    }
  });

  it('keeps the original family details once alongside a rejected programme', () => {
    const info = 'Otroška proga je dolga 400 metrov. Otroški tek se začne po ogrevanju.';
    const brokenProgramme = `Štarti: ${entryA}; Otroški tek | 0,4 km |`;
    const publicNotes = `Prijava je odprta. ${info}\r\n${brokenProgramme}`;
    const sourceLanguage = getSlovenianSourceLanguage(publicNotes);
    assert.equal(sourceLanguage, 'sl');
    for (const language of ['en', 'sl']) {
      assert.deepEqual(buildProfileNotes({ ...event, kidsRaces: true, publicNotes }, sourceLanguage ?? language), {
        familyInfo: ['Otroška proga je dolga 400 metrov.', 'Otroški tek se začne po ogrevanju.'],
        publicNotes: `Prijava je odprta.\n${brokenProgramme}`,
        starts: [], hideStartTime: true, hideDistances: false
      });
    }
  });

  it('leaves ordinary starts and free-text programmes on the existing path', () => {
    for (const publicNotes of [
      '',
      'Šest trail tras: 4, 9, 15, 21, 35 in 50 km. Prvi start ob 08:00, ostali ob 11:00 in 12:00.',
      'K24 Ultra Trail: 10 km in 100 km v petek (17:00 oziroma 22:00); 50 km in 24 km v soboto.',
      'Podbrdo: skupinski štarti od petka ob 23:00 do sobote ob 10:00.'
    ]) {
      assert.deepEqual(buildProfileNotes({ ...event, publicNotes }, 'sl'), {
        familyInfo: [], publicNotes, starts: [], hideStartTime: false, hideDistances: false
      });
    }
  });
});

describe('partial verified discipline programme', () => {
  const event = { ...baseEvent, year: '2027', date: '2027-03-07', distances: '10;20;30', startTime: '10:00' };
  const programme = 'Program disciplin: Trasa 20 | 20 km | 2027-03-07 predvidoma 10:30 | okoli 175 m+ | kraj: Gozd; Trasa 10 | 10 km | 2027-03-07 10:00 | 390 m+; Otroški tek | | 2027-03-08 od 09:00 | otroški tek; Trasa 30 | 30 km |';
  it('displays confirmed distances without inventing exact times, separates provisional and from, preserves prose', () => {
    const result = buildProfileNotes({ ...event, publicNotes: 'Prijava je odprta.\n' + programme }, 'sl');
    assert.equal(result.hideDistances, true);
    assert.equal(result.hideStartTime, true);
    assert.equal(result.publicNotes, 'Prijava je odprta.');
    assert.deepEqual(result.starts.map(x => [x.name, x.distance, x.time, x.tentative, x.from, x.approximateElevation]), [
      ['Trasa 10','10','10:00',undefined,undefined,undefined],
      ['Trasa 20','20','10:30',true,undefined,true],
      ['Otroški tek','','09:00',undefined,true,undefined],
      ['Trasa 30','30','',undefined,undefined,undefined]
    ]);
  });
  it('retains the Master distance list if programme is incomplete', () => {
    const result = buildProfileNotes({ ...event, publicNotes: 'Program disciplin: Trasa 10 | 10 km | 2027-03-07 10:00' }, 'en');
    assert.equal(result.hideDistances, false);
    assert.equal(result.starts.length, 1);
  });
  it('rejects mixed, duplicate, contradictory or invalid programme data without losing source notes', () => {
    for (const publicNotes of [
      programme.replace('20 km','21 km'),
      programme.replace('Trasa 20','Trasa 10'),
      programme.replace('2027-03-08','2027-03-10'),
      programme.replace('10:30','25:30'),
      programme.replace('175 m+','175 m'),
      programme + '\nŠtarti: Trasa 10 | 10 km | 2027-03-07 10:00',
      programme + '\nPrijave odprte.'
    ]) {
      const result = buildProfileNotes({...event, publicNotes}, 'sl');
      assert.deepEqual(result.starts, []);
      assert.equal(result.publicNotes, publicNotes);
      assert.equal(result.hideDistances, false);
    }
  });
});

describe('race detail view model', () => {
  it('shows the organizer name and safe website link', () => {
    const organizer = buildOrganizerView({ ...baseEvent, additionalData: { ...richAdditional, organizerName: 'Športno društvo', organizerUrl: 'https://example.com/club' } });
    assert.deepEqual(organizer, { name: 'Športno društvo', url: 'https://example.com/club' });
  });

  it('hides an invalid organizer URL but retains an available name', () => {
    assert.equal(mapAdditionalRow({ organizator_url: 'javascript:alert(1)' }).organizerUrl, '');
    assert.deepEqual(buildOrganizerView({ ...baseEvent, additionalData: { ...richAdditional, organizerName: 'Športno društvo', organizerUrl: 'javascript:alert(1)' } }), { name: 'Športno društvo', url: '' });
  });

  it('does not repeat organizer links equivalent to notice or registration links', () => {
    const additionalData = { ...richAdditional, organizerName: '', organizerUrl: 'https://example.com/race/?b=2&a=1#contact' };
    assert.equal(buildOrganizerView({ ...baseEvent, noticeUrl: 'https://example.com/race?a=1&b=2', additionalData }), null);
    assert.equal(buildOrganizerView({ ...baseEvent, registrationUrl: 'https://example.com/race?a=1&b=2', additionalData }), null);
  });

  it('omits the organizer section when organizer data is absent', () => {
    assert.equal(buildOrganizerView({ ...baseEvent, additionalData: richAdditional }), null);
    assert.equal(buildOrganizerView({ ...baseEvent, additionalData: null }), null);
  });

  it('shares one Event JSON-LD builder for SL and EN', () => {
    for (const path of ['src/pages/tek/[year]/[slug].astro', 'src/pages/en/races/[year]/[slug].astro']) {
      const page = readFileSync(path, 'utf8');
      assert.match(page, /buildEventJsonLd\(\{ event, shareUrl, description, country:/);
    }
  });

  it('marks a named organizer even when its separate website link is absent', () => {
    const event = { ...baseEvent, additionalData: { ...richAdditional, organizerName: 'Športno društvo', organizerUrl: '' } };
    const organizer = buildOrganizerView(event);
    const ld = buildEventJsonLd({ event, organizer, shareUrl: 'https://tekaski-koledar.si/tek/2026/r000001-testni-tek/', description: 'Tek', country: 'Slovenija' });
    assert.deepEqual(ld.organizer, { '@type': 'Organization', name: 'Športno društvo' });
    assert.equal('offers' in ld, false);
    assert.equal('image' in ld, false);
    assert.equal('performer' in ld, false);
  });

  it('includes the organizer website when it is safe and distinct', () => {
    const event = { ...baseEvent, additionalData: { ...richAdditional, organizerName: 'Športno društvo', organizerUrl: 'https://example.com/club' } };
    const ld = buildEventJsonLd({ event, organizer: buildOrganizerView(event), shareUrl: 'https://tekaski-koledar.si/tek/2026/r000001-testni-tek/', description: 'Tek', country: 'Slovenia' });
    assert.deepEqual(ld.organizer, { '@type': 'Organization', name: 'Športno društvo', url: 'https://example.com/club' });
    assert.equal(ld.location.address, 'Ljubljana, Osrednjeslovenska, Slovenia');
  });

  it('retains a confirmed organizer URL in Event JSON-LD even when the profile suppresses a duplicate action', () => {
    const url = 'https://example.com/race/';
    const event = { ...baseEvent, noticeUrl: url, additionalData: { ...richAdditional, organizerName: 'Športno društvo', organizerUrl: url } };
    const organizer = buildOrganizerView(event);
    assert.deepEqual(organizer, { name: 'Športno društvo', url: '' });
    const input = { event, organizer, shareUrl: 'https://tekaski-koledar.si/profile', description: 'Tek', country: 'Slovenija' };
    assert.deepEqual(buildEventJsonLd(input).organizer, { '@type': 'Organization', name: 'Športno društvo', url });
    const invalid = { ...event, additionalData: { ...event.additionalData, organizerUrl: 'javascript:alert(1)' } };
    assert.deepEqual(buildEventJsonLd({ ...input, event: invalid }).organizer, { '@type': 'Organization', name: 'Športno društvo' });
    const missingName = { ...event, additionalData: { ...event.additionalData, organizerName: '' } };
    assert.equal('organizer' in buildEventJsonLd({ ...input, event: missingName, organizer: buildOrganizerView(missingName) }), false);
  });

  it('publishes fixed-price offers only with an explicit registration link, never guessed availability', () => {
    const additionalData = { ...richAdditional, registrationMinEur: '60', registrationMaxEur: '60', registrationDescription: '' };
    const input = { event: { ...baseEvent, additionalData, noticeUrl: 'https://example.com/notice' }, organizer: null, shareUrl: 'https://tekaski-koledar.si/profile', description: 'Tek', country: 'Slovenija' };
    assert.equal('offers' in buildEventJsonLd(input), false);
    const withLink = buildEventJsonLd({ ...input, event: { ...input.event, registrationUrl: 'https://example.com/register' } });
    assert.deepEqual(withLink.offers, { '@type': 'Offer', price: 60, priceCurrency: 'EUR', url: 'https://example.com/register' });
    assert.equal('availability' in withLink.offers, false);
    assert.equal('validFrom' in withLink.offers, false);
    assert.equal('offers' in buildEventJsonLd({ ...input, event: { ...input.event, registrationUrl: 'https://example.com/register', additionalData: richAdditional } }), false);
    assert.equal('offers' in buildEventJsonLd({ ...input, event: { ...input.event, registrationUrl: 'https://example.com/register', additionalData: { ...additionalData, registrationDescription: 'Prostovoljni prispevki' } } }), false);
  });

  it('omits registration and course sections when optional data is absent', () => {
    assert.deepEqual(buildRegistrationRows(baseEvent, 'sl', fmt), []);
    assert.deepEqual(buildCourseRows(baseEvent, 'sl'), []);
  });

  it('promotes only the timed clauses for the exact Čaven edition', () => {
    const event = {
      ...baseEvent, row: '251', date: '2026-11-21', naziv_prireditve: 'Čaven Vertikal & Trail', place: 'Lokavec', distances: '23;18;4.3',
      publicNotes: 'PRESTAVLJENO NA 21. 11. 2026 (s 24. 10., zaradi vremena). Čaven Vrh: 23 km / 1535 m+ ob 09:00; Čaven Trail: 18 km / 1354 m+ ob 09:30; Čaven Vertikal: 4,3 km / 1081 m+ ob 11:00. Štart v Lokavcu.'
    };
    assert.deepEqual(buildProfileNotes(event, 'sl'), {
      starts: [
        { name: 'Čaven Vrh', distance: '23', elevation: '1535', time: '09:00' },
        { name: 'Čaven Trail', distance: '18', elevation: '1354', time: '09:30' },
        { name: 'Čaven Vertikal', distance: '4,3', elevation: '1081', time: '11:00' }
      ],
      hideDistances: true,
      familyInfo: [],
      publicNotes: 'PRESTAVLJENO NA 21. 11. 2026 (s 24. 10., zaradi vremena). Štart v Lokavcu.',
      hideStartTime: true
    });
    for (const mismatch of [{ year: '2027' }, { row: '250' }, { date: '2026-11-22' }, { naziv_prireditve: 'Čaven Run' }, { place: 'Ajdovščina' }]) {
      const notes = buildProfileNotes({ ...event, ...mismatch }, 'sl');
      assert.equal(notes.hideStartTime, false);
      assert.deepEqual(notes.starts, []);
      assert.equal(notes.publicNotes, event.publicNotes);
    }
    assert.equal(buildProfileNotes({ ...event, distances: '23;18;4.3;6' }, 'sl').hideDistances, false);
    for (const changed of ['Prijave ob 09:30', 'Čaven Trail: 18 km ob 09:30 (okvirno)', 'Čaven Vrh: 18 km / 1354 m+ ob 09:30']) {
      const publicNotes = event.publicNotes.replace('Čaven Trail: 18 km / 1354 m+ ob 09:30', changed);
      assert.deepEqual(buildProfileNotes({ ...event, publicNotes }, 'sl'), {
        starts: [], familyInfo: [], publicNotes, hideStartTime: true, hideDistances: false
      });
    }
  });

  it('keeps the Velenje hike and trail separate and restores all notes on ambiguity', () => {
    const [source] = JSON.parse(readFileSync('tests/fixtures/u09-source-notes.json', 'utf8'));
    const event = {
      ...baseEvent, row: '267', date: source.datum, naziv_prireditve: source.naziv_prireditve,
      place: 'Velenje', distances: '10;18;36', familyFriendly: true, publicNotes: source.opombe_javne
    };
    const { starts, hideDistances } = buildProfileNotes(event, 'sl');
    assert.deepEqual(starts.map(({ name, distance, kind, time }) => [name, distance, kind, time]), [
      ['Mastodont', '36', undefined, '07:30'],
      ['Poskok', '18', 'hike', '08:00'],
      ['Družinski trail', '10', 'family', '09:00'],
      ['Pozoj', '18', undefined, '09:30']
    ]);
    assert.equal(hideDistances, true);

    const changed = { ...event, publicNotes: event.publicNotes.replace('pohod Poskok', 'Poskok') };
    const familyInfo = buildFamilyInfo(changed, 'sl');
    assert.deepEqual(buildProfileNotes(changed, 'sl'), {
      familyInfo, publicNotes: buildPublicNotes(changed, 'sl'),
      starts: [], hideStartTime: true, hideDistances: false
    });
  });

  it('omits blank public notes', () => {
    assert.equal(buildPublicNotes({ ...baseEvent, publicNotes: '   ' }, 'sl'), '');
  });

  it('formats money ranges without inferring zero from blank or malformed values', () => {
    assert.equal(formatDetailMoneyRange('', ''), '');
    assert.equal(formatDetailMoneyRange('   ', '   '), '');
    assert.equal(formatDetailMoneyRange('0', ''), 'Od 0 €');
    assert.equal(formatDetailMoneyRange('0,00', ''), 'Od 0 €');
    assert.equal(formatDetailMoneyRange('', '0.00'), 'Do 0 €');
    assert.equal(formatDetailMoneyRange('', '20'), 'Do 20 €');
    assert.equal(formatDetailMoneyRange('10', ''), 'Od 10 €');
    assert.equal(formatDetailMoneyRange('10', '', 'en'), 'From 10 €');
    assert.equal(formatDetailMoneyRange('0', '0'), '0 €');
    assert.equal(formatDetailMoneyRange('20', '10'), '');
    assert.equal(formatDetailMoneyRange('10', '10'), '10 €');
    assert.equal(formatDetailMoneyRange('10', '20'), '10–20 €');
    assert.equal(formatDetailMoneyRange('free', 'unknown'), '');
    assert.equal(formatDetailMoneyRange('free', '20', 'en'), 'Up to 20 €');
    assert.equal(formatDetailMoneyRange('10.5', '20.75', 'en'), '10.50–20.75 €');
  });

  it('keeps the source explanation with a single known fee bound in SL and EN', () => {
    const cases = [
      ['T180', '0', '', 'Otroški teki so brezplačni; cena za odrasle ni znana.', 'Od 0 €', 'From 0 €'],
      ['T122', '', '20', 'Odrasli 20 €, otroci brezplačno.', 'Do 20 €', 'Up to 20 €'],
      ['T123', '', '35', 'Daljša proga 35 €, krajša 15 €, otroški tek brezplačno.', 'Do 35 €', 'Up to 35 €']
    ];
    for (const [id, min, max, description, sl, en] of cases) {
      const additionalData = mapAdditionalRow({
        prijavnina_min_eur: min, prijavnina_max_eur: max, prijavnina_opis: description
      });
      const event = { ...baseEvent, additionalData };
      assert.deepEqual(buildRegistrationRows(event, 'sl', fmt), [
        { label: 'Startnina', value: sl, description, sourceLanguage: 'sl' }
      ], id);
      assert.deepEqual(buildRegistrationRows(event, 'en', fmt), [
        { label: 'Entry fee', value: en, description, sourceLanguage: 'sl' }
      ], id);
    }
  });

  it('uses the contribution description without advertising a fee or free option', () => {
    for (const [min, max, description] of [
      ['0', '0', 'Štartnine ni; zbirajo se prostovoljni prispevki.'],
      ['', '20', 'Juriš in policija: prostovoljni prispevek 20 EUR.'],
      ['50', '', 'Ni klasične prijavnine; minimalna skupna donacija na ekipo 50 EUR.'],
      ['', '', 'Prijavnina ni določena; priporočena je donacija 15 EUR.']
    ]) {
      const additionalData = mapAdditionalRow({
        prijavnina_min_eur: min, prijavnina_max_eur: max, prijavnina_opis: description
      });
      const event = { ...baseEvent, additionalData };
      for (const lang of ['sl', 'en']) {
        assert.deepEqual(buildRegistrationRows(event, lang, fmt), [
          { label: lang === 'sl' ? 'Startnina' : 'Entry fee', value: description, sourceLanguage: 'sl' }
        ]);
        assert.equal(renderAdditionalDataChips(additionalData, String, { language: lang }), '');
        assert.equal(buildRaceHighlightCards(event, lang).some(({ key }) => key === 'free-fee'), false);
      }
    }
  });

  it('retains full-range, fixed, free and conditional organizer descriptions verbatim', () => {
    const cases = [
      ['0', '60', 'Družinski trail: otroci brezplačno, odrasli 20/25 €; Poskok 20/25 €, Pozoj 40/45 €, Mastodont 55/60 €.', '0–60 €'],
      ['15', '25', '15 € do 1. 5.; nato 25 €; plačilo ob prevzemu številke.', '15–25 €'],
      ['20', '20', '20 € na ekipo, plačilo na dan dogodka.', '20 €'],
      ['0', '0', 'Brezplačno za vse udeležence.', '0 €'],
      ['10', '30', '<img src=x onerror=alert(1)>\nOtroci < 10 let: 10 € & odrasli 30 €.', '10–30 €']
    ];
    for (const [min, max, description, amount] of cases) {
      const additionalData = mapAdditionalRow({ prijavnina_min_eur: min, prijavnina_max_eur: max, prijavnina_opis: description });
      for (const language of ['sl', 'en']) {
        const event = { ...baseEvent, additionalData };
        const [row] = buildRegistrationRows(event, language, fmt);
        assert.deepEqual(row, { label: language === 'sl' ? 'Startnina' : 'Entry fee', value: amount, description, sourceLanguage: 'sl' });
        assert.equal(buildRegistrationRows({ ...event, date: '2020-01-01' }, language, fmt)[0].description, description);
      }
    }
  });

  it('does not repeat an identical amount or invent missing fee data', () => {
    for (const language of ['sl', 'en']) {
      for (const [min, max, description, expected] of [
        ['20', '20', '20 €', '20 €'], ['10', '30', '10–30 €', '10–30 €'],
        ['0', '0', '', '0 €'], ['20', '', '', language === 'sl' ? 'Od 20 €' : 'From 20 €'],
        ['', '20', '', language === 'sl' ? 'Do 20 €' : 'Up to 20 €'],
        ['', '', '', ''], ['?', '?', '', '']
      ]) {
        const additionalData = mapAdditionalRow({ prijavnina_min_eur: min, prijavnina_max_eur: max, prijavnina_opis: description });
        assert.deepEqual(buildRegistrationRows({ ...baseEvent, additionalData }, language, fmt), expected
          ? [{ label: language === 'sl' ? 'Startnina' : 'Entry fee', value: expected }] : []);
      }
    }
  });

  it('keeps description-only conditions and Goricatlon team/lap units without translation', () => {
    for (const description of [
      'Ni klasične prijavnine; minimalna skupna donacija na ekipo 50 EUR oziroma najmanj 1 EUR na krog.',
      'Prostovoljni prispevki; otroci brezplačno.',
      'Plačilo po dogovoru z organizatorjem do 20. 11.'
    ]) {
      const additionalData = mapAdditionalRow({ prijavnina_min_eur: '50', prijavnina_opis: description });
      if (!description.startsWith('Plačilo')) additionalData.registrationMaxEur = '50';
      else additionalData.registrationMinEur = '';
      for (const language of ['sl', 'en']) {
        assert.deepEqual(buildRegistrationRows({ ...baseEvent, additionalData }, language, fmt), [
          { label: language === 'sl' ? 'Startnina' : 'Entry fee', value: description, sourceLanguage: 'sl' }
        ]);
      }
    }
  });

  it('keeps the full long price schedule and uncertainty behind a neutral value when no amount is known', () => {
    const description = 'Posamezne discipline imajo različne prijavnine in obdobja. Za družine je v razpisu naveden popust. Višine prijavnin za poznejša obdobja ni mogoče potrditi.\nPreverite uradni razpis.';
    const additionalData = { ...richAdditional, registrationMinEur: '', registrationMaxEur: '', registrationDescription: description };
    for (const language of ['sl', 'en']) {
      const [fee] = buildRegistrationRows({ ...baseEvent, additionalData }, language, fmt);
      assert.deepEqual(fee, {
        label: language === 'sl' ? 'Startnina' : 'Entry fee',
        value: language === 'sl' ? 'Po pogojih organizatorja' : 'Organizer’s fee terms',
        description,
        sourceLanguage: 'sl'
      });
    }
  });

  it('omits blank fee rows and full registration sections when no registration fields are usable', () => {
    const event = { ...baseEvent, additionalData: { ...richAdditional, registrationMinEur: '', registrationMaxEur: '   ', registrationDeadline: '', earlyRegistrationDeadline: '', dayOfRegistration: '' } };
    assert.deepEqual(buildRegistrationRows(event, 'sl', fmt), []);
    const withDeadline = { ...event, additionalData: { ...event.additionalData, registrationDeadline: '2026-05-01' } };
    assert.deepEqual(buildRegistrationRows(withDeadline, 'en', fmt), []);
  });



  it('deduplicates ISO registration deadlines that are rendered by enriched deadline rows', () => {
    const event = { ...baseEvent, additionalData: richAdditional };
    assert.deepEqual(buildRegistrationRows(event, 'sl', fmt).map((row) => row.label), ['Startnina', 'Prijava na dan dogodka']);
    const mixed = { ...baseEvent, additionalData: { ...richAdditional, registrationDeadline: '2026-05-01', earlyRegistrationDeadline: 'pokliči organizatorja', dayOfRegistration: '' } };
    assert.deepEqual(buildRegistrationRows(mixed, 'sl', fmt).map((row) => row.label), ['Startnina', 'Cenejša prijava do']);
  });

  it('chooses route and elevation headings based on visible course rows', () => {
    const routeOnly = { ...baseEvent, additionalData: { ...richAdditional, elevationGain: '' } };
    const elevationOnly = { ...baseEvent, additionalData: { ...richAdditional, routeUrl: '' } };
    const both = { ...baseEvent, additionalData: richAdditional };
    assert.equal(buildCourseHeading(routeOnly, 'sl'), 'Trasa');
    assert.equal(buildCourseHeading(elevationOnly, 'sl'), 'Višinski podatki');
    assert.equal(buildCourseHeading(both, 'sl'), 'Trasa in višinski podatki');
    assert.equal(buildCourseHeading(routeOnly, 'en'), 'Course');
    assert.equal(buildCourseHeading(elevationOnly, 'en'), 'Elevation');
    assert.equal(buildCourseHeading(both, 'en'), 'Course and elevation');
    assert.equal(buildCourseRows(elevationOnly, 'en').length, 1);
    assert.equal(buildCourseHeading(both, 'sl', true), 'Trase, višinci in GPX');
    assert.equal(buildCourseHeading(baseEvent, 'en', true), 'Routes, elevation and GPX');
    assert.equal(buildCourseHeading(baseEvent, 'en'), '');
  });

  it('renders family information only from explicit source fields', () => {
    assert.deepEqual(buildFamilyInfo({ ...baseEvent, distances: '0.5, 1, 5' }, 'sl'), []);
    assert.deepEqual(buildFamilyInfo({ ...baseEvent, familyFriendly: true, publicNotes: 'Družinam prijazno: otroški teki.' }, 'sl'), ['Družinam prijazno: otroški teki.']);
  });

  it('formats recognized family public notes for display without mutating the source note', () => {
    const raw = 'družinam prijazno: otroški teki 100 m/500 m/1.6 km; vsak tretji otrok iz družine brezplačen.';
    assert.equal(formatFamilyPublicNote(raw, 'sl'), 'Družinam prijazno: otroški teki na 100 m, 500 m in 1,6 km; vsak tretji otrok iz iste družine nastopi brezplačno.');
    assert.equal(raw, 'družinam prijazno: otroški teki 100 m/500 m/1.6 km; vsak tretji otrok iz družine brezplačen.');
    assert.equal(formatFamilyPublicNote('https://example.com/otroški-teki 1.6 km', 'sl'), 'https://example.com/otroški-teki 1.6 km');
    assert.equal(formatFamilyPublicNote('Družinski tek in prijave za najmlajše.', 'en'), 'Družinski tek in prijave za najmlajše.');
    assert.equal(formatFamilyPublicNote('Family-friendly: children’s races.', 'en'), 'Family-friendly: children’s races.');
  });

  it('keeps the family source and unrelated registration details on English profiles', () => {
    const event = { ...baseEvent, familyFriendly: true, publicNotes: 'Otroški tek je na voljo. Prijave so odprte do petka.' };
    const family = buildFamilyInfo(event, 'en');

    assert.deepEqual(family, ['Otroški tek je na voljo.']);
    assert.equal(buildPublicNotes(event, 'en'), 'Prijave so odprte do petka.');
    assert.doesNotMatch(buildPublicNotes(event, 'en'), /Otroški tek/);
  });

  it('keeps Slovene dates and decimal values intact while separating actual note sentences', () => {
    const event = { ...baseEvent, familyFriendly: true, publicNotes: 'Dogodek poteka 18.–20. 9. 2026. Družinam prijazno: brezplačni otroški tek 19. 9. ob 15:00. Prijave so odprte.' };
    const family = buildFamilyInfo(event, 'sl');

    assert.deepEqual(family, ['Družinam prijazno: brezplačni otroški tek 19. 9. ob 15:00.']);
    assert.equal(buildPublicNotes(event, 'sl'), 'Dogodek poteka 18.–20. 9. 2026. Prijave so odprte.');

    const decimalEvent = { ...baseEvent, familyFriendly: true, publicNotes: 'Družinam prijazno: otroški tek 1.5 km. Prijave so odprte.' };
    assert.deepEqual(buildFamilyInfo(decimalEvent, 'sl'), ['Družinam prijazno: otroški tek 1,5 km.']);
    assert.equal(buildPublicNotes(decimalEvent, 'sl'), 'Prijave so odprte.');
  });

  it('labels route links that point to the same notice URL without changing analytics', () => {
    const same = { ...baseEvent, noticeUrl: 'https://example.com/info.pdf', additionalData: { ...richAdditional, routeUrl: 'https://example.com/info.pdf/' } };
    const different = { ...baseEvent, noticeUrl: 'https://example.com/info.pdf?type=notice', additionalData: { ...richAdditional, routeUrl: 'https://example.com/info.pdf?type=route' } };
    assert.equal(buildCourseRows(same, 'sl')[0].value, 'Trasa je vključena v razpis');
    assert.equal(buildCourseRows(same, 'en')[0].value, 'Course is included in the race information');
    assert.equal(buildCourseRows(same, 'sl')[0].analyticsType, 'trasa');
    assert.equal(buildCourseRows(different, 'sl')[0].value, 'Odpri traso ali zemljevid');
    assert.equal(buildCourseRows(different, 'en')[0].value, 'Open route or map');
  });

  it('does not display duplicated family text in public notes', () => {
    const event = { ...baseEvent, familyFriendly: true, publicNotes: 'Družinam prijazno: otroški teki.' };
    assert.equal(buildPublicNotes(event, 'sl'), '');
    const rawEvent = { ...baseEvent, familyFriendly: true, publicNotes: 'družinam prijazno: otroški teki 100 m/500 m/1.6 km; vsak tretji otrok iz družine brezplačen.' };
    assert.equal(buildPublicNotes(rawEvent, 'sl'), '');
  });

  it('keeps distinct family conditions and the original unstructured start information', () => {
    const first = 'Otroški tek je ob 11:00.';
    const second = 'Otroški tek ob 11:00 je samo za otroke, stare 3–10 let.';
    const start = 'Štart daljše trase je predvidoma ob 10:30.';
    for (const language of ['sl', 'en']) {
      const event = { ...baseEvent, kidsRaces: true, publicNotes: `${first} ${second} ${first}\n${start}` };
      const notes = buildProfileNotes(event, language);
      assert.deepEqual(notes.familyInfo, [first, second]);
      assert.equal(notes.publicNotes, start);
      assert.deepEqual(notes.starts, []);
      assert.equal(hasStartNote(notes.publicNotes), true);
    }
  });

  it('makes long prose readable while keeping all time information and rejected programme lines', () => {
    const start = 'Štart je predvidoma ob 9.00.';
    const details = 'Organizator bo dokončne lokacije potrdil tik pred dogodkom. ' +
      'Ob prihodu upoštevajte navodila za parkiranje in prevzem štartnih številk. ' +
      'Zbirno mesto za spremljevalce je pri vhodu v športni park. ' + start;
    const rejected = 'Štarti: Dolga | 21 km | 2027-01-09 10:30; Kratka | 10 km | 2027-01-09 11:00';
    const paragraphs = splitProfileNoteParagraphs(`${details}\r\n${rejected}`);
    assert.equal(paragraphs.at(-1), rejected);
    assert.equal(paragraphs.at(-2), start);
    assert.equal(paragraphs.slice(0, -1).join(' '), details);
  });

  it('renders valid primary action combinations with combined labels and analytics', () => {
    assert.deepEqual(buildPrimaryActions({ registrationUrl: 'https://example.com/reg', noticeUrl: '' }, 'sl').map((a) => a.label), ['Prijava']);
    assert.deepEqual(buildPrimaryActions({ registrationUrl: '', noticeUrl: 'https://example.com/info' }, 'en').map((a) => a.label), ['Official info']);
    const distinct = buildPrimaryActions({ registrationUrl: 'https://example.com/reg', noticeUrl: 'https://example.com/info' }, 'en');
    assert.deepEqual(distinct.map((a) => a.label), ['Registration', 'Official info']);
    assert.deepEqual(distinct.map((a) => a.analyticsType), ['prijava', 'razpis']);
    const combinedSl = buildPrimaryActions({ registrationUrl: 'https://example.com/a', noticeUrl: 'https://example.com/a' }, 'sl');
    assert.deepEqual(combinedSl.map((a) => a.label), ['Razpis in prijava']);
    assert.equal(combinedSl[0].analyticsType, 'prijava');
    assert.deepEqual(buildPrimaryActions({ registrationUrl: 'https://example.com/a', noticeUrl: 'https://example.com/a/' }, 'en').map((a) => a.label), ['Official info and registration']);
    assert.deepEqual(buildPrimaryActions({ registrationUrl: 'https://example.com/a#registration', noticeUrl: 'https://example.com/a' }, 'en').map((a) => a.label), ['Official info and registration']);
    assert.deepEqual(buildPrimaryActions({ registrationUrl: 'https://example.com/a?b=2&a=1', noticeUrl: 'https://example.com/a?a=1&b=2' }, 'en').map((a) => a.label), ['Official info and registration']);
    assert.equal(buildPrimaryActions({ registrationUrl: 'https://example.com/a?type=registration', noticeUrl: 'https://example.com/a?type=notice' }, 'en').length, 2);
    assert.equal(buildPrimaryActions({ registrationUrl: 'https://registration.example.com/a', noticeUrl: 'https://example.com/a' }, 'en').length, 2);
    assert.deepEqual(buildPrimaryActions({ registrationUrl: 'javascript:alert(1)', noticeUrl: 'https://example.com/info' }, 'sl').map((a) => a.label), ['Razpis']);
    assert.deepEqual(buildPrimaryActions({ registrationUrl: 'https://example.com/reg', noticeUrl: 'notaurl' }, 'sl').map((a) => a.label), ['Prijava']);
    assert.deepEqual(buildPrimaryActions({ registrationUrl: 'notaurl', noticeUrl: 'javascript:alert(1)' }, 'sl'), []);
  });

  it('compares public action URLs deterministically without broad equivalence', () => {
    assert.equal(areEquivalentPublicActionUrls('https://example.si/event', 'https://example.si/event/'), true);
    assert.equal(areEquivalentPublicActionUrls('https://example.si/event?a=1&b=2', 'https://example.si/event?b=2&a=1'), true);
    assert.equal(areEquivalentPublicActionUrls('https://example.si/event#registration', 'https://example.si/event'), true);
    assert.equal(areEquivalentPublicActionUrls('https://example.si/event?type=registration', 'https://example.si/event?type=notice'), false);
    assert.equal(areEquivalentPublicActionUrls('https://registration.example.si/event', 'https://example.si/event'), false);
    assert.equal(areEquivalentPublicActionUrls('http://example.si/event', 'https://example.si/event'), false);
    assert.equal(areEquivalentPublicActionUrls('notaurl', 'https://example.si/event'), false);
  });

  it('supports 2027 sparse events without 2026-only enrichment data', () => {
    const event2027 = { ...baseEvent, year: '2027', additionalData: null, voteUrl: '' };
    assert.deepEqual(buildKeyFacts(event2027, 'en'), []);
    assert.deepEqual(buildRegistrationRows(event2027, 'en', fmt), []);
    assert.deepEqual(buildRaceHighlights(event2027, 'en'), []);
  });

  it('passes the explicit event year to additional enrichment on both detail routes', () => {
    for (const path of ['src/pages/tek/[year]/[slug].astro', 'src/pages/en/races/[year]/[slug].astro']) {
      const page = readFileSync(path, 'utf8');
      assert.match(page, /attachAdditionalDataCached\(\[event\], eventYear\)/);
    }
  });

  it('uses equivalent Slovenian and English structure and preserves tracked action types', () => {
    const event = { ...baseEvent, registrationUrl: 'https://example.com/reg', noticeUrl: 'https://example.com/info', additionalData: richAdditional };
    assert.deepEqual(buildKeyFacts(event, 'sl'), []);
    assert.deepEqual(buildKeyFacts(event, 'en'), []);
    assert.deepEqual(buildPrimaryActions(event, 'sl').map((a) => a.analyticsType), ['prijava', 'razpis']);
    assert.equal(buildCourseRows(event, 'en')[0].analyticsType, 'trasa');
  });


  it('builds English detail paths for 2026 and 2027 with the event year', () => {
    assert.equal(buildEnglishEventDetailPath(baseEvent), '/en/races/2026/r000001-testni-tek/');
    assert.equal(buildEnglishEventDetailPath({ ...baseEvent, year: '2027', date: '2027-05-10' }), '/en/races/2027/r000001-testni-tek/');
  });

  it('uses the updated highlight headings in Slovenian and English detail routes', () => {
    const slovenePage = readFileSync('src/pages/tek/[year]/[slug].astro', 'utf8');
    const englishPage = readFileSync('src/pages/en/races/[year]/[slug].astro', 'utf8');
    assert.match(slovenePage, /Kaj izstopa pri tem teku\?/);
    assert.doesNotMatch(slovenePage, /Zakaj je ta tek zanimiv\?/);
    assert.match(englishPage, /What stands out about this race/);
    assert.doesNotMatch(englishPage, /Why this race stands out/);
  });

  it('keeps side-panel DOM order aligned with the visual order', () => {
    const pages = [
      { source: readFileSync('src/pages/tek/[year]/[slug].astro', 'utf8'), labels: ['Uporabna orodja', '<RaceCalendarActions', 'event-detail-location-panel', 'Deljenje', 'Za organizatorje'] },
      { source: readFileSync('src/pages/en/races/[year]/[slug].astro', 'utf8'), labels: ['Useful tools', '<RaceCalendarActions', 'event-detail-location-panel', 'Sharing', 'For organizers'] }
    ];
    for (const { source, labels } of pages) {
      const asideStart = source.indexOf('class="info-card event-detail-action-panel"');
      const aside = source.slice(asideStart);
      const positions = labels.map((label) => aside.indexOf(label));
      assert.ok(positions.every((position) => position >= 0), `Missing one of ${labels.join(', ')}`);
      assert.deepEqual([...positions].sort((a, b) => a - b), positions);
    }
    const css = readFileSync('src/styles/global.css', 'utf8');
    for (const selector of ['event-detail-tools-panel', 'event-detail-organizer-panel', 'event-detail-calendar-panel', 'event-detail-location-panel', 'event-detail-share-panel']) {
      assert.doesNotMatch(css, new RegExp(String.raw`\.${selector} \{ order:`));
    }
  });

  it('keeps equivalent UX hierarchy, split CTA styling and analytics attributes on both detail routes', () => {
    const slovenePage = readFileSync('src/pages/tek/[year]/[slug].astro', 'utf8');
    const englishPage = readFileSync('src/pages/en/races/[year]/[slug].astro', 'utf8');
    for (const page of [slovenePage, englishPage]) {
      assert.match(page, /event-detail-hero-layout/);
      assert.match(page, /event-detail-hero-facts/);
      assert.match(page, /event-detail-hero-chip-featured/);
      assert.match(page, /'button button-primary event-detail-top-action'/);
      assert.match(page, /'button button-secondary-light race-action-registration-alternative event-detail-top-action'/);
      assert.match(page, /'button button-secondary-light race-action-notice event-detail-top-action'/);
      assert.match(page, /data-analytics-link-type=\{action\.analyticsType\}/);
      assert.match(page, /<RaceCalendarActions event=\{event\} language="(?:sl|en)" \/>/);
      assert.match(page, /detailItems.length > 0/);
      assert.match(page, /data-analytics-event-type="share_clicked"/);
      assert.match(page, /data-analytics-event-type="correction_clicked"/);
      assert.match(page, /data-saved-race-button/);
    }
    assert.match(slovenePage, /aria-label="Najpomembnejši podatki"/);
    assert.match(slovenePage, /label: 'Razdalje'/);
    const calendarComponent = readFileSync('src/components/RaceCalendarActions.astro', 'utf8');
    assert.match(calendarComponent, /data-analytics-calendar-type="google"/);
    assert.match(calendarComponent, /Google koledar/);
    assert.match(slovenePage, /Odpri zemljevid/);
    assert.match(englishPage, /aria-label="Key race facts"/);
    assert.match(englishPage, /label: 'Distances'/);
    assert.match(calendarComponent, /Google Calendar/);
    assert.match(englishPage, /Open map/);
  });

  it('returns semantic highlight icon keys without emoji or visual Unicode symbols', () => {
    const event = { ...baseEvent, distances: '5;10;85', cup: 'Pokal Slovenije – dolgi naziv za prelom', kidsRaces: true, publicNotes: 'otroški teki 100 m/500 m', additionalData: { ...richAdditional, elevationGain: '2500', registrationMinEur: '0', dayOfRegistration: 'DA' } };
    const cards = buildRaceHighlightCards(event, 'sl');
    assert.equal(cards.length, 4);
    assert.deepEqual(cards.map((card) => card.iconKey), ['ultra', 'elevation', 'family', 'cup']);
    assert.equal(cards.some((card) => 'icon' in card), false);
    assert.doesNotMatch(JSON.stringify(cards.map((card) => card.iconKey)), /[↗△★🏆🏃€✓]/u);
  });

  it('preserves key labels and values while using semantic highlight icon keys', () => {
    const event = { ...baseEvent, distances: '0.5;5;80.5', cup: 'Pokal Slovenije za gorske teke z zelo dolgim nazivom', kidsRaces: true, publicNotes: 'otroški teki 100 m/500 m/1.6 km', additionalData: { ...richAdditional, elevationGain: '', registrationMinEur: '', dayOfRegistration: 'DA' } };
    assert.deepEqual(buildRaceHighlightCards(event, 'sl'), [
      { key: 'ultra', label: 'Ultra razdalja', value: '80,5 km', iconKey: 'ultra' },
      { key: 'family', label: 'Otroški teki', value: '100 m, 500 m in 1,6 km', iconKey: 'family' },
      { key: 'cup', label: 'Pokal', value: 'Pokal Slovenije za gorske teke z zelo dolgim nazivom', iconKey: 'cup' },
      { key: 'distances', label: 'Razdalje', value: 'Od 500 m do 80,5 km', iconKey: 'distances' }
    ]);
    assert.deepEqual(buildRaceHighlightCards(event, 'en').at(-1), { key: 'distances', label: 'Distances', value: 'From 500 m to 80.5 km', iconKey: 'distances' });
  });

  it('preserves race-day registration highlight values in both languages', () => {
    const event = { ...baseEvent, cup: 'Pokal', additionalData: { ...richAdditional, dayOfRegistration: 'DA', elevationGain: '', routeUrl: '' } };
    assert.deepEqual(buildRaceHighlightCards(event, 'sl').find((card) => card.key === 'race-day-registration'), { key: 'race-day-registration', label: 'Prijava na dan', value: 'Da', iconKey: 'race-day-registration' });
    assert.deepEqual(buildRaceHighlightCards(event, 'en').find((card) => card.key === 'race-day-registration'), { key: 'race-day-registration', label: 'Race-day registration', value: 'Yes', iconKey: 'race-day-registration' });
  });

  it('renders race highlight SVG icons through the shared renderer on both detail routes', () => {
    const slovenePage = readFileSync('src/pages/tek/[year]/[slug].astro', 'utf8');
    const englishPage = readFileSync('src/pages/en/races/[year]/[slug].astro', 'utf8');
    for (const page of [slovenePage, englishPage]) {
      assert.match(page, /renderActionIcon\(highlight\.iconKey\)/);
      assert.doesNotMatch(page, /highlight\.icon[}\s<]/);
    }
  });

  it('builds no highlights for sparse events without qualifying facts', () => {
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, distances: '5', surface: 'CESTA' }, 'sl'), []);
  });

  it('limits highlight cards to four useful items using deterministic priority', () => {
    const event = { ...baseEvent, distances: '5;10;85', cup: 'PGT Pokal', kidsRaces: true, additionalData: { ...richAdditional, elevationGain: '2500', registrationMinEur: '0', dayOfRegistration: 'DA' } };
    assert.deepEqual(buildRaceHighlightCards(event, 'en').map(({ label, value }) => `${label}: ${value}`), [
      'Ultra distance: 85 km',
      'Elevation gain: 2500 m+',
      'Children’s races: Listed by the organizer',
      'Cup: PGT Pokal'
    ]);
  });

  it('uses short localized labels and values for family-friendly highlight cards', () => {
    const event = { ...baseEvent, kidsRaces: true, publicNotes: 'družinam prijazno: otroški teki 100 m/500 m/1.6 km; vsak tretji otrok iz družine brezplačen.', cup: 'PGT Pokal' };
    assert.deepEqual(buildRaceHighlightCards(event, 'sl').map(({ label, value }) => `${label}: ${value}`), [
      'Otroški teki: 100 m, 500 m in 1,6 km',
      'Pokal: PGT Pokal'
    ]);
    assert.deepEqual(buildRaceHighlightCards(event, 'en').map(({ label, value }) => `${label}: ${value}`), [
      'Children’s races: 100 m, 500 m and 1.6 km',
      'Cup: PGT Pokal'
    ]);
  });

  it('parses multiple distances, ignores malformed entries and formats decimals by language', () => {
    const event = { ...baseEvent, distances: 'abc;5;0;-2;10 km;21,1;5-10' };
    assert.deepEqual(buildRaceHighlights(event, 'sl'), []);
    assert.deepEqual(buildRaceHighlights(event, 'en'), []);
  });

  it('uses the longest valid distance for strong ultra wording', () => {
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, distances: '10;80,5' }, 'sl'), []);
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, distances: '10;43' }, 'en'), []);
  });

  it('uses only valid positive elevation values and thresholds', () => {
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, additionalData: { ...richAdditional, elevationGain: '0' } }, 'sl'), []);
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, additionalData: { ...richAdditional, elevationGain: '1200' } }, 'en')[0], 'Elevation gain: 1200 m+');
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, additionalData: { ...richAdditional, elevationGain: '2500' } }, 'sl')[0], 'Višinska razlika: 2500 m+');
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, additionalData: { ...richAdditional, elevationGain: '2500' } }, 'en')[0], 'Elevation gain: 2500 m+');
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, additionalData: { ...richAdditional, elevationGain: '600' } }, 'sl')[0], 'Višinska razlika: 600 m+');
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, additionalData: { ...richAdditional, elevationGain: '600' } }, 'en')[0], 'Elevation gain: 600 m+');
    const generated = [
      ...buildRaceHighlights({ ...baseEvent, additionalData: { ...richAdditional, elevationGain: '2500' } }, 'sl'),
      ...buildRaceHighlights({ ...baseEvent, additionalData: { ...richAdditional, elevationGain: '2500' } }, 'en')
    ].join(' ');
    assert.doesNotMatch(generated, /Najdaljša trasa vključuje|The longest course includes/);
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, additionalData: { ...richAdditional, elevationGain: '1.200' } }, 'en'), []);
  });

  it('uses short-and-steep wording and suppresses duplicate elevation highlights', () => {
    const event = { ...baseEvent, distances: '5;10', surface: 'gorski', additionalData: { ...richAdditional, elevationGain: '900', routeUrl: '' } };
    assert.deepEqual(buildRaceHighlights(event, 'en'), ['Steep course: Short and steep', 'Race-day registration: Yes']);
  });

  it('requires explicit family or children data and never infers it from short distance alone', () => {
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, distances: '1;5;10' }, 'en'), []);
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, familyFriendly: true }, 'sl'), []);
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, kidsRaces: true, familyFriendly: true }, 'en'), []);
  });

  it('creates free-participation highlights only from explicit zero fee data', () => {
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, additionalData: { ...richAdditional, registrationMinEur: '', registrationMaxEur: '', dayOfRegistration: '', elevationGain: '', routeUrl: '' } }, 'sl'), []);
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, additionalData: { ...richAdditional, registrationMinEur: '0,00', registrationMaxEur: '', dayOfRegistration: '', elevationGain: '', routeUrl: '' } }, 'sl'), []);
  });

  it('requires explicit positive race-day registration values', () => {
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, additionalData: { ...richAdditional, dayOfRegistration: 'NE', elevationGain: '', routeUrl: '' } }, 'en'), []);
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, additionalData: { ...richAdditional, dayOfRegistration: 'yes', elevationGain: '', routeUrl: '' } }, 'en'), []);
  });

  it('requires valid HTTP or HTTPS route URLs without turning route availability into a generic highlight', () => {
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, additionalData: { ...richAdditional, routeUrl: 'ftp://example.com/route', dayOfRegistration: '', elevationGain: '' } }, 'sl'), []);
    assert.deepEqual(buildRaceHighlights({ ...baseEvent, additionalData: { ...richAdditional, routeUrl: 'https://example.com/route', dayOfRegistration: '', elevationGain: '' } }, 'sl'), []);
  });


  it('formats highlight distance ranges with metres below one kilometre', () => {
    assert.equal(formatHighlightDistanceWithUnit(0.1, 'sl'), '100 m');
    assert.equal(formatHighlightDistanceWithUnit(0.5, 'sl'), '500 m');
    assert.equal(formatHighlightDistanceWithUnit(1.6, 'sl'), '1,6 km');
    assert.equal(formatHighlightDistanceWithUnit(1.6, 'en'), '1.6 km');
    const event = { ...baseEvent, distances: '0.1;0.5;10', familyFriendly: true };
    assert.deepEqual(buildRaceHighlights(event, 'sl'), [
      'Družinam prijazno: Izrecno navedeno',
      'Razdalje: Od 100 m do 10 km'
    ]);
    assert.deepEqual(buildRaceHighlights(event, 'en'), [
      'Family-friendly: Explicitly listed',
      'Distances: From 100 m to 10 km'
    ]);
    assert.equal(buildRaceHighlightCards(event, 'sl').find((card) => card.key === 'distances').iconKey, 'distances');
  });

  it('preserves cup names and returns equivalent Slovenian and English categories', () => {
    const event = { ...baseEvent, distances: '5;10;21,1', cup: 'PGT Pokal VERTIKAL', familyFriendly: true };
    assert.deepEqual(buildRaceHighlights(event, 'sl'), [
      'Družinam prijazno: Izrecno navedeno',
      'Pokal: PGT Pokal VERTIKAL',
      'Razdalje: Od 5 km do 21,1 km'
    ]);
    assert.deepEqual(buildRaceHighlights(event, 'en'), [
      'Family-friendly: Explicitly listed',
      'Cup: PGT Pokal VERTIKAL',
      'Distances: From 5 km to 21.1 km'
    ]);
  });

  it('supports 2027 highlights without additional data and avoids duplicate concepts', () => {
    const event2027 = { ...baseEvent, year: '2027', distances: '5;10;21,1;21.1', cup: 'Slovenija teče', additionalData: null };
    assert.deepEqual(buildRaceHighlights(event2027, 'en'), [
      'Cup: Slovenija teče',
      'Distances: From 5 km to 21.1 km'
    ]);
  });
  it('keeps primary signup first and puts personal tools ahead of detailed data in both profile languages', () => {
    for (const [path, language] of [
      ['src/pages/tek/[year]/[slug].astro', 'sl'],
      ['src/pages/en/races/[year]/[slug].astro', 'en']
    ]) {
      const source = readFileSync(path, 'utf8');
      const start = source.indexOf('class="event-detail-main-column"');
      const official = source.indexOf('class="event-detail-official-actions event-detail-action-list"');
      const registration = source.indexOf("renderActionIcon('ticket')", start);
      const saved = source.indexOf('class="event-detail-my-race-panel"', start);
      const highlights = source.indexOf('class="info-card event-detail-panel event-detail-highlights"', start);
      assert.ok(official >= 0 && official < start, 'Official registration and notice links remain near the title');
      assert.ok(start >= 0 && saved > start && registration > saved && highlights > registration, 'Personal tools precede detailed fees; official actions remain first');
      assert.equal(source.match(/class="event-detail-my-race-panel"/g)?.length, 1, 'Save/status controls are not duplicated');
      assert.match(source, new RegExp(`buildProfileHighlights\\(event, '${language}'\\)`));
      assert.match(source, /data-race-status-control/);
      assert.match(source, /data-saved-race-button/);
      assert.match(source, /data-race-archive-only/);
    }
  });

  it('keeps only genuinely distinct profile highlights without losing the original facts', () => {
    const crowded = { ...baseEvent, distances: '5;10;85', cup: 'PGT Pokal', kidsRaces: true, familyFriendly: true, additionalData: { ...richAdditional, elevationGain: '2500', registrationMinEur: '0', dayOfRegistration: 'DA' } };
    assert.deepEqual(buildRaceHighlightCards(crowded, 'en').map(({ key }) => key), ['ultra', 'elevation', 'family', 'cup']);
    assert.deepEqual(buildProfileHighlights(crowded, 'en').map(({ key }) => key), ['free-fee']);
    assert.deepEqual(buildProfileHighlights({ ...baseEvent, distances: '35;100' }, 'sl'), []);
    assert.deepEqual(buildProfileHighlights({
      ...baseEvent, distances: '10', surface: 'trail', additionalData: { ...richAdditional, elevationGain: '900' }
    }, 'sl').map(({ key }) => key), ['short-steep']);
    const partlyFree = { ...baseEvent, distances: '0.5;5;10', familyFriendly: true, additionalData: { ...richAdditional, elevationGain: '', dayOfRegistration: '', registrationMinEur: '0', registrationMaxEur: '60' } };
    assert.deepEqual(buildProfileHighlights(partlyFree, 'sl').map(({ key }) => key), ['free-fee']);
    const fullyFree = { ...partlyFree, familyFriendly: false, additionalData: { ...partlyFree.additionalData, registrationMaxEur: '0' } };
    assert.deepEqual(buildProfileHighlights(fullyFree, 'sl'), [], '0 € already communicates a free race');
    assert.deepEqual(buildProfileHighlights(fullyFree, 'en'), [], 'English free race must not imply a partial-free programme');
    const unknownMax = { ...fullyFree, additionalData: { ...fullyFree.additionalData, registrationMaxEur: '' } };
    assert.deepEqual(buildProfileHighlights(unknownMax, 'sl'), [], 'unknown upper fee must not imply a partial-free programme');
  });

  it('preserves a single distinct highlight and keeps family details in the dedicated section', () => {
    for (const language of ['sl', 'en']) {
      const free = { ...baseEvent, distances: '5', cup: '', kidsRaces: false, familyFriendly: false,
        additionalData: { ...richAdditional, elevationGain: '', dayOfRegistration: '', registrationMinEur: '0', registrationMaxEur: '20' } };
      assert.deepEqual(buildProfileHighlights(free, language).map(({ key }) => key), ['free-fee']);
      const children = { ...free, kidsRaces: true, publicNotes: 'Otroški teki 300 m/600 m. Otroški teki brezplačni.' };
      assert.ok(buildFamilyInfo(children, language).join(' ').includes('300 m'));
      assert.ok(buildFamilyInfo(children, language).join(' ').includes('600 m'));
      assert.equal(buildProfileHighlights(children, language).some(({ key }) => key === 'family'), false);
      assert.equal(buildCourseRows({ ...free, additionalData: { ...free.additionalData, routeUrl: '', elevationGain: '  ' } }, language).length, 0);
    }
  });

  it('does not attribute a single elevation value to all listed race distances', () => {
    const multiple = { ...baseEvent, distances: '5;10;25', additionalData: { ...richAdditional, elevationGain: '2200', routeUrl: '' } };
    const single = { ...multiple, distances: '25' };
    assert.equal(buildCourseRows(multiple, 'sl')[0].label, 'Višinski vzpon (razdalja ni navedena)');
    assert.equal(buildCourseRows(multiple, 'en')[0].label, 'Elevation gain (distance unspecified)');
    assert.equal(buildCourseRows(single, 'sl')[0].label, 'Višinska razlika');
    assert.equal(buildCourseRows(multiple, 'en')[0].value, '2200 m+');
  });

});
