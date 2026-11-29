import {
  MAX_SAVED_RACES, SAVED_RACES_STORAGE_KEY, getSavedRaceKey, isSavedRaceStatus,
  parseSavedRacesJson, readSavedRaces, validateSavedRace, validateSavedRacesState,
  type MinimalStorage, type SavedRacesState
} from './utils-saved-races.js';
import {
  COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY, getCompletedRaceSnapshotKey,
  readCompletedRaceSnapshots, validateCompletedRaceSnapshot, validateCompletedRaceSnapshotsState,
  type CompletedRaceSnapshotsState
} from './utils-completed-snapshots.js';

export const MY_RACES_BACKUP_KIND = 'stk-my-races-backup';
export const MY_RACES_BACKUP_VERSION = 1;
export const MY_RACES_BACKUP_MAX_BYTES = 2_000_000;

export type MyRacesBackup = {
  kind: typeof MY_RACES_BACKUP_KIND;
  version: typeof MY_RACES_BACKUP_VERSION;
  exportedAt: string;
  savedRaces: SavedRacesState;
  completedSnapshots: CompletedRaceSnapshotsState;
};

export type MyRacesRestorePlan = {
  added: number;
  alreadySaved: number;
  snapshotsAdded: number;
  savedRaces: SavedRacesState;
  completedSnapshots: CompletedRaceSnapshotsState;
};

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

// The existing storage validators intentionally repair malformed records. A backup
// must instead fail as a whole so an import never silently loses races or statuses.
export const parseMyRacesBackup = (json: string): MyRacesBackup | null => {
  if (!json || json.length > MY_RACES_BACKUP_MAX_BYTES) return null;
  try {
    const input = record(JSON.parse(json));
    if (!input || input.kind !== MY_RACES_BACKUP_KIND || input.version !== MY_RACES_BACKUP_VERSION ||
      typeof input.exportedAt !== 'string' || !Number.isFinite(Date.parse(input.exportedAt))) return null;
    const savedInput = record(input.savedRaces);
    const snapshotsInput = record(input.completedSnapshots);
    if (!savedInput || !snapshotsInput || !Array.isArray(savedInput.races) || !Array.isArray(snapshotsInput.snapshots) ||
      savedInput.races.length > MAX_SAVED_RACES || snapshotsInput.snapshots.length > MAX_SAVED_RACES) return null;
    const savedRaces = validateSavedRacesState(savedInput);
    const completedSnapshots = validateCompletedRaceSnapshotsState(snapshotsInput);
    if (!savedRaces || !completedSnapshots || savedRaces.races.length !== savedInput.races.length ||
      completedSnapshots.snapshots.length !== snapshotsInput.snapshots.length) return null;
    if (!savedInput.races.every((raw: unknown) => {
      const item = record(raw), valid = validateSavedRace(raw);
      return Boolean(item && valid && isSavedRaceStatus(item.status) &&
        ['version', 'eventId', 'year', 'date', 'title', 'status'].every(key => item[key] === valid[key as keyof typeof valid]));
    })) return null;
    if (!snapshotsInput.snapshots.every((raw: unknown) => {
      const item = record(raw), valid = validateCompletedRaceSnapshot(raw);
      return Boolean(item && valid &&
        ['version', 'eventId', 'year', 'date', 'title', 'place', 'region', 'surface'].every(key => item[key] === valid[key as keyof typeof valid]));
    })) return null;
    const completed = new Set(savedRaces.races.filter(item => item.status === 'completed').map(getSavedRaceKey));
    if (completedSnapshots.snapshots.some(item => !completed.has(getCompletedRaceSnapshotKey(item)))) return null;
    return { kind: MY_RACES_BACKUP_KIND, version: MY_RACES_BACKUP_VERSION,
      exportedAt: input.exportedAt, savedRaces, completedSnapshots };
  } catch { return null; }
};

const currentStates = (storage: MinimalStorage) => {
  try {
    const savedRaw = storage.getItem(SAVED_RACES_STORAGE_KEY);
    const snapshotsRaw = storage.getItem(COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY);
    if ((savedRaw !== null && !parseSavedRacesJson(savedRaw)) ||
      (snapshotsRaw !== null && !validateCompletedRaceSnapshotsState(JSON.parse(snapshotsRaw)))) return null;
    const saved = readSavedRaces(storage);
    if (!saved.persistent) return null;
    return { saved: saved.state, snapshots: readCompletedRaceSnapshots(storage) };
  } catch { return null; }
};

export const createMyRacesBackup = (storage: MinimalStorage, exportedAt = new Date().toISOString()): MyRacesBackup | null => {
  const current = currentStates(storage);
  if (!current) return null;
  const completed = new Set(current.saved.races.filter(item => item.status === 'completed').map(getSavedRaceKey));
  return {
    kind: MY_RACES_BACKUP_KIND, version: MY_RACES_BACKUP_VERSION, exportedAt,
    savedRaces: current.saved,
    completedSnapshots: { version: 1, snapshots: current.snapshots.snapshots.filter(item => completed.has(getCompletedRaceSnapshotKey(item))) }
  };
};

export const planMyRacesRestore = (storage: MinimalStorage, backup: MyRacesBackup): MyRacesRestorePlan | null => {
  const current = currentStates(storage);
  if (!current) return null;
  const existing = new Set(current.saved.races.map(getSavedRaceKey));
  const newRaces = backup.savedRaces.races.filter(item => !existing.has(getSavedRaceKey(item)));
  if (current.saved.races.length + newRaces.length > MAX_SAVED_RACES) return null;
  const savedRaces: SavedRacesState = { version: 2, races: [...current.saved.races, ...newRaces] };
  const completed = new Set(savedRaces.races.filter(item => item.status === 'completed').map(getSavedRaceKey));
  const snapshotKeys = new Set(current.snapshots.snapshots.map(getCompletedRaceSnapshotKey));
  // A snapshot never changes the destination's status, even when the source
  // marked the same race Completed. Preserve every existing snapshot too.
  const newSnapshots = backup.completedSnapshots.snapshots.filter(item => {
    const key = getCompletedRaceSnapshotKey(item);
    return completed.has(key) && !snapshotKeys.has(key);
  });
  return {
    added: newRaces.length, alreadySaved: backup.savedRaces.races.length - newRaces.length,
    snapshotsAdded: newSnapshots.length, savedRaces,
    completedSnapshots: { version: 1, snapshots: [...current.snapshots.snapshots, ...newSnapshots] }
  };
};

export const applyMyRacesRestore = (storage: MinimalStorage, backup: MyRacesBackup): MyRacesRestorePlan | null => {
  const plan = planMyRacesRestore(storage, backup);
  if (!plan) return null;
  if (!plan.added && !plan.snapshotsAdded) return plan;
  let beforeSaved: string | null;
  let beforeSnapshots: string | null;
  try {
    beforeSaved = storage.getItem(SAVED_RACES_STORAGE_KEY);
    beforeSnapshots = storage.getItem(COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY);
  } catch { return null; }
  try {
    const saved = JSON.stringify(plan.savedRaces);
    const snapshots = JSON.stringify(plan.completedSnapshots);
    storage.setItem(COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY, snapshots);
    storage.setItem(SAVED_RACES_STORAGE_KEY, saved);
    if (storage.getItem(SAVED_RACES_STORAGE_KEY) !== saved ||
      storage.getItem(COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY) !== snapshots) throw new Error('Read-back mismatch');
    return plan;
  } catch {
    // localStorage has no multi-key transaction. Best-effort rollback is
    // necessary after quota errors, denied writes or failed read-back.
    try {
      if (beforeSnapshots === null) storage.removeItem(COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY);
      else storage.setItem(COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY, beforeSnapshots);
      if (beforeSaved === null) storage.removeItem(SAVED_RACES_STORAGE_KEY);
      else storage.setItem(SAVED_RACES_STORAGE_KEY, beforeSaved);
    } catch { /* report failure; never claim a successful restore */ }
    return null;
  }
};
