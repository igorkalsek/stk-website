import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import {createRequire} from 'node:module';
import ts from 'typescript';
const require=createRequire(import.meta.url);
function loadTs(path,imports={}) {
  const source=readFileSync(new URL(path,import.meta.url),'utf8');
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports={};
  new Function('exports','require',js)(exports,key=>imports[key]??require(key));
  return exports;
}
const map=loadTs('../src/lib/stk-geo-region-map.ts');
const {coarseGeo,makeSignedGeoEnvelope,geoEnvelopeMessage,onRequestPost}=loadTs('../functions/api/site-event.ts',{'../../src/lib/stk-geo-region-map':map});
const key='ab'.repeat(32);
const payload=JSON.stringify({event_type:'search_performed',search_query:'tek',filters_json:'{}'});
function req(body=payload,origin='https://tekaski-koledar.si',host='https://tekaski-koledar.si',cf={country:'SI',regionCode:'142'}) {
  const r=new Request(host+'/api/site-event',{method:'POST',headers:{origin,'content-type':'text/plain;charset=utf-8'},body});
  Object.defineProperty(r,'cf',{value:cf});return r;
}
test('SURS verified map: 212 municipalities, 12 statistical regions, classify only trusted country/subdivision metadata',()=>{
  assert.equal(Object.keys(map.SI_STAT_REGION).length,212);assert.equal(new Set(Object.values(map.SI_STAT_REGION)).size,12);
  assert.deepEqual(coarseGeo({country:'SI',regionCode:'061',city:'Ljubljana',latitude:46}),{country:'SI',region:'08'});
  assert.deepEqual(coarseGeo({country:'SI',regionCode:'142'}),{country:'SI',region:'05'});
  assert.deepEqual(coarseGeo({country:'SI',regionCode:'01'}),{country:'SI',region:''});
  assert.deepEqual(coarseGeo({country:'DE',regionCode:'BY'}),{country:'DE',region:''});
  assert.deepEqual(coarseGeo({country:'XX',city:'Ljubljana'}),{country:'',region:''});
});
test('Geo HMAC signs exact original body and coarse data only; no city, IP, municipality or client identifier',async()=>{
  const text=await makeSignedGeoEnvelope(payload,{country:'SI',regionCode:'142',city:'SECRET CITY',latitude:46,ip:'PRIVATEIP'},key,1000,'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
  const x=JSON.parse(text);assert.equal(x.region,'05');assert.equal(x.country,'SI');assert.equal(x.body,payload);
  assert.equal(x.sig,createHmac('sha256',key).update(geoEnvelopeMessage(x),'utf8').digest('hex'));
  assert(!text.includes('SECRET CITY'));assert(!text.includes('PRIVATEIP'));assert(!text.includes('142'));
});
test('preview, cross-origin and client-created signed envelope blocked before network',async()=>{
  const old=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;return new Response('{"ok":true}');};
  try{
    assert.equal((await onRequestPost({request:req(payload,'https://evil.example')})).status,403);
    assert.equal((await onRequestPost({request:req(payload,'https://stk-website.pages.dev','https://stk-website.pages.dev')})).status,403);
    assert.equal((await onRequestPost({request:req('{"event_type":"search_performed","v":"stk-geo-v1"}')})).status,400);
    assert.equal(calls,0);
  }finally{globalThis.fetch=old;}
});
test('inactive geo relay preserves existing legacy payload; enabled relay signs once and only follows expected GET redirect',async()=>{
  const old=globalThis.fetch;const calls=[];globalThis.fetch=async(url,init)=>{calls.push({url:String(url),...init});return calls.length===2?new Response(null,{status:302,headers:{location:'https://script.googleusercontent.com/macros/echo?result=synthetic'}}):new Response('{"ok":true}');};
  try{
    assert.equal((await onRequestPost({request:req(),env:{}})).status,200);assert.equal(calls[0].body,payload);
    assert.equal((await onRequestPost({request:req(),env:{STK_GEO_ANALYTICS_ENABLED:'true',STK_GEO_HMAC_KEY:key}})).status,200);
    const signed=JSON.parse(calls[1].body);assert.equal(signed.country,'SI');assert.equal(signed.region,'05');assert.equal(calls[2].method,'GET');
    assert.equal(calls.length,3);assert.equal(calls.filter(x=>x.method==='POST').length,2);
  }finally{globalThis.fetch=old;}
});
test('ambiguous error/foreign redirect never retries; no original fallback after submission',async()=>{
  const old=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error('timeout');};
  try{
    assert.equal((await onRequestPost({request:req(),env:{STK_GEO_ANALYTICS_ENABLED:'true',STK_GEO_HMAC_KEY:key}})).status,502);assert.equal(calls,1);
    globalThis.fetch=async()=>{calls++;return new Response(null,{status:302,headers:{location:'https://evil.example'}});};
    assert.equal((await onRequestPost({request:req(),env:{STK_GEO_ANALYTICS_ENABLED:'true',STK_GEO_HMAC_KEY:key}})).status,502);assert.equal(calls,2);
  }finally{globalThis.fetch=old;}
});
test('client preserves opt-out before sending, relay opt-in and one destination only',()=>{
  const s=readFileSync(new URL('../src/lib/stkAnalytics.ts',import.meta.url),'utf8');
  assert.match(s,/PUBLIC_STK_GEO_ANALYTICS_ENABLED\s*===\s*'true'/);
  assert.match(s,/STK_CANONICAL_HOSTS\.has\(window\.location\.hostname\)/);
  assert.match(s,/if \(isStkAnalyticsOptedOut\(\)\) return;/);
  assert.match(s,/navigator\.sendBeacon\?\.\(endpoint, blob\)\) return/);
  assert.match(s,/fetch\(endpoint,/);
  assert(!s.includes('STK_GEO_HMAC_KEY'));
});
