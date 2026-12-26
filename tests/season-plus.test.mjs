import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildSeasonPlus,findRepeatRaceComparison,trustedSeasonAchievementItems,verifiedCompletedElevation,getSeasonMilestones} from '../.cache/dist-test/utils-season-plus.js';
import {getSeasonAchievements} from '../.cache/dist-test/utils-my-season.js';
import {renderSeason} from '../.cache/dist-test/my-races-client.js';
const item=(row,year,date,title,km,seconds,surface='cesta',region='Gorenjska',status='completed')=>({key:year+':r'+String(row).padStart(6,'0'),status:'past-or-unresolved',savedRace:{version:2,eventId:'r'+String(row).padStart(6,'0'),year,date,title,status,completedKm:km,completedTimeSeconds:seconds},event:{id:String(row),row:String(row),year,date,title,naziv_prireditve:title,displayTitle:title,place:'Kraj',region,surface,distances:String(km),dateValue:0}});
test('counts completed data only, excludes future/unverified metadata from marks and PB, standard road distances only',()=>{
 const a=item(1,'2026','2026-03-20','Tek A',10,3200),b=item(2,'2026','2026-06-20','Tek B',10,3000),c=item(3,'2026','2026-05-10','Trail',10,2500,'trail'),future=item(4,'2026','2026-12-30','Future',5,1000),mismatch=item(5,'2026','2026-04-04','Original',10,1000,'cesta','Pomurska');
 mismatch.event.title='Replacement'; mismatch.ambiguousMasterIdentity=true;
 const p=buildSeasonPlus([a,b,c,future,mismatch,a],'2026','2026-12-26');
 assert.equal(p.completedCount,4);assert.equal(p.knownDateCount,3);assert.equal(p.regional.size,1);assert.equal(p.records.length,1);assert.equal(p.records[0].seconds,3000);assert.equal(p.totalKm,40);assert.equal(p.surfaceCounts.unknown,1);
});
test('personal season renders actual values, no invented result link or 2025 comparison, guest remains unchanged',()=>{
 const a=item(1,'2026','2026-03-20','Tek A',21.1,5400),b=item(2,'2026','2026-06-20','Tek B',10,undefined);
 const html=renderSeason([a,b],[],'sl','2026',undefined,'2026-12-26',true);
 assert.match(html,/Moja tekaška Slovenija/);assert.doesNotMatch(html,/Plus · brezplačni predogled/);assert.match(html,/ms-achievement-gallery/);assert.equal((html.match(/data-achievement="/g)||[]).length,6);assert.match(html,/data-ms-result/);assert.match(html,/01:30:00/);assert.match(html,/Brez časa/);assert.doesNotMatch(html,/data-official-results/);assert.match(html,/Primerljiva prejšnja sezona še ni na voljo/);assert.match(html,/data-ms-jump/);
 assert.doesNotMatch(renderSeason([a,b],[],'sl','2026',undefined,'2026-12-26'),/ms-plus/);
});
test('selected future season empty, equal interval comparison only with recorded prior data',()=>{
 const a=item(1,'2026','2026-02-20','Race A',5,1300),b=item(2,'2026','2026-10-20','Race B',5,1200),c=item(3,'2027','2027-02-20','Race C',5,1150);
 const p=buildSeasonPlus([a,b,c],'2027','2027-03-01');assert.equal(p.previousCount,1);assert.equal(p.currentComparable,1);assert.equal(p.previousMonths[1],1);assert.equal(p.previousMonths[9],0);const comparison=renderSeason([a,b,c],[],'en','2027',undefined,'2027-03-01',true);assert.equal((comparison.match(/ms-bar-previous/g)||[]).length,12);
 const empty=renderSeason([a,b,c],[],'en','2027',undefined,'2026-12-26',true);assert.match(empty,/Your new season starts here/);assert.doesNotMatch(empty,/Race C/);assert.match(empty,/data-ms-open-past/);
});

test('repeat comparison never asserts identical routes; rejects ambiguous editions or different distance',()=>{
 const old=item(1,'2026','2026-03-20','12. Testni tek 2026',10,3200),current=item(2,'2027','2027-03-20','13. Testni tek 2027',10,3100);
 assert.equal(findRepeatRaceComparison([old,current],'2027','2027-12-26').previous.seconds,3200);
 const compare=renderSeason([old,current],[],'sl','2027',undefined,'2027-12-26',true);
 assert.match(compare,/Enakost trase ni potrjena/);
 current.savedRace.completedKm=11;assert.equal(findRepeatRaceComparison([old,current],'2027','2027-12-26'),null);
});

test('mismatched and ambiguously reused editions do not earn region or terrain achievements',()=>{
 const a=item(1,'2026','2026-03-20','Tek A',10,3200),b=item(2,'2026','2026-06-20','Tek B',10,3000,'gorski','Pomurska');
 b.event.title='Replacement';b.ambiguousMasterIdentity=true;
 const sanitized=trustedSeasonAchievementItems([a,b],'2026','2026-12-26');
 assert.equal(sanitized.length,2);
 assert.equal(getSeasonAchievements(sanitized,'2026','2026-12-26').find(x=>x.key==='nomad').current,1);
 assert.equal(getSeasonAchievements(sanitized,'2026','2026-12-26').find(x=>x.key==='all-terrain').current,1);
});

test('terrain milestones use exactly matched single course gain; never a multi-course maximum',()=>{
 const a=item(1,'2026','2026-03-20','Trail A',15,3600,'trail');a.event.publicNotes='';a.event.additionalData={elevationGain:'750'};
 const b=item(2,'2026','2026-06-20','Trail B',20,5000,'trail');b.event.publicNotes='';b.event.distances='20;40';b.event.additionalData={elevationGain:'2000'};
 assert.equal(verifiedCompletedElevation(a,'2026-12-26'),750);assert.equal(verifiedCompletedElevation(b,'2026-12-26'),null);
 const m=getSeasonMilestones([a,b],'2026','2026-12-26');assert.equal(m.longest.km,20);assert.equal(m.elevation.elevation,750);
 const html=renderSeason([a,b],[],'sl','2026',undefined,'2026-12-26',true);assert.match(html,/Najdaljša tekma/);assert.match(html,/Največ višincev/);assert.doesNotMatch(html,/Cestni rekord/);assert.match(html,/ms-surface-ring/);
});
