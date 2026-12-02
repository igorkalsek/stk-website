import { getStableEventId, type PublicRaceEvent } from './utils-event-detail.js';
import type { MinimalStorage, SavedRace } from './utils-saved-races.js';
import type { SavedRaceResolution } from './utils-my-races.js';
import { isCompletionAllowed } from './utils-date.js';

export const COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY = 'stkCompletedRaceSnapshotsV1';
export type CompletedRaceSnapshot = { version: 1; eventId: string; year: string; date: string; title: string; place: string; region: string; surface: string };
export type CompletedRaceSnapshotsState = { version: 1; snapshots: CompletedRaceSnapshot[] };
const clean = (value: unknown, max = 200) => typeof value === 'string' ? value.trim().slice(0, max) : '';
export const getCompletedRaceSnapshotKey = (item: Pick<CompletedRaceSnapshot, 'year' | 'eventId'>) => `${item.year}:${item.eventId}`;
export const validateCompletedRaceSnapshot = (value: unknown): CompletedRaceSnapshot | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null; const item = value as Record<string, unknown>;
  const eventId = clean(item.eventId, 80), year = clean(item.year, 4), date = clean(item.date, 10), title = clean(item.title);
  if (item.version !== 1 || !eventId || !/^\d{4}$/.test(year) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !title) return null;
  return { version: 1, eventId, year, date, title, place: clean(item.place), region: clean(item.region), surface: clean(item.surface) };
};
export const validateCompletedRaceSnapshotsState = (value: unknown): CompletedRaceSnapshotsState | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value) || (value as Record<string, unknown>).version !== 1) return null;
  const snapshots: CompletedRaceSnapshot[] = [], seen = new Set<string>();
  for (const raw of Array.isArray((value as any).snapshots) ? (value as any).snapshots : []) { const item = validateCompletedRaceSnapshot(raw); if (!item) continue; const key = getCompletedRaceSnapshotKey(item); if (!seen.has(key)) { seen.add(key); snapshots.push(item); } }
  return { version: 1, snapshots };
};
export const readCompletedRaceSnapshots = (storage?: MinimalStorage | null): CompletedRaceSnapshotsState => { try { return validateCompletedRaceSnapshotsState(JSON.parse(storage?.getItem(COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY) || 'null')) ?? { version: 1, snapshots: [] }; } catch { return { version: 1, snapshots: [] }; } };
type SnapshotEvent = Pick<PublicRaceEvent, 'row' | 'id' | 'date' | 'title' | 'year' | 'place' | 'region' | 'surface' | 'naziv_prireditve'>;
export const upsertCompletedRaceSnapshot = (storage: MinimalStorage | null | undefined, event: SnapshotEvent, explicitEventId = getStableEventId(event)) => {
  const state = readCompletedRaceSnapshots(storage); const snapshot: CompletedRaceSnapshot = { version: 1, eventId: explicitEventId, year: event.year, date: event.date, title: event.title, place: event.place, region: event.region, surface: event.surface };
  const snapshots = [snapshot, ...state.snapshots.filter((item) => getCompletedRaceSnapshotKey(item) !== getCompletedRaceSnapshotKey(snapshot))];
  try { storage?.setItem(COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY, JSON.stringify({ version: 1, snapshots })); return Boolean(storage); } catch { return false; }
};
export const ensureCompletedRaceSnapshot = (storage: MinimalStorage | null | undefined, event: SnapshotEvent, explicitEventId: string) => {
  const state = readCompletedRaceSnapshots(storage);
  if (state.snapshots.some((item) => getCompletedRaceSnapshotKey(item) === `${event.year}:${explicitEventId}`)) return true;
  return upsertCompletedRaceSnapshot(storage, event, explicitEventId);
};

const matchesSavedEdition = (race: SavedRace, edition: Pick<SavedRace, 'year' | 'date' | 'title'>, todayIso?: string) => {
  const { date } = race;
  if (!race.title || race.year !== edition.year || date !== edition.date || race.title !== edition.title ||
    !date.startsWith(`${race.year}-`) || !isCompletionAllowed(date, todayIso)) return false;
  const time = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date;
};

export const getVerifiedCompletedEvent = ({ savedRace, event, ambiguousMasterIdentity }: SavedRaceResolution, todayIso?: string) =>
  event && !ambiguousMasterIdentity && savedRace.status === 'completed' &&
  savedRace.eventId === getStableEventId(event) && matchesSavedEdition(savedRace, event, todayIso) ? event : null;

export const getVerifiedCompletionDate = (item: SavedRaceResolution, todayIso?: string) => {
  if (item.ambiguousMasterIdentity || item.savedRace.status !== 'completed') return null;
  if (item.event) return getVerifiedCompletedEvent(item, todayIso)?.date ?? null;
  const { snapshot, savedRace } = item;
  return snapshot?.version === 1 && snapshot.eventId === savedRace.eventId &&
    matchesSavedEdition(savedRace, snapshot, todayIso) ? snapshot.date : null;
};

/** Backfills only missing snapshots for valid, resolved historical completions. Never dispatches or overwrites. */
export const backfillCompletedRaceSnapshots = (storage: MinimalStorage | null | undefined, items: SavedRaceResolution[], todayIso: string) => {
  const state = readCompletedRaceSnapshots(storage);
  const existing = new Set(state.snapshots.map(getCompletedRaceSnapshotKey));
  const additions: CompletedRaceSnapshot[] = [];
  for (const item of items) {
    const event = getVerifiedCompletedEvent(item, todayIso);
    if (!event || existing.has(item.key)) continue;
    const snapshot: CompletedRaceSnapshot = { version: 1, eventId: item.savedRace.eventId, year: event.year, date: event.date, title: event.title, place: event.place, region: event.region, surface: event.surface };
    existing.add(item.key);
    additions.push(snapshot);
  }
  if (!additions.length) return state;
  const next = { version: 1 as const, snapshots: [...additions, ...state.snapshots] };
  try { storage?.setItem(COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY, JSON.stringify(next)); return storage ? next : state; } catch { return state; }
};
