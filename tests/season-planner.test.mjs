import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlannerPlan, monthlyPlannerPool, monthlyPlannerPreferences, plannerCommitments, plannerOverlap, plannerAlternatives, plannerPool, plannerPickReasons, plannerPersonalPreferences, availablePersonalRecommendations, savePlannerRaces, clearPlannerGoal, plannerDisciplineChoices } from '../.cache/dist-test/utils-season-planner.js';
import { SAVED_RACES_STORAGE_KEY, readSavedRaces, setSavedRaceStatusInStorage, parseSavedRacesJson } from '../.cache/dist-test/utils-saved-races.js';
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
 assert.ok(!pool(pref,[stamp(3,'registered')]).some(p=>p.event.row==='3'));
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


test('a selected discipline and goal survive reload and status edits, without adding unselected races',()=>{
 const storage=memory();
 const goal={...pool().at(-1),km:20};
 assert.deepEqual(savePlannerRaces(storage,[goal],goal.key),{ok:true,added:1});
 let [saved]=readSavedRaces(storage).state.races;
 assert.equal(saved.plannedKm,20);
 assert.equal(saved.seasonGoal,true);
 setSavedRaceStatusInStorage(storage,stamp(3,'registered'),'registered');
 [saved]=readSavedRaces(storage).state.races;
 assert.equal(saved.status,'registered');
 assert.equal(saved.plannedKm,20);
 assert.equal(saved.seasonGoal,true);
 const next=pool()[0];
 assert.deepEqual(savePlannerRaces(storage,[next],next.key),{ok:true,added:1});
 const all=readSavedRaces(storage).state.races;
 assert.equal(all.filter(r=>r.seasonGoal).length,1);
 assert.equal(all.find(r=>r.seasonGoal).eventId,'r000001');
 assert.equal(all.find(r=>r.eventId===saved.eventId).status,'registered');
});

test('calendar fills twelve slots, leaves existing races intact and respects missing months',()=>{
 const y={...pref,mode:'calendar',from:1,to:12,gap:14};
 const year=Array.from({length:12},(_,i)=>ev(100+i,'2027-'+String(i+1).padStart(2,'0')+'-15','7;12;20'));
 const ready=plannerPool(year,y,'2026-12-19',[]);
 const goal={...ready[4],km:20};
 const full=buildPlannerPlan(ready,y,goal);
 assert.equal(full.length,12);
 assert.deepEqual(full[4],goal);
 assert.ok(full.every(p=>Number.isFinite(p.km)));
 assert.equal(buildPlannerPlan(ready,{...y,mode:'short'}).length,3);
 const existing=stamp(104,'registered','2027-05-15');
 const existingRaw=JSON.stringify({version:2,races:[existing]});
 const eligible=monthlyPlannerPool(ready.filter(p=>p.event.row!=='101'),y,plannerCommitments(year,y,[existing]),new Set([goal.key]));
 const plan=buildPlannerPlan(eligible,y);
 assert.deepEqual(plan.map(p=>p.event.date.slice(5,7)),['01','03','04','06','07','08','09','10','11','12']);
 const storage=memory(existingRaw);
 assert.deepEqual(savePlannerRaces(storage,plan),{ok:true,added:10});
 assert.deepEqual(JSON.parse(storage.getItem(SAVED_RACES_STORAGE_KEY)).races.at(-1),existing);
 const july=plan.find(p=>p.event.date.includes('-07-'));
 assert.ok(plannerAlternatives(plan,july.key,eligible,y).every(p=>p.event.date.includes('-07-')));
});
test('calendar honours live saved dates and single-weekend collisions across month boundaries',()=>{
 const y={...pref,mode:'calendar',from:7,to:9,gap:0};
 const year=[ev(50,'2027-07-31','10'),ev(51,'2027-08-01','10'),ev(52,'2027-08-22','10')];
 const saved=stamp(50,'registered','2027-07-24');
 const commitments=plannerCommitments(year,y,[saved]);
 assert.equal(commitments[0].date,'2027-07-31');
 assert.equal(plannerOverlap('2027-07-31','2027-08-01'),true);
 assert.equal(plannerOverlap('2027-07-31','2027-08-02'),false);
 const eligible=monthlyPlannerPool(plannerPool(year,y,'2026-12-19',[]),y,commitments,new Set([commitments[0].key]));
 assert.deepEqual(eligible.map(p=>p.event.row),['52']);
});

test('a verified future family race already in the selected months satisfies monthly preferences',()=>{
 const y={...pref,mode:'calendar',family:true,from:3,to:5};
 const saved=stamp(4,'registered','2027-04-10');
 const commitments=plannerCommitments(events,y,[saved]);
 const effective=monthlyPlannerPreferences(y,'2027-03-01',commitments);
 assert.equal(effective.family,false);
 const available=monthlyPlannerPool(pool(y),y,commitments,new Set([commitments[0].key]));
 assert.deepEqual(buildPlannerPlan(available,effective).map(p=>p.event.row),['1','3']);
 const plan=buildPlannerPlan(available,effective);
 const alternatives=plannerAlternatives(plan,plan.at(-1).key,available,effective);
 assert.ok(alternatives.length && alternatives.every(p=>!p.event.familyFriendly));
 assert.equal(monthlyPlannerPreferences({...y,from:5},'2027-03-01',commitments).family,true);
 assert.equal(monthlyPlannerPreferences(y,'2027-04-11',commitments).family,true);
 assert.equal(monthlyPlannerPreferences(y,'2027-03-01',plannerCommitments(events,y,[{...saved,title:'Old race'}])).family,true);
});


test('saved preferences rank actual selected disciplines without overriding manual criteria',()=>{
 const preferred={version:1,distanceBuckets:['over-5-to-10'],surfaceCategories:['trail'],regions:['Goriška'],familyFriendly:false,active:true};
 const personal={...pref,maxKm:0,surface:'',personal:preferred};
 const plan=buildPlannerPlan(pool(personal),personal);
 assert.equal(plan.length,3);assert.ok(plan.every(p=>p.km<=10));
 assert.ok(plan.every(p=>plannerPickReasons(p,personal).includes('preferred-distance')));
 const manual={...personal,bucket:'over-10-to-half',region:'Goriška',surface:'trail'};
 assert.equal(plannerPersonalPreferences(manual),null);
 const chosen=buildPlannerPlan(pool(manual),manual);assert.ok(chosen.every(p=>p.km>10&&p.event.region==='Goriška'&&p.event.surface==='trail'));
 assert.ok(chosen.every(p=>!plannerPickReasons(p,manual).includes('preferred-distance')));
});
test('does not imply a distance progression without an explicit distance target',()=>{
 const p={...pref,maxKm:0};const plan=buildPlannerPlan(pool(p),p);
 assert.ok(plan.every(p=>p.km===Math.min(...p.event.distances.split(';').map(Number))));
});

test('default distance chooses a substantive option instead of a short dash; explicit narrow distance remains valid',()=>{
 const options=[ev(91,'2027-03-20','0.6;5;10'),ev(92,'2027-04-20','1.3;7'),ev(93,'2027-05-20','2.1;12')];
 const base={...pref,maxKm:0};const plan=buildPlannerPlan(plannerPool(options,base,'2027-01-01',[]),base);assert.deepEqual(plan.map(p=>p.km),[5,7,12]);
 const short={...base,maxKm:2};const limited=buildPlannerPlan(plannerPool(options,short,'2027-01-01',[]),short);assert(limited.length&&limited.every(p=>p.km<=2));
});

test('multi-day planner computes discipline date without changing edition identity or guessing unknown waves',async()=>{
 const {plannerPickDate,plannerDisciplineChoices,plannerPicksCompatible,plannerGoalPool,plannerGoalPreferences}=await import('../.cache/dist-test/utils-season-planner.js');
 const burja={...ev(87,'2027-01-09','14.8;23.3;115.1'),publicNotes:'Program disciplin: Bora Ultra | 115.1 km | 2027-01-09 19:00; Family | 14.8 km | 2027-01-10 10:00; Half | 23.3 km | 2027-01-10 09:30; Half – rekreativno | 23.3 km | 2027-01-11 10:00'};
 const base={...pref,from:1,to:2,surface:'',maxKm:0,monthly:false,gap:1};
 const road={...ev(610,'2027-05-15','42.2',false,'cesta'),publicNotes:'Štarti: Marathon | 42.2 km | 2027-05-15 09:00'};assert.equal(plannerPickDate({event:road,key:'2027:r000610',km:42.2}),'2027-05-15');
 const pick={event:burja,key:'2027:r000087',km:14.8};
 assert.equal(plannerPickDate(pick),'2027-01-10');assert.equal(plannerPickDate({...pick,km:115.1}),'2027-01-09');assert.equal(plannerPickDate({...pick,km:23.3}),null);
 const choice=plannerDisciplineChoices({...pick,km:23.3}).find(c=>c.day==='2027-01-11');assert(choice);
 const chosen={...pick,km:23.3,raceDayChoice:choice.key};assert.equal(plannerPickDate(chosen),'2027-01-11');
 const same={event:ev(1,'2027-01-10','10'),key:'2027:r000001',km:10};assert.equal(plannerPicksCompatible(pick,same,base),false);assert.equal(plannerPicksCompatible({...pick,km:115.1},same,base),true);
 const later={...ev(2,'2027-05-15','42.2',false,'cesta'),place:'Radenci'};
 assert.deepEqual(plannerGoalPool([burja,later],{...pref,from:1,to:3,surface:'trail',maxKm:5},'2027-01-01').map(x=>x.event.row),['87','2']);assert.equal(plannerGoalPreferences(pref).maxKm,0);
 const stored=memory();assert.equal(savePlannerRaces(stored,[chosen],chosen.key).ok,true);const saved=readSavedRaces(stored).state.races[0];assert.equal(saved.date,burja.date);assert.equal(saved.raceDayChoice,choice.key);assert.equal(saved.plannedKm,23.3);
});

test('automatic proposals omit confirmed restricted events and age-only or lap-only disciplines, not unknown registrations',async()=>{
 const {plannerGoalPool,plannerPickDistances}=await import('../.cache/dist-test/utils-season-planner.js');
 const m={...ev(80,'2027-03-19','6.7'),publicNotes:'Backyard ultra: 6,7 km na krog. Splošne prijave so zaprte. Udeležba je možna le na povabilo organizatorja.\nProgram disciplin: Krog na uro | 6.7 km | 2027-03-19 18:00'};
 const h={...ev(81,'2027-04-17','1.3;1.9;2.8;6.6;7;12'),publicNotes:'Štarti: Razglednih 12 | 12 km | 2027-04-17 10:00 | 778 m+; Turističnih 6 | 6,6 km | 2027-04-17 10:15 | 133 m+; Mladinska 7 | 7 km | 2027-04-17 10:45 | 457 m+; Hrastkov tek | 1,3 km | 2027-04-17 11:00 | otroški tek; HT – blatna proga | 2,8 km | 2027-04-17 11:30 | otroški tek; HT – mlečna proga | 1,9 km | 2027-04-17 11:45 | otroški tek'};
 const open={...ev(82,'2027-05-01','10'),publicNotes:'Prijave še niso odprte.'};
 const lap={...ev(83,'2027-04-18','5.5'),publicNotes:'5,5 km je dolžina kroga, ne predpisana razdalja. Poljubno število krogov, največ tri ure.\nProgram disciplin: Krog – poljubno število | 5.5 km | 2027-04-18 08:00'};
 const rows=[m,h,open,lap];const all=plannerPool(rows,{...pref,maxKm:10},'2027-01-01',[]);
 assert.deepEqual(all.map(p=>p.event.row),['81','82']);
 assert.deepEqual(plannerPickDistances(all[0],{...pref,maxKm:10}),[6.6]);
 const goals=plannerGoalPool(rows,pref,'2027-01-01');
 assert.equal(goals.length,4);assert.equal(goals.find(x=>x.event.row==='80').km,null);
 const manual=plannerGoalPool([m],pref,'2027-01-01')[0];assert.equal(manual.km,null);
 assert.ok(buildPlannerPlan([...all,manual],pref,manual).some(p=>p.key===manual.key));
});
test('recommendation date is bound to the displayed course, with honest ambiguity and legacy fallback',async()=>{
 const {recommendationDay,automaticCourseDistance,unavailableForAutomaticPlan}=await import('../.cache/dist-test/utils-race-recommendation.js');
 const b={...ev(87,'2027-01-09','5.5;14.8;23.3;115.1'),publicNotes:'Program disciplin: Bora Ultra | 115.1 km | 2027-01-09 19:00; Borin | 5.5 km | 2027-01-10 predvidoma 10:00; Family | 14.8 km | 2027-01-10 10:00; Half | 23.3 km | 2027-01-10 09:30; Half – rekreativno | 23.3 km | 2027-01-11 10:00'};
 assert.deepEqual(recommendationDay(b,5.5),{day:'2027-01-10',eventStart:false});
 assert.deepEqual(recommendationDay(b,23.3),{day:null,eventStart:false});
 assert.deepEqual(recommendationDay(b),{day:'2027-01-09',eventStart:true});
 assert.deepEqual(recommendationDay(ev(20,'2027-05-12','10'),10),{day:'2027-05-12',eventStart:false});
 assert.equal(automaticCourseDistance({...b,publicNotes:'Štarti: Mladinska 7 | 7 km | 2027-01-09 09:00; Glavni | 10 km | 2027-01-09 10:00',distances:'7;10'},7),false);
 assert.equal(unavailableForAutomaticPlan({...b,publicNotes:'Prijave bodo odprte pozneje.'}),false);
});
test('a shared 11 km distance keeps the adult course rather than discarding it or assigning youth',async()=>{
 const {recommendationDay}=await import('../.cache/dist-test/utils-race-recommendation.js');
 const row={...ev(90,'2027-04-17','11'),publicNotes:'Štarti: Mladinska 11 | 11 km | 2027-04-17 10:00 | otroški tek; Glavni 11 | 11 km | 2027-04-18 10:00'};
 const plan=buildPlannerPlan(plannerPool([row],pref,'2027-01-01',[]),pref);
 assert.equal(plan[0].raceDayChoice,'2027-04-18|glavni 11');
 assert.deepEqual(recommendationDay(row,11),{day:'2027-04-18',eventStart:false});
});

test('followed goals become planned and followed months remain available',()=>{
 const y={...pref,mode:'calendar',from:3,to:3,gap:0};
 const follow=stamp(1,'following','2027-03-27');
 const storage=memory(JSON.stringify({version:2,races:[follow]}));
 assert.equal(plannerCommitments(events,y,[follow]).length,0);
 const ready=plannerPool(events,y,'2027-01-01',[follow]);
 const offered=monthlyPlannerPool(ready,y,[],new Set());
 assert.ok(offered.some(p=>p.key==='2027:r000001'));
 const goal=offered.find(p=>p.key==='2027:r000001');
 assert.equal(savePlannerRaces(storage,[goal],goal.key).ok,true);
 const [race]=readSavedRaces(storage).state.races;assert.equal(race.status,'planning');assert.equal(race.seasonGoal,true);
});
test('stale proposal, registered discipline and reused identity fail atomically',()=>{
 const pick=pool().at(-1), other=pool()[0];
 for(const race of [{...stamp(3,'registered'),plannedKm:10},{...stamp(3,'planning'),plannedKm:10},{...stamp(3,'following'),title:'Old Different Race',date:'2027-05-21'},{...stamp(3,'completed'),completedKm:10}]){
   const initial=JSON.stringify({version:2,races:[race]}),storage=memory(initial);
   assert.equal(savePlannerRaces(storage,[other,pick],other.key).ok,false);
   assert.equal(storage.getItem(SAVED_RACES_STORAGE_KEY),initial);
 }
 const registered={...stamp(3,'registered'),plannedKm:20};
 const storage=memory(JSON.stringify({version:2,races:[registered]}));
 assert.equal(savePlannerRaces(storage,[pick],pick.key).ok,true);
 assert.deepEqual(readSavedRaces(storage).state.races,[{...registered,seasonGoal:true}]);
});
test('personal recommendation respects committed dates, not followed dates; restrictions are excluded',()=>{
 const candidates=[ev(9,'2027-03-27','10'),ev(10,'2027-03-28','10'),{...ev(11,'2027-03-29','10'),publicNotes:'Splošne prijave so zaprte.'},...events];
 const registered=stamp(1,'registered','2027-03-27');
 assert.deepEqual(availablePersonalRecommendations(candidates,[registered],'2027-01-01').filter(e=>Number(e.row)>=9).map(e=>e.row),['10']);
 assert.ok(availablePersonalRecommendations(candidates,[{...registered,status:'following'}],'2027-01-01').some(e=>e.row==='9'));
});

test('an explicitly selected planned goal can change distance, but a registered one cannot',()=>{
 const pick=pool().at(-1), prior={...stamp(3,'planning'),plannedKm:10};
 const storage=memory(JSON.stringify({version:2,races:[prior]}));
 assert.equal(savePlannerRaces(storage,[pick],pick.key).ok,true);
 assert.equal(readSavedRaces(storage).state.races[0].plannedKm,20);
});

test('account adapter canonicalization after selecting a named discipline must not report failed save or erase another goal',()=>{
 const race={...ev(22,'2027-03-21','6.2;21.1'),title:'Mali kraški maraton',naziv_prireditve:'Mali kraški maraton',publicNotes:'Program disciplin: Klančarjevih 6 | 6.2 km | 2027-03-21 11:00; Polmaraton | 21.1 km | 2027-03-21 11:00'};
 const pick={event:race,key:'2027:r000022',km:6.2};
 const named=plannerDisciplineChoices(pick).find(c=>c.distance===6.2);
 assert.ok(named);
 const prior={...stamp(22,'following',race.date),title:race.title};
 const oldGoal={...stamp(9,'planning'),seasonGoal:true,plannedKm:10};
 const ach={...stamp(3,'completed'),year:'2026',date:'2026-03-01',completedKm:5,completedTimeSeconds:1500};
 const base=memory(JSON.stringify({version:2,races:[prior,oldGoal,ach]}));
 const normalized={...base,setItem:(key,value)=>base.setItem(key,JSON.stringify(parseSavedRacesJson(value)))};
 const plan=[{...pick,raceDayChoice:named.key}];
 assert.deepEqual(savePlannerRaces(normalized,plan,pick.key),{ok:true,added:1});
 let state=readSavedRaces(base).state.races;
 assert.equal(state.find(r=>r.eventId===prior.eventId).seasonGoal,true);
 assert.equal(state.find(r=>r.eventId===oldGoal.eventId).seasonGoal,undefined);
 assert.equal(state.find(r=>r.eventId===ach.eventId).completedTimeSeconds,1500);
 assert.deepEqual(savePlannerRaces(normalized,plan,pick.key),{ok:true,added:0});
 assert.deepEqual(clearPlannerGoal(normalized,pick.key),{ok:true,added:0});
 state=readSavedRaces(base).state.races;
 assert.equal(state.length,3);
 assert.equal(state.find(r=>r.eventId===prior.eventId).plannedKm,6.2);
 assert.equal(state.find(r=>r.eventId===prior.eventId).seasonGoal,undefined);
});
