import { createHash } from 'node:crypto';
import pilot from './data/run-slovenia-2027.js';
import type { PublicRaceEvent } from './utils-event-detail';
import type { AdditionalEventData } from './utils-additional';
import { formatRaceDistances } from './utils-distance-format.js';

// A deliberately bounded 2027 editorial selection, not another race database.
// Public cards always resolve against the existing build-time Master API snapshot.
export const RUN_SLOVENIA_GROUPS = [
  { slug: 'alps-soca', title: 'Alps & Soča Valley', intro: 'Plan a running getaway among alpine peaks and turquoise rivers. Find a race that fits your dates and distance.', teaser: 'Julian Alps UTMB, Soča Outdoor and more', action: 'Explore mountain & river races', rows: ['69','68','42','21','31'], highlight: '69', heroRow: '42' },
  { slug: 'coast-karst-vipava', title: 'Coast, Karst & Vipava', intro: 'Run along the Adriatic coast, across the Karst and through the Vipava Valley. Compare confirmed road and trail races for your next trip.', teaser: 'Istrian Marathon, Parenzana and UTVV', action: 'Explore coastal & vineyard races', rows: ['7','5','22','8'], highlight: '8', heroRow: '7' },
  { slug: 'city-road', title: 'City & Road Races', intro: 'Discover Slovenian cities through road running, from Ljubljana to Maribor and Radenci. Find a race and plan your visit around it.', teaser: 'Ljubljana Marathon, Maribor and Radenci', action: 'Explore city & road races', rows: ['47','29','70','11'], highlight: '47', heroRow: '47' },
] as const;
export type RunSloveniaGroup = (typeof RUN_SLOVENIA_GROUPS)[number];
export const runSloveniaPath = (group: RunSloveniaGroup) => `/en/run-slovenia/${group.slug}/`;

const identityMatches = (event: PublicRaceEvent, row: (typeof pilot)[number]) => event.year === row.year && event.row === row.row && event.naziv_prireditve === row.title && event.place === row.place && event.region === row.region;
const findPilot = (event: PublicRaceEvent) => pilot.find(row => identityMatches(event, row));
const hash = (value: string) => createHash('sha256').update(value.trim(), 'utf8').digest('hex');

export function resolveRunSloveniaEvents(group: RunSloveniaGroup, upcoming: PublicRaceEvent[]) {
  return group.rows.flatMap(row => {
    const candidates = upcoming.filter(event => event.year === '2027' && event.row === row);
    return candidates.length === 1 && findPilot(candidates[0]) ? candidates : [];
  });
}
export function runSloveniaGroupForEvent(event: PublicRaceEvent | null) {
  if (!event || !findPilot(event)) return undefined;
  return RUN_SLOVENIA_GROUPS.find(group => group.rows.some(row => row === event.row));
}

// Translations are editorial snapshots of public content, never the source of truth.
// If the original note, edition date or fee changes, show the current source text
// rather than advertising stale English conditions. Translations are independent.
export function runSloveniaTranslation(event: (PublicRaceEvent & { additionalData?: AdditionalEventData | null }) | null) {
  if (!event) return undefined;
  const row = findPilot(event);
  if (!row || row.date !== event.date) return undefined;
  const notes = hash(event.publicNotes) === row.notesSha256 ? { familyInfo: row.familyInfo, publicNotes: row.publicNotes } : undefined;
  const additional = event.additionalData;
  const feeEnglish = additional && additional.year === event.year && additional.date === event.date && additional.masterRow === event.row && additional.eventTitle === row.title && additional.reliability.toLowerCase() === 'visoka' && hash(additional.registrationDescription) === row.feeSha256 ? row.feeEnglish : undefined;
  return { notes, feeEnglish };
}
export function runSloveniaDateLabel(event: PublicRaceEvent) {
  const festival: Record<string, string> = { '69': '16–19 Sep 2027', '68': '25–27 Jun 2027', '42': '20–21 Aug 2027', '21': '18–20 Jun 2027', '8': '23–25 Apr 2027' };
  return runSloveniaTranslation(event)?.notes && festival[event.row] ? festival[event.row] : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${event.date}T00:00:00Z`));
}
export function runSloveniaDistanceLabel(event: PublicRaceEvent) {
  // Use the canonical race distances, not approximations recorded at design review.
  if (!event.distances) return 'Distance not yet confirmed';
  if (/razdalj[^.\n]{0,80}(?:razlikujejo|nesklad|niso enotni)|razdalje\/višinci[^.\n]{0,80}razlikujejo/iu.test(event.publicNotes)) return 'Course distances vary by source; see race details';
  const values = [...new Set(event.distances.split(';').map(v=>Number(v.trim().replace(',', '.'))).filter(v=>Number.isFinite(v)&&v>0))].sort((a,b)=>a-b);
  if (values.length > 5) {
    const [first, last] = [values[0], values[values.length-1]];
    const format = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2, useGrouping: false });
    return `${format.format(first)}–${format.format(last)} km · ${values.length} distances`;
  }
  return formatRaceDistances(event.distances, 'en');
}
