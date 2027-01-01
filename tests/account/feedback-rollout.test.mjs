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

test('youth championship and explicitly two-day event in public notes are REVIEW; accompanying children race is not an exclusive youth scope',()=>{
 const classify=opombe_javne=>prepareQueue({...input,masters:{'2026':[{...event,opombe_javne}]}}).rows[0].status;
 assert.equal(classify('Državno prvenstvo gor za pionirje; razdalje po kategorijah.'),'REVIEW');
 assert.equal(classify('Dogodek je 2-dnevni (5–6. 9. 2026); prvi dan.'),'REVIEW');
 assert.equal(classify('Družinam prijazno: otroški tek.'),'CANDIDATE_WHOLE_EVENT');
});
test('canonical race/date is unique even with different UID or source row; exact proof and approval stage immutable REVIEW only',async()=>{
 const {prepareManifest,stageManifest}=await import('../../scripts/feedback-manifest.mjs');
 const t=setup(),queue=prepareQueue({...input,masters:{'2026':[{...event,row:550}]},results:[{...result,edition:{...result.edition,row:'550'}}]});
 const decision={legacyEditionId:'R000001|'+day,proofUrl:u,confirmedCompletion:true,confirmedAgeScope:true,confirmedDistinctEdition:true,completedAt:Math.floor(Date.parse(day+'T16:00:00Z')/1000),verifiedAt:t.now-300};
 const a=await prepareManifest(queue,[decision],t.now);
 assert.equal(a.manifest.items[0].edition,'e_R000001_'+day);
 await assert.rejects(prepareManifest(queue,[decision,decision],t.now),/duplicate/);
 await assert.rejects(prepareManifest(queue,[{...decision,confirmedAgeScope:false}],t.now),/reviewed/);
 await assert.rejects(prepareManifest(queue,[{...decision,verifiedAt:t.now-15*86400}],t.now),/reviewed/);
 await assert.rejects(prepareManifest(queue,[decision],t.now+14*86400),/fresh/);
 // Mimic D1 batch atomicity, including rollback, via SQLite transaction.
 const db={prepare:sql=>({bind:(...args)=>({first:async()=>t.db.prepare(sql).get(...args)??null,run:async()=>t.db.prepare(sql).run(...args),sql,args})}),batch:async stmts=>{t.db.exec('BEGIN');try{for(const s of stmts)t.db.prepare(s.sql).run(...s.args);t.db.exec('COMMIT');}catch(e){t.db.exec('ROLLBACK');throw e;}}};
 await assert.rejects(stageManifest(db,a,'bad',t.now),/approval/);
 const staged=await stageManifest(db,a,a.digest,t.now);assert.equal(staged.status,'STAGED_REVIEW_ONLY');assert.equal(staged.count,1);
 assert.equal(t.db.prepare('select state from feedback_edition where edition_uid=?').get(a.manifest.items[0].edition).state,'review');
 await assert.rejects(stageManifest(db,a,a.digest,t.now),/reconciliation/);
 assert.throws(()=>t.db.prepare("insert into feedback_edition(edition_uid,race_id,canonical_date,opens_at,closes_at,verified_at,verified_until,proof_url,completed_at) values(?,?,?,?,?,?,?,?,?)").run('other','R000001',day,t.now,t.now+1,t.now,t.now+100,u,t.now-1),/UNIQUE/);
 t.db.close();
});
test('maintenance durable HOLD before purge, backlog/error/lease expiry close catalog and saves; rights stay available',async()=>{
 const {FeedbackStore}=await import('../../.cache/account-test/src/server/feedback/store.js');
 const t=setup(),a=new Map(),b=new Map();const context=await t.login(a,'maintenance-a'),other=await t.login(b,'maintenance-b');
 assert.equal((await t.request(a,'feedback-save',t.draft(context))).status,200);
 const active=(await(await t.request(a,'feedback-mine')).json()).feedback[0];
 t.seed('demoA','snap1',301,150,t.now-1);
 const store=new FeedbackStore(t.api,true,false);
 const first=await store.maintain(t.now);assert.deepEqual(first,{status:'HOLD_COLLECTION_BACKLOG',before:301,remaining:1,batches:3});
 assert.equal((await(await t.catalog()).json()).catalog.open,false);
 assert.equal((await t.request(b,'feedback-save',t.draft(other))).status,409);
 assert.equal((await(await t.request(a,'feedback-export')).json()).feedback.length,1);
 assert.equal((await(await t.request(a,'export')).json()).feedback.length,1);
 const second=await store.maintain(t.now);assert.equal(second.status,'READY');assert.equal(second.remaining,0);assert.equal((await(await t.catalog()).json()).catalog.open,true);
 // Inject a deletion fault after a committed HOLD. No edit/create can pass.
 t.seed('demoC','snap3',1,1,t.now-1);
 t.db.exec("CREATE TRIGGER retention_fault BEFORE DELETE ON feedback_entry WHEN OLD.expires_at<"+t.now+" BEGIN SELECT RAISE(ABORT,'test retention fault'); END");
 assert.equal((await store.maintain(t.now)).status,'HOLD_COLLECTION_ERROR');
 assert.equal(t.db.prepare('select state from feedback_maintenance').get().state,'hold');
 assert.equal((await t.request(a,'feedback-save',t.draft(context,{revision:1,generation:active.generation}))).status,409);
 assert.equal((await t.request(a,'feedback-withdraw',{context,edition:active.edition,generation:active.generation,revision:active.revision})).status,200);
 t.db.exec('DROP TRIGGER retention_fault');
 assert.equal((await store.maintain(t.now)).status,'READY');
 t.db.prepare('UPDATE feedback_edition SET closes_at=?,verified_until=? WHERE edition_uid=\'demoA\'').run(t.now+200000,t.now+200000);
 t.setNow(t.now+86400);assert.equal((await(await t.catalog()).json()).catalog.open,false);
 assert.equal((await t.request(b,'data')).status,200);
 t.db.close();
});
test('exact 365d boundary: mine, both exports hide content before physical purge, including only a due row',async()=>{
 const t=setup(),a=new Map();const context=await t.login(a,'boundary');assert.equal((await t.request(a,'feedback-save',t.draft(context))).status,200);
 const expiry=t.db.prepare('select expires_at from feedback_entry').get().expires_at;
 t.setNow(expiry-1);const before=new Map();await t.login(before,'boundary');
 for(const action of ['feedback-mine','feedback-export','export'])assert.equal((await(await t.request(before,action)).json()).feedback.length,1);
 t.setNow(expiry);for(const action of ['feedback-mine','feedback-export','export'])assert.deepEqual((await(await t.request(before,action)).json()).feedback,[]);
 assert.equal(t.db.prepare('select count(*) n from feedback_entry').get().n,1);
 t.db.close();
});
test('operator SQL adapter binds only safe bounded integers and UUIDs',async()=>{
 const {bindMaintenanceSql}=await import('../../scripts/feedback-maintenance-runner.mjs');
 assert.equal(bindMaintenanceSql('a=? AND b=?',[123,'00000000-0000-4000-8000-000000000001']),"a=123 AND b='00000000-0000-4000-8000-000000000001'");
 assert.throws(()=>bindMaintenanceSql('a=?',["x'; DELETE FROM feedback_entry;"]),/unexpected/);
 assert.throws(()=>bindMaintenanceSql('a=?',[1,2]),/count/);
});

test('scheduled-only retention worker uses audited bounded operator, propagates HOLD and exposes no fetch route',async(tctx)=>{
 const {default:worker,maintainOnce}=await import('../../.cache/account-test/src/server/feedback/maintenance-worker.js');
 const t=setup(),env={STK_FEEDBACK_MAINTENANCE_DB:t.api};
 const logs=[];tctx.mock.method(Date,'now',()=>t.now*1000);tctx.mock.method(console,'log',x=>logs.push(JSON.parse(x)));tctx.mock.method(console,'error',x=>logs.push(JSON.parse(x)));
 try{
  assert.equal(worker.fetch,undefined);await assert.rejects(maintainOnce({},t.now),/CONFIGURATION/);
  t.seed('demoA','snap1',301,150,t.now-1);
  await assert.rejects(worker.scheduled({},env),/MAINTENANCE_FAILED/);assert.equal(logs[0].status,'HOLD_COLLECTION_BACKLOG');assert.equal(logs[0].remaining,1);assert.equal(t.db.prepare('select state from feedback_maintenance').get().state,'hold');
  await worker.scheduled({},env);assert.equal(logs.at(-1).status,'READY');assert.equal(t.db.prepare('select count(*) n from feedback_entry').get().n,0);
  t.db.prepare("INSERT INTO feedback_entry(edition_uid,snapshot_version,account_id,answer,policy_version,generation,revision,created_at,updated_at,expires_at) VALUES ('demoA','snap1','synthetic-demoA-0','yes','feedback-2027-v2','fault-worker-fixture',1,?,?,?)").run(t.now-100,t.now-100,t.now-1);
  t.db.exec("CREATE TRIGGER scheduled_fault BEFORE DELETE ON feedback_entry BEGIN SELECT RAISE(ABORT,'synthetic'); END");
  await assert.rejects(worker.scheduled({},env),/MAINTENANCE_FAILED/);assert.equal(logs.at(-2).status,'HOLD_COLLECTION_ERROR');assert.equal(t.db.prepare('select state from feedback_maintenance').get().state,'hold');
  t.db.exec('DROP TRIGGER scheduled_fault');await worker.scheduled({},env);assert.equal(logs.at(-1).status,'READY');
  await assert.rejects(worker.scheduled({},{}),/MAINTENANCE_FAILED/);assert.equal(logs.at(-1).kind,'STK_FEEDBACK_MAINTENANCE_FAILED');assert(logs.every(x=>!Object.keys(x).some(k=>/account|response|token|sql/i.test(k))));
 }finally{t.db.close();}
});

test('discovery: only exact eligible public identities while collection is ready, no private data, and fail closed',async()=>{
 const t=setup(),guest=new Map();try {
  const request=async(env=t.env)=>await t.request(guest,'feedback-discovery',undefined,{env});
  let r=await request();assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);
  let result=await r.json();assert.deepEqual(result,{ok:true,items:[t.past],validUntil:t.now+300});
  assert.equal(guest.size,0);assert.equal((await t.request(guest,'feedback-discovery&extra=1')).status,400);
  const a=new Map(),context=await t.login(a,'discovery-owner');assert.equal((await t.request(a,'feedback-save',t.draft(context))).status,200);
  assert.equal((await t.request(a,'track',{kind:'feedback_form_open'})).status,200);
  assert.equal((await t.request(a,'track',{kind:'feedback_form_open'},{env:{...t.env,STK_FEEDBACK_COLLECT:'false'}})).status,429);
  assert.equal(t.db.prepare("SELECT total FROM runner_public_daily WHERE kind='public:feature_feedback_form_open'").get().total,1);
  assert.deepEqual(await(await request()).json(),result);
  assert.deepEqual((await(await request({...t.env,STK_FEEDBACK_COLLECT:'false'})).json()).items,[]);
  assert.equal((await request({...t.env,STK_FEEDBACK_STORAGE_READY:'false'})).status,404);
  t.db.prepare("UPDATE feedback_maintenance SET state='hold' WHERE singleton=1").run();
  assert.deepEqual((await(await request()).json()).items,[]);
  t.db.prepare("UPDATE feedback_maintenance SET state='ready' WHERE singleton=1").run();
  t.setNow(t.now+10000);assert.deepEqual((await(await request()).json()).items,[]);
  assert.equal(t.db.prepare('select count(*) n from feedback_entry').get().n,1);
 }finally{t.db.close();}
});

test('discovery returns 416 approved editions across two years, then rejects overflow',async()=>{
 const t=setup(),guest=new Map();try{
  const clock=Math.floor(Date.parse('2027-02-01T12:01:00Z')/1000);
  // Retain original 2026 fixture, plus 415 unique races; deliberately include two years.
  // Move expiry and maintenance to clock, but keep the historical completion evidence.
  for(let i=0;i<415;i++)t.enroll('multi'+i,'snap',{year:i<306?2026:2027,row:10000+i,date:i<306?'2026-11-09':'2027-01-02',title:'Synthetic '+i,place:'Test',region:'Test'},[],'open',t.now-300);
  t.db.prepare("UPDATE feedback_edition SET closes_at=?,verified_until=? WHERE edition_uid<>'demoB'").run(clock+1000,clock+1000);
  t.db.prepare("UPDATE feedback_maintenance SET checked_at=?,valid_until=? WHERE singleton=1").run(clock,clock+86400);
  t.setNow(clock);let res=await (await t.request(guest,'feedback-discovery')).json();assert.equal(res.items.length,416);
  for(let i=415;i<1500;i++)t.enroll('multi'+i,'snap',{year:2027,row:10000+i,date:'2027-01-02',title:'Synthetic '+i,place:'Test',region:'Test'},[],'open',t.now-300);
  t.db.prepare("UPDATE feedback_edition SET closes_at=?,verified_until=? WHERE edition_uid<>'demoB'").run(clock+1000,clock+1000);
  res=await (await t.request(guest,'feedback-discovery')).json();assert.deepEqual(res.items,[]);
 }finally{t.db.close();}
});
