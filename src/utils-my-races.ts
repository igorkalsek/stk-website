import { personalRaceCalendar } from './utils-race-day.js';
import { buildEnglishEventDetailPath, buildEventDetailPath, findAmbiguousRaceRows, getStableEventId, mapPublicRaceEvent, pickString, toApiRecords, type PublicRaceEvent } from './utils-event-detail.js';
import { getSavedRaceKey, sameSavedRaceTitle, SAVED_RACE_STATUSES, type SavedRace, type SavedRaceStatus } from './utils-saved-races.js';
import type { CompletedRaceSnapshot } from './utils-completed-snapshots.js';

export type SavedRaceResolution = {
  savedRace: SavedRace;
  event: PublicRaceEvent | null;
  key: string;
  status: 'upcoming' | 'past-or-unresolved';
  snapshot?: CompletedRaceSnapshot | null;
  ambiguousMasterIdentity?: true;
};

export const resolveSavedRaces = (savedRaces: SavedRace[], payloadsByYear: Record<string, unknown>, todayIso: string): SavedRaceResolution[] => {
  const todayValue = new Date(`${todayIso}T00:00:00`).getTime();
  const eventByKey = new Map<string, PublicRaceEvent>();

  const ambiguousKeys = new Set<string>();
  Object.entries(payloadsByYear).forEach(([year, payload]) => {
    const records = toApiRecords(payload);
    const rows = records.map(record => pickString(record, 'row')).filter(Boolean).map(row => ({ row: row.padStart(6, '0') }));
    for (const row of findAmbiguousRaceRows(rows)) {
      ambiguousKeys.add(`${year}:r${row}`);
    }
    records.forEach((record) => {
      const event = mapPublicRaceEvent(record, year, 0);
      if (!event) return;
      const key = `${year}:${getStableEventId(event)}`;
      if (eventByKey.has(key)) ambiguousKeys.add(key);
      eventByKey.set(key, event);
    });
  });

  return savedRaces.map((savedRace) => {
    const key = getSavedRaceKey(savedRace);
    const candidate = eventByKey.get(key);
    // A changed title or duplicate row is a saved reference, never a new race.
    // A same-title date change may be displayed as a possible reschedule, not used
    // to rewrite the stored edition; repeated titles cannot prove rescheduling.
    const sameTitle = candidate && sameSavedRaceTitle(savedRace.title,candidate.title);
    const repeatedTitle = candidate && candidate.date !== savedRace.date &&
      [...eventByKey.values()].some(e=>e!==candidate&&e.year===candidate.year&&sameSavedRaceTitle(e.title,candidate.title));
    const conflict = ambiguousKeys.has(key) || Boolean(candidate && (!sameTitle || repeatedTitle));
    const event = conflict ? null : candidate ?? null;
    const status = event && event.dateValue >= todayValue ? 'upcoming' : 'past-or-unresolved';
    return { savedRace, event, key, status, ...(conflict ? { ambiguousMasterIdentity: true as const } : {}) };
  });
};

export const sortResolvedSavedRaces = (items: SavedRaceResolution[]) => [...items].sort((a, b) => {
  const aDate = a.event?.date || a.savedRace.date || '9999-12-31';
  const bDate = b.event?.date || b.savedRace.date || '9999-12-31';
  return aDate.localeCompare(bDate) || (a.event?.title || a.savedRace.title).localeCompare(b.event?.title || b.savedRace.title, 'sl-SI');
});

export const getSavedRaceDetailPath = (event: PublicRaceEvent, language: 'sl' | 'en') =>
  language === 'en' ? buildEnglishEventDetailPath(event) : buildEventDetailPath(event);

export type MyRacesStatusFilter = SavedRaceStatus | 'all';
export const countSavedRaceStatuses = (items: { savedRace: SavedRace }[] | SavedRace[]) => {
  const counts = Object.fromEntries(SAVED_RACE_STATUSES.map((status) => [status, 0])) as Record<SavedRaceStatus, number>;
  items.forEach((item) => { const race = 'savedRace' in item ? item.savedRace : item; counts[race.status] += 1; });
  return counts;
};
export const filterSavedRaceResolutionsByStatus = <T extends { savedRace: SavedRace }>(items: T[], filter: MyRacesStatusFilter): T[] => filter === 'all' ? items : items.filter((item) => item.savedRace.status === filter);

// A same-day note is advisory, not proof that two start times actually overlap.
// Fail closed on missing or changed public editions and deduplicate saved keys.
export const groupPlannedRacesOnSameDay = <T extends SavedRaceResolution>(items: T[]): Array<{ date: string; races: T[] }> => {
  const dates = new Map<string, Map<string, T>>();
  items.forEach((item) => {
    const { event, savedRace } = item;
    if (item.status !== 'upcoming' || !event ||
      (savedRace.status !== 'planning' && savedRace.status !== 'registered') ||
      event.year !== savedRace.year || event.date !== savedRace.date || event.title !== savedRace.title ||
      !/^\d{4}-\d{2}-\d{2}$/.test(event.date)) return;
    const date=personalRaceCalendar(item,'sl').input?.date;
    if(!date)return;
    const group = dates.get(date) ?? new Map<string, T>();
    group.set(item.key, item);
    dates.set(date, group);
  });
  return [...dates.entries()]
    .filter(([, races]) => races.size > 1)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, races]) => ({ date, races: [...races.values()].sort((a, b) => a.event!.title.localeCompare(b.event!.title, 'sl-SI')) }));
};

export type MyRacesView = 'plan' | 'season';
export const getInitialMyRacesView = (search: string): MyRacesView => {
  try { return new URLSearchParams(search).get('view') === 'season' ? 'season' : 'plan'; }
  catch { return 'plan'; }
};

import type { RegistrationDeadlineView } from './utils-registration-deadlines.js';
import type { AdditionalEventData } from './utils-additional.js';
import { mergeMyRaceDeadlines, type VerifiedWatchDeadline } from './utils-race-watch.js';

export type SavedRaceDeadlineItem = SavedRaceResolution & {
  event: PublicRaceEvent & { additionalData?: AdditionalEventData | null; verifiedDeadlines?: VerifiedWatchDeadline[] };
  deadline: RegistrationDeadlineView;
};

export type SavedRaceDeadlineGroup = {
  key: string;
  event: SavedRaceDeadlineItem['event'];
  items: SavedRaceDeadlineItem[];
};

const ACTIVE_DEADLINE_STATUSES = new Set<SavedRaceStatus>(['following', 'planning', 'registered']);

export const getUpcomingSavedRaceDeadlines = ({
  items,
  todayIso,
  windowDays = 30,
  limit = 6
}: {
  items: Array<SavedRaceResolution & { event: (PublicRaceEvent & { additionalData?: AdditionalEventData | null; verifiedDeadlines?: VerifiedWatchDeadline[] }) | null }>;
  todayIso: string;
  windowDays?: number;
  limit?: number;
}): SavedRaceDeadlineItem[] => items
  .filter((item): item is SavedRaceDeadlineItem => Boolean(item.event && (item.event.additionalData || item.event.verifiedDeadlines?.length) && ACTIVE_DEADLINE_STATUSES.has(item.savedRace.status)))
  .flatMap((item) => mergeMyRaceDeadlines(item.event, todayIso).map((deadline) => ({ ...item, event: item.event, deadline })))
  .filter((item) => item.deadline.daysRemaining >= 0 && item.deadline.daysRemaining <= windowDays)
  .sort((a, b) => a.deadline.date.localeCompare(b.deadline.date) || a.event.date.localeCompare(b.event.date) || a.event.title.localeCompare(b.event.title, 'sl-SI'))
  .slice(0, limit);


export const groupUpcomingDeadlinesByRace = (items: SavedRaceDeadlineItem[]): SavedRaceDeadlineGroup[] => {
  const groups = new Map<string, SavedRaceDeadlineGroup>();
  items.forEach((item) => {
    const key = item.key || `${item.event.year}:${getStableEventId(item.event)}`;
    const group = groups.get(key);
    if (group) group.items.push(item);
    else groups.set(key, { key, event: item.event, items: [item] });
  });
  return [...groups.values()].map((group) => ({
    ...group,
    items: [...group.items].sort((a, b) => a.deadline.date.localeCompare(b.deadline.date) || a.deadline.kind.localeCompare(b.deadline.kind))
  })).sort((a, b) => a.items[0].deadline.date.localeCompare(b.items[0].deadline.date) || a.event.date.localeCompare(b.event.date) || a.event.title.localeCompare(b.event.title, 'sl-SI'));
};
