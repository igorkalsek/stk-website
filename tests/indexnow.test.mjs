import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changedProfiles, validateReceipt, notify, waitForPublished, ORIGIN } from '../scripts/indexnow.mjs';
const paths = ['tek/2026/r000001-a/','en/races/2026/r000001-a/','tek/2027/r000002-b/','en/races/2027/r000002-b/'];
const ids=['1'.repeat(36),'2'.repeat(36)];
const receipt=(p=paths, hash='a', id=ids[0])=>({complete:true,profiles:p,indexNow:{version:1,buildId:id,fingerprints:Object.fromEntries(p.map(x=>[x,hash.repeat(64)]))}});
const before=receipt();
const next=receipt(paths,'a',ids[1]);
next.indexNow.fingerprints[paths[2]]='b'.repeat(64);
const future=['tek/2027/r000003-c/','en/races/2027/r000003-c/'];
const full=receipt([...paths,...future],'a',ids[1]);
full.indexNow.fingerprints[paths[2]]='b'.repeat(64);

test('baseline no-op; identical fingerprint no-op; new and changed only',()=>{
 assert.deepEqual(changedProfiles(null, before),[]);
 assert.deepEqual(changedProfiles(before, receipt(paths,'a',ids[1])),[]);
 assert.deepEqual(changedProfiles(before,full),[...future,paths[2]].sort());
 assert.deepEqual(changedProfiles(full,before),[paths[2]]); // Removed URLs never submitted.
});
test('reject malformed, partial, off-host, non-race, query-bearing, duplicate and excessive inputs',()=>{
 for(const bad of [{...before,complete:false},receipt(paths.slice(1)),receipt([...paths,'admin/']),receipt([...paths,paths[0]]),receipt([...paths,'tek/2027/x?query=1/']),receipt([...paths,'https://evil.example/'])])assert.throws(()=>validateReceipt(bad));
 const extra=Array.from({length:76},(_,i)=>['tek','en/races'].map(prefix=>`${prefix}/2027/r${String(i+10).padStart(6,'0')}-new/`)).flat();
 assert.throws(()=>changedProfiles(before,receipt([...paths,...extra])),/Unexpected/);
});
test('do not submit until production receipt changes; fail closed on no publication',async()=>{
 let calls=0; const getter=async()=>new Response(JSON.stringify(++calls===1?before:next));
 assert.equal((await waitForPublished(ids[0],{fetcher:getter,attempts:2,sleeper:async()=>{}})).indexNow.buildId,ids[1]);
 await assert.rejects(waitForPublished(ids[0],{fetcher:async()=>new Response(JSON.stringify(before)),attempts:1}),/not observed/);
});
function fake({status=200,wrong=false,changedDuring=false,noindex=false,wrongKey=false}={}){
 const calls=[];
 const f=async (url,options={})=>{
  calls.push({url,options});
  if(url.endsWith('.txt'))return new Response(wrongKey?'bad':url.split('/').pop().slice(0,-4));
  if(url.endsWith('.json'))return new Response(JSON.stringify(changedDuring?before:next));
  if(options.method==='POST')return new Response('',{status});
  const path=url.slice(ORIGIN.length+1), hash=wrong?'c'.repeat(64):next.indexNow.fingerprints[path];
  return new Response(`<link rel="canonical" href="${url}"><main data-stk-indexnow-fingerprint="${hash}">`,{headers:{'content-type':'text/html',...(noindex?{'x-robots-tag':'noindex'}:{})}});
 };
 return {calls,f};
}
test('only verified production URLs posted; no-op does no networking; 202 accepted for pending key',async()=>{
 let {calls,f}=fake({status:202});
 assert.deepEqual(await notify(before,before,f),{count:0,status:'no-op'}); assert.equal(calls.length,0);
 assert.deepEqual(await notify(before,next,f),{count:1,status:202});
 const payload=JSON.parse(calls.find(x=>x.options.method==='POST').options.body);
 assert.deepEqual(payload.urlList,[ORIGIN+'/'+paths[2]]); assert.equal(payload.host,'tekaski-koledar.si');
});
test('mismatched hash, blocked profile, wrong key or new deployment do not submit; rejected POST errors',async()=>{
 for(const opts of [{wrong:true},{noindex:true},{changedDuring:true},{wrongKey:true}]){const {calls,f}=fake(opts); await assert.rejects(notify(before,next,f)); assert.equal(calls.some(x=>x.options.method==='POST'),false);}
 await assert.rejects(notify(before,next,fake({status:429}).f),/429/);
});
