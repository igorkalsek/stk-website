import {RUNNER_AUDIENCE_ACTIONS,RUNNER_AUDIENCE_MODES} from '../../account/runner-audience-contract.js';
import {isRunnerDetailFeature} from '../../account/runner-feature-contract.js';
import {feedbackAdminRead} from '../feedback/admin.js';
import {ProfileStore} from './profile.js';
import {DirectoryStore,directoryGrantEnabled} from './directory.js';
import {PUBLIC_ACCOUNT_ORIGIN} from '../../account/account-public-config.js';
import {FEEDBACK_ADMIN_NOTICE_VERSION} from '../../feedback/contract.js';
import type {PublicAccountEnv} from './public-account.js';
const kinds=['registration','sign_in','import','sync','status','remove','delete','conflict','rate_limited'] as const;
type Kind=typeof kinds[number];
const headers={'Cache-Control':'private, no-store','Pragma':'no-cache','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers});
const empty=()=>Object.fromEntries(kinds.map(kind=>[kind,0])) as Record<Kind,number>;
const encode=(bytes:ArrayBuffer)=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
async function validSignature(secret:string,stamp:string,sig:string,now:number,purpose='stk-runner-metrics-v1'){
 if(!/^\d{10}$/.test(stamp)||Math.abs(now-Number(stamp))>60||!/^[a-f0-9]{64}$/.test(sig))return false;
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const expected=encode(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(purpose+'\n'+stamp)));
 let mismatch=0;for(let i=0;i<64;i++)mismatch|=expected.charCodeAt(i)^sig.charCodeAt(i);return mismatch===0;
}
// Dedicated signed server-to-server route, fixed read-only aggregate query, no account records.
// Legacy unprefixed counters and stage:* can never appear in public reports.
export async function runnerMetricsRoute(request:Request,env:PublicAccountEnv,ts=Date.now()){
 const url=new URL(request.url),secret=env.STK_RUNNER_METRICS_SECRET,now=Math.floor(ts/1000);
 const directoryV2=url.searchParams.get('action')==='directory-v2',directory=url.searchParams.get('action')==='directory'||directoryV2,feedbackAdmin=url.searchParams.get('action')==='feedback-admin';const offsetText=url.searchParams.get('offset')||'0';const offset=Number(offsetText);
 if(url.origin!==PUBLIC_ACCOUNT_ORIGIN||request.method!=='POST'||(!directory&&!feedbackAdmin&&url.search!=='?action=metrics')||((directory||feedbackAdmin)&&(!/^\d{1,5}$/.test(offsetText)||offset>10000||offset%50!==0||url.search!=='?action='+(directoryV2?'directory-v2':directory?'directory':'feedback-admin')+'&offset='+offsetText)))return json({status:'invalid'},405);
 if(!secret||secret.length<32||secret===env.STK_RUNNER_SUBJECT_SECRET||secret===env.STK_RUNNER_RATE_SECRET||secret===env.STK_RUNNER_STAGE_IDENTITY_KEY||secret===env.STK_RUNNER_GOOGLE_CLIENT_SECRET)return json({status:'unavailable'},503);
 try{
  if(!await validSignature(secret,request.headers.get('x-stk-metrics-time')||'',request.headers.get('x-stk-metrics-signature')||'',now,directoryV2?'stk-runner-directory-v2:'+offset:directory?'stk-runner-directory-v1:'+offset:feedbackAdmin?'stk-feedback-admin-v1:'+offset:'stk-runner-metrics-v1'))return json({status:'forbidden'},403);
  // Workers can represent a bodyless POST as an empty ReadableStream rather than null.
  // Authenticate first; reject declared/actual data before the fixed aggregate query.
  const length=request.headers.get('content-length');if(length!==null&&length!=='0')return json({status:'invalid'},400);
  if(request.body){const reader=request.body.getReader();try{for(;;){const {done,value}=await reader.read();if(done)break;if(value.byteLength){await reader.cancel();return json({status:'invalid'},400);}}}finally{reader.releaseLock();}}
  if(env.STK_RUNNER_ACCESS_MODE==='owner-staging')return json({status:'not_live'});
  if(env.STK_RUNNER_ACCESS_MODE!=='public'||env.STK_RUNNER_STAGE_IDENTITY_KEY||env.STK_RUNNER_STAGE_SUBJECT_HASHES||!env.STK_RUNNER_PUBLIC_DB)return json({status:'unavailable'},503);
  if(feedbackAdmin)return json(await feedbackAdminRead(env,offset,now));
  if(directory){
   if(directoryV2){if(!directoryGrantEnabled(env)||!env.STK_RUNNER_SUBJECT_SECRET)return json({status:'unavailable'},503);const feedbackAllowed=env.STK_FEEDBACK_STORAGE_READY==='true'&&env.STK_FEEDBACK_ADMIN_SCHEMA_READY==='true'&&env.STK_FEEDBACK_ADMIN_POLICY_APPROVED===FEEDBACK_ADMIN_NOTICE_VERSION;return json({status:'ready',...await new DirectoryStore(env.STK_RUNNER_PUBLIC_DB,env.STK_RUNNER_SUBJECT_SECRET,true,feedbackAllowed).directory(offset,now)});}
   if(env.STK_RUNNER_PROFILE_ENABLED!=='true'||!env.STK_RUNNER_SUBJECT_SECRET)return json({status:'unavailable'},503);
   return json({status:'ready',...await new ProfileStore(env.STK_RUNNER_PUBLIC_DB,env.STK_RUNNER_SUBJECT_SECRET).directory(offset)});
  }
  const day=Math.floor(now/86400),today=empty(),seven=empty(),thirty=empty();
  const x=await env.STK_RUNNER_PUBLIC_DB.prepare("SELECT json_group_array(json_object('day',day,'kind',kind,'total',total)) rows FROM runner_public_daily WHERE day BETWEEN ? AND ? AND kind IN ('public:registration','public:sign_in','public:import','public:sync','public:status','public:remove','public:delete','public:conflict','public:rate_limited')").bind(day-30,day).first<{rows:string}>();
  if(!x)return json({status:'unavailable'},503);
  const rows=JSON.parse(x.rows);if(!Array.isArray(rows)||rows.length>31*kinds.length)return json({status:'unavailable'},503);
  for(const row of rows){const kind=typeof row.kind==='string'?row.kind.slice(7):'';if(!kinds.includes(kind as Kind)||!Number.isSafeInteger(row.day)||row.day<day-30||row.day>day||!Number.isSafeInteger(row.total)||row.total<1)return json({status:'unavailable'},503);const k=kind as Kind;if(row.day===day)today[k]+=row.total;else{thirty[k]+=row.total;if(row.day>=day-7)seven[k]+=row.total;}}
  let audience:unknown;
  if(env.STK_RUNNER_PROFILE_ENABLED==='true'){
   try{
    const keys=RUNNER_AUDIENCE_ACTIONS.flatMap(action=>RUNNER_AUDIENCE_MODES.map(mode=>({action,mode,key:'public:audience_'+mode+'_'+action})));
    const sql="SELECT json_group_array(json_object('kind',kind,'day',day,'total',total)) rows FROM runner_public_daily WHERE day BETWEEN ? AND ? AND kind IN ("+keys.map(()=>'?').join(',')+")";
    const q=await env.STK_RUNNER_PUBLIC_DB.prepare(sql).bind(day-90,day,...keys.map(k=>k.key)).first<{rows:string}>();
    if(q){
     const rows=JSON.parse(q.rows) as {kind:string;day:number;total:number}[];
     if(!Array.isArray(rows)||rows.length>91*keys.length||rows.some(v=>!keys.some(k=>k.key===v.kind)||!Number.isSafeInteger(v.day)||v.day<day-90||v.day>day||!Number.isSafeInteger(v.total)||v.total<1))throw Error('invalid aggregate');
     const summarize=(from:number,to:number)=>RUNNER_AUDIENCE_ACTIONS.map(action=>({action,...Object.fromEntries(keys.filter(k=>k.action===action).map(k=>[k.mode,rows.filter(r=>r.kind===k.key&&r.day>=from&&r.day<=to).reduce((sum,r)=>sum+r.total,0)]))}));
     const firstEventDate=rows.length?new Date(Math.min(...rows.map(r=>r.day))*86400000).toISOString().slice(0,10):null;
     audience={version:1,firstEventDate,today:summarize(day,day),seven:summarize(day-7,day-1),thirty:summarize(day-30,day-1)};
    }
   }catch{/* Separate comparison must not make existing account aggregates unavailable. */}
  }
  let growth:unknown;
  if(env.STK_RUNNER_PROFILE_ENABLED==='true'){
   try{
    const db=env.STK_RUNNER_PUBLIC_DB;
    const c=await db.prepare("SELECT COUNT(*) accounts,COALESCE(SUM(last_active_at>=?),0) active7,COALESCE(SUM(last_active_at>=?),0) active30,COALESCE(SUM(last_active_at>0 AND created_at<last_active_at-86400),0) returned,COALESCE(SUM(json_array_length(payload,'$.races')>0),0) with_saved FROM runner_accounts").bind(now-7*86400,now-30*86400).first<Record<string,number>>();
    const p=await db.prepare("SELECT COALESCE(SUM(json_extract(preferences,'$.active')=1),0) preferences,COALESCE(SUM(contact_cipher IS NOT NULL),0) contacts,COALESCE(SUM(alerts),0) alerts,COALESCE(SUM(news),0) news FROM runner_profiles WHERE json_extract(preferences,'$.active')=1 OR contact_cipher IS NOT NULL").bind().first<Record<string,number>>();
    let accountContacts:number|undefined;
    try{const id=await db.prepare('SELECT COUNT(*) n FROM runner_account_identity i INNER JOIN runner_accounts a USING(account_id) WHERE i.email_cipher IS NOT NULL AND i.email_opt_out=0').bind().first<{n:number}>();if(id&&Number.isSafeInteger(id.n)&&id.n>=0)accountContacts=id.n;}catch{/* Optional aggregate; existing metrics remain available. */}
    const featureRows=await db.prepare("SELECT json_group_array(json_object('kind',kind,'day',day,'total',total)) rows FROM (SELECT substr(kind,16) kind,day,total FROM runner_public_daily WHERE day BETWEEN ? AND ? AND kind LIKE 'public:feature_%')").bind(day-30,day).first<{rows:string}>();
    const featureData=JSON.parse(featureRows?.rows||'[]') as {kind:string;day:number;total:number}[];
    // Keep new detailed codes in a separately versioned field so deployed older
    // Admin clients continue to read existing aggregates during rollout.
    const summarize=(from:number,to:number,detail=false)=>{const map=new Map<string,number>();for(const v of featureData)if(v.day>=from&&v.day<=to&&isRunnerDetailFeature(v.kind)===detail)map.set(v.kind,(map.get(v.kind)||0)+v.total);return [...map].map(([kind,total])=>({kind,total})).sort((a,b)=>b.total-a.total);};
    // Count only canonical edition identifiers, never member-supplied names or individual histories. Suppress small cells.
    const popular=await db.prepare("SELECT json_group_array(json_object('year',year,'id',id,'date',date,'total',total)) rows FROM (SELECT json_extract(r.value,'$.year') year,lower(json_extract(r.value,'$.eventId')) id,json_extract(r.value,'$.date') date,COUNT(DISTINCT a.account_id) total FROM runner_accounts a,json_each(a.payload,'$.races') r WHERE json_extract(r.value,'$.eventId') GLOB '[Rr][0-9][0-9][0-9][0-9][0-9][0-9]' AND json_extract(r.value,'$.year') GLOB '20[0-9][0-9]' GROUP BY json_extract(r.value,'$.year'),lower(json_extract(r.value,'$.eventId')),json_extract(r.value,'$.date') HAVING total>=5 ORDER BY total DESC LIMIT 10)").bind().first<{rows:string}>();
    const interests=await db.prepare("SELECT json_group_array(json_object('value',value,'total',total,'category',category)) rows FROM (SELECT 'regions' category,j.value value,COUNT(*) total FROM runner_profiles p,json_each(p.preferences,'$.regions') j GROUP BY j.value HAVING total>=5 UNION ALL SELECT 'distance' category,j.value value,COUNT(*) total FROM runner_profiles p,json_each(p.preferences,'$.distanceBuckets') j GROUP BY j.value HAVING total>=5 UNION ALL SELECT 'surface' category,j.value value,COUNT(*) total FROM runner_profiles p,json_each(p.preferences,'$.surfaceCategories') j GROUP BY j.value HAVING total>=5)").bind().first<{rows:string}>();
    if(c&&p)growth={...c,returning:c.returned,...p,...(accountContacts!==undefined?{account_contacts:accountContacts}:{}),features:summarize(day-30,day-1),featuresToday:summarize(day,day),featuresSeven:summarize(day-7,day-1),featureDetails:{version:1,today:summarize(day,day,true),seven:summarize(day-7,day-1,true),thirty:summarize(day-30,day-1,true)},popular:JSON.parse(popular?.rows||'[]'),interests:JSON.parse(interests?.rows||'[]')};
   }catch{/* Existing daily aggregate stays available if profile migration not ready. */}
  }
  let emailLogin:unknown;
  if(env.STK_RUNNER_EMAIL_SCHEMA_READY==='true')try{
   const codes=['requested','sent','failed','limited','conflict','completed','linked','changed','unlinked','recovery_generated','recovery_unavailable','recovered'];
   const row=await env.STK_RUNNER_PUBLIC_DB.prepare("SELECT json_group_array(json_object('day',day,'kind',substr(kind,14),'total',total)) rows FROM runner_public_daily WHERE day BETWEEN ? AND ? AND kind IN ("+codes.map(()=>'?').join(',')+")").bind(day-30,day,...codes.map(x=>'public:email_'+x)).first<{rows:string}>();
   const counts=JSON.parse(row?.rows||'[]') as {day:number;kind:string;total:number}[];
   if(counts.some(r=>!codes.includes(r.kind)||!Number.isSafeInteger(r.day)||r.day<day-30||r.day>day||!Number.isSafeInteger(r.total)||r.total<1))throw Error('invalid aggregate');
   const window=(lo:number,hi:number)=>Object.fromEntries(codes.map(k=>[k,counts.filter(r=>r.kind===k&&r.day>=lo&&r.day<=hi).reduce((a,r)=>a+r.total,0)]));
   emailLogin={version:1,today:window(day,day),seven:window(day-7,day-1),thirty:window(day-30,day-1)};
  }catch{/* No effect on existing metrics. */}
  return json({status:'ready',utc_date:new Date(day*86400000).toISOString().slice(0,10),today,seven,thirty,...(audience?{audience}:{}),...(growth?{growth}:{}),...(emailLogin?{emailLogin}:{})});
 }catch{return json({status:'unavailable'},503);}
}
