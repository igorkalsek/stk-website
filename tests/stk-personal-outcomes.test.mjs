import { build } from 'esbuild';
import assert from 'node:assert/strict';
import test from 'node:test';
const {outputFiles}=await build({entryPoints:['src/stamp-analytics.ts'],bundle:true,format:'esm',platform:'node',write:false});
const {trackCompletionStamp,FIRST_STAMP_KEY}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
function storage() {
  const values=new Map();
  return {getItem:(key)=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
}
test('first and subsequent stamp are minimal, with no edition or identity data',()=>{
  const data=storage(); const events=[];const track=p=>events.push(p);
  trackCompletionStamp(data,false,'my_races','sl',track);
  trackCompletionStamp(data,false,'race_detail','en',track);
  assert.deepEqual(events,[{event_type:'first_stamp_added',placement:'my_races',language:'sl'},
    {event_type:'repeat_stamp_added',placement:'race_detail',language:'en'}]);
  assert.equal(data.getItem(FIRST_STAMP_KEY),'1');
});
test('existing completed races and unavailable local persistence do not create a first-stamp event',()=>{
  const data=storage();const events=[];const track=p=>events.push(p);
  trackCompletionStamp(data,true,'my_races','en',track);
  trackCompletionStamp({getItem:()=>null,setItem:()=>{}},false,'my_races','sl',track);
  assert.equal(events.length,1);assert.equal(events[0].event_type,'repeat_stamp_added');
});
