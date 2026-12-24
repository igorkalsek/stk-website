import { getEventDatePhase } from './utils-date.js';
import { getRegistrationFeeBounds } from './utils-registration-fees.js';
import type { RaceActionIcon } from './utils-action-icons';
import type { PublicRaceEvent } from './utils-event-detail';
import { parseRaceDistancesKm } from './utils-distance-filter.js';

const safeHttpUrl = (value: string) => {
  if (!value) return '';
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
};

const formatEnglishPublicNotes = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const hasFamilyFriendlyContext = /družinam prijazno|family-friendly|otroški teki|children(?:’s|'s)? races/iu.test(trimmed);
  let formatted = trimmed
    .replace(/družinam prijazno:/giu, 'Family-friendly:')
    .replace(/vsak tretji otrok iz družine brezplačen/giu, 'every third child from the same family participates free of charge')
    .replace(/otroški teki brezplačni/giu, 'children’s races are free')
    .replace(/otroški teki/giu, 'children’s races');
  if (hasFamilyFriendlyContext) {
    formatted = formatted
      .replace(/\botroci\b/giu, 'children')
      .replace(/\bbrezplačno\b/giu, 'free of charge');
  }
  return formatted;
};

const formatEnglishSurface = (value: string) => {
  const normalized = value.trim().toLocaleLowerCase('sl-SI');
  const labels: Record<string, string> = { cesta: 'Road', trail: 'Trail', gorski: 'Mountain', kros: 'Cross-country', atletska: 'Track' };
  return labels[normalized] ?? value.trim().replace(/^./, (letter) => letter.toLocaleUpperCase('en-GB'));
};

export type DetailLanguage = 'sl' | 'en';

export type DetailAdditionalData = {
  registrationMinEur: string;
  registrationMaxEur: string;
  registrationDescription?: string;
  registrationDeadline: string;
  earlyRegistrationDeadline: string;
  dayOfRegistration: string;
  elevationGain: string;
  routeUrl: string;
  organizerName?: string;
  organizerUrl?: string;
};
export type DetailEvent = PublicRaceEvent & { additionalData?: DetailAdditionalData | null };

export type DetailAction = { kind: 'registration' | 'notice'; label: string; url: string; analyticsType: 'prijava' | 'razpis' };
export type DetailRow = { label: string; value: string; url?: string; analyticsType?: string; ariaLabel?: string; description?: string; sourceLanguage?: 'sl' };
export type DetailHighlightIconKey = Extract<RaceActionIcon, 'ultra' | 'elevation' | 'family' | 'cup' | 'distances' | 'free' | 'race-day-registration'>;
export type DetailHighlightCard = { key: string; label: string; value: string; iconKey: DetailHighlightIconKey };

const hasText = (value: string | undefined | null) => Boolean(value?.trim());
const normalizePublicActionUrlForComparison = (value: string | undefined | null) => {
  const normalized = safeHttpUrl(value ?? '');
  if (!normalized) return '';
  const url = new URL(normalized);
  url.hash = '';
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/$/, '');
  const sortedParams = [...url.searchParams.entries()].sort(([aName, aValue], [bName, bValue]) =>
    aName.localeCompare(bName) || aValue.localeCompare(bValue)
  );
  url.search = '';
  sortedParams.forEach(([name, value]) => url.searchParams.append(name, value));
  return url.href;
};

export const areEquivalentPublicActionUrls = (first: string | undefined | null, second: string | undefined | null): boolean => {
  const firstComparable = normalizePublicActionUrlForComparison(first);
  const secondComparable = normalizePublicActionUrlForComparison(second);
  return Boolean(firstComparable && secondComparable && firstComparable === secondComparable);
};

export type OrganizerView = { name: string; url: string };

export const buildOrganizerView = (event: DetailEvent): OrganizerView | null => {
  const name = event.additionalData?.organizerName?.trim() ?? '';
  const candidateUrl = normalizeDetailUrl(event.additionalData?.organizerUrl);
  const url = candidateUrl
    && !areEquivalentPublicActionUrls(candidateUrl, event.noticeUrl)
    && !areEquivalentPublicActionUrls(candidateUrl, event.registrationUrl)
    ? candidateUrl
    : '';
  return name || url ? { name, url } : null;
};

const normalizeSameResourceUrlForComparison = (value: string | undefined | null) => {
  const normalized = safeHttpUrl(value ?? '');
  if (!normalized) return '';
  const url = new URL(normalized);
  url.hash = '';
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/$/, '');
  return url.href;
};

const areSameDetailResources = (first: string | undefined | null, second: string | undefined | null): boolean => {
  const firstComparable = normalizeSameResourceUrlForComparison(first);
  const secondComparable = normalizeSameResourceUrlForComparison(second);
  return Boolean(firstComparable && secondComparable && firstComparable === secondComparable);
};

export const normalizeDetailUrl = (value: string | undefined | null) => safeHttpUrl(value ?? '');



export const formatDetailSurface = (value: string, language: DetailLanguage) =>
  language === 'en' ? formatEnglishSurface(value) : value.trim().toLocaleLowerCase('sl-SI').replace(/^./, (letter) => letter.toLocaleUpperCase('sl-SI'));

export const formatDetailMoneyRange = (minValue = '', maxValue = '', language: DetailLanguage = 'sl') => {
  const formatAmount = (amount: number) => amount.toLocaleString(language === 'en' ? 'en-GB' : 'sl-SI', { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(amount) ? 0 : 2 });
  const { min, max } = getRegistrationFeeBounds(minValue, maxValue);
  if (min !== null && max !== null) {
    return min === max ? `${formatAmount(min)} €` : `${formatAmount(min)}–${formatAmount(max)} €`;
  }
  if (min !== null) return `${language === 'en' ? 'From' : 'Od'} ${formatAmount(min)} €`;
  if (max !== null) return `${language === 'en' ? 'Up to' : 'Do'} ${formatAmount(max)} €`;
  return '';
};

const formatYesNo = (value: string, language: DetailLanguage) => {
  const normalized = value.trim().toLocaleLowerCase('sl-SI');
  if (['da', 'yes', 'true'].includes(normalized)) return language === 'en' ? 'Yes' : 'Da';
  if (['ne', 'no', 'false'].includes(normalized)) return language === 'en' ? 'No' : 'Ne';
  return value.trim();
};

const normalizeNote = (value: string) => value.replace(/\s+/g, ' ').trim().toLocaleLowerCase('sl-SI');
const hasFamilyNoteContext = (value: string) => /družinam prijazno|družin(?:ski|ska|sko|am|e|o)|otro(?:ški|ška|ško|ških|kom|ci|cih|ke)|najmlajš|kids?|children(?:’s|'s)?/iu.test(value);
const uniqueDistances = (value: string) => [...new Set(parseRaceDistancesKm(value))].sort((a, b) => a - b);
const parseElevationGain = (value: string | undefined | null) => {
  const trimmed = value?.trim() ?? '';
  if (!/^\d+$/.test(trimmed)) return null;
  const elevation = Number(trimmed);
  return Number.isFinite(elevation) && elevation > 0 ? elevation : null;
};
const isExplicitYes = (value: string | undefined | null) => ['da', 'yes', 'true'].includes((value ?? '').trim().toLocaleLowerCase('sl-SI'));
const hasTrailOrMountainSurface = (value: string) => /trail|gorsk|hrib|planin|mountain/iu.test(value.trim());
export const formatHighlightDistanceWithUnit = (value: number, language: DetailLanguage) => {
  const locale = language === 'en' ? 'en-GB' : 'sl-SI';
  if (value < 1) {
    return `${Math.round(value * 1000).toLocaleString(locale, { maximumFractionDigits: 0 })} m`;
  }
  return `${value.toLocaleString(locale, { maximumFractionDigits: 6, minimumFractionDigits: 0 })} km`;
};

const formatHighlightDistance = (value: number, language: DetailLanguage) =>
  value.toLocaleString(language === 'en' ? 'en-GB' : 'sl-SI', { maximumFractionDigits: 6, minimumFractionDigits: 0 });

export const formatFamilyPublicNote = (value: string, language: DetailLanguage = 'sl') => {
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (!trimmed) return '';
  const isRecognizedFamilyNote = /družinam prijazno|otroški teki|vsak tretji otrok iz družine/iu.test(trimmed);

  if (language === 'en') {
    const translated = formatEnglishPublicNotes(trimmed);
    const hasSlovenianFamilyCopy = hasFamilyNoteContext(translated) && /\b(?:družin\w*|otrok\w*|otro\w*|najmlajš\w*|brezplač\w*)\b/iu.test(translated);
    return hasSlovenianFamilyCopy ? trimmed : translated;
  }
  if (!isRecognizedFamilyNote) return trimmed;

  let formatted = trimmed
    .replace(/^družinam prijazno:/iu, 'Družinam prijazno:')
    .replace(/\b(\d+(?:\.\d+)?)\s*km\b/giu, (_match, amount: string) => `${amount.replace('.', ',')} km`)
    .replace(/\s*\/\s*/g, '/')
    .replace(/otroški teki\s+((?:\d+(?:[,.]\d+)?\s*(?:m|km)\/?)+)/iu, (_match, distances: string) => {
      const parts = distances.split('/').map((part) => part.trim()).filter(Boolean);
      if (parts.length === 0) return 'otroški teki';
      if (parts.length === 1) return `otroški teki na ${parts[0]}`;
      return `otroški teki na ${parts.slice(0, -1).join(', ')} in ${parts[parts.length - 1]}`;
    })
    .replace(/vsak tretji otrok iz družine brezplačen/iu, 'vsak tretji otrok iz iste družine nastopi brezplačno');

  return formatted.replace(/\s+([.;,])/g, '$1');
};

const splitNoteSentences = (notes: string) => notes
  .split(/(?<=[!?])\s+|(?<=\.)\s+(?=["'“„‘]?\p{Lu})/u)
  .map((sentence) => sentence.trim())
  .filter(Boolean);

const familyNoteSentences = (notes: string) => notes.split(/\r?\n/)
  .flatMap(splitNoteSentences)
  .filter(hasFamilyNoteContext);

const uniqueNoteSentences = (sentences: string[]) =>
  [...new Map(sentences.map((sentence) => [normalizeNote(sentence), sentence])).values()];

const extractChildrenDistancesLabel = (notes: string, language: DetailLanguage) => {
  const match = notes.match(/otroški teki\s+((?:\d+(?:[,.]\d+)?\s*(?:m|km)\/?)+)/iu);
  if (!match) return language === 'en' ? 'Listed by the organizer' : 'Navedeni pri organizatorju';
  const distances = match[1]
    .replace(/\b(\d+(?:\.\d+)?)\s*km\b/giu, (_match, amount: string) => `${amount.replace('.', language === 'sl' ? ',' : '.')} km`)
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean);
  if (distances.length === 0) return language === 'en' ? 'Listed by the organizer' : 'Navedeni pri organizatorju';
  if (distances.length === 1) return distances[0];
  return language === 'en'
    ? `${distances.slice(0, -1).join(', ')} and ${distances[distances.length - 1]}`
    : `${distances.slice(0, -1).join(', ')} in ${distances[distances.length - 1]}`;
};

const formatDistanceRangeValue = (shortestDistance: number, longestDistance: number, language: DetailLanguage) => language === 'en'
  ? `From ${formatHighlightDistanceWithUnit(shortestDistance, language)} to ${formatHighlightDistanceWithUnit(longestDistance, language)}`
  : `Od ${formatHighlightDistanceWithUnit(shortestDistance, language)} do ${formatHighlightDistanceWithUnit(longestDistance, language)}`;


export const buildPrimaryActions = (event: Pick<DetailEvent, 'registrationUrl' | 'noticeUrl'>, language: DetailLanguage): DetailAction[] => {
  const registrationUrl = normalizeDetailUrl(event.registrationUrl);
  const noticeUrl = normalizeDetailUrl(event.noticeUrl);
  const labels = language === 'en'
    ? { registration: 'Registration', notice: 'Official info', combined: 'Official info and registration' }
    : { registration: 'Prijava', notice: 'Razpis', combined: 'Razpis in prijava' };
  if (areEquivalentPublicActionUrls(registrationUrl, noticeUrl)) return [{ kind: 'registration', label: labels.combined, url: registrationUrl, analyticsType: 'prijava' }];
  return [
    registrationUrl ? { kind: 'registration', label: labels.registration, url: registrationUrl, analyticsType: 'prijava' } : null,
    noticeUrl ? { kind: 'notice', label: labels.notice, url: noticeUrl, analyticsType: 'razpis' } : null
  ].filter((item): item is DetailAction => Boolean(item));
};

const ahotuPilot = {
  year: '2027',
  row: '11',
  date: '2027-05-15',
  naziv_prireditve: '45. Maraton treh src',
  place: 'Radenci',
  url: 'https://www.ahotu.com/event/maraton-treh-src?linkId=lp_509155&sourceId=stk&tenantId=ahotu'
};

type ProfileAction = DetailAction & { sponsored?: true; archiveLabel?: string };
type ProfileActionEvent = Pick<DetailEvent, 'registrationUrl' | 'noticeUrl' | 'year' | 'row' | 'date' | 'naziv_prireditve' | 'place'>;

export const buildProfileActions = (event: ProfileActionEvent, language: DetailLanguage, todayIso?: string): {
  actions: ProfileAction[];
  affiliateDisclosure: string;
} => {
  const actions = buildPrimaryActions(event, language);
  const pilot = ahotuPilot;
  if (
    event.year !== pilot.year || event.row !== pilot.row || event.date !== pilot.date ||
    event.naziv_prireditve !== pilot.naziv_prireditve || event.place !== pilot.place ||
    !actions.some((action) => action.kind === 'registration') ||
    getEventDatePhase(event.date, todayIso) === 'past' ||
    !/^https:\/\/www\.ahotu\.com\/event\/maraton-treh-src\?linkId=lp_[0-9]+&sourceId=stk&tenantId=ahotu$/.test(pilot.url)
  ) return { actions, affiliateDisclosure: '' };

  const labels = language === 'en'
    ? {
      affiliate: 'Register via Ahotu',
      organiser: 'Register with organiser',
      disclosure: 'Affiliate link'
    }
    : {
      affiliate: 'Prijava prek Ahotu',
      organiser: 'Prijava pri organizatorju',
      disclosure: 'Partnerska povezava'
    };

  return {
    actions: [
      { kind: 'registration', label: labels.affiliate, url: pilot.url, analyticsType: 'prijava', sponsored: true },
      ...actions.map((action) => action.kind === 'registration'
        ? { ...action, label: labels.organiser, archiveLabel: action.label }
        : action)
    ],
    affiliateDisclosure: labels.disclosure
  };
};

export const buildKeyFacts = (_event: DetailEvent, _language: DetailLanguage): DetailRow[] => [];


export const buildRegistrationRows = (event: DetailEvent, language: DetailLanguage, formatDate: (value: string) => string): DetailRow[] => {
  const data = event.additionalData;
  if (!data) return [];
  const labels = language === 'en'
    ? { fee: 'Entry fee', deadline: 'Registration deadline', early: 'Cheaper registration until', raceDay: 'Race-day registration' }
    : { fee: 'Startnina', deadline: 'Rok prijave', early: 'Cenejša prijava do', raceDay: 'Prijava na dan dogodka' };
  const isIsoDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
  const fmtDate = (value: string) => isIsoDate(value) ? formatDate(value) : value.trim();
  const day = formatYesNo(data.dayOfRegistration, language);
  const feeDescription = data.registrationDescription?.trim() ?? '';
  const { min, max } = getRegistrationFeeBounds(data.registrationMinEur, data.registrationMaxEur, feeDescription);
  const feeAmount = min !== null || max !== null
    ? formatDetailMoneyRange(data.registrationMinEur, data.registrationMaxEur, language)
    : '';
  // Keep the full source, including conditions and caveats, without deriving prices from prose.
  const description = feeDescription && normalizeNote(feeDescription) !== normalizeNote(feeAmount) ? feeDescription : '';
  const compactValue = feeAmount || (description.length > 140
    ? (language === 'en' ? 'Organizer’s fee terms' : 'Po pogojih organizatorja')
    : '');
  const feeRow: DetailRow = {
    label: labels.fee,
    value: compactValue || description,
    ...(compactValue && description ? { description } : {}),
    ...(description ? { sourceLanguage: 'sl' as const } : {})
  };
  return [
    feeRow,
    { label: labels.deadline, value: data.registrationDeadline && !isIsoDate(data.registrationDeadline) ? fmtDate(data.registrationDeadline) : '' },
    { label: labels.early, value: data.earlyRegistrationDeadline && !isIsoDate(data.earlyRegistrationDeadline) ? fmtDate(data.earlyRegistrationDeadline) : '' },
    { label: labels.raceDay, value: day }
  ].filter((item) => hasText(item.value));
};

export const buildCourseRows = (event: DetailEvent, language: DetailLanguage): DetailRow[] => {
  const data = event.additionalData;
  if (!data) return [];
  const labels = language === 'en'
    ? { route: 'Route or map', routeIncluded: 'Course is included in the race information', routeOpen: 'Open route or map', elevation: 'Elevation gain', aria: 'Open route or map', ariaIncluded: 'Open race information with course details' }
    : { route: 'Trasa ali zemljevid', routeIncluded: 'Trasa je vključena v razpis', routeOpen: 'Odpri traso ali zemljevid', elevation: 'Višinska razlika', aria: 'Odpri traso ali zemljevid', ariaIncluded: 'Odpri razpis s podatki o trasi' };
  const routeUrl = normalizeDetailUrl(data.routeUrl);
  const routeIsNotice = areSameDetailResources(data.routeUrl, event.noticeUrl);
  const rows: Array<DetailRow | null> = [
    routeUrl ? { label: labels.route, value: routeIsNotice ? labels.routeIncluded : labels.routeOpen, url: routeUrl, analyticsType: 'trasa', ariaLabel: routeIsNotice ? labels.ariaIncluded : labels.aria } : null,
    hasText(data.elevationGain) ? { label: uniqueDistances(event.distances).length > 1
      ? (language === 'en' ? 'Elevation gain (distance unspecified)' : 'Višinski vzpon (razdalja ni navedena)')
      : labels.elevation, value: `${data.elevationGain.trim()} m+` } : null
  ];
  return rows.filter((item): item is DetailRow => Boolean(item && hasText(item.value)));
};


export const buildCourseHeading = (event: DetailEvent, language: DetailLanguage, hasGpx = false): string => {
  if (hasGpx) return language === 'en' ? 'Routes, elevation and GPX' : 'Trase, višinci in GPX';
  const data = event.additionalData;
  if (!data) return '';
  const hasRoute = Boolean(normalizeDetailUrl(data.routeUrl));
  const hasElevation = hasText(data.elevationGain);
  if (language === 'en') {
    if (hasRoute && hasElevation) return 'Course and elevation';
    if (hasRoute) return 'Course';
    if (hasElevation) return 'Elevation';
    return '';
  }
  if (hasRoute && hasElevation) return 'Trasa in višinski podatki';
  if (hasRoute) return 'Trasa';
  if (hasElevation) return 'Višinski podatki';
  return '';
};

export const buildFamilyInfo = (event: DetailEvent, language: DetailLanguage): string[] => {
  const notes = event.publicNotes || '';
  if (!event.familyFriendly && !event.kidsRaces) return [];
  const sentences = familyNoteSentences(notes);
  if (sentences.length) return uniqueNoteSentences(sentences).map((sentence) => formatFamilyPublicNote(sentence, language));
  if (event.familyFriendly) return [language === 'en' ? 'Family-friendly race.' : 'Družinam prijazno.'];
  if (event.kidsRaces) return [language === 'en' ? 'Children’s races are listed by the organizer.' : 'Organizator navaja otroške teke.'];
  return [];
};

// Exclude profile duplicates before applying the card limit, so distinct insights survive.
const redundantProfileHighlightKeys = new Set(['ultra', 'elevation', 'family', 'cup', 'distances', 'race-day-registration']);
const collectRaceHighlightCards = (event: DetailEvent, language: DetailLanguage, profile = false): DetailHighlightCard[] => {
  const distances = uniqueDistances(event.distances);
  const longestDistance = distances.length ? distances[distances.length - 1] : null;
  const shortestDistance = distances.length ? distances[0] : null;
  const elevation = parseElevationGain(event.additionalData?.elevationGain);
  const hasStrongUltra = longestDistance !== null && longestDistance >= 80;
  const hasUltra = longestDistance !== null && longestDistance > 42.2;
  const hasShortSteep = longestDistance !== null && longestDistance <= 12 && elevation !== null && elevation >= 800 && hasTrailOrMountainSurface(event.surface);
  const hasChildren = event.kidsRaces;
  const hasFamily = event.familyFriendly;
  const { registrationMinEur, registrationMaxEur, registrationDescription } = event.additionalData ?? {};
  const feeBounds = getRegistrationFeeBounds(registrationMinEur, registrationMaxEur, registrationDescription);
  // A 0 € fee already communicates a fully free race. Only call out a free
  // option separately when a non-free option is also explicitly bounded.
  const hasPartlyFreeFee = feeBounds.min === 0 && feeBounds.max !== null && feeBounds.max > 0;
  const hasRaceDayRegistration = isExplicitYes(event.additionalData?.dayOfRegistration);
  const labels = language === 'en'
    ? {
      ultra: 'Ultra distance', steep: 'Steep course', elevation: 'Elevation gain', children: 'Children’s races', family: 'Family-friendly', cup: 'Cup', distances: 'Distances', free: 'Free option', raceDay: 'Race-day registration', yes: 'Yes'
    }
    : {
      ultra: 'Ultra razdalja', steep: 'Strm tek', elevation: 'Višinska razlika', children: 'Otroški teki', family: 'Družinam prijazno', cup: 'Pokal', distances: 'Razdalje', free: 'Brezplačna možnost', raceDay: 'Prijava na dan', yes: 'Da'
    };
  const highlights: DetailHighlightCard[] = [];
  const add = (card: DetailHighlightCard) => {
    if ((profile && redundantProfileHighlightKeys.has(card.key)) || highlights.length >= 4 || highlights.some((item) => item.key === card.key)) return;
    highlights.push(card);
  };

  if (hasStrongUltra && longestDistance !== null) {
    add({ key: 'ultra', label: labels.ultra, value: `${formatHighlightDistance(longestDistance, language)} km`, iconKey: 'ultra' });
  } else if (hasUltra && longestDistance !== null) {
    add({ key: 'ultra', label: labels.ultra, value: `${formatHighlightDistance(longestDistance, language)} km`, iconKey: 'ultra' });
  }
  if (hasShortSteep) {
    add({ key: 'short-steep', label: labels.steep, value: language === 'en' ? 'Short and steep' : 'Kratko in strmo', iconKey: 'elevation' });
  }
  if (!hasShortSteep && elevation !== null && elevation >= 500) {
    add({ key: 'elevation', label: labels.elevation, value: `${elevation} m+`, iconKey: 'elevation' });
  }
  if (hasChildren) {
    add({ key: 'family', label: labels.children, value: extractChildrenDistancesLabel(event.publicNotes || '', language), iconKey: 'family' });
  } else if (hasFamily) {
    add({ key: 'family', label: labels.family, value: language === 'en' ? 'Explicitly listed' : 'Izrecno navedeno', iconKey: 'family' });
  }
  if (event.cup.trim()) {
    add({ key: 'cup', label: labels.cup, value: event.cup.trim(), iconKey: 'cup' });
  }
  if (distances.length >= 3 && shortestDistance !== null && longestDistance !== null) {
    add({ key: 'distances', label: labels.distances, value: formatDistanceRangeValue(shortestDistance, longestDistance, language), iconKey: 'distances' });
  }
  if (hasPartlyFreeFee) {
    add({ key: 'free-fee', label: labels.free, value: language === 'en' ? 'Listed for part of the programme' : 'Za del programa', iconKey: 'free' });
  }
  if (hasRaceDayRegistration) {
    add({ key: 'race-day-registration', label: labels.raceDay, value: labels.yes, iconKey: 'race-day-registration' });
  }
  return highlights.length >= (profile ? 1 : 2) ? highlights : [];
};

export const buildRaceHighlightCards = (event: DetailEvent, language: DetailLanguage): DetailHighlightCard[] =>
  collectRaceHighlightCards(event, language);
export const buildProfileHighlights = (event: DetailEvent, language: DetailLanguage): DetailHighlightCard[] =>
  collectRaceHighlightCards(event, language, true);

export const buildRaceHighlights = (event: DetailEvent, language: DetailLanguage): string[] => buildRaceHighlightCards(event, language).map((highlight) => `${highlight.label}: ${highlight.value}`);


export const buildPublicNotes = (event: DetailEvent, language: DetailLanguage): string => {
  const notes = event.publicNotes.trim();
  if (!notes) return '';
  const familySentences = event.familyFriendly || event.kidsRaces
    ? new Set(familyNoteSentences(notes).map(normalizeNote))
    : new Set<string>();
  const remaining = notes.split(/\r?\n/).map((line) =>
    familySentences.size
      ? splitNoteSentences(line).filter((sentence) => !familySentences.has(normalizeNote(sentence))).join(' ')
      : line
  ).join('\n').trim();
  return language === 'en' ? formatEnglishPublicNotes(remaining) : remaining;
};

// This is used only for a jump link to the original prose.
export const hasStartNote = (notes: string) => /(?<!\p{L})[sš]tart(?!nin)\p{L}*/iu.test(notes);

export const splitProfileNoteParagraphs = (notes: string): string[] => notes.trim().split(/\r?\n/)
  .map((line) => line.trim())
  .filter(Boolean)
  .flatMap((line) => {
    if (line.length <= 200 || isProgrammeLine(line)) return [line];
    return splitNoteSentences(line);
  });

export type ProfileStart = {
  name: string;
  distance: string;
  elevation?: string;
  approximateElevation?: boolean;
  kind?: 'hike' | 'family' | 'kids' | 'pairs';
  date?: string;
  time: string;
  englishName?: string;
  place?: string;
  tentative?: boolean;
  from?: boolean;
};

export const isStructuredStartLine = (line: string) => /^Štarti\s*:/iu.test(line.trim());
export const isDisciplineProgrammeLine = (line: string) => /^Program disciplin\s*:/iu.test(line.trim());
const isProgrammeLine = (line: string) => isStructuredStartLine(line) || isDisciplineProgrammeLine(line);

const structuredStartKinds = new Map<string, ProfileStart['kind']>([
  ['pohod', 'hike'], ['družinski tek', 'family'], ['otroški tek', 'kids'], ['dvojice', 'pairs']
]);

const maxStructuredStartDayOffset = 2;
const millisecondsPerDay = 86_400_000;

const parseStructuredStart = (entry: string): (ProfileStart & { date: string }) | null => {
  const parts = entry.split('|').map((part) => part.trim());
  const [name, distanceLabel, dateTime, ...details] = parts;
  if (parts.length < 3 || parts.length > 5 || !/\p{L}/u.test(name) || /\p{C}/u.test(name)) return null;

  const distance = /^(\d+(?:[,.]\d+)?) km$/.exec(distanceLabel)?.[1];
  const when = /^(\d{4}-\d{2}-\d{2}) ((?:[01]\d|2[0-3]):[0-5]\d)$/.exec(dateTime);
  const km = Number(distance?.replace(',', '.'));
  if (!distance || !Number.isFinite(km) || km <= 0 || !when) return null;
  const [, date, time] = when;
  const midnight = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== date) return null;

  const elevation = /^(0|[1-9]\d*) m\+$/.exec(details[0] ?? '')?.[1];
  const kindLabel = details[elevation === undefined ? 0 : 1];
  const kind = kindLabel === undefined ? undefined : structuredStartKinds.get(kindLabel);
  if (details.length !== Number(elevation !== undefined) + Number(kind !== undefined) ||
      (elevation !== undefined && !Number.isSafeInteger(Number(elevation)))) return null;

  return { name, distance, date, time, ...(elevation !== undefined && { elevation }), ...(kind && { kind }) };
};

const parseStructuredStarts = (line: string, event: DetailEvent): ProfileStart[] => {
  if (!line.startsWith('Štarti: ')) return [];
  const entries = line.slice('Štarti: '.length).split(';').map(parseStructuredStart);
  if (entries.length < 2 || entries.some((entry) => entry === null)) return [];
  const starts = entries.filter((entry) => entry !== null);
  const names = new Set(starts.map(({ name }) => normalizeNote(name.normalize('NFC'))));
  if (names.size !== starts.length) return [];

  const officialDistances = new Set(uniqueDistances(event.distances));
  const covered = new Set<number>();
  for (const { distance, kind } of starts) {
    const km = Number(distance.replace(',', '.'));
    if (officialDistances.has(km)) covered.add(km);
    else if (kind !== 'kids' && kind !== 'family' && kind !== 'hike') return [];
  }
  if (!officialDistances.size || covered.size !== officialDistances.size) return [];

  starts.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  if (starts[0].date !== event.date) return [];
  const lastDate = starts[starts.length - 1].date;
  const elapsedDays = (Date.parse(lastDate) - Date.parse(event.date)) / millisecondsPerDay;
  return elapsedDays <= maxStructuredStartDayOffset ? starts : [];
};

// A separate presentation contract for individually verified facts with an
// incomplete timetable. It never interprets narrative notes or guesses distances.
const parseDisciplineProgramme = (line: string, event: DetailEvent): ProfileStart[] => {
  if (!line.startsWith('Program disciplin: ')) return [];
  const official = new Set(uniqueDistances(event.distances));
  const names = new Set<string>();
  const entries = line.slice('Program disciplin: '.length).split(';');
  const starts: ProfileStart[] = [];
  for (const entry of entries) {
    const [name, distanceLabel, when, ...details] = entry.split('|').map(part => part.trim());
    if (!name || !/\p{L}/u.test(name) || /\p{C}/u.test(name) || when === undefined) return [];
    const key = normalizeNote(name.normalize('NFC'));
    if (names.has(key)) return [];
    names.add(key);
    const distance = distanceLabel === '' ? '' : /^(\d+(?:[,.]\d+)?) km$/.exec(distanceLabel)?.[1];
    if (distance === undefined || (distance && (!Number.isFinite(Number(distance.replace(',', '.'))) || Number(distance.replace(',', '.')) <= 0))) return [];
    const dateTime = when ? /^(\d{4}-\d{2}-\d{2})(?: (predvidoma |od )?((?:[01]\d|2[0-3]):[0-5]\d))?$/.exec(when) : null;
    if (when && !dateTime) return [];
    const [, date, qualifier, time = ''] = dateTime ?? [];
    if (date) {
      const midnight = new Date(`${date}T00:00:00Z`);
      const days = (midnight.getTime() - Date.parse(event.date)) / millisecondsPerDay;
      if (!Number.isFinite(days) || midnight.toISOString().slice(0, 10) !== date || days < 0 || days > maxStructuredStartDayOffset) return [];
    }
    const start: ProfileStart = { name, distance, time, ...(date && { date }), ...(qualifier === 'predvidoma ' && { tentative: true }), ...(qualifier === 'od ' && { from: true }) };
    for (const detail of details) {
      const elevation = /^(okoli )?(0|[1-9]\d*) m\+$/.exec(detail);
      if (elevation && start.elevation === undefined && Number.isSafeInteger(Number(elevation[2]))) {
        start.elevation = elevation[2];
        if (elevation[1]) start.approximateElevation = true;
      }
      else if (structuredStartKinds.has(detail) && !start.kind) start.kind = structuredStartKinds.get(detail);
      else if (detail.startsWith('kraj: ') && detail.length > 6 && !start.place && !/\p{C}/u.test(detail)) start.place = detail.slice(6);
      else if (detail.startsWith('en: ') && detail.length > 4 && !start.englishName && !/\p{C}/u.test(detail)) start.englishName = detail.slice(4);
      else return [];
    }
    if (distance && !official.has(Number(distance.replace(',', '.'))) && !['kids','family','hike'].includes(start.kind ?? '')) return [];
    if (!distance && !time && !date && start.elevation === undefined) return [];
    starts.push(start);
  }
  return starts.sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || (a.time || '99:99').localeCompare(b.time || '99:99'));
};

const parsePilotStart = (part: string, isCaven: boolean): ProfileStart | null => {
  const timed = /^(.*?) ob ((?:[01]?\d|2[0-3]):[0-5]\d)[.;,]?$/.exec(part);
  if (!timed) return null;
  const [, description, rawTime] = timed;
  const time = rawTime.padStart(5, '0');

  if (isCaven) {
    const course = /^([\p{L}][\p{L} -]*): (\d+(?:[,.]\d+)?) km \/ (\d+) m\+$/u.exec(description);
    return course ? { name: course[1], distance: course[2], elevation: course[3], time } : null;
  }

  const family = /^Družinam prijazno: (\d+)-km (družinski trail)$/iu.exec(description);
  if (family) return { name: family[2][0].toUpperCase() + family[2].slice(1), distance: family[1], kind: 'family', time };
  const course = /^(pohod )?([\p{Lu}][\p{L} -]*) (\d+(?:[,.]\d+)?) km$/u.exec(description);
  return course ? { name: course[2], distance: course[3], kind: course[1] ? 'hike' : undefined, time } : null;
};

// Presentation only: recognise the already published Istrian-style note with a
// dated heading and two named runs sharing the explicitly stated start town.
// Do not loosen the confirmed Štarti: contract, infer a pin, or use these times
// for exports. Any unfamiliar, partial or conflicting line stays in Notes.
const parseAnnouncedStarts = (notes: string, event: DetailEvent) => {
  const lines = notes.split(/\r?\n/);
  const candidates = lines.map((line, index) => ({ line, index }))
    .filter(({ line }) => /^Štarti\s+\d/iu.test(line.trim()));
  if (candidates.length !== 1) return null;
  const { line, index } = candidates[0];
  if (line.length > 700) return null;
  const heading = /^Štarti (\d{1,2})\.\s*(\d{1,2})\.:\s*(.+)$/iu.exec(line.trim());
  if (!heading || event.date !== `${event.year}-${heading[2].padStart(2, '0')}-${heading[1].padStart(2, '0')}`) return null;

  const layout = /^(.*?) v (Ankaranu|Izoli);\s*(.*?) in (.*?) v (Ankaranu|Izoli)\.\s*(.*?) v (Ankaranu|Izoli)\.(?=\s|$)/iu.exec(heading[3]);
  if (!layout) return null;
  const town = (locative: string) => locative.toLocaleLowerCase('sl-SI') === 'ankaranu' ? 'Ankaran' : 'Izola';
  const specifications = [
    { text: layout[1], place: town(layout[2]), name: 'Maraton', englishName: 'Marathon', isWalk: false },
    { text: layout[3], place: town(layout[5]), name: 'Polmaraton', englishName: 'Half marathon', isWalk: false },
    { text: layout[4], place: town(layout[5]), name: 'Rekreativni tek', englishName: 'Recreational run', isWalk: false },
    { text: layout[6], place: town(layout[7]), name: 'Nordijska hoja', englishName: 'Nordic walking', isWalk: true }
  ];
  const starts: ProfileStart[] = [];
  for (const { text, place, name, englishName, isWalk } of specifications) {
    const entry = /^([\p{L} ]+?)(?: \((\d+(?:[,.]\d+)?) km\))?( predvidoma)? ob ((?:[01]\d|2[0-3]):[0-5]\d)$/iu.exec(text);
    if (!entry || normalizeNote(entry[1]) !== normalizeNote(name) || Boolean(entry[2]) === isWalk) return null;
    starts.push({ name, englishName, place, distance: entry[2] ?? '', date: event.date, time: entry[4], tentative: Boolean(entry[3]) });
  }

  const covered = [...new Set(starts.filter(({ distance }) => distance).map(({ distance }) => Number(distance.replace(',', '.'))))]
    .sort((a, b) => a - b);
  const expected = uniqueDistances(event.distances);
  if (expected.length !== 3 || covered.length !== 3 || covered.some((distance, i) => distance !== expected[i])) return null;
  const remainder = heading[3].slice(layout[0].length).trim();
  if (hasStartNote(remainder)) return null;
  lines[index] = remainder;
  return { starts, publicNotes: lines.join('\n').trim() };
};

const buildRejectedProgrammeNotes = (event: DetailEvent, language: DetailLanguage) => {
  if (!event.familyFriendly && !event.kidsRaces) return { familyInfo: [], publicNotes: event.publicNotes };

  const familyInfo = new Map<string, string>();
  const remaining = event.publicNotes.split(/\r?\n/).flatMap((line) => {
    // Keep the rejected source line intact and extract family details only from ordinary prose.
    if (isProgrammeLine(line) || !hasFamilyNoteContext(line)) return [line];
    const sentences = splitNoteSentences(line).filter((sentence) => {
      if (!hasFamilyNoteContext(sentence)) return true;
      familyInfo.set(normalizeNote(sentence), sentence);
      return false;
    });
    return sentences.length ? [sentences.join(' ')] : [];
  });

  return familyInfo.size
    ? { familyInfo: [...familyInfo.values()], publicNotes: remaining.join('\n') }
    : { familyInfo: buildFamilyInfo({ ...event, publicNotes: '' }, language), publicNotes: event.publicNotes };
};

export const buildHeroElevation = (event: DetailEvent, starts: ProfileStart[], language: DetailLanguage) => {
  if (Number(event.year) < 2027 || starts.some(start => start.elevation !== undefined)) return null;
  const gain = parseElevationGain(event.additionalData?.elevationGain);
  const distances = uniqueDistances(event.distances);
  if (starts.length > 1 && distances.length === 1) return null;
  if (gain === null || !distances.length || /višinc[^.\n]{0,80}(?:razlik|nesklad|niso enotni)|višinske[^.\n]{0,80}(?:razlikujejo|nesklad)/iu.test(event.publicNotes)) return null;
  const multiple = distances.length > 1 || starts.length > 1;
  return { label: multiple ? (language === 'en' ? 'Maximum elevation gain' : 'Največji vzpon') : (language === 'en' ? 'Elevation gain' : 'Višinci'), value: `${gain.toLocaleString(language === 'en' ? 'en-GB' : 'sl-SI')} m+` };
};

export const buildProfileNotes = (event: DetailEvent | null | undefined, language: DetailLanguage) => {
  const original = { familyInfo: [] as string[], publicNotes: '', starts: [] as ProfileStart[], hideStartTime: false, hideDistances: false };
  if (!event) return original;

  const { year, row, date, naziv_prireditve, place } = event;
  const isCaven = year === '2026' && row === '251' && date === '2026-11-21' && naziv_prireditve === 'Čaven Vertikal & Trail' && place === 'Lokavec';
  const isVelenje = year === '2026' && row === '267' && date === '2026-12-05' && naziv_prireditve === 'Velenje Trail 2026' && place === 'Velenje';

  const lines = event.publicNotes.trim().split(/\r?\n/);
  const programLines = lines.filter(isProgrammeLine);
  if (programLines.length) {
    const partial = programLines.length === 1 && isDisciplineProgrammeLine(programLines[0]);
    const starts = programLines.length === 1 && isProgrammeLine(lines[lines.length - 1])
      ? (partial ? parseDisciplineProgramme(programLines[0].trim(), event) : parseStructuredStarts(programLines[0].trim(), event))
      : [];
    if (!starts.length) {
      return {
        ...original,
        ...buildRejectedProgrammeNotes(event, language),
        hideStartTime: true
      };
    }

    const remaining = { ...event, publicNotes: lines.slice(0, -1).join('\n') };
    const familyInfo = buildFamilyInfo(remaining, language);
    return {
      familyInfo, publicNotes: buildPublicNotes(remaining, language),
      starts, hideStartTime: !partial || starts.length > 1 || starts.some(start => Boolean(start.time)),
      hideDistances: !partial || (uniqueDistances(event.distances).length > 0 &&
        uniqueDistances(event.distances).every(km => starts.some(start => start.distance !== '' && Number(start.distance.replace(',', '.')) === km)))
    };
  }

  const familyInfo = buildFamilyInfo(event, language);
  const publicNotes = buildPublicNotes(event, language);
  const notes = { ...original, familyInfo, publicNotes };

  const announced = parseAnnouncedStarts(publicNotes, event);
  if (announced) return { ...notes, ...announced, hideStartTime: true, hideDistances: true };

  // Keep the previous note formats for the two verified pilot editions.
  if (!isCaven && !isVelenje) return notes;

  const starts: ProfileStart[] = [];
  let ambiguous = false;
  const withoutStarts = (notes: string) => splitNoteSentences(notes)
    .flatMap((sentence) => sentence.split(/(?<=\bob \d{1,2}:\d{2}[;,])\s+/u))
    .filter((part) => {
      if (!/\bkm\b.*\bob \d{1,2}:\d{2}/u.test(part)) return true;
      const start = parsePilotStart(part, isCaven);
      if (!start) {
        ambiguous = true;
        return true;
      }
      starts.push(start);
      return false;
    })
    .join(' ');
  const remainingFamily = familyInfo.map(withoutStarts).filter(Boolean);
  const remainingNotes = withoutStarts(publicNotes);

  const uniqueNames = new Set(starts.map(({ name }) => name.toLowerCase()));
  const kinds = starts.filter(({ kind }) => kind).map(({ kind }) => kind);
  if (ambiguous || starts.length !== (isCaven ? 3 : 4) || uniqueNames.size !== starts.length ||
      (isVelenje && (kinds.length !== 2 || !kinds.includes('family') || !kinds.includes('hike')))) {
    return { ...notes, hideStartTime: true };
  }

  const eventDistances = uniqueDistances(event.distances);
  const startDistances = new Set(starts.map(({ distance }) => Number(distance.replace(',', '.'))));
  return {
    familyInfo: remainingFamily, publicNotes: remainingNotes,
    starts: starts.sort((a, b) => a.time.localeCompare(b.time)),
    hideStartTime: true,
    hideDistances: eventDistances.length > 0 && eventDistances.every((distance) => startDistances.has(distance))
  };
};
