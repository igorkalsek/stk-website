import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {setup} from './feedback-fixture.mjs';
import {runnerMetricsRoute} from '../../.cache/account-test/src/server/account/metrics.js';
import {FeedbackStore} from '../../.cache/account-test/src/server/feedback/store.js';
import {FEEDBACK_ADMIN_NOTICE_VERSION} from '../../.cache/account-test/src/feedback/contract.js';
const origin='https://tekaski-koledar.si';
const migration=await readFile(new URL('../../src/server/feedback/schema-feedback-admin.sql',import.meta.url),'utf8');
const secret='admin-synthetic-secret'.repeat(3);
const configure=t=>{t.env.STK_RUNNER_METRICS_SECRET=secret;t.env.STK_FEEDBACK_ADMIN_SCHEMA_READY='true';t.env.STK_FEEDBACK_ADMIN_POLICY_APPROVED=FEEDBACK_ADMIN_NOTICE_VERSION;t.env.STK_FEEDBACK_TELEMETRY_ENABLED='true';};
const headers=(stamp,purpose='stk-feedback-admin-v1:0')=>({'x-stk-metrics-time':String(stamp),'x-stk-metrics-signature':createHmac('sha256',secret).update(purpose+'\n'+stamp).digest('hex')});
const admin=(t,{now=t.now,path='feedback-admin&offset=0',h=headers(now),method='POST',body,env=t.env}={})=>runnerMetricsRoute(new Request(origin+'/api/runner-account?action='+path,{method,headers:h,...(body===undefined?{}:{body})}),env,now*1000);
test('admin requires new policy gate, exact signed purpose, POST, bounded offset and empty body; ordinary public/session paths never leak',async()=>{
 const t=setup();try{
  t.db.exec(migration);configure(t);
  for(const params of [{h:{}},{h:headers(t.now,'stk-runner-directory-v1:0')},{h:headers(t.now,'stk-runner-metrics-v1')},{h:headers(t.now-61)},{path:'feedback-admin&offset=50'},{path:'feedback-admin&offset=1'},{path:'feedback-admin&offset=0&other=1'},{method:'GET'},{body:'{}'},{env:{...t.env,STK_FEEDBACK_ADMIN_POLICY_APPROVED:''}}]){
   const r=await admin(t,params);assert.notEqual(r.status,200);assert(!('entries' in await r.json()));
  }
  assert.equal((await admin(t,{h:headers(t.now,'stk-feedback-admin-v1:50'),path:'feedback-admin&offset=50'})).status,200);
  assert.equal((await t.request(new Map(),'feedback-admin&offset=0')).status,405);
  const a=await admin(t);assert.equal(a.status,200);assert.match(a.headers.get('Cache-Control'),/no-store/);
  const row=await a.json();assert.deepEqual(row.entries,[]);assert.equal(row.summary.open,1);
 }finally{t.db.close()}
});
test('migration preserves old anonymous-to-admin response, only explicit new notice permits current display name, private exports preserve consent, edit retry does not increase actual submissions',async()=>{
 const t=setup(),old=new Map(),fresh=new Map();try{
  const c=await t.login(old,'old-before-admin');assert.equal((await t.request(old,'feedback-save',t.draft(c))).status,200);
  t.db.exec(migration);configure(t);
  const d=await t.login(fresh,'new-current-admin');const accounts=t.db.prepare('select account_id from runner_accounts order by rowid').all();
  t.db.prepare('INSERT OR IGNORE INTO runner_profiles(account_id,display_name) VALUES(?,?)').run(accounts[0].account_id,'Stari tekač');
  t.db.prepare('INSERT OR IGNORE INTO runner_profiles(account_id,display_name) VALUES(?,?)').run(accounts[1].account_id,'Novi tekač');
  const payload=t.draft(d,{adminNotice:FEEDBACK_ADMIN_NOTICE_VERSION});
  assert.equal((await t.request(fresh,'feedback-save',payload)).status,200);
  assert.equal((await t.request(fresh,'feedback-save',payload)).status,200);
  const row=await(await admin(t)).json();assert.equal(row.summary.active,2);assert.equal(row.telemetry.today.submitted,1);
  const names=row.entries.map(x=>x.displayName);assert(names.includes('Novi tekač'));assert(names.includes(null));assert(!names.includes('Stari tekač'));
  assert(row.entries.find(x=>x.displayName===null).accountRef==='');
  const str=JSON.stringify(row);for(const a of accounts)assert(!str.includes(a.account_id));assert(!str.includes('email'));assert(!str.includes('generation'));
  const got=(await(await t.request(fresh,'feedback-mine')).json()).feedback[0];assert.equal(got.adminNotice,FEEDBACK_ADMIN_NOTICE_VERSION);
  const gate=t.env.STK_FEEDBACK_ADMIN_POLICY_APPROVED;t.env.STK_FEEDBACK_ADMIN_POLICY_APPROVED='';
  assert.equal((await admin(t)).status,503);assert.equal((await(await t.request(fresh,'feedback-export')).json()).feedback[0].adminNotice,FEEDBACK_ADMIN_NOTICE_VERSION);
  t.env.STK_FEEDBACK_ADMIN_POLICY_APPROVED=gate;
  const edit=t.draft(d,{revision:got.revision,generation:got.generation,answer:'qualified'});
  assert.equal((await t.request(fresh,'feedback-save',edit)).status,200);
  assert.equal((await(await admin(t)).json()).telemetry.today.submitted,1);
  assert.throws(()=>t.db.prepare('UPDATE feedback_entry SET admin_notice=NULL WHERE account_id=?').run(accounts[1].account_id),/immutable/);
  const expired=await(await admin(t,{now:t.now+365*86400})).json();assert.equal(expired.entries.length,0);assert.equal(expired.summary.active,0);
  const owned=(await(await t.request(fresh,'feedback-mine')).json()).feedback[0];
  assert.equal((await t.request(fresh,'feedback-withdraw',{context:d,edition:owned.edition,generation:owned.generation,revision:owned.revision})).status,200);
  assert.equal((await(await admin(t)).json()).summary.active,1);
 }finally{t.db.close()}
});
test('anonymous prompt telemetry accepts only bounded fixed kinds, rejects payload or cross-origin, aggregate not unique people, maintenance clears old counters',async()=>{
 const t=setup(),g=new Map();try{
  t.db.exec(migration);configure(t);
  for(const body of [{kind:'impression'},{kind:'click'}])assert.equal((await t.request(g,'feedback-telemetry',body)).status,200);
  assert.equal(g.size,0);
  assert.equal((await t.request(g,'feedback-telemetry',{kind:'click',race:'demoA'})).status,400);
  assert.equal((await t.request(g,'feedback-telemetry',{kind:'click'},{headers:{Origin:'https://example.invalid'}})).status,403);
  assert.equal((await t.request(g,'feedback-telemetry',{kind:'click'},{env:{...t.env,STK_FEEDBACK_TELEMETRY_ENABLED:'false'}})).status,429);
  const r=await(await admin(t)).json();assert.deepEqual(r.telemetry.today,{impressions:1,clicks:1,submitted:0});
  assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,0);
  const day=Math.floor(t.now/86400);
  t.db.prepare('INSERT INTO runner_public_daily(day,kind,total) VALUES(?,?,?)').run(day-91,'public:feedback_clicks',99);
  const m=await new FeedbackStore(t.api,true,false).maintain(t.now);assert.equal(m.status,'READY');
  assert.equal(t.db.prepare("select count(*) n from runner_public_daily where day=? and kind='public:feedback_clicks'").get(day-91).n,0);
 }finally{t.db.close()}
});
test('quick-form purpose and new topics are additive, immutable and gated; legacy rows never join new cohort',async()=>{
 const t=setup(),old=new Map(),fresh=new Map();try{
  t.db.exec(migration);configure(t);
  const a=await t.login(old,'old-before-quick');assert.equal((await t.request(old,'feedback-save',t.draft(a))).status,200);
  const b=await t.login(fresh,'new-quick');
  const purpose='feedback-aggregate-2027-v1';
  const p=t.draft(b,{futureUse:purpose,strength:'value',improve:'safety',adminNotice:FEEDBACK_ADMIN_NOTICE_VERSION});
  assert.equal((await t.request(fresh,'feedback-save',p)).status,403);
  t.db.exec(await readFile(new URL('../../src/server/feedback/schema-feedback-ux.sql',import.meta.url),'utf8'));
  t.env.STK_FEEDBACK_UX_SCHEMA_READY='true';
  assert.equal((await t.request(fresh,'feedback-save',p)).status,403);
  t.env.STK_FEEDBACK_UX_POLICY_APPROVED=purpose;
  assert.equal((await t.request(fresh,'feedback-save',{...p,futureUse:'incorrect'})).status,422);
  assert.equal((await t.request(fresh,'feedback-save',{...p,strength:'course'})).status,422);
  assert.equal((await t.request(fresh,'feedback-save',p)).status,200);
  assert.equal((await t.request(fresh,'feedback-save',p)).status,200);
  const r=(await(await t.request(fresh,'feedback-mine')).json()).feedback[0];
  assert.equal(r.futureUse,purpose);assert.equal(r.strength,'value');assert.equal(r.improve,'safety');
  assert.equal((await(await t.request(fresh,'feedback-export')).json()).feedback[0].futureUse,purpose);
  const legacy=(await(await t.request(old,'feedback-mine')).json()).feedback[0];assert.equal(legacy.futureUse,null);
  assert.equal((await t.request(old,'feedback-save',t.draft(a,{revision:legacy.revision,generation:legacy.generation,futureUse:purpose,strength:'value',improve:'safety'}))).status,409);
  assert.equal((await t.request(fresh,'feedback-save',t.draft(b,{revision:r.revision,generation:r.generation}))).status,409);
  t.setNow(t.now+600);
  const edit=t.draft(b,{revision:r.revision,generation:r.generation,futureUse:purpose,strength:null,improve:'organization'});
  assert.equal((await t.request(fresh,'feedback-save',edit)).status,200);
  const adminData=await(await admin(t,{now:t.now+600})).json();assert.equal(adminData.summary.active,2);assert.equal(adminData.summary.detailed,2);assert(adminData.entries.some(x=>x.improve==='organization'));
  assert.throws(()=>t.db.exec("UPDATE feedback_entry SET future_use=NULL WHERE future_use IS NOT NULL"),/immutable/);
  const e=(await(await t.request(fresh,'feedback-mine')).json()).feedback[0];assert.equal(e.expiresAt,r.expiresAt);
  t.env.STK_FEEDBACK_UX_POLICY_APPROVED='';
  assert.equal((await t.request(fresh,'feedback-save',{...edit,revision:e.revision})).status,403);
  assert.equal((await t.request(fresh,'feedback-withdraw',{context:b,edition:e.edition,generation:e.generation,revision:e.revision})).status,200);
  assert.equal((await(await admin(t)).json()).summary.active,1);
 }finally{t.db.close()}
});
