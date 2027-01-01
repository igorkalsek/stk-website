import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolveSavedRaces} from '../.cache/dist-test/utils-my-races.js';
import {mapPublicRaceEvent,getStableEventId} from '../.cache/dist-test/utils-event-detail.js';
import {raceDayChoices,raceDayEligible,renderRaceDayPanel,raceDayActions,selectedRaceDayChoice,hasUpcomingRaceDayAfterFirstDay,sortByRaceDayDate,parseCompletedTime,formatCompletedTime} from '../.cache/dist-test/utils-race-day.js';
import {EDITION_ARRIVAL_POINTS} from '../.cache/dist-test/utils-nearby-index.js';
import {addSavedRace,validateSavedRace,setSavedRaceStatus,validateSavedRacesState} from '../.cache/dist-test/utils-saved-races.js';
const payload=JSON.parse(readFileSync(new URL('./fixtures/race-day/public-2027.json',import.meta.url),'utf8'));
const item=(row,today,extra={})=>{const e=mapPublicRaceEvent(payload.data.find(x=>x.row===row),'2027',0);const r={version:2,eventId:getStableEventId(e),year:e.year,date:e.date,title:e.title,status:'registered',...extra};return resolveSavedRaces([r],{'2027':payload},today)[0]};
test('race day exact adult and youth maps follow reviewed edition and selected discipline',()=>{
 let r=item(22,'2027-03-19',{plannedKm:10.4});const c=selectedRaceDayChoice(r,raceDayChoices(r.event,'sl'));assert.equal(c.time,'11:00');assert.match(c.label,/Generali/);assert.match(raceDayActions(r.event,c,raceDayChoices(r.event,'sl'),'sl')[0].url,/45\.7061058/);assert.match(renderRaceDayPanel(r,'sl','2027-03-19'),/Navigacija do štarta/);
 r=item(22,'2027-03-19',{plannedKm:0.4});const youth=selectedRaceDayChoice(r,raceDayChoices(r.event,'en'));assert.equal(youth.time,'10:10');assert.match(raceDayActions(r.event,youth,raceDayChoices(r.event,'en'),'en')[0].url,/45\.7060532/);
});
test('multi-day wave uses selected date, time and matching GPX, without choosing an unknown wave',()=>{let r=item(8,'2027-04-23');const cs=raceDayChoices(r.event,'sl');assert.equal(cs.length,9);assert.equal(selectedRaceDayChoice(r,cs),undefined);assert.doesNotMatch(renderRaceDayPanel(r,'en','2027-04-23'),/class="rd-time">07:30/);const leg=cs.find(x=>x.rawName==='Legionar – drugi val');r=item(8,'2027-04-24',{raceDayChoice:leg.key});assert.equal(selectedRaceDayChoice(r,raceDayChoices(r.event,'en')).time,'07:30');assert.equal(hasUpcomingRaceDayAfterFirstDay(r,'2027-04-24'),true);assert.match(raceDayActions(r.event,leg,cs,'sl')[0].url,/legionar-30-km\.zip$/);assert.match(renderRaceDayPanel(r,'sl','2027-04-24'),/Čez 1 dni|Jutri/);assert.equal(raceDayEligible(r,'2027-04-26'),false)});
test('unconfirmed and ambiguous dates do not produce a fake start or verified navigation',()=>{const r=item(4,'2027-03-04');assert.match(renderRaceDayPanel(r,'sl','2027-03-04'),/Ni potrjena/);assert.doesNotMatch(renderRaceDayPanel(r,'sl','2027-03-04'),/Navigacija do štarta/);assert.equal(raceDayEligible({...r,ambiguousMasterIdentity:true},'2027-03-04'),false);assert.equal(raceDayEligible({...r,savedRace:{...r.savedRace,date:'2027-03-07'}},'2027-03-04'),false);assert.equal(raceDayEligible(r,'2027-02-01'),false)});
test('personal time and choice validate and survive local data normalization; changed edition clears them',()=>{const r=item(22,'2027-03-19').savedRace;assert.equal(parseCompletedTime('01:45:00'),6300);assert.equal(formatCompletedTime(6300),'01:45:00');assert.equal(parseCompletedTime(''),null);for(const v of ['00:00:00','25:60:00','x','01:02'])assert.ok(Number.isNaN(parseCompletedTime(v)));const key='2027-03-21|10ka generali zame';const valid=validateSavedRace({...r,completedTimeSeconds:6300,raceDayChoice:key});assert.equal(valid.completedTimeSeconds,6300);assert.equal(valid.raceDayChoice,key);assert.equal(validateSavedRace({...r,completedTimeSeconds:-1,raceDayChoice:'bad'}).completedTimeSeconds,undefined);const state=validateSavedRacesState({version:2,races:[valid]});const next=setSavedRaceStatus(state,{...r,date:'2027-03-22'},'planning');assert.equal(next.races[0].completedTimeSeconds,undefined);assert.equal(next.races[0].raceDayChoice,undefined);});
test('partial programme retains undated disciplines without inventing a unique start',()=>{
 const original=item(22,'2027-03-19',{plannedKm:10});
 const event={...original.event,distances:'10',publicNotes:'Program disciplin: Solo | 10 km | 2027-03-21 10:00; Pairs | 10 km | | dvojice'};
 const r={...original,event};
 const cs=raceDayChoices(event,'sl');assert.equal(cs.length,2);
 assert.equal(selectedRaceDayChoice(r,cs),undefined);
 assert.doesNotMatch(renderRaceDayPanel(r,'sl','2027-03-19'),/class="rd-time">10:00/);
 const undated=cs.find(x=>x.rawName==='Pairs');assert.equal(undated.day,undefined);assert.equal(undated.time,undefined);
 const choice=validateSavedRace({...r.savedRace,raceDayChoice:undated.key});assert.equal(choice.raceDayChoice,'undated|pairs');
 const html=renderRaceDayPanel({...r,savedRace:choice},'sl','2027-03-19');
 assert.match(html,/Datum discipline ni potrjen/);assert.match(html,/Ni potrjena/);assert.doesNotMatch(html,/rd-countdown/);
});

test('today’s race precedes a later selected wave independent of first event day',()=>{
 const utvv=item(8,'2027-04-24',{raceDayChoice:'2027-04-25|legionar – drugi val'});
 const other=item(22,'2027-03-19',{plannedKm:10.4});
 const today={...other,event:{...other.event,date:'2027-04-24',publicNotes:'',startTime:'08:00'},savedRace:{...other.savedRace,date:'2027-04-24'}};
 assert.equal(sortByRaceDayDate([utvv,today])[0].key,today.key);
 assert.equal(sortByRaceDayDate([today,utvv])[1].key,utvv.key);
});

test('DEV-066: arrival navigation in Dan tekme is not called a start',()=>{
 const original=item(22,'2027-03-19').event;
 // Check both languages across every edition arrival, including youth/adult events without a surveyed start.
 for(const point of EDITION_ARRIVAL_POINTS){
  const e={...original,year:point.year,row:String(point.masterRow),date:point.expectedDate,title:point.expectedTitle,naziv_prireditve:point.expectedTitle,place:point.expectedPlace,region:point.expectedRegion,distances:'4.34;10'};
  for(const locale of ['sl','en']){
   const actions=raceDayActions(e,undefined,[],locale);
   const links=actions.filter(a=>a.type==='map_click');
   assert.equal(links.length,1,point.expectedTitle);
   assert.equal(links[0].icon,'location');
   assert.equal(links[0].label,locale==='sl'?'Navigacija do točke prihoda':'Directions to arrival point');
   assert.equal(new URL(links[0].url).searchParams.get('query'),`${point.latitude},${point.longitude}`);
  }
 }
});

test('a prominent discipline selector does not duplicate the selector inside race-day details',()=>{
 const r=item(8,'2027-04-23');
 for(const lang of ['sl','en']){
  assert.match(renderRaceDayPanel(r,lang,'2027-04-23'),/data-race-day-choice/);
  const html=renderRaceDayPanel(r,lang,'2027-04-23',true);
  assert.doesNotMatch(html,/data-race-day-choice/);
  assert.match(html,/data-race-day-panel/);
 }
});
