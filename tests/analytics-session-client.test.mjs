import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('../src/lib/analytics-session-client.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function client(){const exports={};new Function('exports',js)(exports);return exports.withAnalyticsSession;}
const settle=()=>new Promise(resolve=>setTimeout(resolve,10));
test('one session check, bounded queue, no repeated submissions and opt-out respected',async()=>{
  const original=globalThis.fetch;
  let calls=0,sends=0,allowed=true;
  globalThis.fetch=async()=>{calls++;return new Response(JSON.stringify({enabled:true,verified:true,validForSeconds:1200}));};
  try{
    const send=client();
    for(let i=0;i<20;i++)send('key',()=>allowed,()=>sends++);
    await settle();assert.equal(calls,1);assert.equal(sends,15);
    send('key',()=>allowed,()=>sends++);assert.equal(sends,16);
    allowed=false;send('key',()=>allowed,()=>sends++);assert.equal(sends,16);
  }finally{globalThis.fetch=original;}
});
test('failed or disabled gate is silent, no payload submission or immediate retry',async()=>{
  const original=globalThis.fetch;
  let calls=0,sends=0;globalThis.fetch=async()=>{calls++;throw Error('offline');};
  try{
    const send=client();send('key',()=>true,()=>sends++);await settle();
    send('key',()=>true,()=>sends++);await settle();
    assert.equal(calls,1);assert.equal(sends,0);
  }finally{globalThis.fetch=original;}
});
test('opt-out during verification discards queued events',async()=>{
  const original=globalThis.fetch;
  let allowed=true,sends=0;let release;
  globalThis.fetch=()=>new Promise(resolve=>{release=resolve;});
  try{
    const send=client();send('key',()=>allowed,()=>sends++);
    allowed=false;release(new Response(JSON.stringify({enabled:true,verified:true,validForSeconds:1200})));
    await settle();assert.equal(sends,0);
  }finally{globalThis.fetch=original;}
});
