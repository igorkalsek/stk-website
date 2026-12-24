import { getStableEventId, hasKidsRaceNote } from './utils-event-detail.js';
import { areEquivalentPublicActionUrls, buildProfileNotes, isStructuredStartLine, isDisciplineProgrammeLine, normalizeDetailUrl, type DetailEvent } from './utils-race-detail-view.js';
export const GOOGLE_CALENDAR_SUBSCRIPTION_URL = 'https://calendar.google.com/calendar/u/0/r?cid=ebc83d7c094e5c61db2b0682a4da13734af4f2f381bafec7ccb37df56bdb1c92@group.calendar.google.com';
export const ICAL_SUBSCRIPTION_URL = 'https://calendar.google.com/calendar/ical/ebc83d7c094e5c61db2b0682a4da13734af4f2f381bafec7ccb37df56bdb1c92%40group.calendar.google.com/public/basic.ics';
export const WEBCAL_SUBSCRIPTION_URL = 'webcal://calendar.google.com/calendar/ical/ebc83d7c094e5c61db2b0682a4da13734af4f2f381bafec7ccb37df56bdb1c92%40group.calendar.google.com/public/basic.ics';


const GOOGLE_CALENDAR_EVENT_URL = 'https://calendar.google.com/calendar/render';

export type CalendarEventLinkInput = {
  title: string;
  date: string;
  startTime?: string;
  location?: string;
  noticeUrl?: string;
  registrationUrl?: string;
  language?: 'sl' | 'en';
  uid?: string;
  descriptionOverride?: string;
};

export type MultiIcsCalendarEventInput = CalendarEventLinkInput & {
  uid: string;
};

export type MultiIcsCalendarInput = {
  events: MultiIcsCalendarEventInput[];
  language?: 'sl' | 'en';
  dtstamp?: Date | string;
};

const formatGoogleCalendarDate = (value: string) => value.replace(/-/g, '');

const getNextDate = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return '';

  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (Number.isNaN(date.getTime())) return '';
  if (date.toISOString().slice(0, 10) !== value) return '';

  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};

const LJUBLJANA_TIME_ZONE = 'Europe/Ljubljana';
const CALENDAR_BLOCK_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const START_TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const ljubljanaOffset = new Intl.DateTimeFormat('en-GB', {
  timeZone: LJUBLJANA_TIME_ZONE,
  timeZoneName: 'longOffset'
});
const getLjubljanaOffset = (instant: number) =>
  ljubljanaOffset.formatToParts(instant).find((part) => part.type === 'timeZoneName')!.value.slice(3);

// The public event-level field can hold just the first start of a multi-course event.
export const getRaceCalendarStartTime = ({
  startTime = '',
  distances = '',
  publicNotes = ''
}: { startTime?: string; distances?: string; publicNotes?: string }) => {
  // Some public rows use H:mm. Pad it before applying the strict HH:mm contract.
  const normalizedTime = startTime.padStart(5, '0');
  if (!START_TIME_PATTERN.test(normalizedTime)) return undefined;
  // Even a rejected programme makes the event-level time ambiguous.
  if (distances.split(';').filter((distance) => distance.trim()).length > 1 ||
      publicNotes.split(/\r?\n/).some(isStructuredStartLine) ||
      publicNotes.split(/\r?\n/).some(line => isDisciplineProgrammeLine(line) && (line.includes(';') || /(?:predvidoma|od) \d{2}:\d{2}/u.test(line))) ||
      hasKidsRaceNote(publicNotes) || /\bveč\s+(?:štart|start)/iu.test(publicNotes)) return undefined;
  return normalizedTime;
};

const getTimedStart = (date: string, startTime: string) => {
  if (!START_TIME_PATTERN.test(startTime)) return null;

  const local = `${date}T${startTime}:00`;
  const approximate = Date.parse(`${local}Z`);
  // Probe both sides of a possible DST transition. Zero or two matches mean
  // the local clock time was skipped or repeated and is not unambiguous.
  const offsets = new Set([
    getLjubljanaOffset(approximate - DAY_MS),
    getLjubljanaOffset(approximate + DAY_MS)
  ]);
  const matches = [...offsets]
    .map((offset) => ({ offset, instant: Date.parse(local + offset) }))
    .filter(({ offset, instant }) => Number.isFinite(instant) && getLjubljanaOffset(instant) === offset);

  return matches.length === 1 ? matches[0].instant : null;
};

const getCalendarSchedule = ({ date, startTime = '' }: CalendarEventLinkInput) => {
  const nextDate = getNextDate(date);
  if (!nextDate) return null;

  const start = getTimedStart(date, startTime);
  if (start === null) return { allDay: true, start: date, end: nextDate };

  const utcIso = (instant: number) => new Date(instant).toISOString().replace('.000Z', 'Z');
  return { allDay: false, start: utcIso(start), end: utcIso(start + CALENDAR_BLOCK_MS) };
};

// Calendar choices are restricted to the same validated, edition-bound
// structured programme the profile displays. Narrative/pilot-only starts
// remain presentation-only, even if a parser happens to recognize them.
export const buildDisciplineCalendarChoices = (event: DetailEvent, language: 'sl' | 'en') => {
  const lines = event.publicNotes.trim().split(/\r?\n/);
  const programme = lines.filter(line => isStructuredStartLine(line) || isDisciplineProgrammeLine(line));
  if (programme.length !== 1 || programme[0] !== lines.at(-1)) return [];
  const { starts } = buildProfileNotes(event, language);
  const formatter = new Intl.DateTimeFormat(language === 'sl' ? 'sl-SI' : 'en-GB', {
    day: 'numeric', month: 'short', timeZone: 'UTC'
  });
  return starts.flatMap(start => {
    if (!start.date || !getNextDate(start.date)) return [];
    const startTime = !start.tentative && !start.from && start.time &&
      getTimedStart(start.date, start.time) !== null ? start.time : undefined;
    const name = language === 'en' && start.englishName ? start.englishName : start.name;
    const day = formatter.format(new Date(`${start.date}T00:00:00Z`));
    const timeLabel = startTime || (language === 'sl' ? 'cel dan – ura ni potrjena' : 'all day – time not confirmed');
    // Keep distinct named starts even at equal distances/times; identity is
    // stable across language switches and does not change the legacy event UID.
    const disciplineKey = encodeURIComponent(start.name.normalize('NFC').trim().toLocaleLowerCase('sl-SI'));
    const input: CalendarEventLinkInput = {
      title: `${event.title} – ${name}`, date: start.date, startTime,
      location: start.place || event.place, noticeUrl: event.noticeUrl,
      registrationUrl: event.registrationUrl, language,
      uid: `${event.year}-${getStableEventId(event)}-${event.date}-${disciplineKey}@slovenski-tekaski-koledar`
    };
    return [{ name, day, timeLabel, input }];
  });
};

const EVENT_DETAILS = {
  sl: {
    intro: 'Dodano iz Slovenskega Tekaškega Koledarja. Pred prijavo preverite uradni razpis ali stran organizatorja.',
    block: 'Konec teka ni znan. Koledar rezervira 60 minut.',
    notice: 'Razpis:',
    registration: 'Prijava:',
    combined: 'Razpis in prijava:'
  },
  en: {
    intro: 'Added from Slovenski Tekaški Koledar. Before registering, check the official race announcement or the organizer’s website.',
    block: 'The race end time is unknown. This calendar entry blocks 60 minutes.',
    notice: 'Official info:',
    registration: 'Registration:',
    combined: 'Official info and registration:'
  }
} as const;

const getEventDetails = ({
  noticeUrl = '',
  registrationUrl = '',
  language = 'sl',
  descriptionOverride = ''
}: Pick<CalendarEventLinkInput, 'noticeUrl' | 'registrationUrl' | 'language' | 'descriptionOverride'>) => {
  if (descriptionOverride) return descriptionOverride;
  const labels = EVENT_DETAILS[language] ?? EVENT_DETAILS.sl;

  const normalizedNoticeUrl = normalizeDetailUrl(noticeUrl);
  const normalizedRegistrationUrl = normalizeDetailUrl(registrationUrl);
  const linkLines = areEquivalentPublicActionUrls(normalizedRegistrationUrl, normalizedNoticeUrl)
    ? [`${labels.combined} ${normalizedRegistrationUrl}`]
    : [
      normalizedNoticeUrl ? `${labels.notice} ${normalizedNoticeUrl}` : '',
      normalizedRegistrationUrl ? `${labels.registration} ${normalizedRegistrationUrl}` : ''
    ];

  return [labels.intro, ...linkLines].filter(Boolean).join('\n');
};

const getCalendarDescription = (event: CalendarEventLinkInput, allDay: boolean) => {
  const details = getEventDetails(event);
  return allDay ? details : `${details}\n\n${(EVENT_DETAILS[event.language ?? 'sl'] ?? EVENT_DETAILS.sl).block}`;
};

const hasValidAllDayDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date);

const formatIcsDateTime = (value: Date | string = new Date()) => {
  const date = typeof value === 'string' ? new Date(value) : value;
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
};

const buildIcsEventLines = (event: CalendarEventLinkInput & { uid: string; dtstamp?: Date | string }) => {
  if (!event.title || !event.uid) return [];

  const schedule = getCalendarSchedule(event);
  if (!schedule) return [];

  return [
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(event.uid)}`,
    `DTSTAMP:${formatIcsDateTime(event.dtstamp)}`,
    schedule.allDay
      ? `DTSTART;VALUE=DATE:${formatGoogleCalendarDate(schedule.start)}`
      : `DTSTART:${formatIcsDateTime(schedule.start)}`,
    schedule.allDay
      ? `DTEND;VALUE=DATE:${formatGoogleCalendarDate(schedule.end)}`
      : `DTEND:${formatIcsDateTime(schedule.end)}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
    event.location ? `LOCATION:${escapeIcsText(event.location)}` : '',
    `DESCRIPTION:${escapeIcsText(getCalendarDescription(event, schedule.allDay))}`,
    'END:VEVENT'
  ].filter(Boolean);
};

const buildIcsCalendarLines = (language: 'sl' | 'en', veventLines: string[]) => [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  `PRODID:-//Slovenski Tekaski Koledar//STK Website//${language === 'en' ? 'EN' : 'SL'}`,
  'CALSCALE:GREGORIAN',
  'METHOD:PUBLISH',
  ...veventLines,
  'END:VCALENDAR'
].map(foldIcsLine);


export const buildGoogleCalendarEventUrl = (event: CalendarEventLinkInput) => {
  const schedule = getCalendarSchedule(event);
  if (!event.title || !schedule) return '';

  const dates = schedule.allDay
    ? [formatGoogleCalendarDate(schedule.start), formatGoogleCalendarDate(schedule.end)]
    : [formatIcsDateTime(schedule.start), formatIcsDateTime(schedule.end)];
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: dates.join('/'),
    details: getCalendarDescription(event, schedule.allDay)
  });

  if (!schedule.allDay) params.set('ctz', LJUBLJANA_TIME_ZONE);
  if (event.location) params.set('location', event.location);

  return `${GOOGLE_CALENDAR_EVENT_URL}?${params.toString()}`;
};

const escapeIcsText = (value: string) => value
  .replace(/\\/g, '\\\\')
  .replace(/;/g, '\\;')
  .replace(/,/g, '\\,')
  .replace(/\r?\n/g, '\\n');

const foldIcsLine = (line: string) => {
  const maxLength = 75;
  if (line.length <= maxLength) return line;

  const parts: string[] = [];
  let remaining = line;
  while (remaining.length > maxLength) {
    parts.push(remaining.slice(0, maxLength));
    remaining = ` ${remaining.slice(maxLength)}`;
  }
  parts.push(remaining);
  return parts.join('\r\n');
};

const slugifyFilenamePart = (value: string) => value
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 80) || 'tek';

export const buildIcsFilename = ({ title, date }: Pick<CalendarEventLinkInput, 'title' | 'date'>) => {
  if (!title || !hasValidAllDayDate(date)) return 'stk-dogodek.ics';
  return `${date}-${slugifyFilenamePart(title)}.ics`;
};

export const buildIcsCalendarEvent = (event: CalendarEventLinkInput) => {
  if (!event.title) return '';
  const veventLines = buildIcsEventLines({
    ...event,
    uid: event.uid || `${event.date}-${slugifyFilenamePart(event.title)}@slovenski-tekaski-koledar`
  });
  if (!veventLines.length) return '';

  return `${buildIcsCalendarLines(event.language ?? 'sl', veventLines).join('\r\n')}\r\n`;
};

export const buildIcsCalendar = ({ events, language = 'sl', dtstamp = new Date() }: MultiIcsCalendarInput) => {
  const seen = new Set<string>();
  const prepared = events
    .filter((event) => event.title && hasValidAllDayDate(event.date) && event.uid && getNextDate(event.date))
    .filter((event) => {
      if (seen.has(event.uid)) return false;
      seen.add(event.uid);
      return true;
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, language === 'en' ? 'en' : 'sl-SI'));

  if (!prepared.length) return '';

  const veventLines = prepared.flatMap((event) => buildIcsEventLines({ ...event, language: event.language ?? language, dtstamp }));
  return `${buildIcsCalendarLines(language, veventLines).join('\r\n')}\r\n`;
};

export const buildIcsDataUrl = (event: CalendarEventLinkInput) => {
  const ics = buildIcsCalendarEvent(event);
  return ics ? `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}` : '';
};

const OUTLOOK_CALENDAR_EVENT_URL = 'https://outlook.live.com/calendar/0/action/compose';

export const buildOutlookCalendarEventUrl = (event: CalendarEventLinkInput) => {
  const schedule = getCalendarSchedule(event);
  if (!event.title || !schedule) return '';

  const params = new URLSearchParams({
    rru: 'addevent',
    subject: event.title,
    startdt: schedule.start,
    enddt: schedule.end,
    allday: String(schedule.allDay),
    body: getCalendarDescription(event, schedule.allDay)
  });

  if (event.location) params.set('location', event.location);

  return `${OUTLOOK_CALENDAR_EVENT_URL}?${params.toString()}`;
};

export type RegistrationDeadlineCalendarInputOptions = {
  eventId: string;
  eventYear: string;
  eventTitle: string;
  deadlineKind: 'early' | 'registration';
  deadlineDate: string;
  detailUrl?: string;
  registrationUrl?: string;
  language?: 'sl' | 'en';
};

export const buildRegistrationDeadlineCalendarInput = ({
  eventId,
  eventYear,
  eventTitle,
  deadlineKind,
  deadlineDate,
  detailUrl = '',
  registrationUrl = '',
  language = 'sl'
}: RegistrationDeadlineCalendarInputOptions): CalendarEventLinkInput => {
  const labels = language === 'en'
    ? { early: 'Early-registration deadline', registration: 'Registration deadline', verify: 'Verify the deadline in the official announcement.', detail: 'STK detail:', signup: 'Official registration:' }
    : { early: 'Rok cenejše prijave', registration: 'Rok prijave', verify: 'Rok preverite v uradnem razpisu.', detail: 'STK stran:', signup: 'Uradna prijava:' };
  const safeDetailUrl = normalizeDetailUrl(detailUrl);
  const safeRegistrationUrl = normalizeDetailUrl(registrationUrl);
  return {
    title: `${labels[deadlineKind]}: ${eventTitle}`,
    date: deadlineDate,
    noticeUrl: safeDetailUrl,
    registrationUrl: safeRegistrationUrl,
    language,
    uid: `${eventYear}-${eventId}-${deadlineKind}-deadline-${deadlineDate.replace(/-/g, '')}@slovenski-tekaski-koledar`,
    descriptionOverride: [labels.verify, safeDetailUrl ? `${labels.detail} ${safeDetailUrl}` : '', safeRegistrationUrl ? `${labels.signup} ${safeRegistrationUrl}` : ''].filter(Boolean).join('\n')
  };
};
