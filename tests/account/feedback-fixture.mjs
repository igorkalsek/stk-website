import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {createPublicAccountRoute,PUBLIC_ACCOUNT_ORIGIN,PUBLIC_POLICY_VERSION} from '../../.cache/account-test/src/server/account/public-account.js';
import {FeedbackStore} from '../../.cache/account-test/src/server/feedback/store.js';
import {FEEDBACK_POLICY_VERSION} from '../../.cache/account-test/src/feedback/contract.js';
const origin=PUBLIC_ACCOUNT_ORIGIN;
const schema=await readFile(new URL('../../src/server/account/schema-public.sql',import.meta.url),'utf8');
const feedbackSchema=await readFile(new URL('../../src/server/feedback/schema-feedback.sql',import.meta.url),'utf8');
export function setup(){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');db.exec(schema);db.exec(feedbackSchema);
 const now=Math.floor(Date.parse('2027-01-01T12:01:00Z')/1000);let clock=now;
 db.prepare("UPDATE feedback_maintenance SET state='ready',run_id='synthetic-initial',checked_at=?,valid_until=?").run(now,now+86400);
 function snapshot(edition,version,identity,courses=[]){
  db.prepare('INSERT INTO feedback_snapshot(edition_uid,snapshot_version,year,master_row,title,event_date,event_place,event_region) VALUES (?,?,?,?,?,?,?,?)').run(edition,version,identity.year,identity.row,identity.title,identity.date,identity.place,identity.region);
  for(const [id,sl,en] of courses)db.prepare('INSERT INTO feedback_course VALUES (?,?,?,?,?)').run(edition,version,id,sl,en);
  db.prepare('UPDATE feedback_snapshot SET sealed=1 WHERE edition_uid=? AND snapshot_version=?').run(edition,version);
 }
 function enroll(edition,version,identity,courses=[],state='open',completed=now-300){
  db.prepare('INSERT INTO feedback_edition(edition_uid,race_id,canonical_date,opens_at,closes_at,verified_at,verified_until,proof_url,completed_at) VALUES (?,?,?,?,?,?,?,?,?)').run(edition,'R'+edition,identity.date,Math.max(now-200,completed),Math.max(now+10000,completed+10000),now-300,Math.max(now+10000,completed+10000),'https://synthetic.invalid/proof',completed);
  snapshot(edition,version,identity,courses);
  db.prepare('UPDATE feedback_edition SET current_snapshot=?,state=? WHERE edition_uid=?').run(version,state,edition);
 }
 const past={year:2026,row:257,date:'2026-11-08',title:'Celjski mali maraton',place:'Celje',region:'Savinjska'};
 enroll('demoA','snap1',past,[['short','6,2 km','6.2 km'],['short2','6,2 km druga proga – sintetično','6.2 km separate course – synthetic']]);
 enroll('demoB','snap2',{year:2027,row:85,date:'2027-11-07',title:'16. Celjski mali maraton 2027',place:'Celje',region:'Savinjska'},[['other','8 km','8 km']],'open',Math.floor(Date.parse('2027-11-08T00:00:00+01:00')/1000));
 enroll('demoC','snap3',{year:2026,row:300,date:'2026-12-01',title:'Synthetic review',place:'Test',region:'Test'},[],'review');
 const api={prepare:sql=>({bind:(...args)=>({first:async()=>db.prepare(sql).get(...args)??null,run:async()=>{const before=Number(db.prepare('SELECT total_changes() n').get().n);db.prepare(sql).run(...args);return{meta:{changes:Number(db.prepare('SELECT total_changes() n').get().n)-before}};}})})};
 const env={STK_RUNNER_ACCOUNT_ENABLED:'true',STK_RUNNER_REGISTRATION_ENABLED:'true',STK_RUNNER_ACCESS_MODE:'public',STK_RUNNER_PUBLIC_DB:api,STK_RUNNER_GOOGLE_CLIENT_ID:'synthetic',STK_RUNNER_GOOGLE_CLIENT_SECRET:'fixture',STK_RUNNER_SUBJECT_SECRET:'s'.repeat(48),STK_RUNNER_RATE_SECRET:'r'.repeat(48),STK_TURNSTILE_SECRET_KEY:'synthetic-no-network',STK_RUNNER_POLICY_APPROVED:PUBLIC_POLICY_VERSION,STK_RUNNER_PROFILE_ENABLED:'true',STK_FEEDBACK_STORAGE_READY:'true',STK_FEEDBACK_COLLECT:'true',STK_FEEDBACK_POLICY_APPROVED:FEEDBACK_POLICY_VERSION,STK_FEEDBACK_SUMMARIES:'true',STK_FEEDBACK_PUBLIC_POLICY_APPROVED:FEEDBACK_POLICY_VERSION};
 const route=createPublicAccountRoute({now:()=>clock,provider:{authorize({state}){return 'https://accounts.google.com/test?state='+state;},exchange:async p=>({subject:p.code})},verify:async()=>({success:true,hostname:'tekaski-koledar.si',action:'runner-account-start',challenge_ts:new Date(clock*1000).toISOString()})});
 const request=async(jar,action,body,options={})=>{const h=new Headers({'CF-Connecting-IP':'192.0.2.10',...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'}),...options.headers});if(jar.size)h.set('Cookie',[...jar.entries()].map(x=>x.join('=')).join('; '));const r=await route(new Request((options.origin||origin)+'/api/runner-account?action='+action,{method:body===undefined?'GET':'POST',headers:h,...(body===undefined?{}:{body:JSON.stringify(body)})}),options.env||env);for(const c of r.headers.getSetCookie()){const m=/^([^=]+)=([^;]*)/.exec(c);if(m){if(!m[2])jar.delete(m[1]);else jar.set(m[1],m[2]);}}return r;};
 async function login(jar,who){const r=await request(jar,'start',{returnPath:'/moji-teki/',turnstileToken:'test-token',ageConfirmed:true,termsAccepted:true,policyVersion:PUBLIC_POLICY_VERSION});assert.equal(r.status,200);const state=new URL((await r.json()).url).searchParams.get('state');const cb=await request(jar,'callback&state='+state+'&code='+who);assert.match(cb.headers.get('Location'),/account=ready/);return (await(await request(jar,'feedback-mine')).json()).context;}
 const catalog=(jar=new Map(),override={},options={})=>request(jar,'feedback-catalog&'+new URLSearchParams({...Object.fromEntries(Object.entries(past).map(([k,v])=>[k,String(v)])),...override}),undefined,options);
 const draft=(context,extra={})=>{const s=db.prepare('SELECT s.* FROM feedback_snapshot s JOIN feedback_edition e ON e.edition_uid=s.edition_uid AND e.current_snapshot=s.snapshot_version WHERE e.edition_uid=?').get(extra.edition||'demoA');const source=s?{year:s.year,row:s.master_row,date:s.event_date,title:s.title,place:s.event_place,region:s.event_region}:past;return {context,source,edition:'demoA',snapshotVersion:'snap1',course:'short',answer:'yes',strength:'course',improve:'markings',policyVersion:FEEDBACK_POLICY_VERSION,declaration:true,consent:true,revision:0,generation:null,createEpoch:0,...extra};};
 function seed(edition='demoA',version='snap1',count=20,yes=14,expiry=now+5000){
  for(let i=0;i<count;i++){const owner='synthetic-'+edition+'-'+i;db.prepare("INSERT INTO runner_accounts(account_id,subject_hash,payload,created_at,updated_at) VALUES (?,?,?,1,1)").run(owner,owner,'{}');
   db.prepare(`INSERT INTO feedback_entry(edition_uid,snapshot_version,account_id,answer,strength,policy_version,generation,revision,created_at,updated_at,expires_at) VALUES (?,?,?,?,?,?,?,1,?,?,?)`).run(edition,version,owner,i<yes?'yes':'no',i<10?'course':null,FEEDBACK_POLICY_VERSION,owner,Math.min(now-100,expiry-500),Math.min(now-100,expiry-500),expiry);}
 }
 const close=edition=>{const latest=db.prepare('SELECT MAX(updated_at) m FROM feedback_entry WHERE edition_uid=?').get(edition).m??clock-1;clock=Math.max(clock,latest+2);return db.prepare("UPDATE feedback_edition SET state='closed',closes_at=? WHERE edition_uid=?").run(clock-1,edition);};
 const version=edition=>db.prepare('SELECT data_version FROM feedback_edition WHERE edition_uid=?').get(edition).data_version;
 const approve=(edition='demoA',snapshot='snap1',expected=version(edition),at=clock)=>new FeedbackStore(api,true,true).approveRelease(edition,snapshot,expected,at);
 return{db,api,env,request,login,catalog,draft,now,route,past,snapshot,enroll,seed,close,version,approve,setNow:n=>{clock=n}};
}
