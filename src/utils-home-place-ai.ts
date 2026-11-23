import type { NearbyEditionBinding } from './utils-nearby-index.js';
import type { NearbyEditionLocation } from './utils-nearby-races.js';
import {
  selectRacePlaceAi, type PlaceAiEditionBinding, type PlaceAiEditionIdentity, type PlaceAiRecord
} from './utils-place-photo.js';

export type HomePlaceAiThumbnail = { src: string; alt: string };

export function selectHomePlaceAiThumbnail(
  race: PlaceAiEditionIdentity,
  bindings: readonly NearbyEditionBinding[],
  locations: readonly NearbyEditionLocation[],
  catalogue: readonly PlaceAiRecord[],
  lang: 'sl' | 'en',
  aiEditionBindings: readonly PlaceAiEditionBinding[] = []
): HomePlaceAiThumbnail | null {
  const selection = selectRacePlaceAi(race, bindings, locations, catalogue, lang, aiEditionBindings);
  if (!selection) return null;
  const { image, placeId } = selection;
  const thumbnailPath = catalogue.find(item => item.placeId === placeId)?.thumbnailPath;
  if (thumbnailPath !== image.src.replace(/\.webp$/, '-thumb.webp')) return null;
  return { src: thumbnailPath, alt: image.alt };
}

/** Shared HTML for static cards and API-refresh cards, so their image markup stays identical. */
export function renderHomePlaceAiThumbnail(image: HomePlaceAiThumbnail | null, lang: 'sl' | 'en'): string {
  if (!image) return '';
  const escape = (value: string) => value.replace(/[&<>'"]/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  }[char] ?? char));
  return `<figure class="home-race-place-image" data-home-place-ai><img src="${escape(image.src)}" alt="${escape(image.alt)}" loading="lazy" decoding="async" width="320" height="180"></figure>`;
}
