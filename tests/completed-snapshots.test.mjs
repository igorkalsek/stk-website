import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { backfillCompletedRaceSnapshots, COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY, readCompletedRaceSnapshots, upsertCompletedRaceSnapshot, validateCompletedRaceSnapshotsState } from '../.cache/dist-test/utils-completed-snapshots.js';
const event = (title = 'Tek') => ({ id:'173', row:'173', year:'2026', date:'2026-08-22', title, naziv_prireditve:title, place:'Kranj', region:'Gorenjska', surface:'cesta' });
const storage = () => { const values = new Map(); return { values, getItem:k=>values.get(k) ?? null, setItem:(k,v)=>values.set(k,v), removeItem:k=>values.delete(k) }; };
describe('completed race snapshots', () => {
 it('creates and safely updates one year:eventId snapshot', () => { const s=storage(); assert.equal(upsertCompletedRaceSnapshot(s,event()),true); upsertCompletedRaceSnapshot(s,event('Nov naziv')); const state=readCompletedRaceSnapshots(s); assert.equal(state.snapshots.length,1); assert.equal(state.snapshots[0].title,'Nov naziv'); assert.ok(s.values.has(COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY)); });
 it('rejects corrupt storage and deduplicates valid snapshots', () => { const s=storage(); s.setItem(COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY,'{'); assert.deepEqual(readCompletedRaceSnapshots(s).snapshots,[]); const snap={version:1,eventId:'r000173',year:'2026',date:'2026-08-22',title:'Tek',place:'Kranj',region:'Gorenjska',surface:'cesta'}; assert.equal(validateCompletedRaceSnapshotsState({version:1,snapshots:[snap,snap]}).snapshots.length,1); });
 it('backfills resolved legacy completions once and does not overwrite an existing snapshot', () => { const s=storage(); const resolved={ key:'2026:r000173', status:'past-or-unresolved', savedRace:{version:2,eventId:'r000173',year:'2026',date:'2026-08-22',title:'Tek',status:'completed'}, event:{...event(), row:'173'} }; let state=backfillCompletedRaceSnapshots(s,[resolved],'2026-08-22'); assert.equal(state.snapshots.length,1); assert.equal(state.snapshots[0].place,'Kranj'); state=backfillCompletedRaceSnapshots(s,[{...resolved,event:{...resolved.event,title:'Changed'}}],'2026-08-22'); assert.equal(state.snapshots.length,1); assert.equal(state.snapshots[0].title,'Tek'); });
 it('does not backfill future or unresolved completed records', () => { const s=storage(); const savedRace={version:2,eventId:'r000173',year:'2026',date:'2026-08-23',title:'Future',status:'completed'}; const future={key:'2026:r000173',status:'upcoming',savedRace,event:{...event(),date:'2026-08-23'}}; const unresolved={...future,key:'2026:r999999',savedRace:{...savedRace,eventId:'r999999',date:'2026-08-20'},event:null}; assert.deepEqual(backfillCompletedRaceSnapshots(s,[future,unresolved],'2026-08-22').snapshots,[]); });
 it('does not backfill a reused or ambiguous Master row', () => {
   const s = storage();
   const savedRace = { version: 2, eventId: 'r000173', year: '2026', date: '2026-08-22', title: 'Tek', status: 'completed' };
   const item = { key: '2026:r000173', status: 'past-or-unresolved', savedRace, event: event() };
   const differentTitle = { ...item, event: event('Drug tek') };
   const differentDate = { ...item, event: { ...item.event, date: '2026-08-21' } };
   const duplicateRow = { ...item, ambiguousMasterIdentity: true };
   assert.deepEqual(backfillCompletedRaceSnapshots(s, [differentTitle, differentDate, duplicateRow], '2026-08-22').snapshots, []);
 });
 it('recovers corrupt snapshot storage during a valid backfill', () => { const s=storage(); s.setItem(COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY,'{'); const resolved={key:'2026:r000173',status:'past-or-unresolved',savedRace:{version:2,eventId:'r000173',year:'2026',date:'2026-08-22',title:'Tek',status:'completed'},event:event()}; assert.equal(backfillCompletedRaceSnapshots(s,[resolved],'2026-08-22').snapshots.length,1); });

});
