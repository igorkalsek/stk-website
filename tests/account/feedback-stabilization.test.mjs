// Independent adaptation of A01–A27 for 6277993. No remote bindings. Run after npm run test:account-public.
import {setup} from './feedback-fixture.mjs'
import {makeFeedbackSummary, parseFeedbackSummary, wilsonLower} from '../../.cache/account-test/src/feedback/contract.js'
import {FeedbackStore} from '../../.cache/account-test/src/server/feedback/store.js'
import assert from 'node:assert/strict'
import {test} from 'node:test'
const eq=assert.deepEqual
const run=(id,fn)=>test(id,async()=>{
 const t=setup(),a=new Map(),d=t.db
 try{
 const context=await t.login(a,'anonymous-fixture')
 const exec=s=>d.exec(s), q=s=>d.prepare(s)
 const one=()=>q("SELECT * FROM feedback_entry WHERE edition_uid='demoA' AND account_id NOT LIKE 'extra%'").get()
 const save=(o={})=>t.request(a,'feedback-save',t.draft(context,o))
 const edit=(x,answer='no')=>save({revision:x.revision,generation:x.generation,answer})
 const remove=(x=one())=>t.request(a,'feedback-withdraw',{context,edition:x.edition_uid,revision:x.revision,generation:x.generation})
 const own=async(action='feedback-mine')=>(await t.request(a,action)).json()
 const cat=async(o={})=>(await(await t.catalog(new Map(),o)).json()).catalog
 const del=()=>t.request(a,'delete',{confirm:true,context})
 const statuses=async list=>(await Promise.all(list)).map(r=>r.status).sort()
 const store=new FeedbackStore(t.api,true,true)
 // Synthetic historical rows inside the actual opening window and before the closing time.
 const cohort=(n=26,yes=18,expiry=t.now+365*86400-80)=>{
 for(let i=0;i<n;i++){
 let id='extra'+i
 q("INSERT INTO runner_accounts(account_id,subject_hash,payload,created_at,updated_at) VALUES (?,?,?,1,1)").run(id,id,'{}')
 q("INSERT INTO feedback_entry(edition_uid,snapshot_version,account_id,answer,strength,policy_version,generation,revision,created_at,updated_at,expires_at) VALUES ('demoA','snap1',?,?,?,'feedback-2027-v2',?,1,?,?,?)").run(id,i<yes?'yes':i%2?'no':'qualified',i<5?'aid':null,id,t.now-80,t.now-80,expiry)
 }}
 const close=()=>t.close('demoA')
 const review=()=>exec("UPDATE feedback_edition SET state='review' WHERE edition_uid='demoA'")
 const reopen=()=>exec("UPDATE feedback_edition SET state='open' WHERE edition_uid='demoA'")
 await fn({t,a,context,save,edit,remove,one,own,cat,exec,q,del,statuses,store,cohort,close,review,reopen})
 }finally{d.close()}
})
// Append to audit-v2.mjs or use node --test followup.mjs following the README.
run('B01 accepted form must still resolve through a verified alias on submission',async({t,cat,review,exec,reopen,save})=>{
 review();exec("INSERT INTO feedback_alias VALUES ('demoA','snap1',2026,999,'Test','2026-11-08','Celje','Savinjska','https://synthetic.invalid/alias',"+(t.now+2)+")");reopen()
 const ref={title:'Test',row:'999'}, c=await cat(ref);assert(c.open)
 t.setNow(t.now+2);eq(await cat(ref),null)
 const r=await save({edition:c.edition,snapshotVersion:c.snapshotVersion,source:{...t.past,row:999,title:'Test'}})
 console.log('B01 expired alias: catalog null; save',r.status);eq(r.status,409);assert(!t.db.prepare('SELECT 1 FROM feedback_entry').get())
})
run('B02 ambiguity discovered between open and save',async({cat,t,save})=>{
 const c=await cat();assert(c.open);t.enroll('second','secondV',t.past)
 eq(await cat(),null);const r=await save({edition:c.edition,snapshotVersion:c.snapshotVersion});console.log('B02 duplicate identity: catalog null; save',r.status);eq(r.status,409);assert(!t.db.prepare('SELECT 1 FROM feedback_entry').get())
})
run('B03 withdraw, recreate, stale generation and epoch isolation across sessions',async({t,one,remove,save,edit,own})=>{
 const j=new Map(),other=await t.login(j,'anonymous-fixture')
 await save();const first=one();await remove()
 eq((await t.request(j,'feedback-save',t.draft(other))).status,409)
 eq((await save({createEpoch:(await own()).createEpoch})).status,200)
 eq((await remove(first)).status,409);eq((await edit(first)).status,409);eq(one().revision,1)
})
run('B04 end session after feedback query before response, both exports',async({save,t,a,exec})=>{
 await save();const prep=t.api.prepare
 let revoke=true
 t.api.prepare=s=>({bind:(...args)=>{const a=prep(s).bind(...args)
 if(!s.includes('FROM runner_accounts u LEFT JOIN feedback_actor'))return a
 return {first:async()=>{const r=await a.first();if(revoke){exec('DELETE FROM runner_sessions');revoke=false}return r}}
 }})
 const whole=await t.request(a,'export');eq(whole.status,409)
 const j=new Map();await t.login(j,'anonymous-fixture');revoke=true
 const part=await t.request(j,'feedback-export');const x=await part.json()
 console.log('B04 revocation after final feedback SELECT. full',whole.status,'feedback-only',part.status,'rows',x.feedback?.length)
 eq(part.status,409)
})
run('B05 entry state when current snapshot is removed during review',async({save,review,exec,own})=>{
 await save();review();exec("UPDATE feedback_edition SET current_snapshot=NULL WHERE edition_uid='demoA'")
 const e=(await own()).feedback[0];console.log('B05 no active snapshot, owner state',e.state);eq(e.state,'archived')
})
run('B06 incomplete event proven before actual completion',async({t,cat,exec,save})=>{
 const s=t.now;exec("UPDATE feedback_edition SET verified_at="+(s-200)+",completed_at="+(s+10)+",opens_at="+(s+10)+" WHERE edition_uid='demoA'")
 eq((await cat()).open,false);t.setNow(s+11);const c=await cat(),r=await save()
 console.log('B06 verification before end, no later verification: open',c?.open,'save',r.status)
 eq(r.status,409)
})
run('B07 source data version changes between pages: no partial export',async({t,a,save,one,q,exec})=>{
 await save();const x=one()
 for(let n=0;n<101;n++){
 const k='r'+String(n).padStart(3,'0');t.enroll(k,'v',{...t.past,row:n+500})
 q("INSERT INTO feedback_entry(edition_uid,snapshot_version,account_id,answer,policy_version,generation,revision,created_at,updated_at,expires_at) VALUES (?,'v',?,'no',?,?,1,?,?,?)").run(k,x.account_id,x.policy_version,k,t.now,t.now,t.now+500)
 }
 const prep=t.api.prepare;let change=true
 t.api.prepare=s=>({bind:(...args)=>{const a=prep(s).bind(...args);if(!s.includes('FROM runner_accounts u LEFT JOIN feedback_actor'))return a
 return{first:async()=>{const r=await a.first();if(change){change=false;exec("DELETE FROM feedback_entry WHERE edition_uid='r050'")}return r}}}})
 const r=await t.request(a,'feedback-export');assert(r.status>=400);eq((await r.json()).feedback,undefined)
})
run('B08 output band rollover boundaries, no counts, no second approval after any mutation',async({cohort,close,t,cat,exec})=>{
 cohort(50,35);close();assert(await t.approve());const c=await cat();eq(c.summary,{stage:'published',sampleBand:'50–99',recommendBand:'70–79',participation:'self',strength:'aid'})
 exec("UPDATE feedback_edition SET proof_url='https://synthetic.invalid/b' WHERE edition_uid='demoA'");eq((await cat()).summary,null);eq(await t.approve(),null)
})
run('B09 no post-close entry represented in approval',async({t,q,cohort,close,cat})=>{
 cohort(20,14);close()
 // Independent bad fixture: a record timestamp later than its closed window.
 q("INSERT INTO runner_accounts(account_id,subject_hash,payload,created_at,updated_at) VALUES ('future','future','{}',1,1)").run()
 q("INSERT INTO feedback_entry(edition_uid,snapshot_version,account_id,answer,policy_version,generation,revision,created_at,updated_at,expires_at) VALUES ('demoA','snap1','future','no','feedback-2027-v2','future',1,?,?,?)").run(t.now+10,t.now+10,t.now+5000)
 const r=await t.approve();const c=await cat();console.log('B09 post-close fixture: approval',!!r,'band',c.summary?.recommendBand);eq(r,null)
})
run('B10 fresh epoch after purge, old intent conflict',async({t,own,store,save,one})=>{
 await save();const x=one();await store.cleanupExpired(x.expires_at);eq((await own()).createEpoch,1);eq((await save()).status,409)
})
run('B11 prevent start using out-of-window snapshot dates at enrollment',async({t,cat,save})=>{
 const ref={...t.past,row:908,date:'2026-02-31'}
 assert.throws(()=>t.enroll('badDate','v',ref),/CHECK constraint/);
 const c=await cat(ref);const r=await save({edition:'badDate',snapshotVersion:'v',course:null,source:ref});eq(r.status,422)
 console.log('B11 non-calendar date open',c?.open,'save',r.status);eq(c?.open??false,false)
})
run('B12 closed group approval after retroactive adjustment of closing time',async({t,save,cohort,close,cat})=>{
 cohort(20,14);eq((await save({answer:'no'})).status,200)
 t.db.prepare("UPDATE feedback_edition SET state='closed',closes_at=? WHERE edition_uid='demoA'").run(t.now-1); // intentionally retroactive.
 const approved=await t.approve();console.log('B12 late save precedes retroactive close, result',!!approved,(await cat()).summary?.recommendBand);eq(approved,null)
})
run('B13 21 independent route-created rows, scheduled close, first publication, withdraw to 20',async({t,cat,close,save,remove,q,one})=>{
 // Standard fixture throttles synthetic starts to 10 per ten minutes.
 await save();const original=one()
 for(let n=1;n<21;n++){
 t.setNow(t.now+Math.floor(n/10)*600)
 const jar=new Map(),session=await t.login(jar,'runner'+n)
 const r=await t.request(jar,'feedback-save',t.draft(session,{answer:n<=14?'yes':n===15?'qualified':'no',strength:n<8?'aid':null,improve:null}))
 eq(r.status,200)
 }
 t.setNow(t.now+1205);close()
 const range=q("SELECT COUNT(*) n,MAX(f.updated_at)<e.closes_at valid FROM feedback_entry f JOIN feedback_edition e USING(edition_uid)").get()
 eq([range.n,range.valid],[21,1]);assert(await t.approve())
 const pub=(await cat()).summary
 eq(pub,{stage:'published',sampleBand:'20–49',recommendBand:'70–79',participation:'self',strength:'aid'})
 eq((await remove(original)).status,200);eq(q("SELECT COUNT(*) n FROM feedback_entry").get().n,20)
 eq((await cat()).summary,null);eq(await t.approve(),null)
 console.log('B13 route submissions=21; after withdrawal=20; reissue denied')
})
run('B14 record behavior after open-review-open on unchanged snapshot',async({t,cat,save,review,reopen,exec})=>{
 const c=await cat();review();eq((await save()).status,409);reopen()
 const r=await save({snapshotVersion:c.snapshotVersion})
 console.log('B14 temporary review then same verified edition reopened, original intent HTTP',r.status)
 eq(r.status,200) // observation only, policy decision if same snapshot
})
run('B15 identity changed between pages without owner version change',async({t,save,one,q,exec,own})=>{
 await save();const x=one()
 for(let n=0;n<100;n++){
 const k='r'+String(n).padStart(3,'0');t.enroll(k,'v',{...t.past,row:n+500})
 q("INSERT INTO feedback_entry(edition_uid,snapshot_version,account_id,answer,policy_version,generation,revision,created_at,updated_at,expires_at) VALUES (?,'v',?,'no',?,?,1,?,?,?)").run(k,x.account_id,x.policy_version,k,t.now,t.now,t.now+500)
 }
 const prev=await own()
 exec("UPDATE feedback_edition SET state='review' WHERE edition_uid='demoA'")
 t.snapshot('demoA','corrected',{...t.past,title:'Improved title'})
 exec("UPDATE feedback_edition SET current_snapshot='corrected' WHERE edition_uid='demoA'")
 const latest=await own()
 console.log('B15 owner version',prev.version,latest.version,'display state',prev.feedback[0].state,latest.feedback[0].state)
 eq([prev.feedback[0].state,latest.feedback[0].state],['accepted','archived'])
 eq(prev.version,latest.version) // observational. content itself is immutable
})

run('B16 catalogue transition during multi-page export returns no partial data',async({t,a,save,one,q,exec})=>{
 await save();const x=one()
 for(let n=0;n<100;n++){const k='r'+String(n).padStart(3,'0');t.enroll(k,'v',{...t.past,row:n+500});q("INSERT INTO feedback_entry(edition_uid,snapshot_version,account_id,answer,policy_version,generation,revision,created_at,updated_at,expires_at) VALUES (?,'v',?,'no',?,?,1,?,?,?)").run(k,x.account_id,x.policy_version,k,t.now,t.now,t.now+500);}
 const prep=t.api.prepare;let change=true;
 t.api.prepare=s=>({bind:(...args)=>{const a=prep(s).bind(...args);if(!s.includes('json_group_array(json_object(\'edition\'' )||!s.includes('LIMIT 101'))return a;return{first:async()=>{const result=await a.first();if(change){change=false;exec("UPDATE feedback_edition SET state='review' WHERE edition_uid='demoA'; UPDATE feedback_edition SET current_snapshot=NULL WHERE edition_uid='demoA'")}return result}}}})
 const r=await t.request(a,'feedback-export');eq(r.status,409);eq((await r.json()).feedback,undefined);
})
run('B17 alias-bound create/edit and expired alias cannot silently use canonical identity',async({t,a,context,save,one,q,exec})=>{
 exec("UPDATE feedback_edition SET state='review' WHERE edition_uid='demoA'");
 q("INSERT INTO feedback_alias VALUES ('demoA','snap1',2026,999,'Test','2026-11-08','Celje','Savinjska','https://synthetic.invalid/alias',?)").run(t.now+2);
 exec("UPDATE feedback_edition SET state='open' WHERE edition_uid='demoA'");
 const source={...t.past,row:999,title:'Test'};eq((await save({source})).status,200);const orig=one();
 t.setNow(t.now+2);eq((await save({source,revision:1,generation:orig.generation,answer:'no'})).status,409);eq(one().answer,'yes');
 eq((await save({source:t.past,revision:1,generation:orig.generation,answer:'no'})).status,200);eq(one().answer,'no');
})
run('B18 invalid direct release cannot bypass temporal cohort guard',async({t,q,cohort,close,cat})=>{
 cohort(20,14);close();
 q("INSERT INTO runner_accounts(account_id,subject_hash,payload,created_at,updated_at) VALUES ('late','late','{}',1,1)").run();
 q("INSERT INTO feedback_entry(edition_uid,snapshot_version,account_id,answer,policy_version,generation,revision,created_at,updated_at,expires_at) VALUES ('demoA','snap1','late','no','feedback-2027-v2','late',1,?,?,?)").run(t.now+10,t.now+10,t.now+5000);
 assert.throws(()=>q('INSERT INTO feedback_release VALUES (?,?,?,?,?,?,?)').run('demoA','snap1',t.version('demoA'),'bands-2027-v1','feedback-2027-v2',t.now+20,t.now+1000),/stale or ineligible/);
 eq(await t.approve(),null);eq((await cat()).summary,null);
})
