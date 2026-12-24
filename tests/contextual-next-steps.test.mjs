import assert from 'node:assert/strict';
import test from 'node:test';
import { racePlannerPath } from '../.cache/dist-test/feature-discovery-events.js';
test('race planner link accepts only exact supported current editions',()=>{
 const race={year:'2027',eventId:'r000008',date:'2027-04-23'};
 const url=new URL(racePlannerPath(race,'sl','2026-12-24'),'https://tekaski-koledar.si');
 assert.equal(url.pathname,'/moji-teki/');
 assert.equal(url.searchParams.get('goal'),'r000008');
 assert.equal(url.searchParams.get('goalDate'),race.date);
 assert.equal(racePlannerPath(race,'en','2027-04-24'),null);
 for(const invalid of [{...race,eventId:'https://example.com'},{...race,year:'2026'},{...race,date:'2027'}])assert.equal(racePlannerPath(invalid,'sl','2026-12-24'),null);
});
