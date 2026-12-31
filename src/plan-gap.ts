import { parseRegistrationDeadlineDate } from './utils-registration-deadlines.js';
import { courseFacts, type CourseEvent } from './utils-course-facts.js';
import { getStableEventId } from './utils-event-detail.js';
import { personalRaceCalendar, raceDayChoices, raceDayEditionMatches } from './utils-race-day.js';
import { plannerKey, plannerOverlap, seasonDays } from './utils-season-planner.js';
import type { SavedRaceResolution } from './utils-my-races.js';
import {
  MAX_SAVED_RACES,
  SAVED_RACES_STORAGE_KEY,
  addSavedRace,
  getSavedRaceKey,
  readSavedRaces,
  writeSavedRaces,
  type MinimalStorage,
  type SavedRace,
} from './utils-saved-races.js';

export function exactCourses(event: CourseEvent) {
  const choices = raceDayChoices(event, 'sl');
  return courseFacts(event).flatMap((c) => {
    if (!c.day || !c.time || c.kind || c.gain === undefined || !c.name) return [];
    const matching = choices.filter(
      (x) => x.rawName === c.name && x.distance === c.km && x.day === c.day && x.time === c.time && x.calendar,
    );
    return matching.length === 1
      ? [
          {
            event,
            day: c.day,
            time: c.time,
            gain: c.gain,
            km: c.km,
            key: matching[0].key,
            name: c.name,
            en: c.englishName,
          },
        ]
      : [];
  });
}
type Start = ReturnType<typeof exactCourses>[number];
export type GapResult = { from: Start; to: Start; picks: Start[][] };
export const signature = (c: Start) =>
  JSON.stringify([
    plannerKey(c.event),
    c.event.date,
    c.event.naziv_prireditve,
    c.event.place,
    c.key,
    c.day,
    c.time,
    c.km,
    c.gain,
  ]);
const closed = (e: CourseEvent) =>
  /zaprte|zaprt[ao] prijav|razprodan|odpovedan|prijave so zaključene|registrations? closed|sold out|cancelled/iu.test(
    e.publicNotes,
  );

export function planGap(
  items: SavedRaceResolution[],
  events: CourseEvent[],
  today: string,
  gap = 28,
  skipDay: string | string[] = [],
  kids = false,
): GapResult | null {
  if (![14, 28, 42].includes(gap)) return null;
  const excluded = Array.isArray(skipDay) ? skipDay : skipDay ? [skipDay] : [];
  const active = items.filter((i) => ['planning', 'registered'].includes(i.savedRace.status));
  const booked: string[] = [],
    anchors: Start[] = [];
  let goal: Start | undefined;
  for (const item of active) {
    if (!raceDayEditionMatches(item) || plannerKey(item.event) !== item.key) return null;
    const p = personalRaceCalendar(item, 'sl');
    if (booked.includes(p.input?.date ?? '') || !p.input || p.unresolved || (!p.selected && p.multiDay))
      return null;
    booked.push(p.input.date);
    const start = exactCourses(item.event).find((c) => c.key === p.selected?.key);
    if (item.savedRace.seasonGoal && (!start || (item.savedRace.status !== 'registered' && closed(item.event))))
      return null;
    if (!start || start.event.surface.toLowerCase() !== 'trail' || start.km < 3) continue;
    if (item.savedRace.seasonGoal && start.day > today) {
      if (goal) return null;
      goal = start;
    } else anchors.push(start);
  }
  if (!goal) return null;
  const to = goal;
  const from = anchors
    .filter((c) => c.day < to.day && c.event.year === to.event.year)
    .sort((a, b) => b.day.localeCompare(a.day))[0];
  if (!from || from.km >= to.km || from.gain >= to.gain || anchors.filter((c) => c.day === from.day).length !== 1)
    return null;
  const taken = new Set(items.map((i) => i.key));
  const counts = new Map<string, number>();
  for (const e of events) counts.set(plannerKey(e), (counts.get(plannerKey(e)) || 0) + 1);
  const groups = new Map<string, Start[]>();
  for (const e of events) {
    const key = plannerKey(e),
      a = e.additionalData;
    if (
      !/^[1-9]\d*$/.test(e.row) ||
      counts.get(key) !== 1 ||
      taken.has(key) ||
      e.year !== to.event.year ||
      e.surface.toLowerCase() !== 'trail' ||
      e.date <= today ||
      e.date >= to.day ||
      closed(e) ||
      !e.registrationUrl ||
      !a ||
      a.reliability !== 'visoka' ||
      a.year !== e.year ||
      a.masterSheet !== e.year ||
      a.date !== e.date ||
      a.eventTitle !== e.naziv_prireditve ||
      a.masterRowNumber !== Number(e.row) ||
      (a.registrationDeadline &&
        (!parseRegistrationDeadlineDate(a.registrationDeadline) || a.registrationDeadline <= today)) ||
      (kids && !e.kidsRaces)
    )
      continue;
    for (const c of exactCourses(e)) {
      if (
        c.km <= from.km ||
        c.km >= to.km ||
        c.gain <= from.gain ||
        c.gain >= to.gain ||
        seasonDays(from.day, c.day) < gap ||
        seasonDays(c.day, to.day) < gap ||
        booked.some((d) => Math.abs(seasonDays(d, c.day)) < gap) ||
        excluded.some((d) => plannerOverlap(c.day, d))
      )
        continue;
      // Only collapse explicit numbered waves. The exact start is still the runner's choice.
      const id = JSON.stringify([key, c.day, c.km, c.gain, c.name.replace(/\s+[–-]\s+\d+\.\s*val$/iu, '')]);
      const group = groups.get(id) || [];
      group.push(c);
      groups.set(id, group);
    }
  }
  const score = (c: Start) =>
    Math.hypot((c.km - from.km) / (to.km - from.km) - 0.5, (c.gain - from.gain) / (to.gain - from.gain) - 0.5);
  const picks = [...groups.values()].sort(
    ([a], [b]) =>
      score(a) - score(b) || a.day.localeCompare(b.day) || signature(a).localeCompare(signature(b), 'sl'),
  );
  return { from, to, picks };
}

// Call after revalidating the suggestion and the owner of the storage adapter.
export function appendStart(storage: MinimalStorage | null, expected: SavedRace[], start: Start) {
  const before = readSavedRaces(storage);
  if (
    !storage ||
    !before.persistent ||
    before.state.races.length >= MAX_SAVED_RACES ||
    before.state.races.length !== expected.length ||
    before.state.races.some(
      (r) => JSON.stringify(r) !== JSON.stringify(expected.find((x) => getSavedRaceKey(x) === getSavedRaceKey(r))),
    ) ||
    expected.some((r) => getSavedRaceKey(r) === plannerKey(start.event))
  )
    return false;
  try {
    const raw = JSON.parse(storage.getItem(SAVED_RACES_STORAGE_KEY) || 'null');
    if (
      raw?.version !== 2 ||
      raw.races.length !== expected.length ||
      raw.races.some((r: SavedRace, i: number) =>
        Object.keys(r).some((k) => r[k as keyof SavedRace] !== before.state.races[i][k as keyof SavedRace]),
      )
    )
      return false;
  } catch {
    return false;
  }
  const e = start.event;
  const state = addSavedRace(before.state, {
    eventId: getStableEventId(e),
    year: e.year,
    date: e.date,
    title: e.title,
    status: 'planning',
    plannedKm: start.km,
    raceDayChoice: start.key,
  });
  return (
    state.races.length === expected.length + 1 &&
    state.races[0].raceDayChoice === start.key &&
    writeSavedRaces(storage, state).persistent &&
    JSON.stringify(readSavedRaces(storage).state) === JSON.stringify(state)
  );
}
