import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseDiscovery,eventInDiscovery,discoveryFinderPath} from '../.cache/dist-test/feedback/discovery.js';
import {parseFinderUrlState,serializeFinderUrlState,stateForYear,buildFinderUrlForLanguage} from '../.cache/dist-test/utils-finder-url-state.js';
const now=Math.floor(Date.now()/1000),id={year:2026,row:257,date:'2026-11-08',title:'Celjski mali maraton',place:'Celje',region:'Savinjska'};
test('feedback discovery intersects exact build keys, rejects changed identity, stale and untrusted fields',()=>{
 const valid={ok:true,items:[id],validUntil:now+60};
 const d=parseDiscovery(valid,'2026:257',now);assert.deepEqual(d.items,[id]);
 assert.deepEqual(parseDiscovery(valid,'2026:22',now).items,[]);
 assert.deepEqual(parseDiscovery({...valid,validUntil:now},'2026:257',now).items,[]);
 assert.deepEqual(parseDiscovery({...valid,items:[id,id]},'2026:257',now).items,[]);
 assert.deepEqual(parseDiscovery({...valid,items:[{...id,count:1}]},'2026:257',now).items,[]);
 const e={...id,year:'2026',row:'257',naziv_prireditve:id.title};
 assert(eventInDiscovery(e,d));assert(!eventInDiscovery({...e,naziv_prireditve:'Different title'},d));assert(!eventInDiscovery({...e,place:'Different venue'},d));
 assert(!eventInDiscovery(e,{...d,validUntil:now}));
});
test('feedback finder mode includes past and persists through language, filters and selected year',()=>{
 const p=parseFinderUrlState(new URLSearchParams('year=2026&feedback=1&q=Celje'));
 assert.equal(p.past,true);assert.equal(p.feedback,true);
 assert.equal(serializeFinderUrlState(p).toString(),'year=2026&q=Celje&feedback=1');
 assert.match(buildFinderUrlForLanguage(p,'en'),/^\/en\/find-races\/\?year=2026&q=Celje&feedback=1$/);
 assert.equal(stateForYear(p,'2027').feedback,true);
 assert.match(discoveryFinderPath('sl',2026),/year=2026&feedback=1$/);
 assert(!parseFinderUrlState(new URLSearchParams('year=2026&feedback=0')).feedback);
});

test('multi-season discovery supports more than 307 entries while bounded and duplicate-safe',()=>{
 const items=Array.from({length:416},(_,i)=>({...id,year:i<307?2026:2027,date:i<307?'2026-11-08':'2027-01-02',row:2+i,title:'Synthetic '+i}));
 const keys=items.map(x=>x.year+':'+x.row).join(',');
 assert.equal(parseDiscovery({ok:true,items,validUntil:now+60},keys,now).items.length,416);
 const bad=[...items,{...id,year:2027,date:'2027-01-03',row:999999},{...id,year:2027,date:'2027-01-03',row:999999}];
 assert.equal(parseDiscovery({ok:true,items:bad,validUntil:now+60},keys,now).items.length,0);
 const overflow=Array.from({length:1501},(_,i)=>({...id,row:10000+i}));
 assert.equal(parseDiscovery({ok:true,items:overflow,validUntil:now+60},keys,now).items.length,0);
});
