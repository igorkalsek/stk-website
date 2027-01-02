import {FEEDBACK_POLICY_VERSION,FEEDBACK_ADMIN_NOTICE_VERSION} from '../../feedback/contract.js';
import {FeedbackStore} from '../feedback/store.js';
import {isRunnerDetailFeature} from '../../account/runner-feature-contract.js';
import {ProfileStore} from './profile.js';
import {parseContactChoices,PROFILE_CONSENT_VERSION,PROFILE_NAME_CHOICE_VERSION} from '../../account/runner-profile-contract.js';
import {createAccountHandler,type PublicAccountPolicy} from './handler.js';
import {AccountStore,type Database} from './store.js';
import {runnerMetricsRoute} from './metrics.js';
import {googleProvider,type Provider} from './google.js';
import {EmailLogin,resendLoginSender,type LoginSender} from './email-login.js';
import {DirectoryStore,directoryGrantEnabled} from './directory.js';

import {PUBLIC_ACCOUNT_ORIGIN,PUBLIC_POLICY_VERSION,EMAIL_LOGIN_POLICY_VERSION} from '../../account/account-public-config.js';
export {PUBLIC_ACCOUNT_ORIGIN,PUBLIC_POLICY_VERSION};
export type PublicAccountEnv={STK_RUNNER_DIRECTORY_ENABLED?:string;STK_RUNNER_DIRECTORY_SCHEMA_READY?:string;STK_RUNNER_DIRECTORY_POLICY_APPROVED?:string;STK_RUNNER_EMAIL_LOGIN_ENABLED?:string;STK_RUNNER_EMAIL_SCHEMA_READY?:string;STK_RUNNER_EMAIL_POLICY_APPROVED?:string;STK_RESEND_API_KEY?:string;STK_RESEND_FROM?:string;STK_RUNNER_ACCOUNT_ENABLED?:string;STK_RUNNER_REGISTRATION_ENABLED?:string;
 STK_RUNNER_PUBLIC_DB?:Database;STK_RUNNER_GOOGLE_CLIENT_ID?:string;STK_RUNNER_GOOGLE_CLIENT_SECRET?:string;
 STK_RUNNER_SUBJECT_SECRET?:string;STK_RUNNER_RATE_SECRET?:string;STK_RUNNER_ACCESS_MODE?:string;STK_RUNNER_STAGE_IDENTITY_KEY?:string;STK_RUNNER_STAGE_SUBJECT_HASHES?:string;STK_TURNSTILE_SECRET_KEY?:string;STK_RUNNER_POLICY_APPROVED?:string;STK_RUNNER_METRICS_SECRET?:string;STK_RUNNER_PROFILE_ENABLED?:string;STK_FEEDBACK_STORAGE_READY?:string;STK_FEEDBACK_COLLECT?:string;STK_FEEDBACK_POLICY_APPROVED?:string;STK_FEEDBACK_SUMMARIES?:string;STK_FEEDBACK_PUBLIC_POLICY_APPROVED?:string;STK_FEEDBACK_ADMIN_SCHEMA_READY?:string;STK_FEEDBACK_ADMIN_POLICY_APPROVED?:string;STK_FEEDBACK_TELEMETRY_ENABLED?:string;STK_FEEDBACK_UX_SCHEMA_READY?:string;STK_FEEDBACK_UX_POLICY_APPROVED?:string};
type TurnstileResponse={success?:boolean;hostname?:string;action?:string;challenge_ts?:string;'error-codes'?:string[]};
type Dependencies={emailSender?:LoginSender;provider?:Provider;now?:()=>number;verify?: (token:string,secret:string)=>Promise<TurnstileResponse>};
const invalidTestKeys=new Set(['1x0000000000000000000000000000000AA','2x0000000000000000000000000000000AA','3x0000000000000000000000000000000AA']);
const headers={'Cache-Control':'private, no-store','Pragma':'no-cache','Content-Type':'application/json; charset=utf-8','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const reply=(status:number,code:string)=>new Response(JSON.stringify({ok:false,code}),{status,headers:{...headers,...(status===429?{'Retry-After':'60'}:{})}});
async function verifyTurnstile(token:string,secret:string):Promise<TurnstileResponse>{
 const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret,response:token}),signal:AbortSignal.timeout(5000),redirect:'error'});
 if(!response.ok)throw Error('verification unavailable');return response.json();
}
const digest=async(secret:string,data:string)=>{const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);const b=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(data)));return btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');};
function policy(db:Database,env:PublicAccountEnv,verify:NonNullable<Dependencies['verify']>):PublicAccountPolicy{
 const rateKey=env.STK_RUNNER_RATE_SECRET!;
 const q=(sql:string,...args:unknown[])=>db.prepare(sql).bind(...args);
 const day=(now:number)=>Math.floor(now/86400);
 async function limit(kind:string,identity:string,now:number,span:number,cap:number){
  const bucket=Math.floor(now/span);
  const x=await q('INSERT INTO runner_public_rate(kind,bucket,rate_key,hits,expires_at) VALUES(?,?,?,1,?) ON CONFLICT(kind,bucket,rate_key) DO UPDATE SET hits=hits+1 WHERE hits<? RETURNING hits',kind,bucket,identity,(bucket+1)*span,cap).first<{hits:number}>();return !!x;
 }
 async function count(kind:string,now:number){try{await q('INSERT INTO runner_public_daily(day,kind,total) VALUES(?,?,1) ON CONFLICT(day,kind) DO UPDATE SET total=total+1',day(now),(env.STK_RUNNER_ACCESS_MODE==='public'?'public:':'stage:')+kind).run();}catch{/* aggregate metrics must never break an otherwise committed change */}}
 async function touch(owner:string,now:number){try{await q('UPDATE runner_accounts SET last_active_at=? WHERE account_id=? AND last_active_at<=?',now,owner,now-86400).run();}catch{/* no loss of real user state because of advisory activity tracking */}}
 const loginAllowed=()=>env.STK_RUNNER_REGISTRATION_ENABLED==='true';
 return {
  policyVersion:PUBLIC_POLICY_VERSION,loginAllowed,
  async authorizeStart(request,b,now){
   if(!loginAllowed())return 'unavailable';
   const required=['returnPath','turnstileToken','ageConfirmed','termsAccepted','policyVersion'];
   const contact=Object.hasOwn(b,'contact')||Object.hasOwn(b,'contactPolicy'),name=Object.hasOwn(b,'nameChoice');
   const optionalAllowed=env.STK_RUNNER_PROFILE_ENABLED==='true'&&(!contact||b.contactPolicy===PROFILE_CONSENT_VERSION&&!!parseContactChoices(b.contact))&&(!name||b.nameChoice===PROFILE_NAME_CHOICE_VERSION);
   if(((contact||name)&&!optionalAllowed)||Object.keys(b).some(k=>![...required,'contact','contactPolicy','nameChoice'].includes(k))||!required.every(k=>Object.hasOwn(b,k))||b.ageConfirmed!==true||b.termsAccepted!==true||b.policyVersion!==PUBLIC_POLICY_VERSION||!['/moji-teki/','/en/my-races/'].includes(String(b.returnPath))||typeof b.turnstileToken!=='string'||!b.turnstileToken||b.turnstileToken.length>2048)return 'invalid';
   const ip=request.headers.get('CF-Connecting-IP');if(!ip||ip.length>45||!/^[a-fA-F0-9:.]+$/.test(ip))return 'unavailable';
   let proof:TurnstileResponse;try{proof=await verify(b.turnstileToken,env.STK_TURNSTILE_SECRET_KEY!);}catch{return 'unavailable';}
   const age=now*1000-Date.parse(proof.challenge_ts||'');if(proof.success!==true||proof.hostname!=='tekaski-koledar.si'||proof.action!=='runner-account-start'||!Number.isFinite(age)||age < -30000||age > 300000)return 'invalid';
   const identity=await digest(rateKey,'start:'+Math.floor(now/600)+':'+ip);
   if(!await limit('start-ip',identity,now,600,10)||!await limit('start-daily','all',now,86400,2000)){await count('rate_limited',now);return 'limited';}
   await q('DELETE FROM runner_public_rate WHERE expires_at<=?',now).run();
   // Only coarse non-identifying statistics; no user-level event stream.
   await q('DELETE FROM runner_public_daily WHERE day<?',day(now)-90).run();
   return 'ok';
  },
  async authorizeFeedbackWrite(owner,now){
   // Dedicated limits do not consume the normal My Races mutation quota.
   const short=await digest(rateKey,'feedback:10m:'+Math.floor(now/600)+':'+owner);
   const daily=await digest(rateKey,'feedback:day:'+Math.floor(now/86400)+':'+owner);
   if(!await limit('feedback-10m',short,now,600,5))return 600-now%600;
   if(!await limit('feedback-day',daily,now,86400,20))return 86400-now%86400;
   await q("DELETE FROM runner_public_rate WHERE kind LIKE 'feedback-%' AND expires_at<=?",now).run();
   return 0;
  },
  async authorizeWrite(owner,now){
   const identity=await digest(rateKey,'write:'+Math.floor(now/60)+':'+owner);
   const ok=await limit('write-account',identity,now,60,30)&&await limit('write-daily','all',now,86400,10000);
   if(!ok)await count('rate_limited',now);return ok;
  },
  async onLogin(owner,created,now,recordPolicy=true){
   if(recordPolicy)await q('UPDATE runner_accounts SET last_active_at=?,policy_version=?,policy_seen_at=? WHERE account_id=?',now,PUBLIC_POLICY_VERSION,now,owner).run();else await touch(owner,now);
   await count(created?'registration':'sign_in',now);
  },
  onActivity:touch,
  async track(owner,kind,now){
   if(kind==='feedback_form_open'&&(env.STK_FEEDBACK_STORAGE_READY!=='true'||env.STK_FEEDBACK_COLLECT!=='true'||env.STK_FEEDBACK_POLICY_APPROVED!==FEEDBACK_POLICY_VERSION))return false;
   if(env.STK_RUNNER_PROFILE_ENABLED!=='true'||(!['my_races','season','achievements','planner','results','race_day','preferences','registration_link','calendar','groups','search','profile_view'].includes(kind)&&!isRunnerDetailFeature(kind)))return false;
   const identity=await digest(rateKey,'track:'+Math.floor(now/60)+':'+owner);
   if(!await limit('feature-account',identity,now,60,30)||!await limit('feature-daily','all',now,86400,5000))return false;
   await count('feature_'+kind,now);return true;
  },
  async trackAudience(request,kind,mode,now){
   // Use the existing short-lived abuse limiter; no raw IP, account identifier or event-level row.
   if(env.STK_RUNNER_ACCESS_MODE!=='public'||env.STK_RUNNER_PROFILE_ENABLED!=='true')return false;
   const ip=request.headers.get('CF-Connecting-IP');if(!ip||ip.length>45||!/^[a-fA-F0-9:.]+$/.test(ip))return false;
   const identity=await digest(rateKey,'audience:'+Math.floor(now/60)+':'+ip);
   await q("DELETE FROM runner_public_rate WHERE kind LIKE 'audience-%' AND expires_at<=?",now).run();
   if(!await limit('audience-ip',identity,now,60,30)||!await limit('audience-daily','all',now,86400,5000))return false;
   await q("DELETE FROM runner_public_daily WHERE kind LIKE 'public:audience_%' AND day<?",day(now)-90).run();
   await q('INSERT INTO runner_public_daily(day,kind,total) VALUES(?,?,1) ON CONFLICT(day,kind) DO UPDATE SET total=total+1',day(now),'public:audience_'+mode+'_'+kind).run();return true;
  },
  async trackFeedbackPrompt(request,kind,now){
   // No session, account identifier, race identity, URL or other attributes.
   if(env.STK_RUNNER_ACCESS_MODE!=='public'||env.STK_FEEDBACK_TELEMETRY_ENABLED!=='true'||env.STK_FEEDBACK_ADMIN_SCHEMA_READY!=='true'||env.STK_FEEDBACK_COLLECT!=='true'||env.STK_FEEDBACK_POLICY_APPROVED!==FEEDBACK_POLICY_VERSION)return false;
   const ip=request.headers.get('CF-Connecting-IP');if(!ip||ip.length>45||!/^[a-fA-F0-9:.]+$/.test(ip))return false;
   const identity=await digest(rateKey,'feedback-prompt:'+Math.floor(now/60)+':'+ip);
   if(!await limit('feedback-prompt-ip',identity,now,60,10)||!await limit('feedback-prompt-daily','all',now,86400,5000))return false;
   await q("DELETE FROM runner_public_rate WHERE kind LIKE 'feedback-prompt-%' AND expires_at<=?",now).run();
   await q("DELETE FROM runner_public_daily WHERE kind IN ('public:feedback_impressions','public:feedback_clicks','public:feedback_submitted') AND day<?",day(now)-90).run();
   await count(kind==='impression'?'feedback_impressions':'feedback_clicks',now);return true;
  },
  async onOutcome(kind,now){await count(kind,now)}
 };
}
function equalHash(a:string,b:string){if(a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
export function createPublicAccountRoute(deps:Dependencies={}){
 return async(request:Request,env:PublicAccountEnv)=>{
  // No pages.dev, alternate domain, workers.dev, unconfigured flags or preview activation.
  const url=new URL(request.url);
  if(url.origin!==PUBLIC_ACCOUNT_ORIGIN||url.pathname!=='/api/runner-account'||env.STK_RUNNER_ACCOUNT_ENABLED!=='true')return reply(404,'disabled');
  if(['metrics','directory','directory-v2','feedback-admin'].includes(url.searchParams.get('action')||''))return runnerMetricsRoute(request,env);
  const db=env.STK_RUNNER_PUBLIC_DB,client=env.STK_RUNNER_GOOGLE_CLIENT_ID,secret=env.STK_RUNNER_GOOGLE_CLIENT_SECRET,key=env.STK_RUNNER_SUBJECT_SECRET,rate=env.STK_RUNNER_RATE_SECRET,turn=env.STK_TURNSTILE_SECRET_KEY;
  if(!db||!client||!secret||!key||key.length<32||!rate||rate.length<32||key===rate||!turn||invalidTestKeys.has(turn)||env.STK_RUNNER_POLICY_APPROVED!==PUBLIC_POLICY_VERSION)return reply(503,'unavailable');
  const mode=env.STK_RUNNER_ACCESS_MODE;
  if(mode!=='owner-staging'&&mode!=='public')return reply(503,'unavailable');
  const stageKey=env.STK_RUNNER_STAGE_IDENTITY_KEY,stageHashes=env.STK_RUNNER_STAGE_SUBJECT_HASHES?.split(',')||[];
  if(mode==='owner-staging'&&(!stageKey||stageKey.length<32||stageKey===key||stageKey===rate||!stageHashes.length||stageHashes.length>5||stageHashes.some(x=>!/^[A-Za-z0-9_-]{43}$/.test(x))))return reply(503,'unavailable');
  if(mode==='public'&&(stageKey||stageHashes.length))return reply(503,'unavailable');
  const rawProvider=deps.provider||googleProvider(client,secret);
  // Before public launch only the explicitly verified test identities can receive a session.
  const provider:Provider=mode==='owner-staging'?{authorize:x=>rawProvider.authorize(x),async exchange(x){const identity=await rawProvider.exchange(x);const subject=typeof identity==='string'?identity:identity.subject;const proof=await digest(stageKey!,'google:'+subject);if(!stageHashes.some(v=>equalHash(v,proof)))throw Error('test identity not allowed');return identity;}}:rawProvider;
  const action=url.searchParams.get('action')||'session';
  // This flag never enables preview/owner-staging access or changes Google sign-in.
  const emailEnabled=mode==='public'&&env.STK_RUNNER_EMAIL_LOGIN_ENABLED==='true'&&env.STK_RUNNER_EMAIL_SCHEMA_READY==='true'&&env.STK_RUNNER_EMAIL_POLICY_APPROVED===EMAIL_LOGIN_POLICY_VERSION&&!!(deps.emailSender||(env.STK_RESEND_API_KEY&&env.STK_RESEND_FROM));
  const emailLogin=emailEnabled?new EmailLogin(db,key,rate,deps.emailSender||resendLoginSender(env.STK_RESEND_API_KEY!,env.STK_RESEND_FROM!),PUBLIC_ACCOUNT_ORIGIN):undefined;
  const emailLoginMetadata=env.STK_RUNNER_EMAIL_SCHEMA_READY==='true'?emailLogin||new EmailLogin(db,key,rate,async()=>{throw Error('disabled')},PUBLIC_ACCOUNT_ORIGIN):undefined;
  if(action.startsWith('email-')&&!emailLogin&&!(['email-status','email-unlink'].includes(action)&&emailLoginMetadata))return reply(404,'disabled');
  const feedback=env.STK_FEEDBACK_STORAGE_READY==='true'?new FeedbackStore(db,env.STK_FEEDBACK_COLLECT==='true'&&env.STK_FEEDBACK_POLICY_APPROVED===FEEDBACK_POLICY_VERSION,env.STK_FEEDBACK_UX_SCHEMA_READY!=='true'&&env.STK_FEEDBACK_SUMMARIES==='true'&&env.STK_FEEDBACK_POLICY_APPROVED===FEEDBACK_POLICY_VERSION&&env.STK_FEEDBACK_PUBLIC_POLICY_APPROVED===FEEDBACK_POLICY_VERSION,env.STK_FEEDBACK_ADMIN_SCHEMA_READY==='true',env.STK_FEEDBACK_ADMIN_POLICY_APPROVED===FEEDBACK_ADMIN_NOTICE_VERSION,env.STK_FEEDBACK_UX_SCHEMA_READY==='true',env.STK_FEEDBACK_UX_POLICY_APPROVED==='feedback-aggregate-2027-v1'):undefined;
  // Rights (status/export/withdraw) remain available while grant/read flags are paused.
  const directory=mode==='public'&&env.STK_RUNNER_DIRECTORY_SCHEMA_READY==='true'?new DirectoryStore(db,key,directoryGrantEnabled(env),false):undefined;
  if(action.startsWith('directory-notice')&&!directory)return reply(404,'disabled');
  if(action.startsWith('feedback-')&&!feedback)return reply(404,'disabled');
  if(!['session','data','export','callback','start','email-start','email-finish','email-status','email-unlink','email-recovery-generate','import','sync','status','remove','logout','delete','profile','remove-account-email','directory-notice-status','directory-notice-grant','directory-notice-revoke','track','audience','feedback-discovery','feedback-catalog','feedback-mine','feedback-export','feedback-save','feedback-withdraw','feedback-telemetry'].includes(action))return reply(404,'not_found');
  if(url.searchParams.getAll('action').length>1)return reply(400,'invalid_request');
  // Existing sessions use an HttpOnly credential. A UI hint alone is never authentication.
  const handler=createAccountHandler({origin:PUBLIC_ACCOUNT_ORIGIN,store:new AccountStore(db),provider,subjectSecret:key,...(emailLogin?{emailLogin}:{}),...(emailLoginMetadata?{emailLoginMetadata}:{}),...(deps.now?{now:deps.now}:{}),...(directory?{directory}:{}),...(feedback?{feedback}:{}),publicPolicy:policy(db,env,deps.verify||verifyTurnstile),...(env.STK_RUNNER_PROFILE_ENABLED==='true'?{profile:new ProfileStore(db,key)}:{})});
  const response=await handler(request);if(response.status!==429)return response;
  const h=new Headers(response.headers);if(!h.has('Retry-After'))h.set('Retry-After','60');return new Response(response.body,{status:response.status,headers:h});
 };
}
export const publicAccountRoute=createPublicAccountRoute();
