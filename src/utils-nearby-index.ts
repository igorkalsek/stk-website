import { isApprovedLocation, isValidWgs84, resolveNearbyEditionLocation, type NearbyEvent, type NearbyEditionLocation, type NearbyPoint, type NearbyPrecision } from './utils-nearby-races.js';
import { EDITION_MULTI_START_MAP, type EditionMultiStartMapEntry } from './data/edition-multi-start-map.js';

/** One CC0 reference per place; editions never duplicate its coordinates. */
export type NearbyPlace = NearbyPoint & {
  id: string;
  label: string;
  municipality: string;
  precision: Exclude<NearbyPrecision, 'start'>;
  sourceUrl: string;
  sourceRevision: number;
  sourceClaim: string;
  coordinatePrecisionDegrees: number;
  sourceCheckedOn: string;
  license: 'CC0-1.0';
};

export type NearbyEditionBinding = {
  year: string;
  masterRow: number;
  expectedDate: string;
  expectedTitle: string;
  expectedPlace: string;
  expectedRegion: string;
  placeId: string;
  referenceNote?: string;
  /** Optional edition-specific upgrade; never carried into another edition. */
  start?: NearbyPoint & { sourceUrl: string; sourceCheckedOn: string };
};

/** Fail closed on catalogue/edition collisions and invalid references. */
export function buildNearbyLocationIndex(
  places: readonly NearbyPlace[], bindings: readonly NearbyEditionBinding[]
): readonly NearbyEditionLocation[] {
  const catalog = new Map(places.map(place => [place.id, place]));
  if (catalog.size !== places.length) return [];
  const seen = new Set<string>();
  const result: NearbyEditionLocation[] = [];
  for (const binding of bindings) {
    const key = `${binding.year}!${binding.masterRow}`;
    const place = catalog.get(binding.placeId);
    if (!place || seen.has(key) || !binding.expectedPlace || !binding.expectedRegion) return [];
    seen.add(key);
    const common = {
      ...binding, reviewStatus: 'approved' as const, approved_for_runtime: true,
      sourceEditionYear: Number(binding.year)
    };
    const location: NearbyEditionLocation = binding.start ? {
      ...common, ...binding.start, precision: 'start', sourceKind: 'official-edition-start'
    } : {
      ...common, ...place, sourceKind: 'wikidata-place'
    };
    if (!isApprovedLocation(location)) return [];
    result.push(location);
  }
  return result;
}

/** Arrival points are edition-specific and profile-only. They never enter Finder's distance index. */
export type EditionArrivalPoint = NearbyPoint & {
  year: string;
  masterRow: number;
  expectedDate: string;
  expectedTitle: string;
  expectedPlace: string;
  expectedRegion: string;
  sourceUrl: string;
  venueSourceUrl: string;
  sourceCheckedOn: string;
  labelSl: string;
  labelEn: string;
};

const KRVAVEC_ARRIVAL = {
  year: '2027',
  expectedPlace: 'Krvavec',
  expectedRegion: 'Gorenjska',
  latitude: 46.2849476,
  longitude: 14.4959366,
  sourceUrl: 'https://kalisce.com/blog/wp-content/uploads/2026/11/navzl2627.pdf',
  venueSourceUrl: 'https://rtc-krvavec.si/kako-do-nas',
  sourceCheckedOn: '2026-12-29',
  labelSl: 'Spodnja postaja gondole Krvavec',
  labelEn: 'Krvavec lower gondola station'
};

export const EDITION_ARRIVAL_POINTS: readonly EditionArrivalPoint[] = [
  {
    ...KRVAVEC_ARRIVAL,
    masterRow: 60,
    expectedDate: '2027-01-03',
    expectedTitle: 'KZTL 2026/27 – Krvavec (2. krog)'
  },
  {
    ...KRVAVEC_ARRIVAL,
    masterRow: 65,
    expectedDate: '2027-02-07',
    expectedTitle: 'KZTL 2026/27 – Krvavec (3. krog)'
  },
  {
    year: '2027',
    masterRow: 103,
    expectedDate: '2027-01-17',
    expectedTitle: 'Mozirska liga na Mozirsko kočo 2026/27 – zaključni krog',
    expectedPlace: 'Žekovec (Mozirska koča)',
    expectedRegion: 'Savinjska',
    latitude: 46.3559778,
    longitude: 14.9317608,
    sourceUrl: 'https://trailtek.si/mozirska-liga-na-mozirsko-koco-2026-2027/',
    venueSourceUrl: 'https://www.golte.si/zima/spoznajte/kako-do-nas/',
    sourceCheckedOn: '2026-12-29',
    labelSl: 'Parkirišče pri nihalki Žekovec',
    labelEn: 'Žekovec gondola car park'
  }
];

function isHttpsSource(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

/** Meeting/arrival navigation, not a measured starting line. Stale identities fail closed. */
export function buildEditionArrivalMapLink(
  event: NearbyEvent, locale: 'sl' | 'en', entries: readonly EditionArrivalPoint[] = EDITION_ARRIVAL_POINTS
): { url: string; label: string; notice: string; kind: 'arrival' } | null {
  const candidates = entries.filter(entry => entry.year === event.year && String(entry.masterRow) === event.row);
  if (candidates.length !== 1) return null;
  const entry = candidates[0];
  if (entry.expectedDate !== event.date || entry.expectedTitle !== event.naziv_prireditve ||
      entry.expectedPlace !== event.place || entry.expectedRegion !== event.region ||
      !isValidWgs84(entry) || !isHttpsSource(entry.sourceUrl) || !isHttpsSource(entry.venueSourceUrl) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(entry.sourceCheckedOn) ||
      !entry.labelSl.trim() || !entry.labelEn.trim()) return null;

  const en = locale === 'en';
  return {
    url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${entry.latitude},${entry.longitude}`)}`,
    label: en ? 'Verified arrival point' : 'Potrjena točka prihoda',
    notice: en ? `${entry.labelEn}. This is not a surveyed start line.`
      : `${entry.labelSl}. To ni natančno izmerjena štartna črta.`,
    kind: 'arrival'
  };
}

/** Maps searches stay HTTPS and never turn a place reference into arrival directions. */
export function buildNearbyMapLink(
  event: NearbyEvent, index: readonly NearbyEditionLocation[], locale: 'sl' | 'en'
): { url: string; label: string; notice: string | null; kind?: 'arrival' } {
  const arrival = buildEditionArrivalMapLink(event, locale);
  if (arrival) return arrival;
  const location = resolveNearbyEditionLocation(event, index);
  const query = location ? `${location.latitude},${location.longitude}`
    : [event.place, event.region].filter(Boolean).join(', ');
  const en = locale === 'en';
  const approximate = location && location.precision !== 'start';
  return {
    url: query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : '',
    label: location ? (approximate ? (en ? 'Approximate location' : 'Približna lokacija')
      : (en ? 'Verified start' : 'Potrjen štart')) : (en ? 'Search for place' : 'Iskanje kraja'),
    notice: approximate ? (en ? 'Place reference, not a verified start or arrival point.'
      : 'Krajevna referenca, ne potrjen štart ali točka prihoda.') : null
  };
}

/**
 * Separately linked starts on a race profile. This does not promote either
 * point into the Nearby Finder or replace its strict multi-role validation.
 * Missing/stale edition identity and incomplete or unsafe markers fail closed.
 */
export function buildEditionMultiStartMapLinks(
  event: NearbyEvent, locale: 'sl' | 'en', entries: readonly EditionMultiStartMapEntry[] = EDITION_MULTI_START_MAP
): { note?: string; sourceUrl: string; links: readonly { role: string; label: string; url: string }[] } | null {
  const candidates = entries.filter(entry => entry.year === event.year && String(entry.masterRow) === event.row);
  if (candidates.length !== 1) return null;
  const entry = candidates[0];
  if (entry.expectedDate !== event.date || entry.expectedTitle !== event.naziv_prireditve ||
      entry.expectedPlace !== event.place || entry.expectedRegion !== event.region ||
      !/^https:\/\//i.test(entry.sourceUrl) || !/^\d{4}-\d{2}-\d{2}$/.test(entry.sourceCheckedOn) ||
      entry.starts.length !== 2 || entry.starts.some(start => !start.labelSl.trim() || !start.labelEn.trim())) return null;

  if (entry.kind === 'roadbook') {
    const [saturday, sunday] = entry.starts;
    if (!URL.canParse(entry.sourceUrl) || !/^https:\/\/[^\s?#]+\.pdf$/i.test(entry.sourceUrl) ||
        saturday.role !== 'saturday_start' || sunday.role !== 'sunday_start' ||
        saturday.page === sunday.page || entry.starts.some(start => !Number.isSafeInteger(start.page) || start.page < 1)) return null;
    return {
      note: locale === 'en' ? entry.noteEn : entry.noteSl,
      sourceUrl: entry.sourceUrl,
      links: entry.starts.map(start => ({
        role: start.role,
        label: locale === 'en' ? start.labelEn : start.labelSl,
        url: `${entry.sourceUrl}#page=${start.page}`
      }))
    };
  }

  const roles = new Set<string>();
  const points = new Set<string>();
  for (const start of entry.starts) {
    const pointKey = `${start.latitude},${start.longitude}`;
    if (!/^[a-z][a-z0-9_-]*$/.test(start.role) || roles.has(start.role) ||
        points.has(pointKey) || !isValidWgs84(start)) return null;
    roles.add(start.role);
    points.add(pointKey);
  }
  // This edition has exactly one adult start and one children's start.
  if (!roles.has('adult_start') || !roles.has('youth_start')) return null;
  return {
    sourceUrl: entry.sourceUrl,
    links: entry.starts.map(start => ({
      role: start.role,
      label: locale === 'en' ? start.labelEn : start.labelSl,
      url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${start.latitude},${start.longitude}`)}`
    }))
  };
}
