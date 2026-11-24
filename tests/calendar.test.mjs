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
