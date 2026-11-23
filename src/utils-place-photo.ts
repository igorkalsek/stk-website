import type { NearbyEditionBinding } from './utils-nearby-index.js';
import { resolveNearbyEditionLocation, type NearbyEditionLocation } from './utils-nearby-races.js';

/** DEV-061: fail-closed selection. A licence is NOT permission to auto-publish. */
export type PlacePhotoRecord = {
  placeId: string;
  source: string;
  author: string;
  license: string;
  licenseUrl: string;
  altSl: string;
  altEn: string;
  status: string;
  visualReview: string;
  assetPath: string | null;
};

export type PublicPlacePhoto = {
  src: string;
  alt: string;
  author: string;
  source: string;
  license: string;
  licenseUrl: string;
};

/** Known Commons licence markers and their canonical terms. Keep this allowlist explicit. */
export function isSupportedPlacePhotoLicense(license: string, licenseUrl: string): boolean {
  const termsByLicense: Record<string, string> = {
    'CC-BY-4.0': 'https://creativecommons.org/licenses/by/4.0/',
    'CC-BY-SA-4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
    'CC-BY-SA-3.0': 'https://creativecommons.org/licenses/by-sa/3.0/',
    'CC0-1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
    'PD-self': 'https://commons.wikimedia.org/wiki/Template:PD-self'
  };
  return Object.hasOwn(termsByLicense, license) && termsByLicense[license] === licenseUrl;
}

/** Only locally hosted, explicitly approved, unambiguous photos may render. */
export function selectPublicPlacePhoto(
  placeId: string | null | undefined,
  records: readonly PlacePhotoRecord[],
  language: 'sl' | 'en'
): PublicPlacePhoto | null {
  if (!/^Q[1-9]\d*$/.test(placeId ?? '')) return null;
  const matches = records.filter((record) => record.placeId === placeId);
  if (matches.length !== 1) return null;
  const item = matches[0];
  if (item.status !== 'PUBLISHED' || item.visualReview !== 'APPROVED') return null;
  // No remote URLs, traversal, SVG, or dynamic paths; explicit optimised raster files only.
  if (!/^\/images\/places\/[a-z0-9-]+\.(?:webp|avif)$/.test(item.assetPath ?? '')) return null;
  if (!/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(item.source)) return null;
  if (!isSupportedPlacePhotoLicense(item.license, item.licenseUrl)) return null;
  if (!item.author.trim() || !item.license.trim() || !item.altSl.trim() || !item.altEn.trim()) return null;
  return {
    src: item.assetPath!, alt: language === 'sl' ? item.altSl : item.altEn,
    author: item.author, source: item.source, license: item.license, licenseUrl: item.licenseUrl
  };
}

/** DEV-061 owner-reviewed AI illustrations. */
export type PlaceAiRecord = {
  placeId: string;
  place: string;
  origin: string;
  status: string;
  reviewedOn: string;
  assetPath: string | null;
  thumbnailPath?: string | null;
  masterRegion?: string;
  masterLocalityAliases?: readonly string[];
  masterPlaceAliases?: readonly string[];
  profileWidth?: number;
  profileHeight?: number;
  altSl: string;
  altEn: string;
};

export type ApprovedPlaceAi = {
  src: string;
  alt: string;
  responsive?: { thumbnail: string; width: number; height: number };
};

/** DEV-061 image overrides use a complete Master snapshot. */
export type PlaceAiEditionIdentity = {
  year: string; row: string; date: string; rawTitle: string; place: string; region: string;
};

export type PlaceAiEditionBinding = {
  year: string; masterRow: number; expectedDate: string; expectedTitle: string;
  expectedPlace: string; expectedRegion: string; placeId: string | null;
  reason?: string;
};

// Public routes decide which years are available. Image bindings only need a canonical edition key.
function hasValidPlaceAiEditionKey(race: PlaceAiEditionIdentity): boolean {
  return /^[1-9]\d{3}$/.test(race.year) && /^[1-9]\d*$/.test(race.row);
}

export function matchesPlaceAiEdition(race: PlaceAiEditionIdentity, binding: PlaceAiEditionBinding): boolean {
  return binding.expectedDate === race.date && binding.expectedTitle === race.rawTitle &&
    binding.expectedPlace === race.place && binding.expectedRegion === race.region;
}

/** A separate, fail-closed AI illustration association; does not validate or assign a race location. */
export function resolveExactPlaceAiEditionId(
  race: PlaceAiEditionIdentity,
  bindings: readonly PlaceAiEditionBinding[],
  catalogue: readonly PlaceAiRecord[]
): string | null {
  if (!hasValidPlaceAiEditionKey(race)) return null;
  const matches = bindings.filter(item => item.year === race.year && item.masterRow === Number(race.row));
  if (matches.length !== 1) return null;
  const item = matches[0];
  if (!item.placeId || !matchesPlaceAiEdition(race, item)) return null;
  const records = catalogue.filter(record => record.placeId === item.placeId);
  if (records.length !== 1) return null;
  const record = records[0];
  if (record.place !== item.expectedPlace && !record.masterPlaceAliases?.includes(item.expectedPlace)) return null;
  return item.placeId;
}

const localityKey = (value: string) => value.trim().normalize('NFC').toLocaleLowerCase('sl-SI');
const regionKey = (value: string) => {
  const region = localityKey(value);
  return region === 'jugovzhodna slovenija' ? 'jugovzhodna' : region;
};

/** A catalogue entry opts in with its verified Master region and exact, reviewed locality aliases. */
export function resolveAutomaticPlaceAiId(
  race: Pick<PlaceAiEditionIdentity, 'place' | 'region'>,
  catalogue: readonly PlaceAiRecord[]
): string | null {
  const place = localityKey(race.place);
  const region = regionKey(race.region);
  if (!place || !region) return null;
  const matches = catalogue.filter(item => item.masterRegion && regionKey(item.masterRegion) === region &&
    (localityKey(item.place) === place || item.masterLocalityAliases?.some(alias => localityKey(alias) === place)));
  return matches.length === 1 ? matches[0].placeId : null;
}

/** Fail closed on missing/duplicate IDs, unreviewed images and nonlocal assets. */
export function selectApprovedPlaceAi(
  placeId: string | null | undefined,
  records: readonly PlaceAiRecord[],
  language: 'sl' | 'en',
  association: 'nearby' | 'edition' = 'nearby'
): ApprovedPlaceAi | null {
  if (!/^Q[1-9]\d*$/.test(placeId ?? '')) return null;
  const matches = records.filter((record) => record.placeId === placeId);
  if (matches.length !== 1) return null;
  const item = matches[0];
  const approvedForEdition = association === 'edition' && item.status === 'OWNER_APPROVED_SELECTION';
  if (item.origin !== 'CHATGPT_IMAGES' || (!approvedForEdition && item.status !== 'OWNER_APPROVED_DRAFT_PILOT')) return null;
  if (!/^20\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(item.reviewedOn)) return null;
  if (!/^\/images\/places\/ai\/[a-z0-9-]+\.webp$/.test(item.assetPath ?? '')) return null;
  if (!item.place.trim() || !item.altSl.trim() || !item.altEn.trim()) return null;
  const image: ApprovedPlaceAi = { src: item.assetPath!, alt: language === 'sl' ? item.altSl : item.altEn };
  if (item.profileWidth === 960 && item.profileHeight === 540 &&
    item.thumbnailPath === image.src.replace(/\.webp$/, '-thumb.webp')) {
    image.responsive = { thumbnail: item.thumbnailPath, width: item.profileWidth, height: item.profileHeight };
  }
  return image;
}

/** Resolve the same illustration for profiles and cards. A stale or conflicting override requires review. */
export function selectRacePlaceAi(
  race: PlaceAiEditionIdentity,
  bindings: readonly NearbyEditionBinding[],
  locations: readonly NearbyEditionLocation[],
  catalogue: readonly PlaceAiRecord[],
  lang: 'sl' | 'en',
  aiEditionBindings: readonly PlaceAiEditionBinding[]
) {
  if (!hasValidPlaceAiEditionKey(race)) return null;
  const isEdition = (item: PlaceAiEditionBinding) => item.year === race.year && item.masterRow === Number(race.row);
  if (aiEditionBindings.some(isEdition)) {
    const placeId = resolveExactPlaceAiEditionId(race, aiEditionBindings, catalogue);
    const image = selectApprovedPlaceAi(placeId, catalogue, lang, 'edition');
    return image ? { image, placeId, match: 'edition' as const } : null;
  }

  const matches = bindings.filter(isEdition);
  if (matches.length > 1) return null;
  const binding = matches[0];
  if (binding) {
    if (!matchesPlaceAiEdition(race, binding) || !resolveNearbyEditionLocation({
      year: race.year, row: race.row, date: race.date, naziv_prireditve: race.rawTitle,
      place: race.place, region: race.region
    }, locations)) return null;
    const image = selectApprovedPlaceAi(binding.placeId, catalogue, lang);
    if (image) return { image, placeId: binding.placeId, match: 'nearby' as const };
  }

  const placeId = resolveAutomaticPlaceAiId(race, catalogue);
  if (binding && binding.placeId !== placeId) return null;
  const image = selectApprovedPlaceAi(placeId, catalogue, lang, 'edition');
  return image ? { image, placeId, match: 'place' as const } : null;
}
