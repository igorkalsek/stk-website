import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RUN_SLOVENIA_GROUPS, resolveRunSloveniaEvents, runSloveniaGroupForEvent, runSloveniaTranslation, runSloveniaDateLabel, runSloveniaDistanceLabel, runSloveniaPath } from '../.cache/dist-test/utils-run-slovenia.js';
import pilot from '../.cache/dist-test/data/run-slovenia-2027.js';
import { buildSitemapPaths } from '../.cache/dist-test/utils-sitemap.js';
const event = {row:'70',year:'2027',date:'2027-02-13',naziv_prireditve:'Love Run Maribor 2027',place:'Maribor',region:'Podravska',distances:'',publicNotes:'Love Run v Mariboru 13. 2. 2027. Tek za posameznike in pare; predprijave do 7. 2., cena 31 € v prvem obdobju do 20. 1. Urnik in razdalja za Maribor 2027 še nista potrjena.',additionalData:{year:'2027',date:'2027-02-13',masterRow:'70',eventTitle:'Love Run Maribor 2027',reliability:'visoka',registrationDescription:'Predprijavna cena 31 € do 20. 1. 2027; cena poznejših prijav ni potrjena; predprijave do vključno 7. 2. 2027. Ni potrjeno, da so možne prijave na dan teka.'}};
test('pilot has exactly thirteen unique identity-bound confirmed-edition selections',()=>{
 const rows=RUN_SLOVENIA_GROUPS.flatMap(g=>g.rows);assert.equal(new Set(rows).size,13);assert.equal(rows.length,13);assert.deepEqual(new Set(rows),new Set(pilot.map(r=>r.row)));for(const g of RUN_SLOVENIA_GROUPS){assert(g.rows.includes(g.highlight));assert(g.rows.includes(g.heroRow));assert(buildSitemapPaths([]).includes(runSloveniaPath(g)));}
});
test('group does not duplicate, replace, or infer a race identity',()=>{
 const group=runSloveniaGroupForEvent(event);assert.equal(group.slug,'city-road');assert.deepEqual(resolveRunSloveniaEvents(group,[event]),[event]);assert.deepEqual(resolveRunSloveniaEvents(group,[event,event]),[]);assert.deepEqual(resolveRunSloveniaEvents(group,[{...event,place:'Other city'}]),[]);assert.deepEqual(resolveRunSloveniaEvents(group,[{...event,year:'2026'}]),[]);
 assert.equal(resolveRunSloveniaEvents(group,[{...event,date:'2027-02-14'}])[0].date,'2027-02-14');
});
test('English snapshots fail closed independently for current notes and source fees',()=>{
 const t=runSloveniaTranslation(event);assert.match(t.notes.publicNotes,/not yet been confirmed/);assert.match(t.feeEnglish,/€31/);assert.equal(runSloveniaTranslation({...event,date:'2027-02-14'}),undefined);
 assert.equal(runSloveniaTranslation({...event,publicNotes:event.publicNotes+' update'}).notes,undefined);assert.equal(runSloveniaTranslation({...event,additionalData:{...event.additionalData,registrationDescription:'Spremenjeno'}}).feeEnglish,undefined);assert.equal(runSloveniaTranslation({...event,additionalData:{...event.additionalData,reliability:'nizka'}}).feeEnglish,undefined);
});
test('guide uses actual date and actual distances, no guessed missing distance',()=>{
 assert.equal(runSloveniaDateLabel(event),'13 Feb 2027');assert.equal(runSloveniaDistanceLabel(event),'Distance not yet confirmed');assert.match(runSloveniaDistanceLabel({...event,distances:'2;10;15;30;59;100;165',publicNotes:'Razdalje/višinci na naslovnici se še razlikujejo, zato preverite posamezne uradne trase.'}),/vary by source/);assert.equal(runSloveniaDistanceLabel({...event,distances:'0.5;1.9;5.2;11.7;14.6;22;30;41'}),'0.5–41 km · 8 distances');assert.equal(runSloveniaDistanceLabel({...event,distances:'6.5;13.8;29.5'}),'6.5 km · 13.8 km · 29.5 km');
});
