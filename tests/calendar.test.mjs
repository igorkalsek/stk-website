import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildGoogleCalendarEventUrl, buildIcsDataUrl, buildOutlookCalendarEventUrl, getRaceCalendarStartTime } from '../.cache/dist-test/utils-calendar.js';

const event = { title: 'Test, tek', date: '2026-05-10', location: 'Ljubljana' };
const detailsFromGoogle = (url) => new URL(url).searchParams.get('details') ?? '';
const bodyFromOutlook = (url) => new URL(url).searchParams.get('body') ?? '';
const icsText = (url) => decodeURIComponent(url.replace('data:text/calendar;charset=utf-8,', ''));
const unfoldIcs = (value) => value.replace(/\r?\n[ \t]/g, '');

describe('individual event calendar action descriptions', () => {
  it('deduplicates equivalent registration and official-info URLs with localized combined labels', () => {
    const sl = buildGoogleCalendarEventUrl({ ...event, registrationUrl: 'https://example.si/event/', noticeUrl: 'https://example.si/event#razpis' });
    const en = buildOutlookCalendarEventUrl({ ...event, registrationUrl: 'https://example.si/event?b=2&a=1', noticeUrl: 'https://example.si/event?a=1&b=2', language: 'en' });
    assert.match(detailsFromGoogle(sl), /Razpis in prijava: https:\/\/example\.si\/event\//);
    assert.equal((detailsFromGoogle(sl).match(/https:\/\/example\.si\/event/g) ?? []).length, 1);
    assert.match(bodyFromOutlook(en), /Official info and registration: https:\/\/example\.si\/event\?b=2&a=1/);
    assert.equal((bodyFromOutlook(en).match(/https:\/\/example\.si\/event/g) ?? []).length, 1);
  });

  it('preserves distinct and single valid URL lines while omitting malformed URLs', () => {
    const distinct = detailsFromGoogle(buildGoogleCalendarEventUrl({ ...event, registrationUrl: 'https://example.si/reg', noticeUrl: 'https://example.si/info' }));
    assert.match(distinct, /Razpis: https:\/\/example\.si\/info/);
    assert.match(distinct, /Prijava: https:\/\/example\.si\/reg/);
    assert.match(detailsFromGoogle(buildGoogleCalendarEventUrl({ ...event, registrationUrl: 'https://example.si/reg', noticeUrl: 'notaurl' })), /Prijava: https:\/\/example\.si\/reg/);
    assert.match(detailsFromGoogle(buildGoogleCalendarEventUrl({ ...event, noticeUrl: 'https://example.si/info' })), /Razpis: https:\/\/example\.si\/info/);
    assert.doesNotMatch(detailsFromGoogle(buildGoogleCalendarEventUrl({ ...event, registrationUrl: 'notaurl', noticeUrl: 'javascript:alert(1)' })), /notaurl|javascript/);
  });

  it('keeps ICS escaped and avoids duplicate equivalent URLs', () => {
    const ics = unfoldIcs(icsText(buildIcsDataUrl({ ...event, registrationUrl: 'https://example.si/event', noticeUrl: 'https://example.si/event/' }))); 
    assert.match(ics, /DESCRIPTION:.*Razpis in prijava: https:\/\/example\.si\/event/s);
    assert.match(ics, /Test\\, tek/);
    assert.equal((ics.match(/https:\/\/example\.si\/event/g) ?? []).length, 1);
  });
});

import { buildRegistrationDeadlineCalendarInput } from '../.cache/dist-test/utils-calendar.js';

describe('registration deadline calendar entries', () => {
  const input = { eventId: 'r000173', eventYear: '2026', eventTitle: '20. Gorski tek na Bevkov vrh', deadlineDate: '2026-07-16', detailUrl: 'https://tekaski-koledar.si/tek/2026/bevkov-vrh/', registrationUrl: 'https://example.si/prijava', language: 'sl' };
  it('builds localized deadline calendar input and links without personal status', () => {
    const early = buildRegistrationDeadlineCalendarInput({ ...input, deadlineKind: 'early' });
    const final = buildRegistrationDeadlineCalendarInput({ ...input, deadlineKind: 'registration', language: 'en' });
    assert.equal(early.title, 'Rok cenejše prijave: 20. Gorski tek na Bevkov vrh');
    assert.equal(final.title, 'Registration deadline: 20. Gorski tek na Bevkov vrh');
    assert.equal(early.date, '2026-07-16');
    assert.equal(early.uid, '2026-r000173-early-deadline-20260716@slovenski-tekaski-koledar');
    assert.match(early.descriptionOverride, /STK stran: https:\/\/tekaski-koledar\.si/);
    assert.match(early.descriptionOverride, /Uradna prijava: https:\/\/example\.si\/prijava/);
    assert.doesNotMatch(early.descriptionOverride, /following|planning|registered|completed/);
    assert.match(buildGoogleCalendarEventUrl(early), /calendar\.google\.com/);
    assert.match(decodeURIComponent(buildIcsDataUrl(early)), /DTSTART;VALUE=DATE:20260716/);
    assert.match(buildOutlookCalendarEventUrl(early), /outlook\.live\.com/);
  });
  it('omits invalid registration URL from deadline description', () => {
    assert.doesNotMatch(buildRegistrationDeadlineCalendarInput({ ...input, deadlineKind: 'registration', registrationUrl: 'javascript:alert(1)' }).descriptionOverride, /javascript/);
  });
});

describe('timed personal calendar entries', () => {
  it('keeps event-level exports all-day when a discipline programme is present', () => {
    const main = 'Glavni tek | 10 km | 2026-05-10 09:00';
    const child = 'Otroški tek | 0,4 km | 2026-05-10 08:30 | otroški tek';
    for (const publicNotes of [
      `Štarti: ${child}; ${main}`,
      `Prijava je odprta.\r\nŠtarti: ${child}; ${main}`,
      `Štarti: ${child.replace('08:30', '25:30')}; ${main}`,
      `Štarti: ${main};`,
      '  Štarti:'
    ]) {
      for (const language of ['sl', 'en']) {
        const startTime = getRaceCalendarStartTime({ startTime: '09:00', distances: '10', publicNotes });
        assert.equal(startTime, undefined, publicNotes);
        const input = { ...event, startTime, language };
        const google = new URL(buildGoogleCalendarEventUrl(input)).searchParams;
        const outlook = new URL(buildOutlookCalendarEventUrl(input)).searchParams;
        assert.equal(google.get('dates'), '20260510/20260511');
        assert.equal(outlook.get('allday'), 'true');
        assert.equal(outlook.get('startdt'), '2026-05-10');
        assert.equal(outlook.get('enddt'), '2026-05-11');
        assert.match(unfoldIcs(icsText(buildIcsDataUrl(input))), /DTSTART;VALUE=DATE:20260510\r\nDTEND;VALUE=DATE:20260511/);
      }
    }
  });

  const cases = [
    ['Silvestrski tek', '2026-12-31', '14:00', '2026-12-31T13:00:00Z', '2026-12-31T14:00:00Z'],
    ['Summer race', '2027-07-03', '09:00', '2027-07-03T07:00:00Z', '2027-07-03T08:00:00Z'],
    ['Year boundary', '2026-12-31', '23:30', '2026-12-31T22:30:00Z', '2026-12-31T23:30:00Z'],
    ['UTC day boundary', '2027-07-03', '00:15', '2027-07-02T22:15:00Z', '2027-07-02T23:15:00Z'],
    ['Spring forward during block', '2027-03-28', '01:30', '2027-03-28T00:30:00Z', '2027-03-28T01:30:00Z']
  ];

  for (const [title, date, startTime, start, end] of cases) {
    it(`converts ${title} from Ljubljana to UTC in every export`, () => {
      const compact = (iso) => iso.replace(/[-:]/g, '');
      const input = { ...event, title, date, startTime };
      for (const language of ['sl', 'en']) {
        const google = new URL(buildGoogleCalendarEventUrl({ ...input, language })).searchParams;
        const outlook = new URL(buildOutlookCalendarEventUrl({ ...input, language })).searchParams;
        const ics = unfoldIcs(icsText(buildIcsDataUrl({ ...input, language })));
        const note = language === 'sl' ? /Konec teka ni znan.*60 minut/ : /race end time is unknown.*60 minutes/;
        assert.equal(google.get('dates'), `${compact(start)}/${compact(end)}`);
        assert.equal(google.get('ctz'), 'Europe/Ljubljana');
        assert.equal(outlook.get('allday'), 'false');
        assert.equal(outlook.get('startdt'), start);
        assert.equal(outlook.get('enddt'), end);
        assert.ok(ics.includes(`DTSTART:${compact(start)}\r\nDTEND:${compact(end)}\r\n`));
        assert.match(google.get('details'), note);
        assert.match(outlook.get('body'), note);
        assert.match(ics, note);
      }
    });
  }

  it('accepts a single published H:mm but withholds times on potentially multi-start races', () => {
    assert.equal(getRaceCalendarStartTime({ startTime: '8:15' }), '08:15');
    assert.equal(getRaceCalendarStartTime({ startTime: '14:00', distances: '5;10' }), undefined);
    assert.equal(getRaceCalendarStartTime({ startTime: '14:00', publicNotes: 'Več štartov po skupinah.' }), undefined);
    assert.equal(getRaceCalendarStartTime({ startTime: '14:00', distances: '8', publicNotes: 'Otroški teki ob 10:15.' }), undefined);
  });

  it('preserves the date-only export for missing, invalid and ambiguous starts', () => {
    for (const [date, startTime] of [
      ['2026-12-31', undefined], ['2026-12-31', '24:00'], ['2026-12-31', '14:60'],
      ['2026-12-31', '14:00 / 15:00'], ['2026-12-31', '14:00 UTC'],
      ['2027-03-28', '02:30'], ['2027-10-31', '02:30']
    ]) {
      const input = { ...event, date, startTime };
      const untimed = { ...input, startTime: undefined };
      assert.equal(buildGoogleCalendarEventUrl(input), buildGoogleCalendarEventUrl(untimed));
      assert.equal(buildOutlookCalendarEventUrl(input), buildOutlookCalendarEventUrl(untimed));
      assert.match(icsText(buildIcsDataUrl(input)), /DTSTART;VALUE=DATE:/);
    }
  });

  it('keeps both kinds of registration deadlines all-day in SL and EN', () => {
    for (const language of ['sl', 'en']) {
      for (const deadlineKind of ['early', 'registration']) {
        const deadline = buildRegistrationDeadlineCalendarInput({
          eventId: 'r000274', eventYear: '2026', eventTitle: 'Silvestrski tek',
          deadlineDate: '2026-12-30', language, deadlineKind
        });
        assert.equal(new URL(buildGoogleCalendarEventUrl(deadline)).searchParams.get('dates'), '20261230/20261231');
        assert.equal(new URL(buildOutlookCalendarEventUrl(deadline)).searchParams.get('allday'), 'true');
        assert.match(icsText(buildIcsDataUrl(deadline)), /DTSTART;VALUE=DATE:20261230\r\nDTEND;VALUE=DATE:20261231/);
      }
    }
  });
});

describe('edition-bound discipline calendar choices', () => {
  const race = {
    id: 'r000008', row: '8', year: '2027', date: '2027-04-23', dateValue: 0,
    title: 'UTVV 2027', displayTitle: 'UTVV 2027', naziv_prireditve: 'UTVV 2027',
    place: 'Vipavska dolina', region: 'Goriška', surface: 'trail',
    distances: '30;100', startTime: '', noticeUrl: 'https://example.si/razpis',
    registrationUrl: 'https://example.si/prijava', voteUrl: '', cup: '', familyFriendly: false, kidsRaces: false,
    publicNotes: 'Program disciplin: Centurion | 100 km | 2027-04-24 00:00 | kraj: Ajdovščina; Legionar – prvi val | 30 km | 2027-04-25 07:00 | kraj: Ajdovščina; Legionar – drugi val | 30 km | 2027-04-25 07:30 | kraj: Ajdovščina'
  };
  it('uses the verified chosen date, time and location in all formats and keeps separate named waves', async () => {
    const { buildDisciplineCalendarChoices } = await import('../.cache/dist-test/utils-calendar.js');
    const choices = buildDisciplineCalendarChoices(race, 'sl');
    assert.equal(choices.length, 3);
    const sunday = choices[2].input;
    assert.equal(sunday.date, '2027-04-25');
    assert.equal(sunday.startTime, '07:30');
    assert.equal(sunday.location, 'Ajdovščina');
    assert.equal(new URL(buildGoogleCalendarEventUrl(sunday)).searchParams.get('dates'), '20270425T053000Z/20270425T063000Z');
    assert.equal(new URL(buildOutlookCalendarEventUrl(sunday)).searchParams.get('startdt'), '2027-04-25T05:30:00Z');
    assert.match(unfoldIcs(icsText(buildIcsDataUrl(sunday))), /DTSTART:20270425T053000Z/);
    assert.match(unfoldIcs(icsText(buildIcsDataUrl(sunday))), /SUMMARY:UTVV 2027 – Legionar – drugi val/);
    assert.notEqual(choices[1].input.uid, choices[2].input.uid);
    assert.equal(buildDisciplineCalendarChoices(race, 'en')[2].input.uid, sunday.uid);
    assert.equal(new URL(buildGoogleCalendarEventUrl(choices[0].input)).searchParams.get('dates'), '20270423T220000Z/20270423T230000Z');
  });
  it('uses all-day for tentative, from, date-only and DST ambiguity, excludes unknown dates', async () => {
    const { buildDisciplineCalendarChoices } = await import('../.cache/dist-test/utils-calendar.js');
    const event = { ...race, date: '2027-03-27', publicNotes: 'Program disciplin: Predviden | 30 km | 2027-03-27 predvidoma 08:00; Odprt | 30 km | 2027-03-28 od 09:00; Datum | 100 km | 2027-03-28; DST | 30 km | 2027-03-28 02:30; Brez datuma | 30 km | ' };
    const choices = buildDisciplineCalendarChoices(event, 'en');
    assert.equal(choices.length, 4);
    for (const { input, timeLabel } of choices) {
      assert.equal(input.startTime, undefined);
      assert.match(timeLabel, /all day/);
      assert.equal(new URL(buildOutlookCalendarEventUrl(input)).searchParams.get('allday'), 'true');
    }
    assert.equal(new URL(buildGoogleCalendarEventUrl(choices[0].input)).searchParams.get('dates'), '20270327/20270328');
  });
  it('rejects invalid programmes and presentation-only narrative and preserves general fallback', async () => {
    const { buildDisciplineCalendarChoices } = await import('../.cache/dist-test/utils-calendar.js');
    for (const publicNotes of ['Štarti 23. 4.: maraton ob 08:00', race.publicNotes + '\nNepotrjeno', race.publicNotes + '\n' + race.publicNotes, race.publicNotes.replace('2027-04-25', '2027-05-25')]) {
      assert.deepEqual(buildDisciplineCalendarChoices({ ...race, publicNotes }, 'sl'), []);
    }
    assert.equal(getRaceCalendarStartTime(race), undefined);
    assert.equal(new URL(buildGoogleCalendarEventUrl({ title: race.title, date: race.date })).searchParams.get('dates'), '20270423/20270424');
  });
  it('uses same stable ICS UID for a translated name, without changing ordinary event UID', async () => {
    const { buildDisciplineCalendarChoices } = await import('../.cache/dist-test/utils-calendar.js');
    const event = { ...race, publicNotes: 'Program disciplin: Otroški tek |  | 2027-04-23 16:30 | otroški tek | en: Kids race; Centurion | 100 km | 2027-04-24 00:00' };
    const sl = buildDisciplineCalendarChoices(event,'sl')[0].input;
    const en = buildDisciplineCalendarChoices(event,'en')[0].input;
    assert.equal(sl.uid,en.uid);
    assert.notEqual(sl.title,en.title);
    assert.match(unfoldIcs(icsText(buildIcsDataUrl(event))), /UID:2027-04-23-utvv-2027@slovenski-tekaski-koledar/);
  });
});
