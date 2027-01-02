import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {createPublicAccountRoute,PUBLIC_ACCOUNT_ORIGIN as origin,PUBLIC_POLICY_VERSION} from '../../.cache/account-test/src/server/account/public-account.js';
import {resendLoginSender} from '../../.cache/account-test/src/server/account/email-login.js';
const schema=await readFile(new URL('../../src/server/account/schema-public.sql',import.meta.url),'utf8')+await readFile(new URL('../../src/server/account/schema-email-login.sql',import.meta.url),'utf8');
function setup(){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');db.exec(schema);
 let now=Date.now()/1000|0, mails=[], fail=false;
 db.prepare("INSERT INTO runner_email_maintenance(singleton,status,checked_at) VALUES(1,'READY',?)").run(Math.floor(Date.now()/1000));
 const api={prepare:sql=>({bind:(...args)=>({first:async()=>db.prepare(sql).get(...args)??null,run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}}),sql,args})}),batch:async statements=>{db.exec('BEGIN');try{const results=statements.map(x=>({meta:{changes:Number(db.prepare(x.sql).run(...x.args).changes)}}));db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}}};
 const env={STK_RUNNER_EMAIL_LOGIN_ENABLED:'true',STK_RUNNER_EMAIL_SCHEMA_READY:'true',STK_RUNNER_EMAIL_POLICY_APPROVED:'email-login-v1',STK_RUNNER_ACCOUNT_ENABLED:'true',STK_RUNNER_REGISTRATION_ENABLED:'true',STK_RUNNER_ACCESS_MODE:'public',STK_RUNNER_PUBLIC_DB:api,STK_RUNNER_GOOGLE_CLIENT_ID:'synthetic',STK_RUNNER_GOOGLE_CLIENT_SECRET:'fixture',STK_RUNNER_SUBJECT_SECRET:'s'.repeat(48),STK_RUNNER_RATE_SECRET:'r'.repeat(48),STK_TURNSTILE_SECRET_KEY:'synthetic-no-network',STK_RUNNER_POLICY_APPROVED:PUBLIC_POLICY_VERSION};
 const route=createPublicAccountRoute({now:()=>now,provider:{authorize({state}){return 'https://accounts.google.com/test?state='+state;},exchange:async p=>({subject:p.code,email:p.code+'@example.invalid',givenName:'Test'})},verify:async()=>({success:true,hostname:'tekaski-koledar.si',action:'runner-account-start',challenge_ts:new Date(now*1000).toISOString()}),emailSender:async m=>{if(fail)throw Error('synthetic failure');mails.push(m);}});
 const req=async(j,action,body,opt={})=>{const h=new Headers({'CF-Connecting-IP':'192.0.2.23',...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'}),...opt.headers});if(j.size)h.set('Cookie',[...j.entries()].map(x=>x.join('=')).join('; '));const r=await route(new Request(origin+'/api/runner-account?action='+action,{method:body===undefined?'GET':'POST',headers:h,...(body===undefined?{}:{body:JSON.stringify(body)})}),opt.env||env);for(const c of r.headers.getSetCookie()){const m=/^([^=]+)=([^;]*)/.exec(c);if(m){if(!m[2])j.delete(m[1]);else j.set(...m.slice(1));}}return r;};
 const common={returnPath:'/moji-teki/',turnstileToken:'fixture-token',ageConfirmed:true,termsAccepted:true,policyVersion:PUBLIC_POLICY_VERSION};
 const start=(j,email,opt={})=>req(j,'email-start',{...common,email,emailPolicyVersion:'email-login-v1',linkExisting:false,acknowledgeNew:true,...opt});
 const link=(j,email)=>req(j,'email-start',{...common,email,emailPolicyVersion:'email-login-v1',linkExisting:true});
 const change=(j,email)=>req(j,'email-start',{...common,email,emailPolicyVersion:'email-login-v1',linkExisting:false,changeEmail:true});
 const recovery=(j,email,recoveryCode)=>req(j,'email-start',{...common,email,emailPolicyVersion:'email-login-v1',linkExisting:false,recoveryCode});
 const generate=async j=>{const data=await(await req(j,'data')).json();return req(j,'email-recovery-generate',{context:data.context,confirm:true});};
 const token=()=>new URL(mails.at(-1).link).hash.slice('#stk-email-login='.length);
 const google=async(j,who='a')=>{const r=await req(j,'start',common);const state=new URL((await r.json()).url).searchParams.get('state');const cb=await req(j,'callback&state='+state+'&code='+who);assert.match(cb.headers.get('Location'),/account=ready/);};
 return {db,api,env,req,common,start,link,change,recovery,generate,token,google,mails,advance:s=>now+=s,fail:()=>fail=true};
}
test('flag off and unapproved policy fail closed; Google unaffected; age and same-origin required',async()=>{const t=setup(),j=new Map();try{
 for(const env of [{...t.env,STK_RUNNER_EMAIL_LOGIN_ENABLED:'false'},{...t.env,STK_RUNNER_EMAIL_SCHEMA_READY:'false'},{...t.env,STK_RUNNER_EMAIL_POLICY_APPROVED:''}])assert.equal((await t.req(j,'email-start',{...t.common,email:'a@example.invalid',emailPolicyVersion:'email-login-v1',linkExisting:false,acknowledgeNew:true},{env})).status,404);
 assert.equal((await t.start(j,'a@example.invalid',{ageConfirmed:false})).status,400);
 assert.equal((await t.start(j,'a@example.invalid',{emailPolicyVersion:'old'})).status,400);
 assert.equal((await t.start(j,'a@example.invalid',{returnPath:'https://evil.invalid/'})).status,400);
 assert.equal((await t.req(j,'email-start',{...t.common,email:'a@example.invalid',emailPolicyVersion:'email-login-v1',linkExisting:false,acknowledgeNew:true},{headers:{Origin:'https://evil.invalid'}})).status,403);
 assert.equal(t.mails.length,0);await t.google(j);assert.equal((await(await t.req(j,'session')).json()).signedIn,true);
 }finally{t.db.close()}});
test('signup and repeat login same account; scanner GET, wrong browser, replay and expiry do not authenticate',async()=>{const t=setup(),j=new Map(),other=new Map();try{
 assert.equal((await t.start(j,'a@example.invalid')).status,202);const token=t.token();assert.equal(t.mails.length,1);assert.match(t.mails[0].link,/^https:\/\/tekaski-koledar.si\/moji-teki\/#stk-email-login=/);
 assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,0);
 assert.equal((await t.req(other,'email-finish',{token})).status,403);
 assert.equal((await t.req(j,'email-finish')).status,401);
 const pending=t.db.prepare('select * from runner_email_pending').get();assert.notEqual(pending.token_hash,token);assert.ok(!JSON.stringify(pending).includes('a@example.invalid'));
 const r=await t.req(j,'email-finish',{token});assert.equal(r.status,200);assert.equal((await r.json()).url,'/moji-teki/?account=ready');assert.ok(j.get('__Host-stk-runner'));
 assert.equal((await t.req(j,'email-finish',{token})).status,403);
 const owner=t.db.prepare('select account_id from runner_accounts').get().account_id;
 const d=await (await t.req(j,'data')).json();assert.ok(d.data);assert.equal((await t.req(j,'logout',{context:d.context})).status,200);
 await t.start(j,'a@example.invalid',{returnPath:'/en/my-races/'});assert.match(t.mails.at(-1).link,/\/en\/my-races\//);
 assert.equal((await t.req(j,'email-finish',{token:t.token()})).status,200);
 assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,1);
 assert.equal(t.db.prepare('select account_id from runner_accounts').get().account_id,owner);
 const data=await (await t.req(j,'data')).json();assert.equal((await t.req(j,'logout',{context:data.context})).status,200);
 await t.start(j,'b@example.invalid');const expired=t.token();t.advance(600);assert.equal((await t.req(j,'email-finish',{token:expired})).status,403);
 }finally{t.db.close()}});
test('Google link: explicit fresh Google proof plus email proof, same account; no merging and deletion cancels outstanding links',async()=>{const t=setup(),j=new Map(),other=new Map();try{
 await t.google(j);const owner=t.db.prepare('select account_id from runner_accounts').get().account_id;
 assert.equal((await t.link(j,'linked@example.invalid')).status,202);assert.equal((await t.req(j,'email-finish',{token:t.token()})).status,200);
 assert.equal(t.db.prepare('select account_id from runner_email_identities').get().account_id,owner);
 const data=await(await t.req(j,'data')).json();assert.equal((await t.req(j,'logout',{context:data.context})).status,200);
 await t.start(j,'linked@example.invalid');assert.equal((await t.req(j,'email-finish',{token:t.token()})).status,200);
 assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,1);
 // A fresh email session is not fresh Google proof.
 assert.equal((await t.link(j,'second@example.invalid')).status,403);
 // Another user cannot link an email that is already bound; generic response.
 await t.google(other,'different');const sent=t.mails.length;assert.equal((await t.link(other,'linked@example.invalid')).status,202);assert.equal(t.mails.length,sent);
 // Existing owner-issued pending is removed upon owner deletion.
 const third=new Map();await t.start(third,'linked@example.invalid');const stale=t.token();
 const current=await(await t.req(j,'data')).json();assert.equal((await t.req(j,'delete',{context:current.context,confirm:true})).status,200);
 assert.equal((await t.req(third,'email-finish',{token:stale})).status,403);
 assert.equal(t.db.prepare('select count(*) n from runner_email_identities').get().n,0);
 }finally{t.db.close()}});
test('resend invalidates prior same-browser challenge; send failure generic; address cap',async()=>{const t=setup(),j=new Map();try{
 await t.start(j,'a@example.invalid');const old=t.token();await t.start(j,'a@example.invalid');assert.equal((await t.req(j,'email-finish',{token:old})).status,403);
 t.fail();const r=await t.start(j,'a@example.invalid');assert.equal(r.status,202);assert.deepEqual(await r.json(),{ok:true});assert.equal(t.db.prepare('select count(*) n from runner_email_pending').get().n,0);
 assert.equal((await t.start(j,'a@example.invalid')).status,202);assert.equal(t.mails.length,2);
 }finally{t.db.close()}});
test('Resend adapter has fixed endpoint, no tracking, no network in fixture',async()=>{let observed;const fake=async(url,init)=>{observed={url,init};return new Response('{}',{status:200});};await resendLoginSender('fake-key','login@example.invalid',fake)({to:'user@example.invalid',link:origin+'/moji-teki/#stk-email-login=fake',language:'sl'});assert.equal(observed.url,'https://api.resend.com/emails');assert.deepEqual(JSON.parse(observed.init.body).to,['user@example.invalid']);assert.match(JSON.parse(observed.init.body).subject,/Prijava/);assert.ok(!('tracking' in JSON.parse(observed.init.body)));});
test('return to exact approved feedback profile, no cross-site or arbitrary return',async()=>{const t=setup(),j=new Map();try{
 assert.equal((await t.start(j,'a@example.invalid',{feedbackReturn:'https://evil.invalid/'})).status,400);
 const feedbackReturn='/tek/2026/r000010-synthetic/';
 await t.start(j,'a@example.invalid',{feedbackReturn});const token=t.token();
 const result=await t.req(j,'email-finish',{token});assert.equal(result.status,200);assert.equal((await result.json()).url,feedbackReturn+'?feedback=1#race-feedback');
 const out=await(await t.req(j,'export')).json();assert.equal(out.emailLogin,true);
 const paused={...t.env,STK_RUNNER_EMAIL_LOGIN_ENABLED:'false'};
 assert.equal((await(await t.req(j,'export',undefined,{env:paused})).json()).emailLogin,true);
 }finally{t.db.close()}});
test('email analytics only via signed aggregate route, retains no email and no identifiers',async()=>{const t=setup(),j=new Map();try{
 await t.start(j,'a@example.invalid');await t.req(j,'email-finish',{token:t.token()});
 const secret='metrics-test-key-'.repeat(4),stamp=String(Date.now()/1000|0);
 const {createHmac}=await import('node:crypto'),sig=createHmac('sha256',secret).update('stk-runner-metrics-v1\n'+stamp).digest('hex');
 const {runnerMetricsRoute}=await import('../../.cache/account-test/src/server/account/metrics.js');
 const request=new Request(origin+'/api/runner-account?action=metrics',{method:'POST',headers:{'x-stk-metrics-time':stamp,'x-stk-metrics-signature':sig}});
 const res=await runnerMetricsRoute(request,{...t.env,STK_RUNNER_METRICS_SECRET:secret});assert.equal(res.status,200);const v=await res.json();assert.equal(v.emailLogin.today.requested,1);assert.equal(v.emailLogin.today.sent,1);assert.equal(v.emailLogin.today.completed,1);assert.ok(!JSON.stringify(v).includes('a@example.invalid'));
 }finally{t.db.close()}});
test('sign-out cancels pending link; parallel identical completion has exactly one winner',async()=>{const t=setup(),j=new Map(),other=new Map();try{
 await t.google(j);await t.link(j,'linked@example.invalid');const linked=t.token(),data=await(await t.req(j,'data')).json();assert.equal((await t.req(j,'logout',{context:data.context})).status,200);
 assert.equal((await t.req(j,'email-finish',{token:linked})).status,403);assert.equal(t.db.prepare('select count(*) n from runner_email_identities').get().n,0);
 await t.start(j,'new@example.invalid');const token=t.token();for(const [k,v] of j)other.set(k,v);
 const responses=await Promise.all([t.req(j,'email-finish',{token}),t.req(other,'email-finish',{token})]);assert.deepEqual(responses.map(r=>r.status).sort(),[200,403]);
 assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,2);
 }finally{t.db.close()}});
test('restore comparator rejects stale email identity state even when all other account rows match',async()=>{
 const {compareRecovery}=await import('../../scripts/feedback-maintenance.mjs');
 const feedback=await readFile(new URL('../../src/server/feedback/schema-feedback.sql',import.meta.url),'utf8');
 const old=new DatabaseSync(':memory:'),current=new DatabaseSync(':memory:');
 try{
  for(const db of [old,current]){db.exec('PRAGMA foreign_keys=ON');db.exec(schema+feedback);db.prepare('INSERT INTO runner_accounts(account_id,subject_hash,payload,created_at,updated_at) VALUES(?,?,?,?,?)').run('synthetic','subject','{}',1,1);}
  old.prepare('INSERT INTO runner_email_identities(email_hash,account_id,policy_version,verified_at) VALUES(?,?,?,?)').run('old-hash','synthetic','email-login-v1',1);
  const proof={trustedCurrent:true,frozen:true,isolated:true};
  const result=compareRecovery(old,current,proof);assert.equal(result.status,'BLOCK_RESTORED_STATE_DIFFERS');assert.ok(result.mismatches.includes('runner_email_identities'));
 }finally{old.close();current.close()}
});
test('daily bounded email maintenance holds on backlog or DELETE error, preserves Google and unrelated rows',async()=>{const t=setup(),j=new Map();try{
 const {maintainEmailLogin}=await import('../../.cache/account-test/src/server/account/email-maintenance.js');
 const now=Math.floor(Date.now()/1000),ins=t.db.prepare('INSERT INTO runner_email_pending(token_hash,browser_hash,email_hash,return_path,policy_version,expires_at) VALUES(?,?,?,?,?,?)');
 for(let i=0;i<301;i++)ins.run('expired'+i,'browser','email','/moji-teki/','email-login-v1',now-1);
 ins.run('valid','browser','email','/moji-teki/','email-login-v1',now+1000);
 t.db.prepare('INSERT INTO runner_public_rate(kind,bucket,rate_key,hits,expires_at) VALUES(?,?,?,?,?)').run('start-ip',1,'google',1,now-1);
 t.db.prepare('INSERT INTO runner_public_rate(kind,bucket,rate_key,hits,expires_at) VALUES(?,?,?,?,?)').run('email-address',1,'email',1,now-1);
 assert.deepEqual(await maintainEmailLogin(t.api,now),{status:'HOLD',purged:301,remaining:1});
 assert.equal(t.db.prepare("select count(*) n from runner_email_pending where token_hash='valid'").get().n,1);
 assert.equal(t.db.prepare("select count(*) n from runner_public_rate where rate_key='google'").get().n,1);
 assert.equal((await t.start(j,'a@example.invalid')).status,503);
 await t.google(j);assert.equal((await t.req(j,'data')).status,200);assert.equal((await t.req(j,'export')).status,200);
 assert.equal((await maintainEmailLogin(t.api,now)).status,'READY');
 t.db.exec("CREATE TRIGGER email_delete_fault BEFORE DELETE ON runner_email_pending BEGIN SELECT RAISE(ABORT,'synthetic'); END");
 ins.run('expired-again','browser','email','/moji-teki/','email-login-v1',now-1);
 assert.equal((await maintainEmailLogin(t.api,now)).status,'HOLD');
 assert.equal(t.db.prepare('select status from runner_email_maintenance').get().status,'HOLD');
 t.db.exec('DROP TRIGGER email_delete_fault');assert.equal((await maintainEmailLogin(t.api,now)).status,'READY');
 }finally{t.db.close()}});
test('partial/missing email schema never blocks existing Google login/data/export; stale maintenance rejects email',async()=>{const t=setup(),j=new Map();try{
 t.advance(86400);assert.equal((await t.start(j,'a@example.invalid')).status,503);
 t.db.exec('DROP TABLE runner_email_google_proof; DROP TABLE runner_email_identities;');
 await t.google(j,'proof-missing');assert.equal((await t.req(j,'data')).status,200);
 const out=await t.req(j,'export');assert.equal(out.status,200);assert.equal((await out.json()).emailLogin,undefined);
 }finally{t.db.close()}});
test('different pending browsers competing for same new email produce one account only via atomic D1 batch',async()=>{const t=setup(),a=new Map(),b=new Map();try{
 await t.start(a,'same@example.invalid');const x=t.token();await t.start(b,'same@example.invalid');const y=t.token();
 const rs=await Promise.all([t.req(a,'email-finish',{token:x}),t.req(b,'email-finish',{token:y})]);assert.deepEqual(rs.map(r=>r.status).sort(),[200,403]);
 assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,1);assert.equal(t.db.prepare('select count(*) n from runner_email_identities').get().n,1);
 }finally{t.db.close()}});
test('Google alias vs new account competing for same mailbox never duplicates or merges',async()=>{for(const googleFirst of [true,false]){
 const t=setup(),a=new Map(),b=new Map();try{
 await t.google(a);const old=t.db.prepare('select account_id from runner_accounts').get().account_id;
 await t.link(a,'contested@example.invalid');const x=t.token();await t.start(b,'contested@example.invalid');const y=t.token();
 const tasks=googleFirst?[t.req(a,'email-finish',{token:x}),t.req(b,'email-finish',{token:y})]:[t.req(b,'email-finish',{token:y}),t.req(a,'email-finish',{token:x})];
 const results=await Promise.all(tasks);assert.deepEqual(results.map(r=>r.status).sort(),[200,403]);
 const id=t.db.prepare('select account_id from runner_email_identities').get().account_id;
 assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,id===old?1:2);
 assert.equal(t.db.prepare('select count(*) n from runner_email_identities').get().n,1);
 }finally{t.db.close()}
}});
test('change mailbox requires old proof and new proof, preserves UUID, invalidates old alias, pending and all other sessions',async()=>{const t=setup(),a=new Map(),b=new Map(),oldPending=new Map();try{
 await t.start(a,'old@example.invalid');assert.equal((await t.req(a,'email-finish',{token:t.token()})).status,200);
 const owner=t.db.prepare('select account_id from runner_accounts').get().account_id;
 await t.start(b,'old@example.invalid');assert.equal((await t.req(b,'email-finish',{token:t.token()})).status,200);
 await t.start(oldPending,'old@example.invalid');const oldToken=t.token();
 assert.equal((await t.change(a,'new@example.invalid')).status,202);const changeToken=t.token();
 assert.equal((await t.req(new Map(),'email-finish',{token:changeToken})).status,403);
 assert.equal((await t.req(a,'email-finish',{token:changeToken})).status,200);
 assert.equal((await t.req(b,'data')).status,401);assert.equal((await t.req(oldPending,'email-finish',{token:oldToken})).status,403);
 assert.equal((await t.req(a,'data')).status,200);assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,1);
 assert.equal(t.db.prepare('select account_id from runner_accounts').get().account_id,owner);
 assert.equal((await t.change(a,'again@example.invalid')).status,403);
 const data=await(await t.req(a,'data')).json();assert.equal((await t.req(a,'logout',{context:data.context})).status,200);
 await t.start(a,'new@example.invalid');assert.equal((await t.req(a,'email-finish',{token:t.token()})).status,200);
 assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,1);
 // After the ordinary hourly cap resets, old address can create a separate account, never the original.
 t.advance(3600);await t.start(b,'old@example.invalid');assert.equal((await t.req(b,'email-finish',{token:t.token()})).status,200);
 assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,2);
 }finally{t.db.close()}});
test('change conflict/expired old proof cannot revoke sessions or touch old identity',async()=>{const t=setup(),a=new Map(),b=new Map();try{
 await t.start(a,'old@example.invalid');await t.req(a,'email-finish',{token:t.token()});
 await t.change(a,'target@example.invalid');const x=t.token();
 await t.start(b,'target@example.invalid');assert.equal((await t.req(b,'email-finish',{token:t.token()})).status,200);
 assert.equal((await t.req(a,'email-finish',{token:x})).status,403);
 assert.equal((await t.req(a,'data')).status,200);assert.equal((await t.req(b,'data')).status,200);
 t.advance(600);assert.equal((await t.change(a,'another@example.invalid')).status,403);
 assert.equal(t.db.prepare('select count(*) n from runner_email_identities').get().n,2);
 }finally{t.db.close()}});
test('maintenance deletes expired Google/email session proofs but preserves live sessions and live proof',async()=>{const t=setup(),a=new Map(),b=new Map(),c=new Map();try{
 await t.google(a);await t.start(b,'live@example.invalid');await t.req(b,'email-finish',{token:t.token()});await t.start(c,'stale@example.invalid');await t.req(c,'email-finish',{token:t.token()});
 const now=Math.floor(Date.now()/1000);
 t.db.prepare('UPDATE runner_email_google_proof SET expires_at=?').run(now-1);
 t.db.prepare('UPDATE runner_email_session_proof SET expires_at=? WHERE session_hash=(SELECT session_hash FROM runner_email_session_proof ORDER BY rowid DESC LIMIT 1)').run(now-1);
 const {maintainEmailLogin}=await import('../../.cache/account-test/src/server/account/email-maintenance.js');
 assert.deepEqual(await maintainEmailLogin(t.api,now),{status:'READY',purged:2,remaining:0});
 assert.equal(t.db.prepare('select count(*) n from runner_email_session_proof').get().n,1);
 for(const j of [a,b,c])assert.equal((await t.req(j,'data')).status,200);
 }finally{t.db.close()}});
test('failed alias insert rolls back new account transaction entirely, then new proof can retry',async()=>{const t=setup(),j=new Map();try{
 await t.start(j,'fault@example.invalid');const x=t.token();
 t.db.exec("CREATE TRIGGER alias_fault BEFORE INSERT ON runner_email_identities BEGIN SELECT RAISE(ABORT,'synthetic'); END");
 assert.equal((await t.req(j,'email-finish',{token:x})).status,403);
 assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,0);
 t.db.exec('DROP TRIGGER alias_fault');await t.start(j,'fault@example.invalid');assert.equal((await t.req(j,'email-finish',{token:t.token()})).status,200);
 assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,1);assert.equal(t.db.prepare('select count(*) n from runner_email_identities').get().n,1);
 }finally{t.db.close()}});
test('linked Google account can remove a lost mailbox with fresh Google proof even when new email login is paused',async()=>{const t=setup(),a=new Map(),b=new Map();try{
 await t.google(a);await t.link(a,'lost@example.invalid');await t.req(a,'email-finish',{token:t.token()});
 const owner=t.db.prepare('select account_id from runner_accounts').get().account_id;
 await t.start(b,'lost@example.invalid');assert.equal((await t.req(b,'email-finish',{token:t.token()})).status,200);
 const emailData=await(await t.req(b,'data')).json();assert.equal((await t.req(b,'email-unlink',{context:emailData.context,confirm:true})).status,403);
 const googleData=await(await t.req(a,'data')).json();assert.equal((await t.req(a,'email-unlink',{context:googleData.context,confirm:true},{env:{...t.env,STK_RUNNER_EMAIL_LOGIN_ENABLED:'false'}})).status,200);
 assert.equal(t.db.prepare('select count(*) n from runner_email_identities').get().n,0);
 assert.equal((await t.req(a,'data')).status,200);assert.equal((await t.req(b,'data')).status,401);
 assert.equal(t.db.prepare('select account_id from runner_accounts').get().account_id,owner);
 }finally{t.db.close()}});
test('single-use optional recovery code requires fresh old-mailbox authentication, is not readable from DB/export, and replacement cancels old pending',async()=>{const t=setup(),a=new Map(),b=new Map();try{
 assert.equal((await t.req(a,'email-recovery-generate',{context:'x',confirm:true})).status,401);
 await t.start(a,'old@example.invalid');await t.req(a,'email-finish',{token:t.token()});
 const owner=t.db.prepare('select account_id from runner_accounts').get().account_id;
 const first=await t.generate(a);assert.equal(first.status,200);assert.match(first.headers.get('Cache-Control'),/no-store/);
 const {recoveryCode:old}=await first.json();assert.match(old,/^[A-Za-z0-9_-]{43}$/);
 assert.ok(!JSON.stringify(t.db.prepare('select * from runner_email_recovery').all()).includes(old));
 assert.ok(!JSON.stringify(await(await t.req(a,'export')).json()).includes(old));
 await t.recovery(b,'discard@example.invalid',old);const stale=t.token();
 const second=await t.generate(a);assert.equal(second.status,200);const {recoveryCode:code}=await second.json();assert.notEqual(code,old);
 assert.equal((await t.req(b,'email-finish',{token:stale})).status,403);
 const sent=t.mails.length;assert.equal((await t.recovery(b,'unused@example.invalid',old)).status,202);assert.equal(t.mails.length,sent);
 assert.equal((await t.recovery(b,'new@example.invalid',code)).status,202);const token=t.token();
 assert.ok(!JSON.stringify(t.db.prepare('select * from runner_email_pending').all()).includes(code));
 assert.ok(!JSON.stringify(t.mails.at(-1)).includes(code));
 assert.equal((await t.req(new Map(),'email-finish',{token})).status,403);
 assert.equal((await t.req(b,'email-finish',{token})).status,200);
 assert.equal(t.db.prepare('select account_id from runner_email_identities').get().account_id,owner);
 assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,1);
 assert.equal(t.db.prepare('select count(*) n from runner_email_recovery').get().n,0);
 assert.equal((await t.req(a,'data')).status,401);
 assert.equal((await t.req(b,'data')).status,200);
 assert.equal((await t.req(b,'email-finish',{token})).status,403);
 assert.equal((await t.generate(b)).status,200); // freshly authenticated new mailbox can create a new code
 }finally{t.db.close()}});
test('recovery cannot claim another existing email or wrong code; conflict does not revoke sessions or consume recovery; only email-only users eligible',async()=>{const t=setup(),a=new Map(),b=new Map(),c=new Map();try{
 await t.google(a);assert.equal((await t.generate(a)).status,403);
 await t.link(a,'linked@example.invalid');await t.req(a,'email-finish',{token:t.token()});assert.equal((await t.generate(a)).status,403);
 await t.start(b,'old@example.invalid');await t.req(b,'email-finish',{token:t.token()});const {recoveryCode:code}=await(await t.generate(b)).json();
 const sent=t.mails.length;assert.equal((await t.recovery(c,'linked@example.invalid',code)).status,202);assert.equal(t.mails.length,sent);
 assert.equal((await t.recovery(c,'other@example.invalid','z'.repeat(43))).status,202);assert.equal(t.mails.length,sent);
 assert.equal(t.db.prepare('select count(*) n from runner_email_recovery').get().n,1);
 // New target claimed after recovery initiation. Atomic conflict leaves code and all previous sessions.
 await t.recovery(c,'contested@example.invalid',code);const token=t.token();
 const d=new Map();await t.start(d,'contested@example.invalid');assert.equal((await t.req(d,'email-finish',{token:t.token()})).status,200);
 assert.equal((await t.req(c,'email-finish',{token})).status,403);
 assert.equal(t.db.prepare('select count(*) n from runner_email_recovery').get().n,1);
 for(const j of [a,b,d])assert.equal((await t.req(j,'data')).status,200);
 }finally{t.db.close()}});
test('competing recovery requests for different new mailboxes have exactly one winning UUID and consume the code once',async()=>{const t=setup(),a=new Map(),b=new Map(),c=new Map();try{
 await t.start(a,'old@example.invalid');await t.req(a,'email-finish',{token:t.token()});const owner=t.db.prepare('select account_id from runner_accounts').get().account_id;
 const {recoveryCode:code}=await(await t.generate(a)).json();
 await t.recovery(b,'b@example.invalid',code);const x=t.token();await t.recovery(c,'c@example.invalid',code);const y=t.token();
 const r=await Promise.all([t.req(b,'email-finish',{token:x}),t.req(c,'email-finish',{token:y})]);assert.deepEqual(r.map(x=>x.status).sort(),[200,403]);
 assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,1);
 assert.equal(t.db.prepare('select account_id from runner_email_identities').get().account_id,owner);
 assert.equal(t.db.prepare('select count(*) n from runner_email_recovery').get().n,0);
 assert.equal(t.db.prepare('select count(*) n from runner_email_pending').get().n,0);
 }finally{t.db.close()}});
test('normal mailbox change invalidates recovery code; stale proof cannot create one; recovery generation rate cap',async()=>{const t=setup(),a=new Map();try{
 await t.start(a,'old@example.invalid');await t.req(a,'email-finish',{token:t.token()});
 for(let i=0;i<3;i++)assert.equal((await t.generate(a)).status,200);
 assert.equal((await t.generate(a)).status,403);
 await t.change(a,'new@example.invalid');assert.equal((await t.req(a,'email-finish',{token:t.token()})).status,200);
 assert.equal(t.db.prepare('select count(*) n from runner_email_recovery').get().n,0);
 assert.equal((await t.generate(a)).status,403);
 t.advance(3600);const data=await(await t.req(a,'data')).json();await t.req(a,'logout',{context:data.context});await t.start(a,'new@example.invalid');await t.req(a,'email-finish',{token:t.token()});
 t.advance(600);assert.equal((await t.generate(a)).status,403);
 }finally{t.db.close()}});
test('account deletion cascades unused recovery code and pending, prevents resurrection; HOLD preserves usable code until expiry',async()=>{const t=setup(),a=new Map(),b=new Map();try{
 await t.start(a,'old@example.invalid');await t.req(a,'email-finish',{token:t.token()});const {recoveryCode:code}=await(await t.generate(a)).json();
 await t.recovery(b,'recover@example.invalid',code);const token=t.token();
 t.db.prepare("UPDATE runner_email_maintenance SET status='HOLD'").run();
 assert.equal((await t.req(b,'email-finish',{token})).status,503);assert.equal(t.db.prepare('select count(*) n from runner_email_recovery').get().n,1);
 const data=await(await t.req(a,'data')).json();assert.equal((await t.req(a,'delete',{context:data.context,confirm:true})).status,200);
 assert.equal(t.db.prepare('select count(*) n from runner_email_recovery').get().n,0);
 assert.equal(t.db.prepare('select count(*) n from runner_email_pending').get().n,0);
 t.db.prepare("UPDATE runner_email_maintenance SET status='READY'").run();
 assert.equal((await t.req(b,'email-finish',{token})).status,403);
 assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,0);
 }finally{t.db.close()}});
test('restore comparator rejects resurrected old recovery credential even with identical user/identity rows',async()=>{
 const {compareRecovery}=await import('../../scripts/feedback-maintenance.mjs');
 const feedback=await readFile(new URL('../../src/server/feedback/schema-feedback.sql',import.meta.url),'utf8');
 const old=new DatabaseSync(':memory:'),current=new DatabaseSync(':memory:');
 try{
  for(const db of [old,current]){db.exec('PRAGMA foreign_keys=ON');db.exec(schema+feedback);db.prepare('INSERT INTO runner_accounts(account_id,subject_hash,payload,created_at,updated_at) VALUES(?,?,?,?,?)').run('synthetic','email:synthetic','{}',1,1);db.prepare('INSERT INTO runner_email_identities(email_hash,account_id,policy_version,verified_at) VALUES(?,?,?,?)').run('same-hash','synthetic','email-login-v1',1);}
  old.prepare('INSERT INTO runner_email_recovery(code_hash,account_id,created_at) VALUES(?,?,?)').run('old-code-hash','synthetic',1);
  const proof={trustedCurrent:true,frozen:true,isolated:true},result=compareRecovery(old,current,proof);
  assert.equal(result.status,'BLOCK_RESTORED_STATE_DIFFERS');assert.ok(result.mismatches.includes('runner_email_recovery'));
 }finally{old.close();current.close()}
});
test('email sender cannot run on pages.dev, alternate host or owner-staging even with email flags and schema ready',async()=>{const t=setup(),j=new Map();try{
 const {createHmac}=await import('node:crypto'),stageKey='fixture-stage-secret-'.repeat(4),stageHash=createHmac('sha256',stageKey).update('google:synthetic-owner').digest('base64url');
 const start={...t.common,email:'test@example.invalid',emailPolicyVersion:'email-login-v1',linkExisting:false,acknowledgeNew:true};
 const mode={...t.env,STK_RUNNER_ACCESS_MODE:'owner-staging',STK_RUNNER_STAGE_IDENTITY_KEY:stageKey,STK_RUNNER_STAGE_SUBJECT_HASHES:stageHash};
 assert.equal((await t.req(j,'email-start',start,{env:mode})).status,404);
 // Canonical route guard is tested directly without making any actual request.
 const app=createPublicAccountRoute({emailSender:async()=>{throw Error('must never send');}});
 for(const host of ['https://stk-website.pages.dev','https://branch.stk-website.pages.dev','https://www.tekaski-koledar.si'])assert.equal((await app(new Request(host+'/api/runner-account?action=email-start',{method:'POST',headers:{Origin:host,'Content-Type':'application/json'},body:JSON.stringify(start)}),t.env)).status,404);
 assert.equal(t.mails.length,0);
 }finally{t.db.close()}});

test('email status exposes only boolean freshness for account owner, expires before link form',async()=>{const t=setup(),j=new Map(),guest=new Map();try{
 assert.equal((await t.req(guest,'email-status')).status,401);
 await t.google(j);const initial=await(await t.req(j,'email-status')).json();
 assert.equal(initial.canLinkEmail,true);assert.equal(initial.canChangeEmail,false);
 assert.equal(JSON.stringify(initial).includes('@'),false);
 t.advance(3600);const stale=await(await t.req(j,'email-status')).json();
 assert.equal(stale.canLinkEmail,false);assert.equal((await t.link(j,'test@example.invalid')).status,403);
 assert.equal(t.mails.length,0);
 }finally{t.db.close()}});

test('named register v2 explicitly gated; fresh verified address only; legacy extra identity withheld; rights survive pause',async()=>{const t=setup(),j=new Map(),other=new Map();try{
 const {DIRECTORY_NOTICE_VERSION}=await import('../../.cache/account-test/src/account/runner-directory-contract.js');const {runnerMetricsRoute}=await import('../../.cache/account-test/src/server/account/metrics.js');const {createHmac}=await import('node:crypto');
 const migration=await readFile(new URL('../../src/server/account/schema-directory-notice.sql',import.meta.url),'utf8');t.db.exec(migration);
 const key='named-register-test-key-'.repeat(4);Object.assign(t.env,{STK_RUNNER_METRICS_SECRET:key,STK_RUNNER_PROFILE_ENABLED:'true',STK_RUNNER_DIRECTORY_SCHEMA_READY:'true'});
 const active={...t.env,STK_RUNNER_DIRECTORY_ENABLED:'true',STK_RUNNER_DIRECTORY_POLICY_APPROVED:DIRECTORY_NOTICE_VERSION};
 const read=async(env=active,action='directory-v2',purpose='stk-runner-directory-v2:0',host=origin)=>{const stamp=String(Date.now()/1000|0),sig=createHmac('sha256',key).update(purpose+'\n'+stamp).digest('hex');return runnerMetricsRoute(new Request(host+'/api/runner-account?action='+action+'&offset=0',{method:'POST',headers:{'x-stk-metrics-time':stamp,'x-stk-metrics-signature':sig}}),env)};
 await t.start(j,'named@example.invalid');assert.equal((await t.req(j,'email-finish',{token:t.token()})).status,200);await t.google(other,'legacy');
 const owner=t.db.prepare("select account_id from runner_accounts where subject_hash like 'email:%'").get().account_id;
 const context=(await(await t.req(j,'data')).json()).context;
 const grant=(email=null,env=active,extra={})=>t.req(j,'directory-notice-grant',{context,confirm:true,noticeVersion:DIRECTORY_NOTICE_VERSION,signInEmail:email,...extra},{env});
 assert.equal((await grant('named@example.invalid',t.env)).status,403);assert.equal((await grant(null,active,{noticeVersion:'old'})).status,400);
 assert.equal((await read(t.env)).status,503);assert.equal((await read({...active,STK_RUNNER_DIRECTORY_POLICY_APPROVED:'old'})).status,503);assert.equal((await read(active,'directory-v2','stk-runner-directory-v1:0')).status,403);assert.equal((await read(active,'directory-v2','stk-runner-directory-v2:0','https://candidate.pages.dev')).status,405);
 const before=(await(await read()).json()).accounts;assert.equal(before.length,2);assert(before.every(a=>Object.values(a.details).every(v=>v===null)));assert(!JSON.stringify(before).includes('named@example.invalid'));
 assert.equal((await grant('wrong@example.invalid')).status,403);assert.equal(t.db.prepare('select count(*) n from runner_directory_notice').get().n,0);
 const allowed=await grant('named@example.invalid');assert.equal(allowed.status,200);assert.equal((await allowed.json()).directoryNotice.signInEmail,'named@example.invalid');
 const stored=t.db.prepare('select * from runner_directory_notice').get();assert(stored.login_email_cipher);assert(!JSON.stringify(stored).includes('named@example.invalid'));
 const after=(await(await read()).json()).accounts;const named=after.find(a=>a.id===owner.slice(0,8));assert.deepEqual(named.details,{loginMethod:'email',signInEmail:'named@example.invalid',policyVersion:DIRECTORY_NOTICE_VERSION,notificationConsentVersion:null,notificationConsentAt:null,feedbackCount:null});assert(after.find(a=>a.id!==named.id).details.loginMethod===null);
 // Query contract: only permissioned, accepted and unexpired responses count.
 // This isolated relational fixture checks the aggregate without exposing any response text.
 t.db.exec('CREATE TABLE feedback_entry (account_id TEXT,admin_notice TEXT,state TEXT,expires_at INTEGER)');
 const entry=t.db.prepare('INSERT INTO feedback_entry VALUES (?,?,?,?)'), now=Date.now()/1000|0;
 entry.run(owner,'feedback-admin-2027-v1','accepted',now+3600);
 entry.run(owner,'feedback-admin-2027-v1','hold',now+3600);
 entry.run(owner,'feedback-admin-2027-v1','accepted',now-1);
 entry.run(owner,null,'accepted',now+3600);
 const permitted={...active,STK_FEEDBACK_STORAGE_READY:'true',STK_FEEDBACK_ADMIN_SCHEMA_READY:'true',STK_FEEDBACK_ADMIN_POLICY_APPROVED:'feedback-admin-2027-v1'};
 const counted=await(await read(permitted)).json();assert.equal(counted.accounts.find(x=>x.id===named.id).details.feedbackCount,1);
 assert.equal(counted.accounts.find(x=>x.id!==named.id).details.feedbackCount,null);

 const legacy=(await(await read(active,'directory','stk-runner-directory-v1:0')).json()).accounts;assert(!JSON.stringify(legacy).includes('named@example.invalid'));assert(legacy.every(a=>!('details'in a)));
 assert.equal((await(await t.req(j,'export',undefined,{env:t.env})).json()).directoryNotice.signInEmail,'named@example.invalid');assert.equal((await t.req(new Map(),'directory-notice-status',undefined,{env:active})).status,401);
 t.advance(601);assert.equal((await grant('named@example.invalid')).status,403);assert.equal((await t.req(j,'directory-notice-revoke',{context,confirm:true},{env:t.env})).status,200);assert.equal(t.db.prepare('select count(*) n from runner_directory_notice').get().n,0);assert((await(await read()).json()).accounts.every(a=>a.details.signInEmail===null));
 assert.equal(t.mails.length,1);
 }finally{t.db.close()}});

test('directory retained-address trigger follows alias change/unlink and legacy support opt-out, account deletion',async()=>{const t=setup(),j=new Map();try{
 const {DIRECTORY_NOTICE_VERSION}=await import('../../.cache/account-test/src/account/runner-directory-contract.js');t.db.exec(await readFile(new URL('../../src/server/account/schema-directory-notice.sql',import.meta.url),'utf8'));
 Object.assign(t.env,{STK_RUNNER_PROFILE_ENABLED:'true',STK_RUNNER_DIRECTORY_SCHEMA_READY:'true',STK_RUNNER_DIRECTORY_ENABLED:'true',STK_RUNNER_DIRECTORY_POLICY_APPROVED:DIRECTORY_NOTICE_VERSION});
 await t.start(j,'named@example.invalid');await t.req(j,'email-finish',{token:t.token()});let context=(await(await t.req(j,'data')).json()).context;
 const grant=async(email)=>t.req(j,'directory-notice-grant',{context,confirm:true,noticeVersion:DIRECTORY_NOTICE_VERSION,signInEmail:email});const status=async()=>((await(await t.req(j,'directory-notice-status')).json()).directoryNotice);
 assert.equal((await grant('named@example.invalid')).status,200);assert.equal((await status()).signInEmail,'named@example.invalid');
 assert.equal((await t.change(j,'replacement@example.invalid')).status,202);assert.equal((await t.req(j,'email-finish',{token:t.token()})).status,200);assert.equal((await status()).signInEmail,null);assert.equal(t.db.prepare('select login_email_cipher from runner_directory_notice').get().login_email_cipher,null);
 await t.req(j,'logout',{context});await t.start(j,'replacement@example.invalid');await t.req(j,'email-finish',{token:t.token()});context=(await(await t.req(j,'data')).json()).context;
 assert.equal((await grant('replacement@example.invalid')).status,200);assert.equal((await t.req(j,'remove-account-email',{context,confirm:true})).status,200);assert.equal((await status()).signInEmail,null);assert.equal((await grant('replacement@example.invalid')).status,403);
 assert.equal((await grant(null)).status,200);assert.equal((await t.req(j,'delete',{context,confirm:true})).status,200);assert.equal(t.db.prepare('select count(*) n from runner_directory_notice').get().n,0);
 const g=new Map();await t.google(g,'link-delete');await t.link(g,'link@example.invalid');await t.req(g,'email-finish',{token:t.token()});context=(await(await t.req(g,'data')).json()).context;await t.req(g,'logout',{context});await t.start(g,'link@example.invalid');await t.req(g,'email-finish',{token:t.token()});context=(await(await t.req(g,'data')).json()).context;
 assert.equal((await t.req(g,'directory-notice-grant',{context,confirm:true,noticeVersion:DIRECTORY_NOTICE_VERSION,signInEmail:'link@example.invalid'})).status,200);await t.req(g,'logout',{context});await t.google(g,'link-delete');context=(await(await t.req(g,'data')).json()).context;
 assert.equal((await t.req(g,'email-unlink',{context,confirm:true})).status,200);assert.equal((await(await t.req(g,'directory-notice-status')).json()).directoryNotice.signInEmail,null);
 }finally{t.db.close()}});
