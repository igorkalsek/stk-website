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

const SZTL_ARRIVAL = {
  year: '2027',
  expectedPlace: 'Žalec',
  expectedRegion: 'Savinjska',
  latitude: 46.2554061,
  longitude: 15.1635719,
  sourceUrl: 'https://www.atdsavinjcan.eu/events/12-savinjska-zimska-tekaska-liga-2026-2027/',
  venueSourceUrl: 'https://www.google.com/maps/place/%C5%A0portni+center+%C5%BDalec/@46.2554061,15.1635719,17z/data=!4m6!3m5!1s0x47656fb59a33c5e1:0x243af00128609463!8m2!3d46.2554061!4d15.1635719!16s%2Fg%2F11nn4sh31x',
  sourceCheckedOn: '2026-12-29',
  labelSl: 'Zbirno mesto – Športni center Žalec',
  labelEn: 'Meeting point – Žalec Sports Centre'
};

export const EDITION_ARRIVAL_POINTS: readonly EditionArrivalPoint[] = [
  {
    year: '2026',
    masterRow: 274,
    expectedDate: '2026-12-31',
    expectedTitle: 'Silvestrski tek',
    expectedPlace: 'Ravne na Koroškem',
    expectedRegion: 'Koroška',
    latitude: 46.5435779,
    longitude: 14.9706729,
    sourceUrl: 'https://www.ravne.si/dogodek/1413206',
    venueSourceUrl: 'https://www.oskj.si/osebna-izkaznica/',
    sourceCheckedOn: '2026-12-30',
    labelSl: 'Prijave – OŠ Koroški jeklarji, Javornik 35 (stranski vhod v telovadnico)',
    labelEn: 'Registration – OŠ Koroški jeklarji primary school, Javornik 35 (side entrance to the gym)'
  },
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
  },
  {
    year: '2027',
    masterRow: 19,
    expectedDate: '2027-03-07',
    expectedTitle: '4. Trail po kraških klancih 2027',
    expectedPlace: 'Križ pri Sežani',
    expectedRegion: 'Obalno-kraška',
    latitude: 45.742036084511376,
    longitude: 13.863233554890634,
    sourceUrl: 'https://www.srd-kras.si/trail-2027',
    venueSourceUrl: 'https://www.dsz.si/index.php/sl/aed/949-aed-vaski-dom-kriz',
    sourceCheckedOn: '2026-12-29',
    labelSl: 'Prireditveni prostor – Vaški dom Križ (Križ 2)',
    labelEn: 'Event venue – Križ Village Hall (Križ 2)'
  },
  {
    year: '2027',
    masterRow: 43,
    expectedDate: '2027-03-19',
    expectedTitle: 'Markoton Backyard Ultra 2027',
    expectedPlace: 'Bukovci (Markovci)',
    expectedRegion: 'Podravska',
    latitude: 46.379842,
    longitude: 15.9634875,
    sourceUrl: 'https://protime.si/dogodek/markoton-backyard-ultra-2-edition/',
    venueSourceUrl: 'https://maps.app.goo.gl/26SMsByrXL9woMJu5',
    sourceCheckedOn: '2026-12-29',
    labelSl: 'Športni park Bukovci',
    labelEn: 'Bukovci Sports Park'
  },
  {
    year: '2027',
    masterRow: 44,
    expectedDate: '2027-03-27',
    expectedTitle: 'Najnaj21 2027',
    expectedPlace: 'Sv. Andrej',
    expectedRegion: 'Gorenjska',
    latitude: 46.1364073,
    longitude: 14.3031364,
    sourceUrl: 'https://www.najnaj21.si/kako-do-starta/',
    venueSourceUrl: 'https://www.google.com/maps/place/Sv.+Andrej+38,+4220+%C5%A0kofja+Loka/@46.136549,14.302826,24761m/data=!3m1!1e3!4m6!3m5!1s0x477ac58aedeb4f89:0x77d6db7fa081731!8m2!3d46.1364073!4d14.3031364!16s%2Fg%2F11c4l_t4lr',
    sourceCheckedOn: '2026-12-29',
    labelSl: 'Gostišče Rupar (Sv. Andrej 38)',
    labelEn: 'Rupar restaurant (Sv. Andrej 38)'
  },
  {
    year: '2027',
    masterRow: 45,
    expectedDate: '2027-04-24',
    expectedTitle: 'Markoton 2027',
    expectedPlace: 'Markovci',
    expectedRegion: 'Podravska',
    latitude: 46.379842,
    longitude: 15.9634875,
    sourceUrl: 'https://markoton.si/razpis',
    venueSourceUrl: 'https://maps.app.goo.gl/26SMsByrXL9woMJu5',
    sourceCheckedOn: '2026-12-29',
    labelSl: 'Športni park Bukovci',
    labelEn: 'Bukovci Sports Park'
  },
  {
    ...SZTL_ARRIVAL,
    masterRow: 51,
    expectedDate: '2027-01-03',
    expectedTitle: 'SZTL 2026/2027 – 5. etapa: Plevno'
  },
  {
    ...SZTL_ARRIVAL,
    masterRow: 52,
    expectedDate: '2027-01-17',
    expectedTitle: 'SZTL 2026/2027 – 6. etapa: Mali krog kontra'
  },
  {
    ...SZTL_ARRIVAL,
    masterRow: 53,
    expectedDate: '2027-02-07',
    expectedTitle: 'SZTL 2026/2027 – 7. etapa: Veliki krog kontra'
  },
  {
    ...SZTL_ARRIVAL,
    masterRow: 54,
    expectedDate: '2027-02-21',
    expectedTitle: 'SZTL 2026/2027 – 8. etapa: Rinka kontra'
  },
  {
    ...SZTL_ARRIVAL,
    masterRow: 55,
    expectedDate: '2027-03-07',
    expectedTitle: 'SZTL 2026/2027 – 9. etapa: Plevno kontra'
  },
  {
    ...SZTL_ARRIVAL,
    masterRow: 56,
    expectedDate: '2027-03-21',
    expectedTitle: 'SZTL 2026/2027 – 10. etapa: Vrbensko jezero kontra'
  },
  {
    year: '2027',
    masterRow: 97,
    expectedDate: '2027-01-17',
    expectedTitle: 'Tek od meje do meje',
    expectedPlace: 'Sečovlje–Lazaret',
    expectedRegion: 'Obalno-kraška',
    latitude: 45.4763747,
    longitude: 13.6183244,
    sourceUrl: 'https://www.urbanitekaci.com/post/tek-od-meje-do-meje',
    venueSourceUrl: 'https://maps.app.goo.gl/fBcSuWaLeCN5BsMDA',
    sourceCheckedOn: '2026-12-29',
    labelSl: 'Zbirno mesto – parkirišče Sečovlje (Parenzana)',
    labelEn: 'Meeting point – Sečovlje car park (Parenzana)'
  },
  {
    year: '2027',
    masterRow: 98,
    expectedDate: '2027-04-04',
    expectedTitle: 'Pohorski kerlc',
    expectedPlace: 'Maribor',
    expectedRegion: 'Podravska',
    latitude: 46.5321082,
    longitude: 15.6025039,
    sourceUrl: 'https://protime.si/dogodek/pohorski-kerlc-2027/',
    venueSourceUrl: 'https://www.google.com/maps/place/Sne%C5%BEni+Stadion/@46.5321082,15.6025039,768m/data=!3m2!1e3!4b1!4m6!3m5!1s0x476f781ddebaa671:0xc2d8ed6aa48ad48b!8m2!3d46.5321082!4d15.6025039!16s%2Fg%2F11c604tr_g',
    sourceCheckedOn: '2026-12-29',
    labelSl: 'Prireditveni prostor – Snežni stadion',
    labelEn: 'Event venue – Snežni Stadion'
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
