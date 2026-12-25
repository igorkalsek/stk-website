import test from 'node:test';
import assert from 'node:assert/strict';
import {groupRunRecords, regularGroupCount, splitGroupRuns, parseGroupRunSchedule, localizedGroupNotes, normalizeGroupDestination, DATED_GROUP_RUN_TYPE} from '../src/utils-group-runs.mjs';
const date = '2026-12-24';
const e = (name,termin,extra={}) => ({naziv:name,termin,tip:DATED_GROUP_RUN_TYPE,kraj:'Medvode',povezava:'https://example.com/event',...extra});
test('date and time parsing are strict and permit date-only announcements', () => {
 assert.deepEqual(parseGroupRunSchedule('2026-12-26 08:45'),{date:'2026-12-26',time:'08:45'});
 assert.deepEqual(parseGroupRunSchedule('2027-03-27'),{date:'2027-03-27',time:''});
 for (const bad of ['2026-2-2','2027-02-29','2026-12-26 24:00','2026-12-26 09:60','2026-12-26 unknown','26.12.2026','']) assert.equal(parseGroupRunSchedule(bad),null);
});
test('only future or today, valid linked dated events, no duplicate; past and malformed entries never become regular groups',()=>{
 const groups=[{naziv:'Regular group',tip:'skupinski tek'}];
 const rows=[...groups,e('past','2026-12-23'),e('today','2026-12-24'),e('later','2027-01-03 09:00'),e('earlier','2027-01-03 08:00'),e('earlier','2027-01-03 08:00'),e('invalid','2027-02-30'),e('bad url','2027-01-01',{povezava:'javascript:alert(1)'})];
 const result=splitGroupRuns(rows,date);
 assert.deepEqual(result.groups,groups);
 assert.deepEqual(result.upcoming.map(x=>x.naziv),['today','earlier','later']);
 assert.equal(regularGroupCount({data:rows,row_count:rows.length}),1);
 assert.equal(regularGroupCount({row_count:24}),null);
 assert.equal(regularGroupCount({ok:false,data:rows}),null);
 assert.deepEqual(groupRunRecords({data:[]}),[]);
 assert.equal(splitGroupRuns(rows,'2027-01-04').upcoming.length,0);
});
test('optional bilingual public notes fall back to source language',()=>{
 assert.equal(localizedGroupNotes('Zbor v Sori. || EN: Meet in Sora.','en'),'Meet in Sora.');
 assert.equal(localizedGroupNotes('Zbor v Sori. || EN: Meet in Sora.','sl'),'Zbor v Sori.');
 assert.equal(localizedGroupNotes('Zbor v Sori.','en'),'Zbor v Sori.');
});

test('destination deep links are allowlisted',()=>{for(const valid of ['ljubljana','vipava','kranj'])assert.equal(normalizeGroupDestination(valid),valid);for(const invalid of ['','LJUBLJANA','soca','../../',null])assert.equal(normalizeGroupDestination(invalid),'');});

test('group-run boundary still rejects malformed records, links and destinations', () => {
 const regular = {naziv:'Regular group',tip:'skupinski tek'};
 const malformedRows = [null, undefined, 0, false, '', [], regular];
 assert.deepEqual(groupRunRecords(malformedRows), [regular]);
 assert.equal(groupRunRecords(null), null);
 assert.equal(groupRunRecords({ok:false, data:[regular]}), null);
 const missingLink = e('no link','2026-12-26',{povezava:undefined});
 const badLink = e('bad link','2026-12-26',{povezava:null});
 assert.deepEqual(splitGroupRuns([regular,missingLink,badLink],date), {groups:[regular],upcoming:[]});
 for (const invalid of [undefined,0,false,[],{},['ljubljana']]) assert.equal(normalizeGroupDestination(invalid),'');
});
