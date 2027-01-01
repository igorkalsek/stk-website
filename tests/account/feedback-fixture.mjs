import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {createPublicAccountRoute,PUBLIC_ACCOUNT_ORIGIN,PUBLIC_POLICY_VERSION} from '../../.cache/account-test/src/server/account/public-account.js';
import {FEEDBACK_POLICY_VERSION} from '../../.cache/account-test/src/feedback/contract.js';
const origin=PUBLIC_ACCOUNT_ORIGIN;
const schema=await readFile(new URL('../../src/server/account/schema-public.sql',import.meta.url),'utf8');
const feedbackSchema=await readFile(new URL('../../src/server/feedback/schema-feedback.sql',import.meta.url),'utf8');
export function setup(){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');db.exec(schema);db.exec(feedbackSchema);
 const now=Math.floor(Date.now()/1000);
 const ins=db.prepare('INSERT INTO feedback_edition VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
 ins.run('demoA',2026,257,'snap1','Celjski mali maraton','2026-11-08','Celje','Savinjska','open',now-200,now+10000,now+10000);
 ins.run('demoB',2027,257,'snap2','Synthetic next edition','2027-11-08','Celje','Savinjska','open',now+200,now+10000,now+10000);
 ins.run('demoC',2026,300,'snap3','Synthetic review','2026-12-01','Test','Test','review',now-200,now+10000,now+10000);
 db.exec("INSERT INTO feedback_course VALUES ('demoA','short','6 km','6 km'),('demoB','other','8 km','8 km')");
 const api={prepare:sql=>({bind:(...args)=>({first:async()=>db.prepare(sql).get(...args)??null,run:async()=>{const before=Number(db.prepare('SELECT total_changes() n').get().n);db.prepare(sql).run(...args);return{meta:{changes:Number(db.prepare('SELECT total_changes() n').get().n)-before}};}})})};
 const env={STK_RUNNER_ACCOUNT_ENABLED:'true',STK_RUNNER_REGISTRATION_ENABLED:'true',STK_RUNNER_ACCESS_MODE:'public',STK_RUNNER_PUBLIC_DB:api,STK_RUNNER_GOOGLE_CLIENT_ID:'synthetic',STK_RUNNER_GOOGLE_CLIENT_SECRET:'fixture',STK_RUNNER_SUBJECT_SECRET:'s'.repeat(48),STK_RUNNER_RATE_SECRET:'r'.repeat(48),STK_TURNSTILE_SECRET_KEY:'synthetic-no-network',STK_RUNNER_POLICY_APPROVED:PUBLIC_POLICY_VERSION,STK_FEEDBACK_STORAGE_READY:'true',STK_FEEDBACK_COLLECT:'true',STK_FEEDBACK_POLICY_APPROVED:FEEDBACK_POLICY_VERSION,STK_FEEDBACK_SUMMARIES:'true'};
 const route=createPublicAccountRoute({provider:{authorize({state}){return 'https://accounts.google.com/test?state='+state;},exchange:async p=>({subject:p.code})},verify:async()=>({success:true,hostname:'tekaski-koledar.si',action:'runner-account-start',challenge_ts:new Date().toISOString()})});
 const request=async(jar,action,body,options={})=>{const h=new Headers({'CF-Connecting-IP':'192.0.2.10',...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'}),...options.headers});if(jar.size)h.set('Cookie',[...jar.entries()].map(x=>x.join('=')).join('; '));const r=await route(new Request((options.origin||origin)+'/api/runner-account?action='+action,{method:body===undefined?'GET':'POST',headers:h,...(body===undefined?{}:{body:JSON.stringify(body)})}),options.env||env);for(const c of r.headers.getSetCookie()){const m=/^([^=]+)=([^;]*)/.exec(c);if(m){if(!m[2])jar.delete(m[1]);else jar.set(m[1],m[2]);}}return r;};
 async function login(jar,who){const r=await request(jar,'start',{returnPath:'/moji-teki/',turnstileToken:'test-token',ageConfirmed:true,termsAccepted:true,policyVersion:PUBLIC_POLICY_VERSION});assert.equal(r.status,200);const state=new URL((await r.json()).url).searchParams.get('state');const cb=await request(jar,'callback&state='+state+'&code='+who);assert.match(cb.headers.get('Location'),/account=ready/);return (await(await request(jar,'feedback-mine')).json()).context;}
 const catalog=(jar=new Map(),override={},options={})=>request(jar,'feedback-catalog&'+new URLSearchParams({year:'2026',row:'257',date:'2026-11-08',title:'Celjski mali maraton',place:'Celje',region:'Savinjska',...override}),undefined,options);
 const draft=(context,extra={})=>({context,edition:'demoA',snapshotVersion:'snap1',course:'short',answer:'yes',strength:'course',improve:'markings',policyVersion:FEEDBACK_POLICY_VERSION,declaration:true,revision:0,generation:null,...extra});
 return{db,api,env,request,login,catalog,draft,now,route};
}
