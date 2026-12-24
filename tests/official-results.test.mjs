import test from 'node:test';
import assert from 'node:assert/strict';
import {getOfficialResultLinks,renderOfficialResults} from '../.cache/dist-test/utils-official-results.js';
import {OFFICIAL_RESULTS} from '../.cache/dist-test/data/official-results.js';
const toEvent=x=>({year:x.edition.year,row:x.edition.row,date:x.edition.date,naziv_prireditve:x.edition.name,place:x.edition.place});
const today='2026-12-25';
test('every reviewed result has exactly one edition binding, a past date and HTTPS reviewed sources',()=>{
  const keys=new Set();
  for(const x of OFFICIAL_RESULTS){
    const e=toEvent(x),key=e.year+':'+e.row;
    assert(!keys.has(key));keys.add(key);
    assert(e.date<today);
    assert.equal(getOfficialResultLinks(e,today).length,x.links.length);
    assert(x.links.every(l=>l.url.startsWith('https://')&&l.sourceUrl.startsWith('https://')&&l.provider));
    assert(!keys.has('2027:'+e.row));
  }
  assert(keys.size>=100);
});
test('never inherit result from old edition, another row, mismatched data or a future race',()=>{
  const e=toEvent(OFFICIAL_RESULTS.find(x=>x.edition.row==='63'));
  assert.equal(getOfficialResultLinks(e,today).length,1);
  for(const changed of [{year:'2027'},{row:'99'},{date:'2026-04-13'},{naziv_prireditve:'Different Race'},{place:'Izola'}]){
    assert.deepEqual(getOfficialResultLinks({...e,...changed},today),[]);
  }
  assert.deepEqual(getOfficialResultLinks(e,e.date),[]);
  assert.equal(renderOfficialResults({...e,year:'2027'},'sl','race_detail',today),'');
});
test('single and multiple result links labelled, bilingual, no duplicate tracking or unsafe URL',()=>{
  const e=toEvent(OFFICIAL_RESULTS.find(x=>x.edition.row==='63'));
  const sl=renderOfficialResults(e,'sl','race_detail',today),en=renderOfficialResults(e,'en','my_races',today);
  assert.match(sl,/Uradni rezultati/);assert.match(sl,/data-race-archive-only/);assert.match(sl,/data-analytics-link-type="official_results_click"/);
  assert.match(en,/Official results/);assert.match(en,/data-analytics-placement="my_races"/);
  assert.match(en,/noopener noreferrer/);assert.match(en,/IDtekme=6896&amp;tip=B/);
  const multi=toEvent(OFFICIAL_RESULTS.find(x=>x.edition.row==='68'));
  assert.match(renderOfficialResults(multi,'sl','race_detail',today),/<details[^>]*data-official-results/);
  assert.equal(getOfficialResultLinks(e,today,[{edition:OFFICIAL_RESULTS.find(x=>x.edition.row==='63').edition,checked:'2026-12-24',links:[{url:'javascript:alert(1)',sourceUrl:'https://example.com',provider:'Example'}]}]).length,0);
});
