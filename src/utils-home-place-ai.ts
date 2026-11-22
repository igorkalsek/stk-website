import type { NearbyEditionBinding } from './utils-nearby-index.js';
import { resolveNearbyEditionLocation, type NearbyEditionLocation } from './utils-nearby-races.js';
import { selectApprovedPlaceAi, type PlaceAiRecord } from './utils-place-photo.js';

type HomeRaceIdentity = {
  year: string;
  row: string;
  date: string;
  rawTitle: string;
  place: string;
  region: string;
};

export type HomePlaceAiThumbnail = { src: string; alt: string };

/** Reuse the DEV-056 exact-edition guard. A place-name match alone must never assign an image. */
export function selectHomePlaceAiThumbnail(
  race: HomeRaceIdentity,
  bindings: readonly NearbyEditionBinding[],
  locations: readonly NearbyEditionLocation[],
  catalogue: readonly PlaceAiRecord[],
  lang: 'sl' | 'en'
): HomePlaceAiThumbnail | null {
  if (!/^20\d{2}$/.test(race.year) || !/^[1-9]\d*$/.test(race.row)) return null;
  const matches = bindings.filter((item) => item.year === race.year && item.masterRow === Number(race.row));
  if (matches.length !== 1) return null;
  const binding = matches[0];
  if (binding.expectedDate !== race.date || binding.expectedTitle !== race.rawTitle ||
    binding.expectedPlace !== race.place || binding.expectedRegion !== race.region) return null;
  if (!resolveNearbyEditionLocation({
    year: race.year, row: race.row, date: race.date, naziv_prireditve: race.rawTitle,
    place: race.place, region: race.region
  }, locations)) return null;

  const approved = selectApprovedPlaceAi(binding.placeId, catalogue, lang);
  const thumbnailPath = catalogue.find((item) => item.placeId === binding.placeId)?.thumbnailPath;
  if (!approved || !/^\/images\/places\/ai\/[a-z0-9-]+-thumb\.webp$/.test(thumbnailPath ?? '') ||
    thumbnailPath !== approved.src.replace(/\.webp$/, '-thumb.webp')) return null;
  return { src: thumbnailPath!, alt: approved.alt };
}

/** Shared HTML for static cards and API-refresh cards, so their image markup stays identical. */
export function renderHomePlaceAiThumbnail(image: HomePlaceAiThumbnail | null, lang: 'sl' | 'en'): string {
  if (!image) return '';
  const escape = (value: string) => value.replace(/[&<>'"]/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  }[char] ?? char));
  const hint = lang === 'sl' ? 'AI-upodobitev kraja, ne dejanski štart ali trasa teka.'
    : 'AI depiction of the place, not the actual race start or route.';
  return `<figure class="home-race-place-image" data-home-place-ai><img src="${escape(image.src)}" alt="${escape(image.alt)}" loading="lazy" decoding="async" width="320" height="180"><figcaption title="${escape(hint)}" aria-label="${escape(hint)}">AI</figcaption></figure>`;
}
