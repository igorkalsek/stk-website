import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {validateBroadManifest,stageBroadManifest} from '../../scripts/feedback-broad-manifest.mjs';
const schema=await readFile(new URL('../../src/server/account/schema-public.sql',import.meta.url),'utf8'),feedbackSchema=await readFile(new URL('../../src/server/feedback/schema-feedback.sql',import.meta.url),'utf8');
const digest=m=>createHash('sha256').update(JSON.stringify(m)).digest('hex');
const now=Math.floor(Date.parse('2027-01-02T10:00:00Z')/1000);
function x(id,row,kind='confirmed_schedule_elapsed',proofUrl='https://official.example.invalid/event'){
 const raceId='R'+String(id).padStart(6,'0'),identity={year:2026,row,date:'2026-11-08',title:'Synthetic '+id,place:'Celje',region:'Savinjska'};
 return {edition:'e_'+raceId+'_'+identity.date,raceId,legacyEditionId:raceId+'|'+identity.date,snapshot:'s_'+digest(identity).slice(0,32),identity,proofUrl,completedAt:Math.floor(Date.parse('2026-11-08T23:59:59+01:00')/1000),verifiedAt:now,verifiedUntil:now+365*86400,mode:'whole_event_only',evidenceKind:kind,evidenceScope:'Synthetic distinct published schedule elapsed, participation self-declared.',completionEndDate:identity.date};
}
const packet=items=>{const manifest={asOf:'2027-01-02',generatedAt:now,proposalPolicy:'whole-event-private-expansion-v2; synthetic',existingUnchanged:[],items};return{manifest,digest:digest(manifest),status:'REVIEW_ONLY'};};
function sqlite(){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');db.exec(schema);db.exec(feedbackSchema);
 const api={prepare:sql=>({bind:(...args)=>({sql,args,first:async()=>db.prepare(sql).get(...args)??null})}),batch:async stmts=>{db.exec('BEGIN');try{for(const s of stmts)db.prepare(s.sql).run(...s.args);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}}};
 return {db,api};
}
test('broad approved digest only, shared source exact scope, all rows REVIEW and HOLD untouched',async()=>{
 const p=packet([x(1,10),x(2,11,'organizer_recap')]);const t=sqlite();try{
  await assert.rejects(stageBroadManifest(t.api,p,'wrong',now),/approval/);
  const tampered=structuredClone(p);tampered.manifest.items[0].identity.title='wrong';
  await assert.rejects(stageBroadManifest(t.api,tampered,p.digest,now),/approval/);
  assert.equal(t.db.prepare('select count(*) n from feedback_edition').get().n,0);
  assert.deepEqual(await stageBroadManifest(t.api,p,p.digest,now),{status:'STAGED_REVIEW_ONLY',count:2,existingUnchanged:0,digest:p.digest});
  assert.equal(t.db.prepare("select count(*) n from feedback_edition where state='review'").get().n,2);
  assert.equal(t.db.prepare('select state from feedback_maintenance').get().state,'hold');
  await assert.rejects(stageBroadManifest(t.api,p,p.digest,now),/reconciliation/);
 }finally{t.db.close();}
});
test('broad identity conflicts, unapproved evidence, nonpast completion or stale decision rejected before writes',async()=>{
 const a=x(1,5),b=x(2,6);for(const items of [[a,{...b,identity:{...b.identity,row:5}}],[{...a,evidenceKind:'unknown'}],[{...a,evidenceScope:''}],[{...a,verifiedUntil:now+14*86400}],[{...a,completionEndDate:'2027-01-02'}]]){
  const p=packet(items);await assert.rejects(validateBroadManifest(p,p.digest,now));
 }
 const p=packet([a]);await assert.rejects(validateBroadManifest(p,p.digest,now+86401),/approval/);
});
