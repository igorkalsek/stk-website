import { parsePracticalEdition, type PracticalEdition } from './utils-race-practical.js';
import { renderActionIcon, type RaceActionIcon } from './utils-action-icons.js';
import { getRegistrationFeeBounds } from './utils-registration-fees.js';
import { DEFAULT_PUBLIC_YEAR, type PublicYear } from './utils-public-year.js';

export type ApiRecord = Record<string, unknown>;

export type AdditionalEventData = {
  year: string;
  masterSheet: string;
  masterRow: string;
  masterRowNumber: number;
  reliability: string;
  date: string;
  eventTitle: string;
  registrationMinEur: string;
  registrationMaxEur: string;
  registrationDescription: string;
  registrationDeadline: string;
  earlyRegistrationDeadline: string;
  dayOfRegistration: string;
  elevationGain: string;
  routeUrl: string;
  organizerName?: string;
  organizerUrl?: string;
  practical?: PracticalEdition;
};

export type EventWithAdditionalRow = {
  year?: string;
  row?: string;
  id?: string;
  date?: string;
  datum?: string;
  title?: string;
  displayTitle?: string;
  naziv_prireditve?: string;
  additionalData?: AdditionalEventData | null;
};

const ADDITIONAL_API_URL = 'https://stk-master-api.igor-kalsek.workers.dev/additional';
const ADDITIONAL_API_TIMEOUT_MS = 15_000;
const ARRAY_KEYS = ['data', 'events', 'items', 'rows', 'results', 'additional'];
const HIGH_RELIABILITY = 'visoka';
const TITLE_STOP_WORDS = new Set([
  'tek',
  'teki',
  'trail',
  'trails',
  'maraton',
  'polmaraton',
  'prireditev',
  'prireditve'
]);

const asRecord = (value: unknown): ApiRecord | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as ApiRecord : null;

export const toAdditionalArray = (payload: unknown): ApiRecord[] => {
  if (Array.isArray(payload)) return payload.filter(asRecord) as ApiRecord[];

  const record = asRecord(payload);
  if (!record) return [];

  for (const key of ARRAY_KEYS) {
    const value = record[key];
    if (Array.isArray(value)) return value.filter(asRecord) as ApiRecord[];
  }

  return [];
};

const pick = (item: ApiRecord, key: string): string => {
  const value = item[key];
  return value === undefined || value === null ? '' : String(value).trim();
};

const normalizeRow = (value: string) => {
  const trimmed = value.trim();
  return trimmed ? Number(trimmed) : Number.NaN;
};

const hasValidRowNumber = (value: number) => Number.isFinite(value);

const isDevelopment = () => Boolean(import.meta.env?.DEV);

const warnAdditionalDataSkipped = (reason: string, context: Record<string, unknown>) => {
  if (!isDevelopment()) return;
  console.warn(`[additional-data] Skipped additional row: ${reason}`, context);
};

const normalizeTitle = (value: string) =>
  value
    .toLocaleLowerCase('sl-SI')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const titleTokens = (value: string) =>
  normalizeTitle(value)
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !TITLE_STOP_WORDS.has(token));

const titlesAppearUnrelated = (additionalTitle: string, eventTitle: string) => {
  const additionalTokens = titleTokens(additionalTitle);
  const eventTokens = new Set(titleTokens(eventTitle));

  if (!additionalTokens.length || !eventTokens.size) return false;
  return !additionalTokens.some((token) => eventTokens.has(token));
};

const safeUrl = (value: string) => {
  if (!value) return '';
  const candidate = value.match(/https?:\/\/[^\s,;]+/i)?.[0] ?? value.trim();
  try {
    const url = new URL(candidate);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
};

export const mapAdditionalRow = (item: ApiRecord): AdditionalEventData => {
  const masterRow = pick(item, 'master_row');
  const practical = parsePracticalEdition(pick(item, 'opombe_dodatno'));

  return {
    year: pick(item, 'leto'),
    masterSheet: pick(item, 'master_sheet'),
    masterRow,
    masterRowNumber: normalizeRow(masterRow),
    reliability: pick(item, 'zanesljivost'),
    date: pick(item, 'datum'),
    eventTitle: pick(item, 'naziv_prireditve'),
    registrationMinEur: pick(item, 'prijavnina_min_eur'),
    registrationMaxEur: pick(item, 'prijavnina_max_eur'),
    registrationDescription: pick(item, 'prijavnina_opis'),
    registrationDeadline: pick(item, 'rok_prijave'),
    earlyRegistrationDeadline: pick(item, 'rok_cenejse_prijave'),
    dayOfRegistration: pick(item, 'prijave_na_dan_dogodka'),
    elevationGain: pick(item, 'visinski_m_plus'),
    routeUrl: safeUrl(pick(item, 'trasa_url')),
    ...(practical ? { practical } : {}),
    organizerName: pick(item, 'organizator_naziv'),
    organizerUrl: safeUrl(pick(item, 'organizator_url'))
  };
};

const getEventDate = (event: EventWithAdditionalRow) => event.datum ?? event.date ?? '';

const getEventRawTitle = (event: EventWithAdditionalRow) => event.naziv_prireditve ?? '';

const getEventDisplayTitle = (event: EventWithAdditionalRow) => event.displayTitle ?? event.title ?? '';

const isValidAdditionalMatch = (event: EventWithAdditionalRow, additionalRow: AdditionalEventData) => {
  const eventRow = normalizeRow(event.row ?? '');

  if (!hasValidRowNumber(eventRow)) {
    warnAdditionalDataSkipped('event.row is missing', { event });
    return false;
  }

  if (additionalRow.masterRowNumber !== eventRow) return false;

  if (additionalRow.reliability !== HIGH_RELIABILITY) return false;

  const eventDate = getEventDate(event).trim();
  if (!additionalRow.date || !eventDate || additionalRow.date !== eventDate) {
    warnAdditionalDataSkipped('date mismatch', {
      eventRow: event.row,
      additionalMasterRow: additionalRow.masterRow,
      eventDate,
      additionalDate: additionalRow.date
    });
    return false;
  }

  const rawTitle = getEventRawTitle(event).trim();
  const displayTitle = getEventDisplayTitle(event).trim();
  const relatedToRawTitle = rawTitle && !titlesAppearUnrelated(additionalRow.eventTitle, rawTitle);
  const relatedToDisplayTitle = displayTitle && !titlesAppearUnrelated(additionalRow.eventTitle, displayTitle);
  if (additionalRow.eventTitle && !relatedToRawTitle && !relatedToDisplayTitle) {
    warnAdditionalDataSkipped('title appears unrelated', {
      eventRow: event.row,
      additionalMasterRow: additionalRow.masterRow,
      rawTitle,
      displayTitle,
      additionalTitle: additionalRow.eventTitle
    });
    return false;
  }

  return true;
};

export const fetchAdditionalEventData = async (year: PublicYear) => {
  const started = performance.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ADDITIONAL_API_TIMEOUT_MS);
  try {
    const url = year === DEFAULT_PUBLIC_YEAR ? ADDITIONAL_API_URL : `${ADDITIONAL_API_URL}?year=${year}`;
    const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
    if (!response.ok) throw new Error(`Additional API status ${response.status}`);
    return toAdditionalArray(await response.json())
      .map(mapAdditionalRow)
      .filter((row) => row.year === year && row.masterSheet === year);
  } catch (error) {
    console.warn(`[additional-data] API fetch failed after ${Math.round(performance.now() - started)}ms: ${error instanceof Error ? error.message : String(error)}`);
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

export const attachAdditionalDataByMasterRow = <TEvent extends EventWithAdditionalRow>(
  events: TEvent[],
  additionalRows: AdditionalEventData[],
  year: PublicYear
): TEvent[] => {
  const byMasterRow = new Map<number, AdditionalEventData>();

  for (const additionalRow of additionalRows) {
    if (additionalRow.year !== year || additionalRow.masterSheet !== year) continue;
    if (!hasValidRowNumber(additionalRow.masterRowNumber)) {
      warnAdditionalDataSkipped('master_row is missing', { additionalRow });
      continue;
    }

    if (additionalRow.reliability !== HIGH_RELIABILITY) continue;

    if (!byMasterRow.has(additionalRow.masterRowNumber)) {
      byMasterRow.set(additionalRow.masterRowNumber, additionalRow);
    }
  }

  return events.map((event) => {
    if (event.year !== year) {
      warnAdditionalDataSkipped('event year mismatch', { eventYear: event.year, requestedYear: year });
      return { ...event, additionalData: null };
    }
    const eventRow = normalizeRow(event.row ?? '');

    if (!hasValidRowNumber(eventRow)) {
      warnAdditionalDataSkipped('event.row is missing', { event });
      return { ...event, additionalData: null };
    }

    const additionalData = byMasterRow.get(eventRow) ?? null;
    if (!additionalData || !isValidAdditionalMatch(event, additionalData)) {
      return { ...event, additionalData: null };
    }

    return { ...event, additionalData };
  });
};

const formatMoney = (value: number, language: 'sl' | 'en' = 'sl') =>
  new Intl.NumberFormat(language === 'en' ? 'en-GB' : 'sl-SI', { maximumFractionDigits: 2 }).format(value);

const formatEuro = (value: number, language: 'sl' | 'en' = 'sl') =>
  language === 'en' ? `€${formatMoney(value, language)}` : `${formatMoney(value, language)} €`;

const formatRegistrationFeeValue = (additionalData: AdditionalEventData, language: 'sl' | 'en' = 'sl') => {
  const { registrationMinEur, registrationMaxEur, registrationDescription } = additionalData;
  const { min, max } = getRegistrationFeeBounds(registrationMinEur, registrationMaxEur, registrationDescription);

  if (min !== null && max !== null) {
    if (min === max) return formatEuro(min, language);
    return language === 'en'
      ? `€${formatMoney(min, language)}–${formatMoney(max, language)}`
      : `${formatMoney(min, language)}–${formatMoney(max, language)} €`;
  }

  if (min !== null) return language === 'en' ? `from ${formatEuro(min, language)}` : `od ${formatEuro(min, language)}`;
  if (max !== null) return language === 'en' ? `up to ${formatEuro(max, language)}` : `do ${formatEuro(max, language)}`;
  return '';
};

const formatRegistrationFee = (additionalData: AdditionalEventData, label = 'Prijavnina', language: 'sl' | 'en' = 'sl') => {
  const value = formatRegistrationFeeValue(additionalData, language);
  return value ? `${label}: ${value}` : '';
};

const ENGLISH_MONTH_ABBREVIATIONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const parseIsoDateParts = (value: string) => {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const [, year, month, day] = match;
  return { year, month: Number(month), day: Number(day) };
};

const formatSlovenianIsoDate = (value: string) => {
  const parts = parseIsoDateParts(value);
  if (!parts) return '';

  return `${parts.day}. ${parts.month}. ${parts.year}`;
};

const formatEnglishIsoDate = (value: string) => {
  const parts = parseIsoDateParts(value);
  if (!parts || parts.month < 1 || parts.month > 12) return '';

  return `${parts.day} ${ENGLISH_MONTH_ABBREVIATIONS[parts.month - 1]} ${parts.year}`;
};

const formatIsoDate = (value: string, language: 'sl' | 'en' = 'sl') =>
  language === 'en' ? formatEnglishIsoDate(value) : formatSlovenianIsoDate(value);

const formatSlovenianShortIsoDate = (value: string) => {
  const parts = parseIsoDateParts(value);
  if (!parts) return '';

  return `${parts.day}. ${parts.month}.`;
};

const formatCompactIsoDate = (value: string, language: 'sl' | 'en' = 'sl') => {
  const parts = parseIsoDateParts(value);
  if (!parts || parts.month < 1 || parts.month > 12) return '';

  return language === 'en'
    ? `${parts.day} ${ENGLISH_MONTH_ABBREVIATIONS[parts.month - 1]}`
    : formatSlovenianShortIsoDate(value);
};

const todayIsoDateInLjubljana = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'Europe/Ljubljana',
    year: 'numeric'
  }).formatToParts(new Date());
  const getPart = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  return `${getPart('year')}-${getPart('month')}-${getPart('day')}`;
};

const isTodayOrFutureIsoDate = (value: string) =>
  parseIsoDateParts(value) !== null && value >= todayIsoDateInLjubljana();

const normalizeDayOfRegistration = (value: string) => value.toLocaleLowerCase('sl-SI').trim();

const hasDayOfRegistration = (value: string) => ['da', 'yes', 'true'].includes(normalizeDayOfRegistration(value));

const formatDayOfRegistrationValue = (value: string, language: 'sl' | 'en' = 'sl') => {
  const normalized = normalizeDayOfRegistration(value);
  if (hasDayOfRegistration(value)) return language === 'en' ? 'yes' : 'da';
  if (['ne', 'no', 'false'].includes(normalized)) return language === 'en' ? 'no' : 'ne';
  return '';
};

const formatDayOfRegistration = (value: string, language: 'sl' | 'en' = 'sl') => {
  const displayValue = formatDayOfRegistrationValue(value, language);
  if (!displayValue) return '';
  return `${language === 'en' ? 'Race-day registration' : 'Prijave na dan'}: ${displayValue}`;
};

const formatElevationGainValue = (value: string) => {
  const trimmed = value.trim();
  return trimmed ? `${trimmed} m+` : '';
};

const formatElevationGain = (value: string, language: 'sl' | 'en' = 'sl') => {
  const displayValue = formatElevationGainValue(value);
  if (!displayValue) return '';
  return `${language === 'en' ? 'Elevation gain' : 'Višinski metri'}: ${displayValue}`;
};

const ROUTE_URL_HINTS = ['trasa', 'trase', 'route', 'routes', 'gpx', 'strava', 'maps'];

const isGpxRouteUrl = (value: string) => {
  try {
    return new URL(value).pathname.toLocaleLowerCase('sl-SI').endsWith('.gpx');
  } catch {
    return false;
  }
};

const getRouteChipLabel = (value: string, language: 'sl' | 'en' = 'sl') =>
  isGpxRouteUrl(value) ? 'GPX ↗' : language === 'en' ? 'Route ↗' : 'Trasa ↗';

const getRouteUrlLabel = (value: string) => {
  try {
    const url = new URL(value);
    const searchableUrl = decodeURIComponent(`${url.hostname} ${url.pathname} ${url.search}`)
      .toLocaleLowerCase('sl-SI')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    if (/\.pdf(?:$|[?#])/.test(url.pathname.toLocaleLowerCase('sl-SI'))) {
      return { label: 'Več informacij', text: 'Odprite povezavo' };
    }

    return ROUTE_URL_HINTS.some((hint) => searchableUrl.includes(hint))
      ? { label: 'Trasa', text: 'Odprite traso' }
      : { label: 'Več informacij', text: 'Odprite povezavo' };
  } catch {
    return { label: 'Več informacij', text: 'Odprite povezavo' };
  }
};

export const hasRenderableAdditionalData = (additionalData?: AdditionalEventData | null) => {
  if (!additionalData) return false;
  return Boolean(
    formatRegistrationFee(additionalData) ||
    (isTodayOrFutureIsoDate(additionalData.registrationDeadline) &&
      formatSlovenianIsoDate(additionalData.registrationDeadline)) ||
    (isTodayOrFutureIsoDate(additionalData.earlyRegistrationDeadline) &&
      formatSlovenianIsoDate(additionalData.earlyRegistrationDeadline)) ||
    formatDayOfRegistration(additionalData.dayOfRegistration) ||
    formatElevationGain(additionalData.elevationGain) ||
    additionalData.routeUrl
  );
};

type AdditionalDataRenderOptions = {
  eventDate?: string;
  registrationFeeLabel?: string;
  language?: 'sl' | 'en';
  kidsRaces?: boolean;
  eventId?: string;
  eventName?: string;
  includeRoute?: boolean;
  includeRegistrationTiming?: boolean;
  finderFacts?: boolean;
};

export const renderAdditionalDataChips = (
  additionalData: AdditionalEventData | null | undefined,
  escapeHtml: (value: string | number) => string,
  options: AdditionalDataRenderOptions = {}
) => {
  const language = options.language ?? 'sl';
  const eventDate = options.eventDate ?? '';
  const todayIsoDate = todayIsoDateInLjubljana();
  const chips: string[] = [];
  const chip = (label: string, variant: 'price' | 'route' | 'family' | 'neutral' = 'neutral', icon?: RaceActionIcon) =>
    `<span class="${options.finderFacts ? '' : 'event-chip '}event-chip-additional event-chip-additional-${variant}">${options.finderFacts && icon ? `${renderActionIcon(icon)}<span>${escapeHtml(label)}</span>` : escapeHtml(label)}</span>`;

  const deadlineLabel = (value: string, todayLabel: string, futurePrefix: string) => {
    if (options.includeRegistrationTiming === false || !isTodayOrFutureIsoDate(value)) return '';
    if (value === todayIsoDate) return todayLabel;

    const formattedDate = formatCompactIsoDate(value, language);
    return formattedDate ? `${futurePrefix} ${formattedDate}` : '';
  };

  if (additionalData) {
    const registrationFee = formatRegistrationFeeValue(additionalData, language);
    if (registrationFee) {
      chips.push(chip(language === 'en' ? `Entry fee ${registrationFee}` : `Startnina ${registrationFee}`, 'price', 'ticket'));
    }

    const elevationGain = additionalData.elevationGain.trim();
    const elevation = elevationGain ? chip(`+${elevationGain} m`, 'route', 'elevation') : '';
    if (elevation && options.finderFacts) chips.push(elevation);

    const hasRaceDayRegistration = hasDayOfRegistration(additionalData.dayOfRegistration);
    const registrationDeadline = deadlineLabel(
      additionalData.registrationDeadline,
      hasRaceDayRegistration
        ? language === 'en' ? 'Pre-registration by today' : 'Predprijava do danes'
        : language === 'en' ? 'Deadline today' : 'Rok danes',
      hasRaceDayRegistration
        ? language === 'en' ? 'Pre-registration by' : 'Predprijava do'
        : language === 'en' ? 'Deadline' : 'Rok'
    );
    const showRegistrationDeadline = Boolean(
      registrationDeadline &&
      !(additionalData.registrationDeadline === eventDate && hasRaceDayRegistration)
    );

    const earlyRegistrationDeadline = deadlineLabel(
      additionalData.earlyRegistrationDeadline,
      language === 'en' ? 'Cheaper today' : 'Ceneje danes',
      language === 'en' ? 'Cheaper' : 'Ceneje'
    );
    const hasDistinctEarlyRegistrationDeadline = Boolean(
      earlyRegistrationDeadline &&
      (
        !isTodayOrFutureIsoDate(additionalData.registrationDeadline) ||
        additionalData.earlyRegistrationDeadline < additionalData.registrationDeadline
      )
    );
    if (hasDistinctEarlyRegistrationDeadline) {
      chips.push(chip(earlyRegistrationDeadline, 'price'));
    }

    if (showRegistrationDeadline) {
      chips.push(chip(registrationDeadline, 'price'));
    }

    if (hasRaceDayRegistration && options.includeRegistrationTiming !== false) {
      chips.push(chip(language === 'en' ? 'Also on race day' : 'Tudi na dan tekme', 'price'));
    }

    if (elevation && !options.finderFacts) chips.push(elevation);

    if (additionalData.routeUrl && options.includeRoute !== false) {
      const routeTrackingAttributes = [
        'data-stk-track="external-link"',
        'data-stk-action="trasa"',
        options.eventId ? `data-stk-event-id="${escapeHtml(options.eventId)}"` : '',
        options.eventName ? `data-stk-event-name="${escapeHtml(options.eventName)}"` : '',
        eventDate ? `data-stk-event-date="${escapeHtml(eventDate)}"` : '',
        'data-analytics-link-type="trasa"'
      ].filter(Boolean).join(' ');
      chips.push(`<a class="event-chip event-chip-additional event-chip-additional-route" href="${escapeHtml(additionalData.routeUrl)}" target="_blank" rel="noopener noreferrer" ${routeTrackingAttributes}>${escapeHtml(getRouteChipLabel(additionalData.routeUrl, language))}</a>`);
    }
  }

  if (options.kidsRaces) {
    chips.push(chip(language === 'en' ? 'Kids’ races' : 'Otroški teki', 'family'));
  }

  return chips.length ? `<div class="event-additional-chips" aria-label="${escapeHtml(language === 'en' ? 'Additional race details' : 'Dodatni podatki o teku')}">${chips.join('')}</div>` : '';
};

export const renderAdditionalDataBlock = (
  additionalData: AdditionalEventData | null | undefined,
  escapeHtml: (value: string | number) => string,
  options: string | AdditionalDataRenderOptions = ''
) => {
  if (!additionalData) return '';

  const eventDate = typeof options === 'string' ? options : options.eventDate ?? '';
  const language = typeof options === 'string' ? 'sl' : options.language ?? 'sl';
  const registrationFeeLabel = typeof options === 'string' ? 'Prijavnina' : options.registrationFeeLabel ?? (language === 'en' ? 'Entry fees' : 'Prijavnina');

  const registrationDeadline = isTodayOrFutureIsoDate(additionalData.registrationDeadline)
    ? formatIsoDate(additionalData.registrationDeadline, language)
    : '';
  const earlyRegistrationDeadline = isTodayOrFutureIsoDate(additionalData.earlyRegistrationDeadline)
    ? formatIsoDate(additionalData.earlyRegistrationDeadline, language)
    : '';
  const showRegistrationDeadline = Boolean(
    registrationDeadline &&
    !(additionalData.registrationDeadline === eventDate && hasDayOfRegistration(additionalData.dayOfRegistration))
  );
  const routeLabel = additionalData.routeUrl ? getRouteUrlLabel(additionalData.routeUrl) : null;

  if (language === 'en') {
    const englishItems = [
      { label: registrationFeeLabel, value: formatRegistrationFeeValue(additionalData, language) },
      { label: 'Registration deadline', value: showRegistrationDeadline ? registrationDeadline : '' },
      { label: 'Early registration deadline', value: earlyRegistrationDeadline },
      { label: 'Race-day registration', value: formatDayOfRegistrationValue(additionalData.dayOfRegistration, language) },
      { label: 'Elevation gain', value: formatElevationGainValue(additionalData.elevationGain) },
      {
        label: 'Route',
        value: routeLabel
          ? `<a href="${escapeHtml(additionalData.routeUrl)}" target="_blank" rel="noopener noreferrer" data-analytics-link-type="trasa">Open route</a>`
          : ''
      }
    ].filter((item) => item.value);

    if (!englishItems.length) return '';

    return `
      <div class="additional-data-block" aria-label="Additional info">
        <ul class="additional-data-list additional-data-list-vertical">${englishItems.map((item) => `<li class="additional-data-item additional-data-item-vertical"><span class="additional-data-label">${escapeHtml(item.label)}:</span> <span class="additional-data-value">${typeof item.value === 'string' && item.value.includes('<a ') ? item.value : escapeHtml(item.value)}</span></li>`).join('')}</ul>
      </div>
    `;
  }

  const textItems = [
    formatRegistrationFee(additionalData, registrationFeeLabel, language),
    showRegistrationDeadline && `Rok prijave: ${registrationDeadline}`,
    earlyRegistrationDeadline && `Cenejša prijava do: ${earlyRegistrationDeadline}`,
    formatDayOfRegistration(additionalData.dayOfRegistration, language),
    formatElevationGain(additionalData.elevationGain, language)
  ].filter(Boolean).map((item) => escapeHtml(String(item)));
  const routeItem = routeLabel
    ? `${routeLabel.label}: <a href="${escapeHtml(additionalData.routeUrl)}" target="_blank" rel="noopener noreferrer" data-analytics-link-type="trasa">${routeLabel.text}</a>`
    : '';
  const items = [...textItems, routeItem].filter(Boolean);

  if (!items.length) return '';

  return `
    <div class="additional-data-block" aria-label="Dodatni podatki">
      <ul class="additional-data-list">${items.map((item) => `<li class="additional-data-item">${item}</li>`).join('')}</ul>
    </div>
  `;
};
