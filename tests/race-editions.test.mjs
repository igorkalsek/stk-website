import test from 'node:test';
import assert from 'node:assert/strict';
import { EDITION_PAIRS } from '../.cache/dist-test/data/race-edition-pairs.js';
import { resolveRelatedEditionLink } from '../.cache/dist-test/utils-race-editions.js';
import { buildEventDetailPath, buildEnglishEventDetailPath } from '../.cache/dist-test/utils-event-detail.js';

const today='2026-12-29';
const toEvent=e=>({...e,title:e.naziv_prireditve});
const events=EDITION_PAIRS.flatMap(p=>[toEvent(p.previous),toEvent(p.next)]);
test('reviewed public edition links are bidirectional, bilingual, exact and unique',()=>{
  assert.equal(EDITION_PAIRS.length,68);
  assert.equal(new Set(events.map(e=>e.year+':'+e.row)).size,136);
  for(const p of EDITION_PAIRS){
    assert.equal(p.previous.year,'2026');assert.equal(p.next.year,'2027');
    assert.equal(p.previous.place.trim().toLowerCase(),p.next.place.trim().toLowerCase());
    assert.equal(p.previous.region.trim().toLowerCase(),p.next.region.trim().toLowerCase());
    for(const lang of ['sl','en']){
      const path=lang==='sl'?buildEventDetailPath:buildEnglishEventDetailPath;
      const back=resolveRelatedEditionLink(p.next,events,lang,today);
      const forward=resolveRelatedEditionLink(p.previous,events,lang,today);
      assert.equal(back.href,path(toEvent(p.previous)));
      assert.equal(back.direction,'previous'); assert.equal(back.year,'2026');
      assert.equal(forward.href,path(toEvent(p.next)));
      assert.equal(forward.direction,'next'); assert.equal(forward.year,'2027'); assert.equal(forward.hasResults,false);
    }
    for(const changed of [{year:'2025'},{row:'9999'},{date:'2027-01-01'},{naziv_prireditve:'changed'},{place:'changed'},{region:'changed'}]){
      // Dates can accidentally match the test literal, but changed values always reject.
      if(Object.entries(changed).every(([k,v])=>p.next[k]===v))continue;
      assert.equal(resolveRelatedEditionLink({...p.next,...changed},events,'sl',today),null);
    }
    assert.equal(resolveRelatedEditionLink(p.next,events.filter(e=>!(e.year===p.previous.year&&e.row===p.previous.row)),'sl',today),null);
    assert.equal(resolveRelatedEditionLink(p.next,[...events,toEvent(p.next)],'sl',today),null);
    assert.equal(resolveRelatedEditionLink(p.next,[...events,{...toEvent(p.previous),naziv_prireditve:'different same row'}],'sl',today),null);
    assert.equal(resolveRelatedEditionLink(p.next,events,'sl',today,[p,p]),null);
    assert.equal(resolveRelatedEditionLink(p.next,events,'sl',today,[p,{previous:{...p.previous,naziv_prireditve:'changed'},next:EDITION_PAIRS.find(q=>q!==p).next}]),null);
  }
  const knap=EDITION_PAIRS.find(p=>p.previous.row==='7'&&p.next.row==='2');
  assert.equal(resolveRelatedEditionLink(knap.next,events,'sl',today).hasResults,true);
  assert.equal(resolveRelatedEditionLink(knap.next,events,'sl','2026-01-10').hasResults,false);
  const none={...knap.next,row:'9999'};
  assert.equal(resolveRelatedEditionLink(none,events,'sl',today),null);
});
