import { pickString, type PublicRaceEvent } from './utils-event-detail.js';
import { selectHomePlaceAiThumbnail } from './utils-home-place-ai.js';
import { NEARBY_EDITION_BINDINGS } from './data/nearby-geography.js';
import { NEARBY_EDITION_LOCATIONS } from './finder/nearby-production-index.js';
import placeAiPilot from './data/place-ai-pilot.json' with { type: 'json' };
import placeAiEditionBindings from './data/place-ai-edition-bindings.json' with { type: 'json' };

export function findAmbiguousRaceRows(records: readonly Record<string, unknown>[]) {
  const seen = new Set<string>();
  const ambiguous = new Set<string>();
  for (const record of records) {
    const row = pickString(record, 'row');
    if (seen.has(row)) ambiguous.add(row);
    seen.add(row);
  }
  return ambiguous;
}

export function renderRacePlaceThumbnail(
  event: PublicRaceEvent,
  lang: 'sl' | 'en',
  escapeHtml: (value: string) => string
): string {
  const image = selectHomePlaceAiThumbnail({ ...event, rawTitle: event.naziv_prireditve },
    NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS, placeAiPilot.entries, lang, placeAiEditionBindings.entries);
  if (!image) return '';
  return `<img class="race-place-thumbnail" data-place-thumbnail-src="${escapeHtml(image.src)}" alt="${escapeHtml(image.alt)}" width="320" height="180" loading="lazy" decoding="async">`;
}

const observers = new WeakMap<HTMLElement, IntersectionObserver>();

export function observeRacePlaceThumbnails(container: HTMLElement) {
  observers.get(container)?.disconnect();
  const images = container.querySelectorAll<HTMLImageElement>('[data-place-thumbnail-src]');
  const load = (image: HTMLImageElement) => {
    image.src = image.dataset.placeThumbnailSrc!;
  };

  if (typeof IntersectionObserver === 'undefined') {
    images.forEach(load);
    return;
  }
  if (!images.length) return;

  // Native lazy loading alone can fetch images several screens ahead.
  const observer = new IntersectionObserver(entries => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting || !target.isConnected) continue;
      load(target as HTMLImageElement);
      observer.unobserve(target);
    }
  }, { rootMargin: '80px 0px' });
  images.forEach(image => observer.observe(image));
  observers.set(container, observer);
}
