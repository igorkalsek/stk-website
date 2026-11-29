import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MY_RACES_BACKUP_KIND, MY_RACES_BACKUP_MAX_BYTES, createMyRacesBackup,
  parseMyRacesBackup, planMyRacesRestore, applyMyRacesRestore
} from '../.cache/dist-test/utils-my-races-backup.js';
import { LEGACY_SAVED_RACES_STORAGE_KEY, SAVED_RACES_STORAGE_KEY } from '../.cache/dist-test/utils-saved-races.js';
import { COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY } from '../.cache/dist-test/utils-completed-snapshots.js';

const storage = (initial = {}) => {
  const values = new Map(Object.entries(initial));
  return { values, getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
};
const race = (eventId, status = 'planning', year = '2027') =>
  ({ version: 2, eventId, year, date: year === '2026' ? '2026-08-15' : '2027-08-15', title: `Tek ${eventId}`, status });
const snapshot = (eventId, year = '2026') =>
  ({ version: 1, eventId, year, date: '2026-08-15', title: `Tek ${eventId}`, place: 'Kranj', region: 'Gorenjska', surface: 'trail' });
const savedState = (...races) => JSON.stringify({ version: 2, races });
const snapshotState = (...snapshots) => JSON.stringify({ version: 1, snapshots });

describe('My races offline backup / restore', () => {
  it('round-trips statuses and only the completed history belonging to saved completed races', () => {
    const source = storage({
      [SAVED_RACES_STORAGE_KEY]: savedState(race('r000011', 'registered'), race('r000012', 'completed', '2026')),
      [COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY]: snapshotState(snapshot('r000012'), snapshot('r999999'))
    });
    const backup = createMyRacesBackup(source, '2026-11-29T00:00:00Z');
    assert.equal(backup.kind, MY_RACES_BACKUP_KIND);
    assert.equal(backup.completedSnapshots.snapshots.length, 1);
    assert.deepEqual(parseMyRacesBackup(JSON.stringify(backup)), backup);
    const target = storage();
    const preview = planMyRacesRestore(target, backup);
    assert.equal(preview.added, 2);
    assert.equal(preview.snapshotsAdded, 1);
    assert.equal(applyMyRacesRestore(target, backup).added, 2);
    assert.deepEqual(JSON.parse(target.getItem(SAVED_RACES_STORAGE_KEY)), backup.savedRaces);
    assert.deepEqual(JSON.parse(target.getItem(COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY)), backup.completedSnapshots);
  });

  it('does not overwrite existing statuses or season snapshots on a collision', () => {
    const source = storage({
      [SAVED_RACES_STORAGE_KEY]: savedState(race('r000011', 'registered'), race('r000012', 'completed', '2026')),
      [COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY]: snapshotState(snapshot('r000012'))
    });
    const target = storage({
      [SAVED_RACES_STORAGE_KEY]: savedState(race('r000011', 'planning'), race('r000012', 'completed', '2026')),
      [COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY]: snapshotState({ ...snapshot('r000012'), place: 'Obstoječa lokacija' })
    });
    const backup = createMyRacesBackup(source);
    const before = new Map(target.values);
    const preview = planMyRacesRestore(target, backup);
    assert.deepEqual([preview.added, preview.alreadySaved, preview.snapshotsAdded], [0, 2, 0]);
    assert.equal(applyMyRacesRestore(target, backup).added, 0);
    assert.deepEqual(target.values, before);
  });

  it('adds only missing records and does not import a conflicting completed snapshot', () => {
    const backup = createMyRacesBackup(storage({
      [SAVED_RACES_STORAGE_KEY]: savedState(race('r000011', 'completed', '2026'), race('r000012', 'completed', '2026')),
      [COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY]: snapshotState(snapshot('r000011'), snapshot('r000012'))
    }));
    const target = storage({ [SAVED_RACES_STORAGE_KEY]: savedState(race('r000011', 'planning', '2026')) });
    const plan = applyMyRacesRestore(target, backup);
    assert.deepEqual([plan.added, plan.alreadySaved, plan.snapshotsAdded], [1, 1, 1]);
    assert.equal(JSON.parse(target.getItem(SAVED_RACES_STORAGE_KEY)).races[0].status, 'planning');
    assert.deepEqual(JSON.parse(target.getItem(COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY)).snapshots.map(x => x.eventId), ['r000012']);
  });

  it('rejects tampered status, duplicate, malformed, oversized and orphan snapshot backups', () => {
    const valid = createMyRacesBackup(storage({ [SAVED_RACES_STORAGE_KEY]: savedState(race('r000011')) }));
    const tampered = structuredClone(valid);
    tampered.savedRaces.races[0].status = 'unknown';
    assert.equal(parseMyRacesBackup(JSON.stringify(tampered)), null);
    const duplicate = structuredClone(valid);
    duplicate.savedRaces.races.push(structuredClone(duplicate.savedRaces.races[0]));
    assert.equal(parseMyRacesBackup(JSON.stringify(duplicate)), null);
    const orphan = structuredClone(valid);
    orphan.completedSnapshots.snapshots.push(snapshot('r999999'));
    assert.equal(parseMyRacesBackup(JSON.stringify(orphan)), null);
    assert.equal(parseMyRacesBackup('{'), null);
    assert.equal(parseMyRacesBackup('x'.repeat(MY_RACES_BACKUP_MAX_BYTES + 1)), null);
    const trimmed = structuredClone(valid);
    trimmed.savedRaces.races[0].title = 'x'.repeat(250);
    assert.equal(parseMyRacesBackup(JSON.stringify(trimmed)), null);
  });

  it('rejects imports above capacity and corrupted destination storage without writes', () => {
    const backup = createMyRacesBackup(storage({ [SAVED_RACES_STORAGE_KEY]: savedState(race('r000999')) }));
    const full = storage({ [SAVED_RACES_STORAGE_KEY]: savedState(...Array.from({ length: 500 }, (_, i) => race(`r${String(i).padStart(6, '0')}`))) });
    assert.equal(planMyRacesRestore(full, backup), null);
    assert.equal(applyMyRacesRestore(full, backup), null);
    const corrupted = storage({ [SAVED_RACES_STORAGE_KEY]: '{' });
    assert.equal(planMyRacesRestore(corrupted, backup), null);
    assert.equal(applyMyRacesRestore(corrupted, backup), null);
    assert.equal(corrupted.getItem(SAVED_RACES_STORAGE_KEY), '{');
  });

  it('rejects syntactically valid but damaged destination records without silently normalizing them', () => {
    const backup = createMyRacesBackup(storage({ [SAVED_RACES_STORAGE_KEY]: savedState(race('r000999')) }));
    const damagedDestinations = [
      { [SAVED_RACES_STORAGE_KEY]: savedState(race('r000011', 'unknown')) },
      { [SAVED_RACES_STORAGE_KEY]: savedState(race('r000011'), race('r000011')) },
      { [SAVED_RACES_STORAGE_KEY]: savedState({ ...race('r000011'), eventId: '  r000011 ' }) },
      { [SAVED_RACES_STORAGE_KEY]: savedState({ ...race('r000011'), title: 'x'.repeat(250) }) },
      { [SAVED_RACES_STORAGE_KEY]: JSON.stringify({ version: 2, races: [race('r000011'), null] }) },
      { [COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY]: snapshotState({ ...snapshot('r000012'), date: 'bad-date' }) },
      { [COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY]: snapshotState(snapshot('r000012'), snapshot('r000012')) },
      { [COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY]: snapshotState({ ...snapshot('r000012'), place: ' x'.repeat(250) }) }
    ];
    for (const damaged of damagedDestinations) {
      const target = storage(damaged);
      const before = new Map(target.values);
      assert.equal(createMyRacesBackup(target), null);
      assert.equal(planMyRacesRestore(target, backup), null);
      assert.equal(applyMyRacesRestore(target, backup), null);
      assert.deepEqual(target.values, before);
    }
  });

  it('does not migrate old storage merely to display a restore preview', () => {
    const backup = createMyRacesBackup(storage({ [SAVED_RACES_STORAGE_KEY]: savedState(race('r000999')) }));
    const target = storage({ [LEGACY_SAVED_RACES_STORAGE_KEY]: JSON.stringify({ version: 1, races: [] }) });
    const before = new Map(target.values);
    assert.equal(planMyRacesRestore(target, backup), null);
    assert.equal(applyMyRacesRestore(target, backup), null);
    assert.deepEqual(target.values, before);
  });

  it('keeps more than 500 retained season snapshots usable after adding another completed race', () => {
    const oldHistory = Array.from({ length: 500 }, (_, i) => snapshot(`historic-${i}`));
    const target = storage({ [COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY]: snapshotState(...oldHistory) });
    const backup = createMyRacesBackup(storage({
      [SAVED_RACES_STORAGE_KEY]: savedState(race('new-completion', 'completed', '2026')),
      [COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY]: snapshotState(snapshot('new-completion'))
    }));
    const result = applyMyRacesRestore(target, backup);
    assert.deepEqual([result.added, result.snapshotsAdded], [1, 1]);
    const after = JSON.parse(target.getItem(COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY));
    assert.equal(after.snapshots.length, 501);
    assert.deepEqual(after.snapshots.slice(0, 500), oldHistory);
    const exportedAgain = createMyRacesBackup(target);
    assert.deepEqual(exportedAgain.savedRaces, backup.savedRaces);
    assert.deepEqual(exportedAgain.completedSnapshots, backup.completedSnapshots);
    assert.deepEqual([planMyRacesRestore(target, backup).added, planMyRacesRestore(target, backup).snapshotsAdded], [0, 0]);
  });

  it('rolls back both storage keys when the second write fails', () => {
    const backup = createMyRacesBackup(storage({ [SAVED_RACES_STORAGE_KEY]: savedState(race('r000011')) }));
    const target = storage({ [SAVED_RACES_STORAGE_KEY]: savedState(race('r000012')) });
    const before = new Map(target.values);
    let failed = false;
    const originalSet = target.setItem;
    target.setItem = (key, value) => {
      if (key === SAVED_RACES_STORAGE_KEY && !failed) { failed = true; throw new Error('quota'); }
      originalSet(key, value);
    };
    assert.equal(applyMyRacesRestore(target, backup), null);
    assert.deepEqual(target.values, before);
  });
});
