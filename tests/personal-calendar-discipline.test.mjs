import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolveSavedRaces,groupPlannedRacesOnSameDay} from '../.cache/dist-test/utils-my-races.js';
import {mapPublicRaceEvent,getStableEventId} from '../.cache/dist-test/utils-event-detail.js';
import {personalRaceCalendar,personalUpcomingRace,raceDayChoices,effectiveRaceDayDate} from '../.cache/dist-test/utils-race-day.js';
import {buildGoogleCalendarEventUrl,buildIcsCalendar,buildIcsCalendarEvent,buildOutlookCalendarEventUrl} from '../.cache/dist-test/utils-calendar.js';
import {getExportableUpcomingRaceEvents} from '../.cache/dist-test/my-races-client.js';
import {renderMyStkNextRace} from '../.cache/dist-test/my-stk-client.js';
import {plannerCommitments,plannerPool,savePlannerRaces} from '../.cache/dist-test/utils-season-planner.js';
import {SAVED_RACES_STORAGE_KEY} from '../.cache/dist-test/utils-saved-races.js';
const payload=JSON.parse(readFileSync(new URL('./fixtures/race-day/public-2027.json',import.meta.url),'utf8'));
const item=(row,today,extra={})=>{const event=mapPublicRaceEvent(payload.data.find(x=>x.row===row),'2027',0);return resolveSavedRaces([{version:2,eventId:getStableEventId(event),year:event.year,date:event.date,title:event.title,status:'registered',...extra}],{'2027':payload},today)[0]};
const wave='2027-04-25|legionar – drugi val';
test('UTVV selected second wave has one date and verified time in all links and bulk export',()=>{
  const r=item(8,'2027-04-24',{raceDayChoice:wave,plannedKm:30});
  assert.equal(r.status,'past-or-unresolved');assert.equal(personalUpcomingRace(r,'2027-04-24'),true);
  assert.equal(effectiveRaceDayDate(r),'2027-04-25');
  for(const lang of ['sl','en']){
    const personal=personalRaceCalendar(r,lang);
    assert.equal(personal.input.date,'2027-04-25');assert.equal(personal.input.startTime,'07:30');
    const google=new URL(buildGoogleCalendarEventUrl(personal.input));
    assert.equal(google.searchParams.get('dates'),'20270425T053000Z/20270425T063000Z');
    assert.equal(new URL(buildOutlookCalendarEventUrl(personal.input)).searchParams.get('startdt'),'2027-04-25T05:30:00Z');
    assert.match(buildIcsCalendarEvent(personal.input),/DTSTART:20270425T053000Z/);
    const [bulk]=getExportableUpcomingRaceEvents([r,r],lang,'2027-04-24');
    assert.equal(bulk.date,personal.input.date);assert.equal(bulk.startTime,personal.input.startTime);
    assert.equal(bulk.uid,'2027-r000008-20270423@slovenski-tekaski-koledar');
    assert.match(buildIcsCalendar({events:[bulk],language:lang}),/DTSTART:20270425T053000Z/);
  }
  assert.equal(getExportableUpcomingRaceEvents([r],'sl','2027-04-26').length,0);
});
test('generic first-day fallback is honest, unique planned distance resolves, and a wave is never guessed',()=>{
  const r=item(8,'2027-01-01',{plannedKm:30});
  const p=personalRaceCalendar(r,'sl');
  assert.equal(p.selected,undefined);assert.equal(p.input.date,'2027-04-23');assert.equal(p.input.startTime,undefined);assert.match(p.input.title,/prvi dan prireditve/);
  const a=item(22,'2027-01-01',{plannedKm:10.4});
  const selected=personalRaceCalendar(a,'sl');
  assert.equal(selected.input.startTime,'11:00');
  const none=personalRaceCalendar({...a,savedRace:{...a.savedRace,raceDayChoice:'none'}},'sl');
  assert.equal(none.selected,undefined);
  assert.equal(getExportableUpcomingRaceEvents([r],'sl','2027-01-01')[0].uid,getExportableUpcomingRaceEvents([{...r,savedRace:{...r.savedRace,raceDayChoice:wave}}],'sl','2027-01-01')[0].uid);
});
test('unknown, stale or wrong-edition discipline is not exported and does not masquerade as personal date',()=>{
  const original=item(22,'2027-01-01',{plannedKm:10});
  const event={...original.event,distances:'10',publicNotes:'Program disciplin: Solo | 10 km | 2027-03-21 10:00; Pairs | 10 km | | dvojice'};
  const r={...original,event,savedRace:{...original.savedRace,raceDayChoice:'undated|pairs'}};
  assert.equal(personalRaceCalendar(r,'en').unresolved,true);
  assert.equal(personalRaceCalendar(r,'en').input,undefined);
  assert.equal(getExportableUpcomingRaceEvents([r],'sl','2027-01-01').length,0);
  assert.doesNotMatch(renderMyStkNextRace(r,'en','2027-01-01','/en/find-races/'),/my-stk-countdown/);
  for(const bad of [{...r,savedRace:{...r.savedRace,raceDayChoice:'2027-03-21|obsolete'}},{...r,savedRace:{...r.savedRace,date:'2027-03-22'}},{...r,ambiguousMasterIdentity:true}]){
    assert.equal(personalRaceCalendar(bad,'sl').input,undefined);
    assert.equal(getExportableUpcomingRaceEvents([bad],'en','2027-01-01').length,0);
  }
});
test('tentative time with confirmed day stays all-day; SL/EN discipline identity stays stable',()=>{
  const original=item(22,'2027-01-01');
  const event={...original.event,distances:'10',publicNotes:'Program disciplin: Tek | 10 km | 2027-03-21 predvidoma 10:00 | en: Race'};
  const r={...original,event};
  const sl=personalRaceCalendar(r,'sl'),en=personalRaceCalendar(r,'en');
  assert.equal(sl.input.date,'2027-03-21');assert.equal(sl.input.startTime,undefined);assert.equal(sl.input.uid,en.input.uid);assert.match(en.input.title,/Race/);
  assert.match(buildIcsCalendarEvent(sl.input),/DTSTART;VALUE=DATE:20270321/);
});
test('home countdown uses selected day before the 14-day Race Day window',()=>{
  const r=item(8,'2027-01-01',{raceDayChoice:wave});
  const en=renderMyStkNextRace(r,'en','2027-01-01','/en/find-races/');
  assert.match(en,/25 April 2027/);assert.doesNotMatch(en,/23 April 2027/);assert.match(en,/114 days to go/);
});
test('saved commitments and same-day advisory follow selected wave without changing Master date',()=>{
  const r=item(8,'2027-01-01',{raceDayChoice:wave,plannedKm:30});
  const other=item(22,'2027-01-01',{status:'planning'});
  const o={...other,event:{...other.event,date:'2027-04-25',publicNotes:'',startTime:'08:00'},savedRace:{...other.savedRace,date:'2027-04-25'}};
  assert.equal(groupPlannedRacesOnSameDay([r,o])[0].date,'2027-04-25');
  const pref={year:'2027',from:4,to:4,surface:'',region:'',bucket:'all',maxKm:0,gap:0,monthly:false,family:false,query:''};
  const events=[{...r.event,familyFriendly:false},{...o.event,familyFriendly:false}];
  assert.equal(plannerCommitments(events,pref,[r.savedRace])[0].date,'2027-04-25');
  assert.ok(!plannerPool(events,pref,'2027-01-01',[r.savedRace]).some(x=>x.key===o.key));
  assert.equal(r.savedRace.date,'2027-04-23');
  let raw=JSON.stringify({version:2,races:[r.savedRace]});
  const storage={getItem:k=>k===SAVED_RACES_STORAGE_KEY?raw:null,setItem:(_k,v)=>{raw=v;}};
  const p={key:r.key,event:events[0],km:15};
  assert.equal(savePlannerRaces(storage,[p]).ok,true);
  assert.equal(JSON.parse(raw).races[0].raceDayChoice,undefined);
  assert.equal(JSON.parse(raw).races[0].plannedKm,15);
});
test('account payload validation preserves the same saved discipline without adding a field or changing edition identity',async()=>{
  const {parseImport}=await import('../.cache/dist-test/account/runner-account-contract.js');
  const r=item(8,'2027-01-01',{raceDayChoice:wave,plannedKm:30});
  const data=parseImport({races:[r.savedRace],snapshots:[]});
  assert.equal(data.races[0].raceDayChoice,wave);
  assert.equal(data.races[0].plannedKm,30);
  assert.equal(data.races[0].date,'2027-04-23');
  assert.equal(personalRaceCalendar({...r,savedRace:data.races[0]},'en').input.date,'2027-04-25');
});
