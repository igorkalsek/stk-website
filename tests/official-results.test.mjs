import test from 'node:test';
import assert from 'node:assert/strict';
import {getOfficialResultLinks,renderOfficialResults,getRecentlyAddedOfficialResults} from '../.cache/dist-test/utils-official-results.js';
import {OFFICIAL_RESULTS} from '../.cache/dist-test/data/official-results.js';
const toEvent=x=>({year:x.edition.year,row:x.edition.row,date:x.edition.date,naziv_prireditve:x.edition.name,place:x.edition.place});
const today='2026-12-28';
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

test('26 December editions have exact independent official links, never shown on or before event day',()=>{
  const expected = [{"row":"272","name":"37. Novoletni tek Dolsko 2026","place":"Dolsko","url":"https://my.raceresult.com/441365/results"},{"row":"273","name":"7. tek Mengeš–Dobeno 2026","place":"Mengeš","url":"https://prijavim.se/uploads/6700_result.pdf"}];
  for(const item of expected){
    const e={year:'2026',row:item.row,date:'2026-12-26',naziv_prireditve:item.name,place:item.place};
    assert.equal(getOfficialResultLinks(e,today)[0]?.url,item.url);
    assert.deepEqual(getOfficialResultLinks(e,'2026-12-26'),[]);
    assert.deepEqual(getOfficialResultLinks({...e,year:'2027'},today),[]);
    for(const lang of ['sl','en']) assert.match(renderOfficialResults(e,lang,'finder_results',today),/official_results_click/);
  }
});

test('homepage results use evidence of first addition, not last check',()=>{
  const events=OFFICIAL_RESULTS.map(toEvent);
  assert.deepEqual(getRecentlyAddedOfficialResults(events,'2026-12-28').map(x=>[x.event.row,x.event.date,x.addedOn]),[
    ['272','2026-12-26','2026-12-28'],['273','2026-12-26','2026-12-28']
  ]);
  assert.deepEqual(getRecentlyAddedOfficialResults(events,'2026-12-27'),[]);
  assert.deepEqual(getRecentlyAddedOfficialResults([],today),[]);
  const recent=OFFICIAL_RESULTS.filter(x=>x.addedOn);
  assert.equal(recent.length,10);
  for(const record of recent.filter(x=>x.edition.row==='272'||x.edition.row==='273')){
    const event=toEvent(record);
    for(const altered of [{...event,date:'2026-12-25'},{...event,year:'2027'},{...event,naziv_prireditve:'changed'},{...event,place:'changed'}]) assert.deepEqual(getRecentlyAddedOfficialResults([altered],today,[record]),[]);
    assert.deepEqual(getRecentlyAddedOfficialResults([event,event],today,[record]),[]);
    assert.deepEqual(getRecentlyAddedOfficialResults([event],today,[record,record]),[]);
    assert.deepEqual(getRecentlyAddedOfficialResults([event,{...event,naziv_prireditve:'different same row'}],today,[record]),[]);
    for(const addedOn of [undefined,'2026-12-25','2027-01-01','2026-02-30','not-a-date']) assert.deepEqual(getRecentlyAddedOfficialResults([event],today,[{...record,addedOn}]),[]);
    assert.deepEqual(getRecentlyAddedOfficialResults([event],today,[{...record,links:[{...record.links[0],url:'javascript:alert(1)'}]}]),[]);
  }
  const synthetic=Array.from({length:5},(_,i)=>({edition:{year:'2026',row:String(400+i),date:'2026-10-01',name:'Race '+i,place:'Town'},checked:'2026-12-29',addedOn:'2026-12-'+String(i+10),links:[{url:'https://example.com/results/'+i,sourceUrl:'https://example.com/source',provider:'Example'}]}));
  assert.deepEqual(getRecentlyAddedOfficialResults(synthetic.map(toEvent),'2026-12-29',synthetic).map(x=>x.event.row),['404','403','402']);
});

test('seven current KZTL stage results retain precise edition and genuine addition dates',()=>{
  const expected=[["261","2026-11-22","KZTL 2026/27 – Sv. Jošt nad Kranjem (1. krog)","Kranj","https://kalisce.com/blog/wp-content/uploads/2026/11/jost22112026.pdf"],["269","2026-12-13","KZTL 2026/27 – Brdo pri Kranju (1. krog)","Brdo pri Kranju","https://kalisce.com/blog/wp-content/uploads/2026/12/Brdo131226.pdf"],["311","2026-11-15","KZTL 2026/27 – Kališče (1. krog)","Mače pri Preddvoru","https://kalisce.com/blog/wp-content/uploads/2026/11/kalisce151126.pdf"],["312","2026-11-29","KZTL 2026/27 – Krvavec (1. krog)","Krvavec","https://kalisce.com/blog/wp-content/uploads/2026/12/krvavec291126.pdf"],["313","2026-12-06","KZTL 2026/27 – Sv. Mohor (1. krog)","Kranj","https://kalisce.com/blog/wp-content/uploads/2026/12/mohor061226.pdf"],["314","2026-12-20","KZTL 2026/27 – Kališče (2. krog)","Mače pri Preddvoru","https://kalisce.com/blog/wp-content/uploads/2026/12/kalisce201226.pdf"],["315","2026-12-27","KZTL 2026/27 – Sv. Jošt nad Kranjem (2. krog)","Kranj","https://kalisce.com/blog/wp-content/uploads/2026/12/Jost271226.pdf"]];
  for(const [row,date,naziv_prireditve,place,url] of expected){
    const e={year:'2026',row,date,naziv_prireditve,place};
    assert.equal(getOfficialResultLinks(e,'2026-12-29')[0]?.url,url);
    assert.equal(getOfficialResultLinks({...e,year:'2027'},'2027-12-29').length,0);
    assert.equal(getOfficialResultLinks(e,date).length,0);
    assert.equal(OFFICIAL_RESULTS.find(b=>b.edition.row===row&&b.edition.year==='2026').addedOn,'2026-12-29');
  }
  assert.deepEqual(getRecentlyAddedOfficialResults(OFFICIAL_RESULTS.map(toEvent),'2026-12-29').map(r=>r.event.row),['315','314','269']);
});

test('Kalanov hrib 2026 results match only the published Izlake edition',()=>{
 const race={year:'2026',row:'264',date:'2026-12-06',naziv_prireditve:'Tek na Kalanov hrib',place:'Izlake'};
 assert.equal(getOfficialResultLinks(race,'2026-12-29')[0]?.url,'https://sdizlake.si/api/dokumenti/novice/62/2026%20Rezultati%2018.%20Kalnck.pdf');
 assert.equal(getOfficialResultLinks({...race,year:'2027'},'2027-12-29').length,0);
 assert.equal(OFFICIAL_RESULTS.find(b=>b.edition.row==='264'&&b.edition.year==='2026').addedOn,'2026-12-29');
});
