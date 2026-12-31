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
