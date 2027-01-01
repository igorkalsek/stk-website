import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHmac} from 'node:crypto';
import {generateKeyPair,SignJWT} from 'jose';
import {googleProvider,googleIdentityFromClaims,verifyGoogleClaims} from '../../.cache/account-test/src/server/account/google.js';
import {readFile} from 'node:fs/promises';
import {createPublicAccountRoute,PUBLIC_ACCOUNT_ORIGIN,PUBLIC_POLICY_VERSION} from '../../.cache/account-test/src/server/account/public-account.js';
import {isPrivateAccountAnalytics} from '../../.cache/account-test/src/lib/stkAnalytics.js';
const origin=PUBLIC_ACCOUNT_ORIGIN;
const schema=await readFile(new URL('../../src/server/account/schema-public.sql',import.meta.url),'utf8');
const okProof=()=>({success:true,hostname:'tekaski-koledar.si',action:'runner-account-start',challenge_ts:new Date().toISOString()});
function setup(){const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');db.exec(schema);
 let verified=0;let proof=okProof;
 // Model D1 total changes, including session rows removed by foreign-key cascade.
 const api={prepare:sql=>({bind:(...args)=>({first:async()=>db.prepare(sql).get(...args)??null,run:async()=>{const before=Number(db.prepare('SELECT total_changes() n').get().n);db.prepare(sql).run(...args);return {meta:{changes:Number(db.prepare('SELECT total_changes() n').get().n)-before}};}})})};
 const env={STK_RUNNER_ACCOUNT_ENABLED:'true',STK_RUNNER_REGISTRATION_ENABLED:'true',STK_RUNNER_ACCESS_MODE:'public',STK_RUNNER_PUBLIC_DB:api,STK_RUNNER_GOOGLE_CLIENT_ID:'synthetic',STK_RUNNER_GOOGLE_CLIENT_SECRET:'fixture',STK_RUNNER_SUBJECT_SECRET:'s'.repeat(48),STK_RUNNER_RATE_SECRET:'r'.repeat(48),STK_TURNSTILE_SECRET_KEY:'synthetic-no-network',STK_RUNNER_POLICY_APPROVED:PUBLIC_POLICY_VERSION};
 const route=createPublicAccountRoute({provider:{authorize({state}){return 'https://accounts.google.com/test?state='+state;},exchange:async p=>({subject:p.code,email:p.code+'@example.invalid',givenName:p.code==='invalid-name'?'<script>':p.code==='missing-name'?undefined:'Črt'})},verify:async()=>{verified++;return proof();}});
 const request=async(jar,action,body,options={})=>{const url=(options.origin||origin)+'/api/runner-account?action='+action;const h=new Headers({'CF-Connecting-IP':'192.0.2.10',...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'}),...options.headers});if(jar.size)h.set('Cookie',[...jar.entries()].map(x=>x.join('=')).join('; '));const r=await route(new Request(url,{method:body===undefined?'GET':'POST',headers:h,...(body===undefined?{}:{body:JSON.stringify(body)})}),options.env||env);for(const c of r.headers.getSetCookie()){const m=/^([^=]+)=([^;]*)/.exec(c);if(m){if(!m[2])jar.delete(m[1]);else jar.set(m[1],m[2]);}}return r;};
 const startBody={returnPath:'/moji-teki/',turnstileToken:'test-token',ageConfirmed:true,termsAccepted:true,policyVersion:PUBLIC_POLICY_VERSION};
 async function login(jar,who='a'){const r=await request(jar,'start',startBody);assert.equal(r.status,200);const state=new URL((await r.json()).url).searchParams.get('state');const cb=await request(jar,'callback&state='+state+'&code='+who);assert.match(cb.headers.get('Location'),/account=ready/);assert.equal(jar.get('__Host-stk-runner-hint'),'1');return cb;}
 return {db,env,request,startBody,login,setProof:x=>proof=x,verified:()=>verified};
}
test('public entry is default-off, precise domain, separate DB, policy approval; hint is not a session',async()=>{const t=setup(),j=new Map([['__Host-stk-runner-hint','1']]);try{
 for(const host of ['https://stk-website.pages.dev','https://www.tekaski-koledar.si','https://preview.example.invalid'])assert.equal((await t.request(j,'session',undefined,{origin:host})).status,404);
 assert.equal((await t.request(j,'session',undefined,{env:{...t.env,STK_RUNNER_ACCOUNT_ENABLED:'false'}})).status,404);
 for(const env of [{...t.env,STK_RUNNER_POLICY_APPROVED:''},{...t.env,STK_RUNNER_PUBLIC_DB:undefined},{...t.env,STK_RUNNER_RATE_SECRET:t.env.STK_RUNNER_SUBJECT_SECRET},{...t.env,STK_TURNSTILE_SECRET_KEY:'1x0000000000000000000000000000000AA'}])assert.equal((await t.request(j,'session',undefined,{env})).status,503);
 assert.equal((await (await t.request(j,'session')).json()).signedIn,false);assert.equal(j.has('__Host-stk-runner-hint'),false);
 assert.equal((await t.request(j,'data')).status,401);assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,0);
 }finally{t.db.close()}});
test('Turnstile verification is mandatory, exact host/action/freshness, 16+ acknowledgement and origin; malformed requests leave DB untouched',async()=>{const t=setup(),j=new Map();try{
 assert.equal((await t.request(j,'start',{...t.startBody,ageConfirmed:false})).status,400);
 assert.equal((await t.request(j,'start',{...t.startBody,termsAccepted:false})).status,400);
 const {ageConfirmed,...oldForm}=t.startBody;assert.equal((await t.request(j,'start',{...oldForm,adultConfirmed:true,policyVersion:'2027-01-01-v1'})).status,400);
 assert.equal((await t.request(j,'start',{...t.startBody,policyVersion:'2027-01-01-v1'})).status,400);
 assert.equal((await t.request(j,'start',{...t.startBody,policyVersion:'wrong'})).status,400);
 assert.equal((await t.request(j,'start',t.startBody,{headers:{Origin:'https://evil.invalid'}})).status,403);
 assert.equal((await t.request(j,'start',t.startBody,{env:{...t.env,STK_RUNNER_REGISTRATION_ENABLED:'false'}})).status,503);
 assert.equal(t.verified(),0);
 for(const p of [{success:false},{hostname:'other.invalid'},{action:'race-proposal'},{challenge_ts:'2000-01-01'}]){t.setProof(()=>({...okProof(),...p}));assert.equal((await t.request(j,'start',t.startBody)).status,400);}
 assert.equal(t.db.prepare('select count(*) n from runner_public_rate').get().n,0);
 assert.equal(t.db.prepare('select count(*) n from runner_oauth_pending').get().n,0);
 }finally{t.db.close()}});
test('per network quota is atomic; only valid challenge attempts reach D1; IP is not saved',async()=>{const t=setup(),j=new Map();try{
 for(let i=0;i<10;i++)assert.equal((await t.request(j,'start',t.startBody)).status,200);
 const r=await t.request(j,'start',t.startBody);assert.equal(r.status,429);assert.equal(r.headers.get('Retry-After'),'60');
 const rows=t.db.prepare('select kind,rate_key,hits from runner_public_rate').all();assert(rows.every(x=>!x.rate_key.includes('192.0.2.10')));assert.equal(rows.find(x=>x.kind==='start-ip').hits,10);
 }finally{t.db.close()}});
test('public candidate two distinct accounts and two devices: real session rules, CAS, aggregates only, export and delete',async()=>{const t=setup(),a=new Map(),b=new Map(),c=new Map();try{
 await t.login(a);await t.login(b);await t.login(c,'b');
 const v=await (await t.request(a,'data')).json();assert.equal(v.data.races.length,0);
 const race={version:2,eventId:'r000060',year:'2027',date:'2027-01-03',title:'Krvavec',status:'planning'};
 const data={races:[race],snapshots:[]};
 const write=await t.request(a,'sync',{context:v.context,revision:0,data});assert.equal(write.status,200);
 const bv=await (await t.request(b,'data')).json();assert.equal(bv.data.races[0].status,'planning');assert.equal((await(await t.request(c,'data')).json()).data.races.length,0);
 assert.equal((await t.request(b,'sync',{context:bv.context,revision:0,data})).status,409);
 assert.equal((await t.request(c,'delete',{context:v.context,confirm:true})).status,409);
 assert.equal((await t.request(a,'delete',{context:v.context,confirm:true})).status,200);
 assert.equal(a.has('__Host-stk-runner'),false);assert.equal(a.has('__Host-stk-runner-hint'),false);
 assert.equal((await t.request(b,'data')).status,401);assert.equal((await t.request(c,'data')).status,200);
 const rows=t.db.prepare('select day,kind,total from runner_public_daily').all();assert.equal(rows.find(x=>x.kind==='public:registration').total,2);assert.equal(rows.find(x=>x.kind==='public:sync').total,1);assert.equal(rows.find(x=>x.kind==='public:delete').total,1);assert(!JSON.stringify(rows).includes('Krvavec'));
 assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,1);
 assert.equal(t.db.prepare('select count(*) n from runner_sessions s left join runner_accounts a using(account_id) where a.account_id is null').get().n,0);
 }finally{t.db.close()}});
test('private account action telemetry is not forwarded as guest event; public browse survives',()=>{assert.equal(isPrivateAccountAnalytics({event_type:'race_saved'},'/tek/2027/',true),true);assert.equal(isPrivateAccountAnalytics({event_type:'feature_interaction'},'/en/my-races/',true),true);assert.equal(isPrivateAccountAnalytics({event_type:'external_link_clicked',placement:'my_races'},'/',true),true);assert.equal(isPrivateAccountAnalytics({event_type:'event_detail_viewed'},'/tek/2027/',true),false);assert.equal(isPrivateAccountAnalytics({event_type:'race_saved'},'/tek/2027/',false),false)});

test('owner-staging rejects other verified provider identities and public requires explicit clean mode',async()=>{const t=setup(),j=new Map(),key='stage-key-'.repeat(5),hash=createHmac('sha256',key).update('google:approved-owner').digest('base64url');try{
 const e={...t.env,STK_RUNNER_ACCESS_MODE:'owner-staging',STK_RUNNER_STAGE_IDENTITY_KEY:key,STK_RUNNER_STAGE_SUBJECT_HASHES:hash};
 assert.equal((await t.request(j,'session',undefined,{env:{...e,STK_RUNNER_STAGE_SUBJECT_HASHES:''}})).status,503);
 assert.equal((await t.request(j,'session',undefined,{env:{...e,STK_RUNNER_ACCESS_MODE:'public'}})).status,503);
 assert.equal((await t.request(j,'session',undefined,{env:{...t.env,STK_RUNNER_ACCESS_MODE:''}})).status,503);
 for(const who of ['unapproved-caller','approved-owner']){
  const start=await t.request(j,'start',t.startBody,{env:e});assert.equal(start.status,200);const state=new URL((await start.json()).url).searchParams.get('state');
  const callback=await t.request(j,'callback&state='+state+'&code='+who,undefined,{env:e});assert.match(callback.headers.get('Location'),who==='approved-owner'?/account=ready/:/account=login-failed/);
 }
 assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,1);
 assert.equal(t.db.prepare("select count(*) n from runner_public_daily where kind like 'public:%'").get().n,0);
 assert.equal(t.db.prepare("select total from runner_public_daily where kind='stage:registration'").get().total,1);
 }finally{t.db.close()}});

test('metrics relay authenticates before reads, reports only public counters and exact UTC windows',async()=>{const t=setup(),j=new Map(),secret='metrics-fixture-'.repeat(4),day=Math.floor(Date.now()/86400000),stamp=String(Math.floor(Date.now()/1000)),signature=createHmac('sha256',secret).update('stk-runner-metrics-v1\n'+stamp).digest('hex');try{
 const env={...t.env,STK_RUNNER_METRICS_SECRET:secret};
 // Direct request: POST without body, non-browser, fixed signed query.
 const {runnerMetricsRoute}=await import('../../.cache/account-test/src/server/account/metrics.js');
 const relay=(h={},e=env,url=origin+'/api/runner-account?action=metrics',method='POST')=>runnerMetricsRoute(new Request(url,{method,headers:h}),e);
 const headers={'x-stk-metrics-time':stamp,'x-stk-metrics-signature':signature};
 assert.equal((await relay()).status,403);assert.equal((await relay(headers,{...env,STK_RUNNER_METRICS_SECRET:undefined})).status,503);
 assert.equal((await relay({...headers,'x-stk-metrics-time':String(Number(stamp)-120)})).status,403);
 assert.equal((await relay(headers,env,origin+'/api/runner-account?action=metrics&extra=1')).status,405);
 assert.equal((await relay(headers,env,origin+'/api/runner-account?action=metrics','GET')).status,405);
 assert.equal((await(await relay(headers,{...env,STK_RUNNER_ACCESS_MODE:'owner-staging',STK_RUNNER_PUBLIC_DB:undefined})).json()).status,'not_live');
 const i=t.db.prepare('insert into runner_public_daily(day,kind,total) values(?,?,?)');
 for(const row of [[day,'registration',95],[day,'stage:registration',23],[day,'public:registration',2],[day-1,'public:sync',3],[day-7,'public:Sync',99],[day-7,'public:sync',4],[day-8,'public:sync',5],[day-30,'public:sync',6],[day-31,'public:sync',7]])i.run(...row);
 const publicRoute=createPublicAccountRoute();
 assert.equal((await publicRoute(new Request(origin+'/api/runner-account?action=metrics',{method:'POST'}),env)).status,403);
 // Model Cloudflare's bodyless POST represented by a zero-byte stream.
 assert.equal((await publicRoute(new Request(origin+'/api/runner-account?action=metrics',{method:'POST',body:''}),env)).status,403);
 const emptyStream=await publicRoute(new Request(origin+'/api/runner-account?action=metrics',{method:'POST',headers:{...headers,'Content-Length':'0'},body:''}),env);assert.equal(emptyStream.status,200);assert.equal((await emptyStream.json()).today.registration,2);
 assert.equal((await publicRoute(new Request(origin+'/api/runner-account?action=metrics',{method:'POST',headers,body:'not an input'}),env)).status,400);
 assert.equal((await publicRoute(new Request(origin+'/api/runner-account?action=metrics',{method:'POST',headers:{...headers,'Content-Length':'4'},body:'data'}),env)).status,400);
 assert.equal((await publicRoute(new Request('https://stk-website.pages.dev/api/runner-account?action=metrics',{method:'POST',headers}),env)).status,404);
 const response=await publicRoute(new Request(origin+'/api/runner-account?action=metrics',{method:'POST',headers}),env);assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'private, no-store');const result=await response.json();
 assert.equal(result.today.registration,2);assert.equal(result.seven.sync,7);assert.equal(result.thirty.sync,18);assert.equal(result.seven.registration,0);assert.equal(result.today.sync,0);assert(!JSON.stringify(result).includes('stage:'));
 }finally{t.db.close()}});

test('optional contact and preferences: separate consent, same account across devices, private export, withdrawal and deletion',async()=>{const t=setup(),a=new Map(),b=new Map(),c=new Map();try{
 t.env.STK_RUNNER_PROFILE_ENABLED='true';
 const cfg={contactPolicy:'2027-01-01-v3',contact:{alerts:true,news:false}};
 const start=await t.request(a,'start',{...t.startBody,...cfg});assert.equal(start.status,200);const state=new URL((await start.json()).url).searchParams.get('state');
 assert.equal((await t.request(a,'callback&state='+state+'&code=a')).status,303);
 const profile=await (await t.request(a,'profile')).json();assert.equal(profile.profile.email,'a@example.invalid');assert.equal(profile.profile.alerts,true);assert.equal(profile.profile.news,false);assert.equal(profile.profile.displayName,'Črt');
 assert(!JSON.stringify(t.db.prepare('select * from runner_profiles').all()).includes('a@example.invalid'));
 await t.login(b,'a');await t.login(c,'b');
 const v=await (await t.request(b,'data')).json(),cx=await (await t.request(c,'profile')).json();assert.equal(cx.profile.email,null);
 const prefs={version:1,distanceBuckets:['over-5-to-10'],surfaceCategories:['trail'],regions:['Gorenjska'],familyFriendly:false,active:true};
 assert.equal((await t.request(b,'profile',{context:v.context,revision:profile.profile.revision,preferences:prefs,contact:{alerts:true,news:true},contactPolicy:cfg.contactPolicy,displayName:'<script>'})).status,400);
 assert.equal((await t.request(b,'profile',{context:v.context,revision:profile.profile.revision,preferences:prefs,contact:{alerts:true,news:true},contactPolicy:cfg.contactPolicy,displayName:'a@example.invalid'})).status,400);
 assert.equal((await t.request(b,'profile',{context:v.context,revision:profile.profile.revision,preferences:prefs,contact:{alerts:true,news:true},contactPolicy:cfg.contactPolicy,displayName:'  Črt   Tekač  '})).status,200);
 const next=await(await t.request(a,'profile')).json();assert.deepEqual(next.profile.preferences,prefs);assert.equal(next.profile.news,true);assert.equal(next.profile.displayName,'Črt Tekač');assert.equal(cx.profile.displayName,'Črt');
 assert.equal((await t.request(c,'profile',{context:v.context,revision:0,preferences:prefs,contact:{alerts:false,news:false},contactPolicy:cfg.contactPolicy})).status,409);
 assert.equal((await t.request(b,'profile',{context:v.context,revision:profile.profile.revision,preferences:prefs,contact:{alerts:false,news:false},contactPolicy:cfg.contactPolicy})).status,409);
 const exp=await(await t.request(b,'export')).json();assert.equal(exp.profile.email,'a@example.invalid');assert.equal(exp.profile.preferences.regions[0],'Gorenjska');assert.equal(exp.profile.displayName,'Črt Tekač');
 assert.equal((await t.request(b,'profile',{context:v.context,revision:next.profile.revision,preferences:prefs,contact:{alerts:false,news:false},contactPolicy:cfg.contactPolicy})).status,200);
 const withdrawn=(await(await t.request(a,'profile')).json()).profile;assert.equal(withdrawn.email,null);assert.equal(withdrawn.displayName,'Črt Tekač'); // old client saves preserve the name
 assert.equal((await t.request(b,'profile',{context:v.context,revision:withdrawn.revision,preferences:prefs,contact:{alerts:false,news:false},contactPolicy:cfg.contactPolicy,displayName:null})).status,200);
 assert.equal((await(await t.request(a,'profile')).json()).profile.displayName,null);assert.equal(t.db.prepare('SELECT count(*) n FROM runner_profiles WHERE contact_cipher IS NOT NULL').get().n,0);
 const startWrong=await t.request(a,'start',{...t.startBody,...cfg});const wrongState=new URL((await startWrong.json()).url).searchParams.get('state');const wrong=await t.request(a,'callback&state='+wrongState+'&code=b');assert.match(wrong.headers.get('Location'),/login-failed/);
 assert.equal((await(await t.request(c,'profile')).json()).profile.email,null);assert.equal((await(await t.request(c,'profile')).json()).profile.displayName,'Črt');
 assert.equal((await t.request(a,'track',{kind:'planner'})).status,200);assert.equal((await t.request(a,'track',{kind:'garbage',email:'x'})).status,400);
 assert.equal(t.db.prepare("select total from runner_public_daily where kind='public:feature_planner'").get().total,1);
 assert.equal((await t.request(new Map(),'track',{kind:'planner'})).status,401);
 const aData=await(await t.request(a,'data')).json();assert.equal((await t.request(a,'delete',{context:aData.context,confirm:true})).status,200);assert.equal(t.db.prepare('SELECT count(*) n FROM runner_profiles').get().n,1);
 }finally{t.db.close()}});
test('directory relay is domain-separated and only returns minimal authorised fields; growth stays aggregate',async()=>{const t=setup(),a=new Map();try{
 t.env.STK_RUNNER_PROFILE_ENABLED='true';const secret='growth-fixture-'.repeat(4);t.env.STK_RUNNER_METRICS_SECRET=secret;
 await t.login(a); const stamp=String(Math.floor(Date.now()/1000));
 const signed=purpose=>({'x-stk-metrics-time':stamp,'x-stk-metrics-signature':createHmac('sha256',secret).update(purpose+'\n'+stamp).digest('hex')});
 const route=createPublicAccountRoute();const directory=header=>route(new Request(origin+'/api/runner-account?action=directory&offset=0',{method:'POST',headers:header}),t.env);
 assert.equal((await directory(signed('stk-runner-metrics-v1'))).status,403);
 const r=await directory(signed('stk-runner-directory-v1:0'));assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'private, no-store');const d=await r.json();assert.equal(d.accounts.length,1);assert.deepEqual(Object.keys(d.accounts[0]).sort(),['accountEmail','active','alerts','created','displayName','email','id','news']);
 assert.equal(d.accounts[0].email,null);assert.equal(d.accounts[0].accountEmail,'a@example.invalid');assert.equal(d.accounts[0].displayName,'Črt');assert.equal(d.accounts[0].news,false);assert(!JSON.stringify(d).includes('subject_hash'));
 t.db.prepare('UPDATE runner_accounts SET policy_version=?').run('2027-01-01-v2');const legacy=await(await directory(signed('stk-runner-directory-v1:0'))).json();assert.equal(legacy.accounts[0].displayName,null);
 const m=await route(new Request(origin+'/api/runner-account?action=metrics',{method:'POST',headers:signed('stk-runner-metrics-v1')}),t.env);assert.equal(m.status,200);const metrics=await m.json();assert.equal(metrics.growth.accounts,1);assert.equal(metrics.growth.active7,1);assert.equal(metrics.growth.contacts,0);assert.equal(metrics.growth.account_contacts,1);assert(!JSON.stringify(metrics).includes(d.accounts[0].id));
 t.db.prepare('UPDATE runner_account_identity SET email_cipher=NULL,email_opt_out=1').run();const zero=await(await route(new Request(origin+'/api/runner-account?action=metrics',{method:'POST',headers:signed('stk-runner-metrics-v1')}),t.env)).json();assert.equal(zero.growth.account_contacts,0);assert.equal(zero.growth.contacts,0);
 }finally{t.db.close()}});

const nameChoice='2027-01-01-name-v1';
const goalPrefs={version:1,distanceBuckets:[],surfaceCategories:[],regions:[],familyFriendly:false,active:false};
async function chosenLogin(t,jar,code,extra={}){const r=await t.request(jar,'start',{...t.startBody,...extra});assert.equal(r.status,200);const state=new URL((await r.json()).url).searchParams.get('state');const cb=await t.request(jar,'callback&state='+state+'&code='+code);assert.match(cb.headers.get('Location'),/account=ready/);}
test('optional first name uses explicit profile scope and verified Google given name only',async()=>{
 const provider=googleProvider('client','secret');const fields={state:'state',nonce:'nonce',challenge:'challenge',redirect:'https://example.invalid'};for(const [extra,scope] of [[{},'openid'],[{contact:true},'openid email'],[{givenName:true},'openid profile'],[{contact:true,givenName:true},'openid email profile']])assert.equal(new URL(await provider.authorize({...fields,...extra})).searchParams.get('scope'),scope);
 const {privateKey,publicKey}=await generateKeyPair('RS256');const key=async()=>publicKey;const token=await new SignJWT({nonce:'nonce',given_name:'Črt',family_name:'Secret',picture:'https://example.invalid/photo',email:'fixture@example.invalid',email_verified:true}).setProtectedHeader({alg:'RS256'}).setIssuer('https://accounts.google.com').setAudience('client').setSubject('subject').setIssuedAt().setExpirationTime('5m').sign(privateKey);
 const claims=await verifyGoogleClaims(token,'client','nonce',key);await assert.rejects(verifyGoogleClaims(token,'wrong','nonce',key));await assert.rejects(verifyGoogleClaims(token,'client','wrong',key));
 assert.equal(googleIdentityFromClaims(claims,'openid profile',false,false),'subject');assert.deepEqual(googleIdentityFromClaims(claims,'openid https://www.googleapis.com/auth/userinfo.profile',false,true),{subject:'subject',givenName:'Črt'});assert.deepEqual(googleIdentityFromClaims(claims,'openid',false,true),{subject:'subject'});assert.deepEqual(googleIdentityFromClaims(claims,undefined,false,true),{subject:'subject'});assert.deepEqual(googleIdentityFromClaims({...claims,given_name:'<script>'},'profile',false,true),{subject:'subject'});assert.deepEqual(googleIdentityFromClaims(claims,'openid email',true,false),{subject:'subject',email:'fixture@example.invalid'});
});
test('automatic first name initializes new account only; saves, explicit clear, missing and invalid claims preserved',async()=>{const t=setup(),a=new Map(),b=new Map(),c=new Map();try{
 assert.equal((await t.request(a,'start',{...t.startBody,nameChoice})).status,400);t.env.STK_RUNNER_PROFILE_ENABLED='true';assert.equal((await t.request(a,'start',{...t.startBody,nameChoice:'invalid'})).status,400);
 await chosenLogin(t,a,'first',{nameChoice});let p=(await(await t.request(a,'profile')).json()).profile;assert.equal(p.displayName,'Črt');assert.equal(p.email,null);assert.equal(p.alerts,false);assert.equal(p.news,false);
 await chosenLogin(t,b,'ordinary');let ordinary=(await(await t.request(b,'profile')).json()).profile;assert.equal(ordinary.displayName,'Črt');assert.equal(ordinary.accountEmail,'ordinary@example.invalid');assert.equal(ordinary.email,null);assert.equal(ordinary.alerts,false);assert.equal(ordinary.news,false);
 const data=(await(await t.request(a,'data')).json());const body={context:data.context,revision:p.revision,preferences:goalPrefs,contact:{alerts:false,news:false},contactPolicy:'2027-01-01-v3'};assert.equal((await t.request(a,'profile',{...body,displayName:'Moj vzdevek'})).status,200);
 await chosenLogin(t,c,'first',{nameChoice});p=(await(await t.request(c,'profile')).json()).profile;assert.equal(p.displayName,'Moj vzdevek');let cv=(await(await t.request(c,'data')).json());assert.equal((await t.request(c,'profile',{...body,context:cv.context,revision:p.revision,displayName:null})).status,200);
 await chosenLogin(t,new Map(),'first',{nameChoice});assert.equal((await(await t.request(c,'profile')).json()).profile.displayName,null);
 for(const name of ['invalid-name','missing-name']){const j=new Map();await chosenLogin(t,j,name,{nameChoice});assert.equal((await(await t.request(j,'profile')).json()).profile.displayName,null);}
 const both=new Map();await chosenLogin(t,both,'both',{nameChoice,contact:{alerts:true,news:false},contactPolicy:'2027-01-01-v3'});p=(await(await t.request(both,'profile')).json()).profile;assert.equal(p.displayName,'Črt');assert.equal(p.email,'both@example.invalid');assert.equal(p.alerts,true);assert.equal(p.news,false);
 }finally{t.db.close()}});
test('season goals are private by edition, validated, CAS protected, survive legacy profile save and export, clear and delete',async()=>{const t=setup(),a=new Map(),b=new Map(),c=new Map();try{
 t.env.STK_RUNNER_PROFILE_ENABLED='true';await t.login(a);await t.login(b);await t.login(c,'other');
 const d=(await(await t.request(a,'data')).json());const bd=(await(await t.request(b,'data')).json());const p=(await(await t.request(a,'profile')).json()).profile;assert.deepEqual(p.seasonGoals,{});
 const body={context:d.context,revision:p.revision,preferences:goalPrefs,contact:{alerts:false,news:false},contactPolicy:'2027-01-01-v3'};
 for(const goals of [null,[],{'2025':1},{'2028':1},{'2026':0},{'2026':201},{'2027':1.2},{'2027':'5'}])assert.equal((await t.request(a,'profile',{...body,seasonGoals:goals})).status,400);
 const goals={'2026':12,'2027':24};assert.equal((await t.request(a,'profile',{...body,seasonGoals:goals})).status,200);
 assert.equal((await t.request(b,'profile',{...body,context:bd.context,seasonGoals:{'2027':99}})).status,409);
 let newer=(await(await t.request(b,'profile')).json()).profile;assert.deepEqual(newer.seasonGoals,goals);assert.deepEqual((await(await t.request(c,'profile')).json()).profile.seasonGoals,{});
 assert.equal((await t.request(b,'profile',{...body,context:bd.context,revision:newer.revision,displayName:'Tekač'})).status,200);newer=(await(await t.request(a,'profile')).json()).profile;assert.deepEqual(newer.seasonGoals,goals);assert.equal(newer.displayName,'Tekač');
 assert.deepEqual((await(await t.request(a,'export')).json()).profile.seasonGoals,goals);
 assert.equal((await t.request(a,'profile',{...body,revision:newer.revision,seasonGoals:{'2027':24}})).status,200);newer=(await(await t.request(a,'profile')).json()).profile;assert.deepEqual(newer.seasonGoals,{'2027':24});
 assert.equal((await t.request(a,'profile',{...body,revision:newer.revision,seasonGoals:{}})).status,200);assert.deepEqual((await(await t.request(a,'profile')).json()).profile.seasonGoals,{});
 assert.equal((await t.request(a,'delete',{context:d.context,confirm:true})).status,200);assert.equal(t.db.prepare('select count(*) n from runner_profiles').get().n,1);
 }finally{t.db.close()}});

test('detailed Moj STK feature relay accepts fixed anonymous member codes and reports separate UTC windows',async()=>{const t=setup(),a=new Map();try{
 t.env.STK_RUNNER_PROFILE_ENABLED='true';const secret='detailed-aggregate-fixture-'.repeat(3);t.env.STK_RUNNER_METRICS_SECRET=secret;
 await t.login(a);const {RUNNER_DETAIL_FEATURES}=await import('../../.cache/account-test/src/account/runner-feature-contract.js');
 assert.equal(RUNNER_DETAIL_FEATURES.length,11);
 for(const kind of RUNNER_DETAIL_FEATURES)assert.equal((await t.request(a,'track',{kind})).status,kind==='feedback_form_open'?429:200);
 assert.equal((await t.request(a,'track',{kind:'planner_preview_generated',race:'private'})).status,400);
 assert.equal((await t.request(a,'track',{kind:'anything_private'})).status,429);
 assert.equal((await t.request(new Map(),'track',{kind:'season_result_added'})).status,401);
 assert.equal((await t.request(a,'track',{kind:'planner_plan_applied'},{env:{...t.env,STK_RUNNER_PROFILE_ENABLED:'false'}})).status,429);
 assert.equal((await t.request(a,'track',{kind:'planner'})).status,200);
 const day=Math.floor(Date.now()/86400000),insert=t.db.prepare('INSERT INTO runner_public_daily(day,kind,total) VALUES(?,?,?)');
 insert.run(day-5,'public:feature_planner_plan_applied',3);
 insert.run(day-21,'public:feature_planner_plan_applied',4);
 insert.run(day,'stage:feature_planner_plan_applied',99);
 const schema=t.db.prepare('PRAGMA table_info(runner_public_daily)').all().map(row=>row.name);assert.deepEqual(schema,['day','kind','total']);
 const stamp=String(Math.floor(Date.now()/1000)),signature=createHmac('sha256',secret).update('stk-runner-metrics-v1\n'+stamp).digest('hex');
 const route=createPublicAccountRoute(), response=await route(new Request(origin+'/api/runner-account?action=metrics',{method:'POST',headers:{'x-stk-metrics-time':stamp,'x-stk-metrics-signature':signature}}),t.env);
 assert.equal(response.status,200);const payload=await response.json();const g=payload.growth;
 assert.deepEqual(g.featuresToday,[{kind:'planner',total:1}]);assert.deepEqual(g.featuresSeven,[]);assert.deepEqual(g.features,[]);
 assert.equal(g.featureDetails.version,1);assert.equal(g.featureDetails.today.length,10);assert(g.featureDetails.today.every(x=>x.total===1));
 assert.deepEqual(g.featureDetails.seven,[{kind:'planner_plan_applied',total:3}]);assert.deepEqual(g.featureDetails.thirty,[{kind:'planner_plan_applied',total:7}]);
 assert(!JSON.stringify(g.featureDetails).includes('private'));assert(!JSON.stringify(g.featureDetails).includes('account_id'));
 }finally{t.db.close()}});

test('account support email is encrypted, separate from consent, exportable and removed persistently',async()=>{const t=setup(),a=new Map(),b=new Map();try{t.env.STK_RUNNER_PROFILE_ENABLED='true';await t.login(a);let p=(await(await t.request(a,'profile')).json()).profile;assert.equal(p.accountEmail,'a@example.invalid');assert.equal(p.email,null);assert.equal(p.alerts,false);assert.equal(p.news,false);assert(!JSON.stringify(t.db.prepare('select * from runner_account_identity').all()).includes('a@example.invalid'));const d=(await(await t.request(a,'data')).json());assert.equal((await t.request(new Map(),'remove-account-email',{context:d.context,confirm:true})).status,401);assert.equal((await t.request(a,'remove-account-email',{context:'wrong',confirm:true})).status,409);assert.equal((await t.request(a,'remove-account-email',{context:d.context,confirm:true})).status,200);p=(await(await t.request(a,'profile')).json()).profile;assert.equal(p.accountEmail,null);assert.equal(p.accountEmailOptOut,true);await t.login(b);p=(await(await t.request(b,'profile')).json()).profile;assert.equal(p.accountEmail,null);assert.equal(p.accountEmailOptOut,true);assert.equal(p.email,null);assert.equal(p.news,false);const e=(await(await t.request(b,'export')).json()).profile;assert.equal(e.accountEmail,null);assert.equal(e.accountEmailOptOut,true);const bd=(await(await t.request(b,'data')).json());assert.equal((await t.request(b,'delete',{context:bd.context,confirm:true})).status,200);assert.equal(t.db.prepare('select count(*) n from runner_account_identity').get().n,0);}finally{t.db.close()}});


test('audience comparison: server-verified mode, same fixed actions, no session creation or personal payload',async()=>{const t=setup(),guest=new Map(),member=new Map(),hint=new Map([['__Host-stk-runner-hint','1']]);try{
 t.env.STK_RUNNER_PROFILE_ENABLED='true';
 await t.login(member);
 const action='my_races_viewed';
 assert.equal((await t.request(guest,'audience',{kind:action,mode:'guest'})).status,200);
 assert.equal(guest.size,0);
 assert.equal((await t.request(member,'audience',{kind:action,mode:'signed_in'})).status,200);
 assert.equal((await t.request(hint,'audience',{kind:action,mode:'signed_in'})).status,200);
 assert.equal((await t.request(member,'audience',{kind:action,mode:'guest'})).status,200);
 assert.equal((await t.request(guest,'audience',{kind:'season_plan_saved',mode:'guest'})).status,200);
 assert.equal((await t.request(guest,'audience',{kind:'race_saved',mode:'guest'})).status,400);
 assert.equal((await t.request(guest,'audience',{kind:action,mode:'guest',race:'private'})).status,400);
 assert.equal((await t.request(guest,'audience',{kind:action,mode:'guest'},{headers:{Origin:'https://evil.invalid'}})).status,403);
 assert.equal(t.db.prepare('select count(*) n from runner_accounts').get().n,1);
 assert.equal(t.db.prepare('select count(*) n from runner_sessions').get().n,1);
 const rows=t.db.prepare("select kind,total from runner_public_daily where kind like 'public:audience_%' order by kind").all();
 assert.deepEqual(rows.map(x=>[x.kind,x.total]),[['public:audience_guest_my_races_viewed',1],['public:audience_guest_season_plan_saved',1],['public:audience_signed_in_my_races_viewed',1],['public:audience_unknown_my_races_viewed',2]]);
 assert(t.db.prepare("select rate_key from runner_public_rate where kind='audience-ip'").all().every(x=>!x.rate_key.includes('192.0.2.10')));
 const secret='metrics-audience-'.repeat(4),stamp=String(Math.floor(Date.now()/1000)),signature=createHmac('sha256',secret).update('stk-runner-metrics-v1\n'+stamp).digest('hex');
 const route=createPublicAccountRoute(), response=await route(new Request(origin+'/api/runner-account?action=metrics',{method:'POST',headers:{'x-stk-metrics-time':stamp,'x-stk-metrics-signature':signature}}),{...t.env,STK_RUNNER_METRICS_SECRET:secret});
 assert.equal(response.status,200);const metric=(await response.json()).audience;
 assert.equal(metric.version,1);assert.deepEqual(metric.today.find(x=>x.action===action),{action,guest:1,signed_in:1,unknown:2});
 assert.equal(metric.today.find(x=>x.action==='season_plan_saved').guest,1);
 assert(metric.seven.every(x=>x.guest===0&&x.signed_in===0&&x.unknown===0));
 }finally{t.db.close()}});
