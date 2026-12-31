import test from 'node:test';
import assert from 'node:assert/strict';
import {courseFacts,matchingCourses,acceptsGain} from '../.cache/dist-test/utils-course-facts.js';
import {raceDayChoices,personalRaceCalendar} from '../.cache/dist-test/utils-race-day.js';

const event = {
  year:'2027', row:'194', date:'2027-03-31', title:'Festival', naziv_prireditve:'Festival', place:'Kranj',
  distances:'10;20', publicNotes:'Štarti: A | 10 km | 2027-03-31 08:00 | 210 m+; B | 10 km | 2027-04-01 09:00 | 850 m+; C | 20 km | 2027-04-01 10:00 | 2100 m+',
  additionalData:{masterRowNumber:194,masterSheet:'2027',year:'2027',date:'2027-03-31',eventTitle:'Festival',reliability:'visoka',elevationGain:'2100'}
};
test('one discipline must satisfy every dimension, including a month boundary',()=>{
  const courses=courseFacts(event);
  const q={distance:'over-5-to-10',elevation:'max-300'};
  assert.deepEqual(matchingCourses(courses,q).map(c=>c.name),['A']);
  for (const extra of [{since:'2027-04-01'},{month:'04'},{challenge:true},{themeKm:[20]},{elevation:'over-1500'}])
    assert.deepEqual(matchingCourses(courses,{...q,...extra}),[]);
});
test('equal distances stay separate across languages and calendar exports',()=>{
  const choices=raceDayChoices(event,'sl');
  assert.equal(choices.length,3);
  const savedRace={year:event.year,date:event.date,title:event.title,plannedKm:10};
  assert.equal(personalRaceCalendar({event,savedRace},'sl').selected,undefined);
  for(const lang of ['sl','en']){
    const plan=personalRaceCalendar({event,savedRace:{...savedRace,raceDayChoice:choices[1].key}},lang);
    assert.equal(plan.input.date,'2027-04-01');assert.equal(plan.input.startTime,'09:00');
    assert.equal(personalRaceCalendar({event,savedRace:{...savedRace,raceDayChoice:'old'}},lang).input,undefined);
  }
});
test('unknown, tentative, approximate and malformed programme fields remain unknown',()=>{
  const rows=courseFacts({...event,publicNotes:'Program disciplin: A | 10 km |  | 0 m+; B | 20 km | 2027-04-01 predvidoma 09:15 | okoli 800 m+'});
  rows.sort((a,b)=>a.km-b.km);assert.equal(rows.length,2);assert.equal(rows[0].gain,0);assert.equal(rows[0].day,undefined);
  assert.equal(rows[1].time,undefined);assert.equal(rows[1].gain,undefined);
  assert.deepEqual(courseFacts({...event,publicNotes:'Štarti: bad'}),[]);
  assert.deepEqual(matchingCourses(rows,{since:event.date,elevation:'max-800'}),[]);
});
test('event gain only for one unambiguous exact distance and matching additional snapshot',()=>{
  const e={...event,publicNotes:''};
  assert.ok(courseFacts(e).every(c=>c.gain===undefined));
  const one={...e,distances:'20'};
  assert.equal(courseFacts(one)[0].gain,2100);
  for(const other of [{row:'15'},{date:'2027-04-01'},{year:'2026'},{kidsRaces:true},{distances:'20;?'}])
    assert.equal(courseFacts({...one,...other})[0].gain,undefined);
  for(const n of [300,800,1500]){
    assert.ok(acceptsGain(n,'max-'+n)); assert.ok(!acceptsGain(n+1,'max-'+n));
  }
  assert.ok(!acceptsGain(1500,'over-1500'));assert.ok(acceptsGain(1501,'over-1500'));
});
