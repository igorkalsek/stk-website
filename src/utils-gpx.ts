import { GPX_LINKS } from './data/gpx-links.js';
import { safeHttpUrl, type PublicRaceEvent } from './utils-event-detail.js';

export type GpxLink = {
  route: string;
  year: number | null;
  kind: 'GPX' | 'ZIP';
  url: string;
  sourceUrl: string;
};

export type GpxEvent = {
  edition: { year: string; row: string; date: string; name: string; place: string };
  links: readonly GpxLink[];
  /** Explicit organizer confirmation for this exact edition fingerprint; never inferred from the GPX file year. */
  organizerConfirmedForEdition?: true;
};

type EventIdentity = Pick<PublicRaceEvent, 'year' | 'row' | 'date' | 'naziv_prireditve' | 'place'>;

const matchesEdition = (event: EventIdentity, edition: GpxEvent['edition']) =>
  edition.year === event.year && edition.row === event.row && edition.date === event.date
  && edition.name === event.naziv_prireditve && edition.place === event.place;

/** Display an organizer-confirmed warning only for an exact, still-valid edition binding. */
export function hasOrganizerConfirmedGpxEdition(event: EventIdentity, manifest: readonly GpxEvent[] = GPX_LINKS): boolean {
  const binding = manifest.find(({ edition }) => matchesEdition(event, edition));
  return binding?.organizerConfirmedForEdition === true && getGpxLinks(event, manifest).length > 0;
}

/** Reviewed edition snapshots only. Never infer a family match or carry links into another year.
 * A moved row or changed fingerprint fails closed until the binding is reviewed again. */
export function getGpxLinks(event: EventIdentity, manifest: readonly GpxEvent[] = GPX_LINKS): GpxLink[] {
  const match = manifest.find(({ edition }) => matchesEdition(event, edition));
  if (!match) return [];
  const links = new Map<string, { link: GpxLink; routes: Set<string> }>();
  for (const link of match.links) {
    const url = safeHttpUrl(link.url);
    const sourceUrl = safeHttpUrl(link.sourceUrl);
    if (!url || !sourceUrl || !link.route.trim() || !['GPX', 'ZIP'].includes(link.kind)) continue;
    const previous = links.get(url);
    if (previous) {
      // One button for a shared archive, while preserving all reviewed course names.
      previous.routes.add(link.route);
      if (previous.link.year !== link.year) previous.link.year = null;
    } else links.set(url, { link: { ...link, url, sourceUrl }, routes: new Set([link.route]) });
  }
  return [...links.values()].map(({ link, routes }) => ({ ...link, route: [...routes].join(' / ') }));
}

export const gpxYearLabel = (year: number | null, eventYear: string, language: 'sl' | 'en') => {
  if (year === null) return language === 'en' ? 'GPX track · year unconfirmed' : 'GPX-sled · letnica ni potrjena';
  if (year < Number(eventYear)) return language === 'en' ? `Archived GPX track ${year}` : `Arhivska GPX-sled ${year}`;
  return language === 'en' ? `GPX track labelled ${year}` : `GPX-sled z oznako ${year}`;
};
