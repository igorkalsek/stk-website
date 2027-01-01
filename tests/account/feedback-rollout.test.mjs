import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {prepareQueue} from '../../scripts/feedback-pilot-preflight.mjs';
import {rehearseRetention,compareRecovery} from '../../scripts/feedback-maintenance.mjs';
import {setup} from './feedback-fixture.mjs';

const day='2026-11-08',asOf='2027-01-01',u='https://timing.example.invalid/result',source={url:u,sourceUrl:'https://timing.example.invalid/',provider:'Synthetic'};
const event={row:257,datum:day,naziv_prireditve:'Test adult race',kraj:'Celje',regija:'Savinjska',status_dogodka:'potrjeno',vidno_v_javnem_koledarju:'DA'};
const result={edition:{year:'2026',row:'257',date:day,name:event.naziv_prireditve,place:event.kraj},checked:'2026-12-29',links:[source]};
const ids={publicIdentity:[['Datum','Prireditev','Kraj','Regija'],['11/8/2026',event.naziv_prireditve,event.kraj,event.regija]],publicIds:[['race_key','race_id','edition_year','edition_id'],['test adult race|celje','R000001','2026','R000001|'+day]],registry:[['race_key','race_id','','novi_race_key'],['test adult race|celje','R000001']]};
const input={asOf,masters:{'2026':[event]},identity:ids,results:[result],probes:{[u]:{status:200,https:true}}};

test('preflight never enrolls, validates exact Master and registry identity, uses no inferred discipline or UID',()=>{
 const s=prepareQueue(input);assert.deepEqual(s.coverage,{results:1,candidate:1,review:0,blocked:0,enrolled:0});
 assert.equal(s.rows[0].raceId,'R000001');assert.equal(s.rows[0].mode,'whole_event_only');assert.equal(s.rows[0].editionUid,null);assert.equal(s.rows[0].verifiedAt,null);assert.equal(s.rows[0].approval,'NOT_ENROLLED');
 assert.equal(prepareQueue({...input,masters:{'2026':[{...event,kraj:'New'}]}}).rows[0].status,'BLOCK');
 const changed=structuredClone(ids);changed.registry[1][1]='R000999';assert.equal(prepareQueue({...input,identity:changed}).rows[0].status,'BLOCK');
 assert.equal(prepareQueue({...input,results:[result,result]}).coverage.blocked,2);
});
test('past date alone does not establish occurrence; stale proof, unreachable links, shared sources stay review',()=>{
 assert.equal(prepareQueue({...input,results:[{...result,checked:'2026-11-09'}]}).rows[0].status,'REVIEW');
 assert.equal(prepareQueue({...input,results:[{...result,checked:day}]}).rows[0].status,'REVIEW');
 assert.equal(prepareQueue({...input,probes:{[u]:{status:405,https:true}}}).rows[0].status,'REVIEW');
 const other={...result,edition:{...result.edition,row:'258',name:'other race'}};
 assert(prepareQueue({...input,results:[result,other]}).rows[0].reasons.includes('SHARED_RESULT_SOURCE_EDITION_REVIEW'));
 assert.throws(()=>prepareQueue({...input,asOf:'2027-02-31'}),/invalid/);
});
test('retention: at most three bounded sweeps, exact expired count not trigger change count, active preserved',async()=>{
 const t=setup(),a=new Map();try{const context=await t.login(a,'retention-fixture');assert.equal((await t.request(a,'feedback-save',t.draft(context))).status,200);
 t.seed('demoA','snap1',301,150,t.now-1);
 const first=rehearseRetention(t.db,t.now);assert.deepEqual(first,{before:301,purged:300,remaining:1,batches:3,status:'HOLD_COLLECTION_BACKLOG'});
 assert.deepEqual(rehearseRetention(t.db,t.now),{before:1,purged:1,remaining:0,batches:1,status:'PASS_EXPIRED_ACTIVE_ROWS_REMOVED'});
 assert.equal(t.db.prepare('select count(*) n from feedback_entry').get().n,1);
 }finally{t.db.close();}
});
test('recovery: old snapshot resurrects withdrawn response/deleted account; no trusted current means hard stop',async()=>{
 const t=setup(),a=new Map(),b=new Map();const dir=await mkdtemp(join(tmpdir(),'stk-synthetic-recovery-'));let old,fresh;
 try{
  const c=await t.login(a,'withdraw-fixture'),cb=await t.login(b,'delete-fixture');
  assert.equal((await t.request(a,'feedback-save',t.draft(c))).status,200);
  assert.equal((await t.request(b,'feedback-save',t.draft(cb))).status,200);
  const oldPath=join(dir,'old.sqlite');t.db.exec("VACUUM INTO '"+oldPath.replaceAll("'","''")+"'");
  old=new DatabaseSync(oldPath,{readOnly:true});
  const entries=(await(await t.request(a,'feedback-mine')).json()).feedback[0];
  assert.equal((await t.request(a,'feedback-withdraw',{context:c,edition:entries.edition,generation:entries.generation,revision:entries.revision})).status,200);
  assert.equal((await t.request(b,'delete',{context:cb,confirm:true})).status,200);
  const proof={trustedCurrent:true,frozen:true,isolated:true};
  assert.equal(compareRecovery(old,null,proof).status,'BLOCK_NO_TRUSTED_CURRENT_STATE');
  assert.equal(compareRecovery(old,t.db,{...proof,trustedCurrent:false}).status,'BLOCK_NO_TRUSTED_CURRENT_STATE');
  const bad=compareRecovery(old,t.db,proof);assert.equal(bad.status,'BLOCK_RESTORED_STATE_DIFFERS');assert(bad.mismatches.includes('runner_accounts'));assert(bad.mismatches.includes('feedback_entry'));assert(bad.mismatches.includes('runner_sessions'));
  const currentPath=join(dir,'current.sqlite');t.db.exec("VACUUM INTO '"+currentPath.replaceAll("'","''")+"'");fresh=new DatabaseSync(currentPath,{readOnly:true});
  assert.equal(compareRecovery(fresh,t.db,proof).status,'MATCHED_NOT_AUTHORIZED_TO_REOPEN');
 }finally{old?.close();fresh?.close();t.db.close();await rm(dir,{recursive:true,force:true})}
});
