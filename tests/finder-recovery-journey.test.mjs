import test from 'node:test';
import assert from 'node:assert/strict';
import {FinderRecoveryJourney,validHandoff,RECOVERY_TTL} from '../.cache/dist-test/finder/recovery-journey.js';
const harness=()=>{let time=1000,enabled=true;const events=[];const j=new FinderRecoveryJourney(s=>events.push(s),()=>time,()=>enabled);return {j,events,advance:n=>time+=n,disable:()=>enabled=false}};
test('stable offered, selected, found, one exclusive action',()=>{const {j,events}=harness();j.observe('a',true,0);assert.equal(j.select(),true);assert.equal(j.select(),false);j.observe('b',false,2);j.observe('b',false,2);assert.deepEqual(events,['offered','selected','found']);assert.ok(j.take());assert.equal(j.take(),0)});
test('manual change, no offer and unsuccessful suggestion do not count a found path',()=>{const {j,events}=harness();j.observe('a',false,0);assert.equal(j.select(),false);j.observe('b',true,0);j.select();j.observe('c',false,0);assert.deepEqual(events,['offered','selected']);assert.equal(j.take(),0)});
test('new unrelated filter invalidates previously recovered path',()=>{const {j}=harness();j.observe('a',true,0);j.select();j.observe('b',false,3);j.observe('c',false,2);assert.equal(j.take(),0)});
test('expired or opted-out outcome cannot be counted',()=>{for(const disable of [false,true]){const h=harness();h.j.observe('a',true,0);h.j.select();h.j.observe('b',false,3);if(disable)h.disable();else h.advance(RECOVERY_TTL);assert.equal(h.j.take(),0)}});
test('tab-local handoff only matches exact race route within TTL',()=>{const h={origin:'/iskalnik-tekov/',destination:'/tek/2027/race/',expires:6000};assert.deepEqual(validHandoff(h,'/tek/2027/race/',1000),h);assert.equal(validHandoff(h,'/tek/2027/other/',1000),null);assert.equal(validHandoff(h,h.destination,6000),null);assert.equal(validHandoff({...h,origin:'/moji-teki/'},h.destination,1000),null);assert.equal(validHandoff({...h,destination:'/tek/2027/race/?x=1'},'/tek/2027/race/?x=1',1000),null)});
test('settled offer is tracked once without selecting; transient offers are discarded',async()=>{const {j,events}=harness();j.observe('a',true,0);j.observe('a',true,0);await new Promise(r=>setTimeout(r,760));j.observe('a',true,0);assert.deepEqual(events,['offered']);j.observe('b',true,0);j.observe('c',false,1);await new Promise(r=>setTimeout(r,760));assert.deepEqual(events,['offered']);});
test('existing public logger emits only fixed stages and counts first verified save',async()=>{
  const {createFinderRecoveryJourney,trackStkEvent}=await import('../.cache/dist-test/lib/stkAnalytics.js');
  const sent=[];const previous=Object.getOwnPropertyDescriptor(globalThis,'navigator');const oldWindow=globalThis.window;
  try{
    globalThis.window={location:{hostname:'tekaski-koledar.si',origin:'https://tekaski-koledar.si',pathname:'/iskalnik-tekov/',href:'https://tekaski-koledar.si/iskalnik-tekov/?q=private'},localStorage:{getItem:()=>null},sessionStorage:{removeItem(){}},setTimeout:f=>f()};
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:'test',sendBeacon:(_url,blob)=>{sent.push(blob.text().then(JSON.parse));return true;}}});
    const j=createFinderRecoveryJourney('/iskalnik-tekov/');
    j.observe('private query',true,0);j.select();j.observe('private new query',false,2);
    const race={event_type:'race_saved',event_id:'R000001',event_name:'Private race',event_date:'2027-01-01',event_year:'2027',placement:'finder_results'};
    trackStkEvent(race);trackStkEvent(race);
    const rows=(await Promise.all(sent)).filter(e=>e.action_type?.startsWith('finder_recovery_'));
    assert.deepEqual(rows.map(e=>e.action_type),['finder_recovery_offered','finder_recovery_selected','finder_recovery_found','finder_recovery_saved']);
    for(const row of rows){assert.equal(row.page_path,'/iskalnik-tekov/');assert.equal(row.language,'sl');assert(!JSON.stringify(row).includes('private'));assert.equal(row.event_id,undefined);assert.equal(row.search_query,undefined);}
  }finally{globalThis.window=oldWindow;if(previous)Object.defineProperty(globalThis,'navigator',previous);else delete globalThis.navigator;}
});
test('same-tab profile registration consumes the handoff once; wrong profile never contributes',async()=>{
  const {trackStkEvent}=await import('../.cache/dist-test/lib/stkAnalytics.js');
  const sent=[];const previous=Object.getOwnPropertyDescriptor(globalThis,'navigator');const oldWindow=globalThis.window;
  const destination='/en/races/2027/example/';
  let handoff=JSON.stringify({origin:'/en/find-races/',destination,expires:Date.now()+10000});
  try{
    globalThis.window={location:{hostname:'tekaski-koledar.si',origin:'https://tekaski-koledar.si',pathname:destination,href:'https://tekaski-koledar.si'+destination},localStorage:{getItem:()=>null},sessionStorage:{getItem:()=>handoff,removeItem(){handoff=null;}},setTimeout:f=>f()};
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:'test',sendBeacon:(_url,blob)=>{sent.push(blob.text().then(JSON.parse));return true;}}});
    const registration={event_type:'external_link_clicked',target_url:'https://race.example/register',action_type:'prijava',event_id:'R000001',event_name:'Private race',event_date:'2027-01-01',event_year:'2027',placement:'race_detail'};
    trackStkEvent(registration);trackStkEvent(registration);
    handoff=JSON.stringify({origin:'/en/find-races/',destination:'/en/races/2027/other/',expires:Date.now()+10000});
    trackStkEvent(registration);
    const rows=(await Promise.all(sent)).filter(e=>e.action_type?.startsWith('finder_recovery_'));
    assert.equal(rows.length,1);assert.equal(rows[0].action_type,'finder_recovery_registration');assert.equal(rows[0].page_path,'/en/find-races/');assert.equal(rows[0].language,'en');assert.equal(rows[0].target_url,undefined);
    assert.equal(handoff,null);
  }finally{globalThis.window=oldWindow;if(previous)Object.defineProperty(globalThis,'navigator',previous);else delete globalThis.navigator;}
});
