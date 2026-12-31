import { buildProfileNotes, isDisciplineProgrammeLine, isStructuredStartLine, type ProfileStart } from './utils-race-detail-view.js';
import { getRaceCalendarStartTime } from './utils-calendar.js';
import { matchesRaceDistanceFilter, parseRaceDistancesKm } from './utils-distance-filter.js';
import type { PublicRaceEvent } from './utils-event-detail.js';
import type { AdditionalEventData } from './utils-additional.js';

export type CourseEvent = PublicRaceEvent & { additionalData?: AdditionalEventData | null };
export type Course = {
  km: number; gain?: number; day?: string; time?: string;
  name: string; englishName?: string; kind?: ProfileStart['kind'];
};
export type CourseQuery = {
  distance?: string; elevation?: string; month?: string; since?: string;
  themeKm?: number[]; challenge?: boolean;
};

// Only the validated public programme supplies discipline rows. Never parse prose as numbers.
export function courseFacts(event: CourseEvent): Course[] {
  const km = parseRaceDistancesKm(event.distances);
  const conflict = /višinc[^.\n]{0,100}(?:razlik|nesklad|niso enotni)|višinske[^.\n]{0,100}(?:razlikujejo|nesklad)/iu.test(event.publicNotes);
  const programme = event.publicNotes.split(/\r?\n/).some(line => isStructuredStartLine(line) || isDisciplineProgrammeLine(line));
  if (programme) {
    return buildProfileNotes(event, 'sl').starts.flatMap(s => {
      const distance = Number(s.distance.replace(',', '.'));
      if (!km.includes(distance) || s.kind === 'kids' || s.kind === 'hike' || s.kind === 'family') return [];
      return [{
        km: distance, name: s.name, englishName: s.englishName, day: s.date, kind: s.kind,
        time: s.date && !s.tentative && !s.from && s.time || undefined,
        gain: conflict || s.approximateElevation || s.elevation === undefined ? undefined : Number(s.elevation)
      }];
    });
  }
  // An unstructured multi-distance entry does not establish a date, start or gain per course.
  const single = km.length === 1 && !event.distances.includes(';') && !event.kidsRaces && !event.familyFriendly;
  const data = event.additionalData;
  const raw = single && !conflict && data?.reliability === 'visoka' && data.year === event.year &&
    data.masterSheet === event.year && data.masterRowNumber === Number(event.row) &&
    data.date === event.date && data.eventTitle === event.naziv_prireditve ? data.elevationGain.trim() : '';
  const gain = /^\d+$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : undefined;
  return km.map(distance => ({ km: distance, name: '', gain, day: single ? event.date : undefined,
    time: single ? getRaceCalendarStartTime(event) : undefined }));
}

export function acceptsGain(gain: number | undefined, filter: string) {
  if (!filter) return true;
  if (gain === undefined || !Number.isFinite(gain) || gain < 0) return false;
  switch (filter) {
    case 'max-300': return gain <= 300;
    case 'max-800': return gain <= 800;
    case 'max-1500': return gain <= 1500;
    case 'over-1500': return gain > 1500;
    default: return false;
  }
}

export function matchingCourses(courses: Course[], q: CourseQuery) {
  return courses.filter(c => matchesRaceDistanceFilter(String(c.km), q.distance || '') &&
    (!q.themeKm?.length || q.themeKm.includes(c.km)) &&
    acceptsGain(c.gain, q.elevation || '') &&
    (!q.month || c.day?.slice(5, 7) === q.month) &&
    (!q.since || !!c.day && c.day >= q.since) &&
    (!q.challenge || c.km >= 20 || (c.gain ?? 0) >= 800));
}
