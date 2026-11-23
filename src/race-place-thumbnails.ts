import { pickString, type PublicRaceEvent } from './utils-event-detail.js';
import type { HomePlaceAiThumbnail } from './utils-home-place-ai.js';

export type RaceThumbnailEntry = {
  year: string;
  row: string;
  date: string;
  rawTitle: string;
  place: string;
  region: string;
  image: HomePlaceAiThumbnail;
};

export function readRacePlaceThumbnails(root: ParentNode) {
  const data = root.querySelector('[data-race-place-thumbnails]')?.textContent;
  const entries: RaceThumbnailEntry[] = data ? JSON.parse(data) : [];
  return new Map(entries.map(entry => [`${entry.year}:${entry.row}`, entry]));
}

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
  entries: ReturnType<typeof readRacePlaceThumbnails>,
  event: PublicRaceEvent,
  escapeHtml: (value: string) => string
): string {
  const entry = entries.get(`${event.year}:${event.row}`);
  if (!entry || entry.date !== event.date || entry.rawTitle !== event.naziv_prireditve ||
    entry.place !== event.place || entry.region !== event.region) return '';
  return `<img class="race-place-thumbnail" data-place-thumbnail-src="${escapeHtml(entry.image.src)}" alt="${escapeHtml(entry.image.alt)}" width="320" height="180" loading="lazy" decoding="async">`;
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
