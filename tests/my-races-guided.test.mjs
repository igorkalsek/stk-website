import test from 'node:test';
import assert from 'node:assert/strict';
import {guidedMyRaces, removeSelectedUncompleted, mostCommonRecordedDistance} from '../.cache/dist-test/utils-guided-my-races.js';
const past={version:2,year:'2026',eventId:'r000001',date:'2026-03-01',title:'Past',status:'completed',completedKm:10,completedTimeSeconds:2200};
const plan={version:2,year:'2027',eventId:'r000002',date:'2027-03-01',title:'Plan',status:'planning'};
const follow={version:2,year:'2027',eventId:'r000003',date:'2027-04-01',title:'Follow',status:'following'};
test('guided remains opt-in and bulk removal preserves completed results',()=>{
 assert(!guidedMyRaces('?plan=2'));assert(guidedMyRaces('?guided=1'));
 const a=[past,plan,follow],keys=new Set(['2027:r000002','2027:r000003']);
 assert.deepEqual(removeSelectedUncompleted(a,keys,a),[past]);
 assert.equal(removeSelectedUncompleted(a,new Set(['2026:r000001']),a),null);
 assert.equal(removeSelectedUncompleted([past,{...plan,status:'registered'},follow],keys,a),null);
 const result={...plan,completedKm:10};assert.equal(removeSelectedUncompleted([past,result,follow],keys,[past,result,follow]),null);
 assert.equal(removeSelectedUncompleted(a,new Set(['2027:r999999']),a),null);
 assert.equal(a.length,3);
});
test('historical distance summary requires a unique repeated category',()=>{
 assert.equal(mostCommonRecordedDistance([5,12]),null);
 assert.deepEqual(mostCommonRecordedDistance([11,12,17,5]),{key:'over-10-to-half',count:3});
});
import {suggestRaceHabit,mergeMissingPreferences,preferenceGroupCount,preferenceMatchDistance,unmatchedPreferenceGroups} from '../.cache/dist-test/utils-smart-race-preferences.js';
import {mapPublicRaceEvent} from '../.cache/dist-test/utils-event-detail.js';
const empty={version:1,distanceBuckets:[],surfaceCategories:[],regions:[],familyFriendly:false,active:false};
const completed=(row,surface='trail',km=8)=>{
 const event=mapPublicRaceEvent({row:String(row),datum:'2026-03-01',naziv_prireditve:'Test '+row,kraj:'Test',regija:'Zasavska',tip_podlage:surface,razdalje_km:'8;21',status_dogodka:'potrjeno',vidno_v_javnem_koledarju:'DA'},'2026',0);
 const race={version:2,year:'2026',eventId:'r'+String(row).padStart(6,'0'),date:event.date,title:event.title,status:'completed',completedKm:km};
 return {key:race.year+':'+race.eventId,savedRace:race,event,status:'past-or-unresolved'};
};
test('smart habit needs three distinct verified consistent records and never replaces an explicit group',()=>{
 const rows=[completed(1),completed(2),completed(3),completed(4,'road')];
 assert.deepEqual(suggestRaceHabit(rows,empty,'2027-01-01'),{surface:'trail',count:3,total:4,kind:'completed'});
 assert.equal(suggestRaceHabit(rows.slice(0,2),empty,'2027-01-01'),null);
 assert.equal(suggestRaceHabit([rows[0],rows[0],rows[0]],empty,'2027-01-01'),null);
 assert.equal(suggestRaceHabit(rows.map(x=>({...x,ambiguousMasterIdentity:true})),empty,'2027-01-01'),null);
 assert.deepEqual(suggestRaceHabit(rows,{...empty,surfaceCategories:['road']},'2027-01-01'),{surface:'trail',count:3,total:4,kind:'completed'});
 assert.deepEqual(suggestRaceHabit(rows,{...empty,surfaceCategories:['trail']},'2027-01-01'),{distance:'over-5-to-10',count:4,total:4,kind:'completed'});
 assert.deepEqual(suggestRaceHabit(rows,{...empty,surfaceCategories:['trail'],distanceBuckets:['over-5-to-10']},'2027-01-01'),{region:'Zasavska',count:4,total:4,kind:'completed'});
 assert.equal(suggestRaceHabit(rows,{...empty,surfaceCategories:['trail'],distanceBuckets:['over-5-to-10'],regions:['Zasavska']},'2027-01-01'),null);
});
test('guest transfer fills missing groups only; recommendation explains alternatives and chosen discipline',()=>{
 const current={...empty,surfaceCategories:['road'],active:true},local={...empty,surfaceCategories:['trail'],distanceBuckets:['over-5-to-10'],regions:['Zasavska'],active:true};
 assert.deepEqual(mergeMissingPreferences(current,local),{...current,distanceBuckets:['over-5-to-10'],regions:['Zasavska']});
 assert.equal(preferenceGroupCount(local),3);
 const match={event:completed(1).event,reasonKeys:['preferred-distance','preferred-surface'],score:9};
 assert.equal(preferenceMatchDistance(match,local),8);
 assert.deepEqual(unmatchedPreferenceGroups(local,match.reasonKeys,'sl'),['druga ali neznana regija']);
});

test('default release can be enabled without parameter while explicit legacy override remains available',()=>{
 assert.equal(guidedMyRaces('',true),true);assert.equal(guidedMyRaces('?guided=0',true),false);assert.equal(guidedMyRaces('',false),false);assert.equal(guidedMyRaces('?guided=1',false),true);
});

test('family-only and mixed guest wishes transfer to an unconfigured profile, but not over established choices',()=>{
 const family={...empty,familyFriendly:true,active:true};
 assert.deepEqual(mergeMissingPreferences(empty,family),family);
 const mixed={...family,surfaceCategories:['trail']};
 assert.deepEqual(mergeMissingPreferences(empty,mixed),mixed);
 const account={...empty,surfaceCategories:['road'],active:true};
 assert.deepEqual(mergeMissingPreferences(account,mixed),account);
});
