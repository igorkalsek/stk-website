import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FeedbackStore} from '../../.cache/account-test/src/server/feedback/store.js';
import {makeFeedbackSummary,parseFeedbackSummary,wilsonLower,feedbackProfileEligible,FEEDBACK_METHOD_VERSION,FEEDBACK_POLICY_VERSION} from '../../.cache/account-test/src/feedback/contract.js';
import {setup} from './feedback-fixture.mjs';

const run=(id,fn)=>test(id,async()=>{const t=setup(),a=new Map();try{const context=await t.login(a,'testA');
 const save=(o={},env=t.env)=>t.request(a,'feedback-save',t.draft(context,o),{env});
 const one=()=>t.db.prepare('select * from feedback_entry WHERE account_id IN (SELECT account_id FROM runner_accounts WHERE account_id NOT LIKE \'synthetic-%\')').get();
 const withdraw=(e=one(),env=t.env)=>t.request(a,'feedback-withdraw',{context,edition:e.edition_uid,revision:e.revision,generation:e.generation},{env});
 const own=async()=>await(await t.request(a,'feedback-mine')).json();
 const get=async()=> (await(await t.catalog()).json()).catalog;
 await fn({t,a,context,save,one,withdraw,own,get,exec:sql=>t.db.exec(sql)});
 }finally{t.db.close();}});
test('default OFF, exact origin, identity and authentication; future/review excluded',async()=>{const t=setup(),guest=new Map();try{
 assert.equal((await t.request(guest,'feedback-mine',undefined,{env:{...t.env,STK_FEEDBACK_STORAGE_READY:undefined}})).status,404);
 assert.equal((await t.catalog(guest,{}, {origin:'https://preview.example.invalid'})).status,404);
 assert.equal((await t.request(guest,'feedback-mine')).status,401);
 const v=await(await t.catalog()).json();assert(v.catalog.open);assert.equal(v.catalog.edition,'demoA');assert.equal(v.catalog.summary,null);assert.equal(v.catalog.courses.length,2);
 for(const override of [{year:'2027'},{title:'Changed title'},{place:'Not Celje'},{region:'Not Savinjska'},{row:'300'}]){const r=await t.catalog(guest,override);if(r.status===200)assert.equal((await r.json()).catalog,null);else assert.equal(r.status,400)}
 assert.equal((await t.request(guest,'feedback-save',t.draft('fake'))).status,401);
 assert.equal(t.db.prepare('select count(*) n from feedback_entry').get().n,0);
 }finally{t.db.close()}});
run('A01 duplicate concurrent creates: one row, one generation; A02 distinct edits CAS',async({t,save,one})=>{
 const results=await Promise.all([save(),save()]);assert.deepEqual(results.map(r=>r.status),[200,200]);
 const [x,y]=await Promise.all(results.map(r=>r.json()));assert.deepEqual(x.mutation,y.mutation);assert.equal(one().revision,1);
 const g=one().generation;const edits=await Promise.all([save({revision:1,generation:g,answer:'no'}),save({revision:1,generation:g,answer:'qualified'})]);assert.deepEqual(edits.map(r=>r.status).sort(),[200,409]);assert.equal(one().revision,2);assert.equal(t.db.prepare('SELECT count(*) n FROM feedback_entry').get().n,1);
});
run('A03 simultaneous edit and withdrawal: one winner',async({save,one,withdraw})=>{await save();const e=one();const z=await Promise.all([save({revision:e.revision,generation:e.generation,answer:'no'}),withdraw(e)]);assert.deepEqual(z.map(v=>v.status).sort(),[200,409]);assert(!one()||one().revision===2);});
run('A04 old creation cannot restore withdrawn response, explicit fresh epoch permits resubmission',async({save,one,withdraw,own,t})=>{
 assert.equal((await save()).status,200);const original=one();assert.equal((await withdraw()).status,200);assert(!one());
 assert.equal((await save()).status,409);assert(!one());assert.equal((await own()).createEpoch,1);assert.throws(()=>t.db.exec('DELETE FROM feedback_actor'),/cannot be reset/);assert.throws(()=>t.db.exec('UPDATE feedback_actor SET create_epoch=0,data_version=data_version+1'),/monotone/);
 assert.equal((await save({createEpoch:1,answer:'no'})).status,200);assert.equal(one().answer,'no');assert.notEqual(one().generation,original.generation);
 assert.equal((await save({revision:1,generation:original.generation,answer:'qualified',createEpoch:1})).status,409);
 assert.equal((await withdraw(original)).status,409);assert.equal(one().answer,'no');
 assert.equal(t.db.prepare('SELECT count(*) n FROM feedback_entry').get().n,1);
});
run('A05 quota actual Retry-After, withdrawal independent and no retry mutation',async({save,one,withdraw,t,a})=>{
 await save();const v=t.version('demoA');for(let i=0;i<4;i++)assert.equal((await save()).status,200);
 const r=await save();assert.equal(r.status,429);assert.equal(+r.headers.get('Retry-After'),600-t.now%600);assert.equal(t.version('demoA'),v);assert.equal(one().revision,1);
 assert.equal((await withdraw()).status,200);assert(!one());assert.equal((await t.request(a,'data')).status,200);
});
run('A06 session ends before statement, no mutation',async({t,save,one,exec})=>{const prep=t.api.prepare;t.api.prepare=sql=>{if(sql.startsWith('INSERT INTO feedback_entry'))exec('DELETE FROM runner_sessions');return prep(sql)};assert.equal((await save()).status,409);assert(!one());});
run('A07 stale session, origin/owner, policy, consent and payload gates',async({t,a,context,save,one,exec})=>{
 const b=new Map();await t.login(b,'testB');assert.equal((await t.request(b,'feedback-save',t.draft(context))).status,409);
 assert.equal((await t.request(a,'feedback-save',t.draft(context),{headers:{Origin:'https://evil.invalid'}})).status,403);
 for(const bad of [{declaration:false},{consent:false},{answer:'star'},{owner:'other'},{policyVersion:'old'},{createEpoch:undefined}])assert.equal((await save(bad)).status,422);
 assert.equal((await save({}, {...t.env,STK_FEEDBACK_POLICY_APPROVED:undefined})).status,403);
 assert.equal((await save()).status,200);exec('UPDATE runner_sessions SET created_at=created_at-901 WHERE account_id=(SELECT account_id FROM feedback_entry LIMIT 1)');
 assert.equal((await t.request(a,'delete',{context,confirm:true})).status,403);assert(one());exec('UPDATE runner_sessions SET expires_at=1');assert.equal((await save()).status,401);
});
run('A08 no schema required when storage OFF',async({t,a,exec})=>{
 const env={...t.env,STK_FEEDBACK_STORAGE_READY:undefined};exec('DROP TABLE feedback_entry');
 for(const action of ['data','export'])assert.equal((await t.request(a,action,undefined,{env})).status,200);
 assert.equal((await t.request(a,'feedback-mine',undefined,{env})).status,404);
});
run('A09 collection and summary OFF, owner rights and fresh export retained',async({t,a,save,withdraw,one,context})=>{
 await save();const env={...t.env,STK_FEEDBACK_COLLECT:'false',STK_FEEDBACK_SUMMARIES:'false'};
 for(const action of ['feedback-mine','feedback-export','export']){const r=await t.request(a,action,undefined,{env});assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);const v=await r.json();assert.equal(v.context,context);assert.equal(v.feedback.length,1);assert.equal(v.feedback[0].snapshotVersion,'snap1');}
 assert.equal((await save({revision:1,generation:one().generation},env)).status,403);assert.equal((await withdraw(one(),env)).status,200);
 assert.equal((await(await t.request(a,'feedback-export',undefined,{env})).json()).feedback.length,0);
});
run('A10 expiry from active state, owner export and bounded physical cleanup',async({t,a,save,one})=>{
 await save();const expires=one().expires_at;assert.equal(expires-t.now,365*86400);t.setNow(expires+1);
 const same=new Map();await t.login(same,'testA');const r=await(await t.request(same,'feedback-mine')).json();assert.deepEqual(r.feedback,[]);
 assert.deepEqual((await(await t.request(same,'export')).json()).feedback,[]);
 assert.deepEqual((await(await t.request(same,'feedback-export')).json()).feedback,[]);
 await new FeedbackStore(t.api,true,true).cleanupExpired(expires+1);assert(!one());
});
run('A11 sealed discipline cannot change, revised snapshot rejects stale form; A12 old owner identity remains',async({t,save,own,one,exec,withdraw})=>{
 assert.throws(()=>exec("UPDATE feedback_course SET label_sl='24 km' WHERE edition_uid='demoA'"),/immutable/);
 assert.throws(()=>exec("INSERT INTO feedback_course VALUES ('demoA','snap1','new','24 km','24 km')"),/sealed/);
 assert.equal((await save()).status,200);const original=one();
 assert.throws(()=>exec("UPDATE feedback_snapshot SET title='replacement' WHERE edition_uid='demoA'"),/immutable/);
 exec("UPDATE feedback_edition SET state='review' WHERE edition_uid='demoA'");
 t.snapshot('demoA','snapNEW',{...t.past,title:'Synthetic corrected edition'},[['long','24 km','24 km']]);exec("UPDATE feedback_edition SET current_snapshot='snapNEW',state='open' WHERE edition_uid='demoA'");
 assert.equal((await save({revision:1,generation:original.generation})).status,409);
 const f=(await own()).feedback[0];assert.equal(f.title,t.past.title);assert.equal(f.courseSL,'6,2 km');assert.equal(f.state,'archived');assert.equal(f.snapshotVersion,'snap1');
 assert.equal((await withdraw(original)).status,200);assert(!one());
});
run('verified alias only in review, no different date or ambiguous identities',async({t,get,exec})=>{
 assert.throws(()=>exec("INSERT INTO feedback_alias VALUES ('demoA','snap1',2026,999,'Alias','2026-11-08','Celje','Savinjska','https://synthetic.invalid/alias',2000000000)"),/review/);
 exec("UPDATE feedback_edition SET state='review' WHERE edition_uid='demoA'");
 assert.throws(()=>exec("INSERT INTO feedback_alias VALUES ('demoA','snap1',2026,999,'Alias','2026-11-09','Celje','Savinjska','https://synthetic.invalid/alias',2000000000)"),/review/);
 exec("INSERT INTO feedback_alias VALUES ('demoA','snap1',2026,999,'Alias','2026-11-08','Celje','Savinjska','https://synthetic.invalid/alias',2000000000)");
 exec("UPDATE feedback_edition SET state='open' WHERE edition_uid='demoA'");const alias=await(await t.catalog(new Map(),{row:'999',title:'Alias'})).json();assert.equal(alias.catalog.edition,'demoA');
 t.enroll('ambiguous','s2',t.past);assert.equal(await get(),null);
});
run('A13 publication window and complete cohort only, no early display',async({t,get})=>{
 t.seed();assert.equal(await t.approve(),null);t.close('demoA');assert(await t.approve('demoA','snap1',t.version('demoA'),t.now+600));assert.equal((await get()).summary,null);
 t.setNow(t.now+600);assert.deepEqual((await get()).summary,{stage:'published',sampleBand:'20–49',recommendBand:'70–79',participation:'self',strength:'course'});
});
run('A14 stale approval (even 20+), withdrawal, no revival or reissue',async({t,save,withdraw,get})=>{
 await save();t.seed('demoA','snap1',21,15);t.close('demoA');const pre=t.version('demoA');await withdraw();assert.equal(await t.approve('demoA','snap1',pre),null);assert.equal((await get()).summary,null);
 assert(await t.approve());assert((await get()).summary);
 t.db.prepare("DELETE FROM feedback_entry WHERE account_id='synthetic-demoA-0'").run();assert.equal((await get()).summary,null);assert.equal(await t.approve(),null);
 assert.throws(()=>t.db.exec('DELETE FROM feedback_release'),/one release/);assert.throws(()=>t.db.exec("UPDATE feedback_edition SET state='open' WHERE edition_uid='demoA'"),/already released/);
});
run('A15 independent approval and collection flags; A16/17 no arbitrary payload',async({t,get,exec})=>{
 t.seed();t.close('demoA');assert(await t.approve());assert((await get()).summary);
 delete t.env.STK_FEEDBACK_PUBLIC_POLICY_APPROVED;assert.equal((await get()).summary,null);t.env.STK_FEEDBACK_PUBLIC_POLICY_APPROVED=FEEDBACK_POLICY_VERSION;delete t.env.STK_FEEDBACK_POLICY_APPROVED;assert.equal((await get()).summary,null);t.env.STK_FEEDBACK_POLICY_APPROVED=FEEDBACK_POLICY_VERSION;
 assert.throws(()=>exec("UPDATE feedback_release SET payload='invalid'"),/no such column/);assert.equal(parseFeedbackSummary({stage:'published',n:10,recommendPct:95,participation:'self'}),null);
 assert((await get()).summary);
 t.env.STK_FEEDBACK_SUMMARIES='false';assert.equal((await get()).summary,null);
});
run('A18 account delete cascades, invalidates aggregate, leaves other account and no epoch tombstone',async({t,a,context,save,exec,get})=>{
 await save();t.seed('demoA','snap1',20,13);t.close('demoA');assert(await t.approve());
 const b=new Map();await t.login(b,'another');exec("INSERT INTO runner_sessions SELECT 'second',account_id,created_at,expires_at FROM runner_sessions WHERE account_id IN (SELECT account_id FROM feedback_entry WHERE account_id NOT LIKE 'synthetic-%')");
 const owner=t.db.prepare("SELECT account_id FROM feedback_entry WHERE account_id NOT LIKE 'synthetic-%'").get().account_id;
 assert.equal((await t.request(a,'delete',{context,confirm:true})).status,200);
 for(const table of ['runner_accounts','runner_sessions','feedback_entry','feedback_actor'])assert.equal(t.db.prepare('SELECT count(*) n FROM '+table+' WHERE account_id=?').get(owner).n,0);
 assert.equal((await get()).summary,null);assert.equal((await t.request(b,'data')).status,200);
});
run('A19 held / review state: no edits, withdrawal available',async({save,exec,withdraw,one,get})=>{
 await save();const e=one();exec("UPDATE feedback_entry SET state='hold' WHERE generation='"+e.generation+"'");
 assert.equal((await save({generation:e.generation,revision:1})).status,409);exec("UPDATE feedback_edition SET state='review' WHERE edition_uid='demoA'");assert.equal(await get(),null);assert.equal((await withdraw()).status,200);
});
run('A20 Ljubljana local midnight, summer/winter and completion gates',async({t,get,exec})=>{
 exec("UPDATE feedback_edition SET opens_at=0,completed_at=0,verified_at=0,closes_at=2000000000,verified_until=2000000000 WHERE edition_uid='demoA'");
 const lease=Math.floor(Date.parse('2026-11-08T22:00:00+01:00')/1000);exec('UPDATE feedback_maintenance SET checked_at='+lease+',valid_until='+(lease+86400));
 t.setNow(Math.floor(Date.parse('2026-11-09T00:15:00+01:00')/1000));assert((await get()).open);
 t.setNow(Math.floor(Date.parse('2026-11-08T23:59:59+01:00')/1000));assert(!(await get()).open);
 t.setNow(t.now);exec("UPDATE feedback_edition SET completed_at=2000000000,opens_at=2000000000,closes_at=2000000100 WHERE edition_uid='demoA'");assert(!(await get()).open);
});
test('A21 exhaustive public privacy bands and complement; no precise counts',()=>{
 const s=(n,y,c=0)=>makeFeedbackSummary({n,yes:y,strength:{course:c},improve:{}});
 for(let n=0;n<=100;n++)for(let y=0;y<=n;y++){const v=s(n,y,y);assert.equal(!!v,n>=20&&y>=5&&n-y>=5);if(v){assert(parseFeedbackSummary(v));assert(!('n' in v));assert(!('recommendPct' in v));}}
 assert.equal(s(20,19),null);assert.equal(s(20,15,16).strength,undefined);assert.equal(s(20,15,15).strength,'course');assert.equal(s(40,38),null);
 assert(wilsonLower(38,40)>wilsonLower(340,400));assert(wilsonLower(38,41)<wilsonLower(340,400));
});
run('A22 rollback on failure during account cascade',async({t,a,context,save,exec,one})=>{
 await save();exec("CREATE TRIGGER synthetic_failure BEFORE DELETE ON feedback_entry BEGIN SELECT RAISE(ABORT,'fixture');END");
 assert.equal((await t.request(a,'delete',{context,confirm:true})).status,503);assert(one());assert.equal((await t.request(a,'data')).status,200);
});
run('A23 future, bad snapshot or discipline, expired verification rejected',async({t,save,one,exec,get})=>{
 for(const x of [{snapshotVersion:'old'},{edition:'demoB',snapshotVersion:'snap2',course:'other'},{edition:'demoC',snapshotVersion:'snap3',course:null},{course:'other'}])assert.equal((await save(x)).status,409);
 exec("UPDATE feedback_edition SET verified_until="+(t.now-1)+" WHERE edition_uid='demoA'");assert.equal((await save()).status,409);assert.equal(await get(),null);assert(!one());
});
run('A24 edits do not extend expiry; account deletion across editions',async({t,a,context,save,one,exec,own})=>{
 await save();const e=one();t.setNow(t.now+55);assert.equal((await save({revision:1,generation:e.generation,answer:'qualified'})).status,200);assert.equal(one().expires_at,e.expires_at);
 exec("UPDATE feedback_edition SET state='open' WHERE edition_uid='demoC'");assert.equal((await save({edition:'demoC',snapshotVersion:'snap3',course:null})).status,200);assert.equal((await own()).feedback.length,2);assert.equal((await t.request(a,'delete',{context,confirm:true})).status,200);assert(!one());
});
run('A25 post-write owner-read outage cannot misreport committed change',async({t,save,one,own,withdraw})=>{
 const prep=t.api.prepare;t.api.prepare=sql=>{if(sql.includes('json_group_array(json_object(\'edition\''))throw Error('fixture read outage');return prep(sql)};
 assert.equal((await save()).status,200);assert(one());assert.equal((await withdraw()).status,200);assert(!one());t.api.prepare=prep;
 assert.equal((await own()).feedback.length,0);
});
run('A26 consistent catalogue single statement and next read fails closed',async({t,get,save,one,exec})=>{
 const prep=t.api.prepare;t.api.prepare=sql=>{if(sql.includes('WITH target AS'))exec("UPDATE feedback_edition SET state='review' WHERE edition_uid='demoA'");return prep(sql)};
 assert.equal(await get(),null);t.api.prepare=prep;assert.equal((await save()).status,409);assert(!one());assert.equal(await get(),null);
});
run('A27 101 expired plus one valid; bounded cleanup and idempotent',async({t,save,one})=>{
 await save();t.seed('demoA','snap1',101,55,t.now-1);const store=new FeedbackStore(t.api,true,true),n=()=>t.db.prepare('select count(*) n from feedback_entry').get().n;
 assert.equal(n(),102);for(const target of [2,1,1]){await store.cleanupExpired(t.now);assert.equal(n(),target);}assert(one().expires_at>t.now);
});
run('fresh owner pagination/export, version guard, course and answer ownership',async({t,a,context,save,one,withdraw})=>{
 await save();const owner=one().account_id;for(let i=0;i<101;i++){const id='extra'+String(i).padStart(3,'0');t.enroll(id,'s1',{...t.past,row:1000+i});t.db.prepare('INSERT INTO feedback_entry(edition_uid,snapshot_version,account_id,answer,policy_version,generation,revision,created_at,updated_at,expires_at) VALUES (?,?,?,?,?,?,1,?,?,?)').run(id,'s1',owner,'no',FEEDBACK_POLICY_VERSION,id,t.now,t.now,t.now+500);}
 const first=await(await t.request(a,'feedback-mine')).json();assert.equal(first.feedback.length,100);assert(first.next);
 const next=await(await t.request(a,'feedback-mine&after='+first.next)).json();assert.equal(next.feedback.length,2);assert.equal(next.version,first.version);
 assert.equal((await(await t.request(a,'export')).json()).feedback.length,102);
 const b=new Map();await t.login(b,'other');assert.equal((await(await t.request(b,'feedback-export')).json()).feedback.length,0);
 assert.equal((await t.request(a,'feedback-withdraw',{context,edition:'demoA',revision:1,generation:one().generation})).status,200);
 assert.equal((await(await t.request(a,'feedback-export')).json()).feedback.length,101);
});
test('no raw release can bypass stale version, minimum or valid window',async()=>{const t=setup();try{
 t.seed('demoA','snap1',19,14);t.close('demoA');assert.equal(await t.approve(),null);
 assert.throws(()=>t.db.prepare('INSERT INTO feedback_release VALUES (?,?,?,?,?,?,?)').run('demoA','snap1',t.version('demoA'),FEEDBACK_METHOD_VERSION,FEEDBACK_POLICY_VERSION,t.now,t.now+1000),/stale or ineligible/);
 }finally{t.db.close()}});

test('build eligibility is exact and fail-closed',()=>{assert(feedbackProfileEligible('2026:257,2027:85',2026,257));assert(!feedbackProfileEligible('2026:257,2027:85',2027,257));assert(!feedbackProfileEligible('2026:257,broken',2026,257));assert(!feedbackProfileEligible(undefined,2026,257));});
