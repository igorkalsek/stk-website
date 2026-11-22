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

/** DEV-061: AI imagery is a separate, owner-reviewed Draft pilot, not a Commons photograph. */
export type PlaceAiRecord = {
  placeId: string;
  place: string;
  origin: string;
  status: string;
  reviewedOn: string;
  assetPath: string | null;
  thumbnailPath?: string | null;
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

/** DEV-061 image-only bindings use a complete Master snapshot, never coordinates or place-name guesses. */
export type PlaceAiEditionIdentity = {
  year: string; row: string; date: string; rawTitle: string; place: string; region: string;
};

export type PlaceAiEditionBinding = {
  year: string; masterRow: number; expectedDate: string; expectedTitle: string;
  expectedPlace: string; expectedRegion: string; placeId: string;
};

/** A separate, fail-closed AI illustration association; does not validate or assign a race location. */
export function resolveExactPlaceAiEditionId(
  race: PlaceAiEditionIdentity,
  bindings: readonly PlaceAiEditionBinding[],
  catalogue: readonly PlaceAiRecord[]
): string | null {
  if (!/^202[67]$/.test(race.year) || !/^[1-9]\d*$/.test(race.row)) return null;
  const matches = bindings.filter(item => item.year === race.year && item.masterRow === Number(race.row));
  if (matches.length !== 1) return null;
  const item = matches[0];
  if (item.expectedDate !== race.date || item.expectedTitle !== race.rawTitle ||
    item.expectedPlace !== race.place || item.expectedRegion !== race.region) return null;
  const records = catalogue.filter(record => record.placeId === item.placeId);
  if (records.length !== 1) return null;
  const record = records[0];
  if (record.place !== item.expectedPlace && !record.masterPlaceAliases?.includes(item.expectedPlace)) return null;
  return item.placeId;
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
