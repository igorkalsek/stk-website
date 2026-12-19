import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlannerPlan, plannerAlternatives, plannerPool, savePlannerRaces } from '../.cache/dist-test/utils-season-planner.js';
import { SAVED_RACES_STORAGE_KEY } from '../.cache/dist-test/utils-saved-races.js';
const ev=(row,date,distances,familyFriendly=false,surface='trail')=>({row:String(row),year:'2027',date,distances,surface,naziv_prireditve:'Test '+row,title:'Test '+row,region:'Goriška',place:'Kraj',familyFriendly});
const pref={year:'2027',from:3,to:5,surface:'trail',region:'',bucket:'all',maxKm:20,gap:14,monthly:true,family:false,query:''};
const events=[ev(1,'2027-03-27','10;29'),ev(2,'2027-04-17','7;12'),ev(3,'2027-05-22','10;20'),ev(4,'2027-04-10','14',true),ev(5,'2027-04-17','',true),ev(6,'2027-04-11','5',false,'cesta')];
const pool=(p=pref,saved=[])=>plannerPool(events,p,'2027-01-25',saved);
const stamp=(row,status,date='2027-05-22')=>({version:2,eventId:'r'+String(row).padStart(6,'0'),year:'2027',date,title:'Test '+row,status});
const memory=(raw=null,broken=false)=>{const values=new Map();if(raw!==null)values.set(SAVED_RACES_STORAGE_KEY,raw);return {getItem:k=>values.get(k)??null,setItem:(k,v)=>{if(broken)throw new Error('full'); values.set(k,v);},removeItem:k=>values.delete(k)};};
test('matched public pool respects filters, known distance, occupied dates and query',()=>{
 assert.deepEqual(pool().map(p=>p.event.row),['1','4','2','3']);
 assert.deepEqual(pool({...pref,query:'test 4'}).map(x=>x.event.row),['4']);
 assert.deepEqual(pool(pref,[stamp(9,'registered')]).map(p=>p.event.row),['1','4','2']);
 assert.equal(pool(pref,[stamp(3,'registered')]).at(-1).event.row,'3');
 assert.equal(pool({...pref,maxKm:0}).some(x=>x.event.row==='5'&&x.km===null),true);
 assert.equal(plannerPool(events,pref,'2027-04-18',[]).length,1);
});
test('keeps main race and respects minimum gap, month and family wishes',()=>{
 const p={...pref,family:true};const ready=pool(p);const anchor=ready.find(p=>p.event.row==='3');
 const plan=buildPlannerPlan(ready,p,anchor);
 assert.deepEqual(plan.map(p=>[p.event.row,p.km]),[['1',10],['4',14],['3',20]]);
 assert.equal(buildPlannerPlan(ready,{...p,gap:45},anchor).length,0);
 assert.equal(buildPlannerPlan(ready.filter(x=>x.key!==anchor.key),p,anchor).length,0);
 assert.equal(buildPlannerPlan(ready,{...p,family:true},undefined).some(x=>x.event.familyFriendly),true);
});
test('replacement never changes the goal and only proposes candidates compatible with the kept races',()=>{
 const ready=pool(), anchor=ready.at(-1), plan=buildPlannerPlan(ready,pref,anchor);
 const apr=plan.find(p=>p.event.date.includes('-04-'));
 assert.deepEqual(plannerAlternatives(plan,anchor.key,ready,pref,anchor.key),[]);
 const options=plannerAlternatives(plan,apr.key,ready,pref,anchor.key);
 assert.ok(options.some(p=>p.key===apr.key&&p.km!==apr.km));
 assert.ok(options.every(p=>p.event.date.includes('-04-')&&p.event.surface==='trail'));
 const strict=plannerAlternatives(plan,apr.key,ready,{...pref,gap:22},anchor.key);
 assert.ok(strict.every(p=>p.event.row!=='4'&&p.event.row!=='2'));
});
test('saving adds planning races once and preserves existing raw entries and statuses',()=>{
 const existing={...stamp(3,'registered'),custom:'unchanged'};
 const storage=memory(JSON.stringify({version:2,races:[existing]}));
 const plan=buildPlannerPlan(pool(),pref);
 assert.deepEqual(savePlannerRaces(storage,plan),{ok:true,added:2});
 assert.deepEqual(JSON.parse(storage.getItem(SAVED_RACES_STORAGE_KEY)).races.at(-1),existing);
 const before=storage.getItem(SAVED_RACES_STORAGE_KEY);
 assert.deepEqual(savePlannerRaces(storage,plan),{ok:true,added:0});
 assert.equal(storage.getItem(SAVED_RACES_STORAGE_KEY),before);
 assert.equal(savePlannerRaces(memory('{ broken'),plan).ok,false);
 assert.equal(savePlannerRaces(memory(null,true),plan).ok,false);
});
