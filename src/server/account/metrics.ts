import type {PublicAccountEnv} from './public-account.js';
const kinds=['registration','sign_in','import','sync','status','remove','delete','conflict','rate_limited'] as const;
type Kind=typeof kinds[number];
const headers={'Cache-Control':'private, no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers});
const empty=()=>Object.fromEntries(kinds.map(kind=>[kind,0])) as Record<Kind,number>;
const encode=(bytes:ArrayBuffer)=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
async function validSignature(secret:string,stamp:string,sig:string,now:number){
 if(!/^\d{10}$/.test(stamp)||Math.abs(now-Number(stamp))>60||!/^[a-f0-9]{64}$/.test(sig))return false;
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const expected=encode(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('stk-runner-metrics-v1\n'+stamp)));
 let mismatch=0;for(let i=0;i<64;i++)mismatch|=expected.charCodeAt(i)^sig.charCodeAt(i);return mismatch===0;
}
// Dedicated signed server-to-server route, fixed read-only aggregate query, no account records.
// Legacy unprefixed counters and stage:* can never appear in public reports.
export async function runnerMetricsRoute(request:Request,env:PublicAccountEnv,ts=Date.now()){
 const url=new URL(request.url),secret=env.STK_RUNNER_METRICS_SECRET,now=Math.floor(ts/1000);
 if(request.method!=='POST'||url.search!=='?action=metrics')return json({status:'invalid'},405);
 if(!secret||secret.length<32||secret===env.STK_RUNNER_SUBJECT_SECRET||secret===env.STK_RUNNER_RATE_SECRET||secret===env.STK_RUNNER_STAGE_IDENTITY_KEY||secret===env.STK_RUNNER_GOOGLE_CLIENT_SECRET)return json({status:'unavailable'},503);
 try{
  if(!await validSignature(secret,request.headers.get('x-stk-metrics-time')||'',request.headers.get('x-stk-metrics-signature')||'',now))return json({status:'forbidden'},403);
  // Workers can represent a bodyless POST as an empty ReadableStream rather than null.
  // Authenticate first; reject declared/actual data before the fixed aggregate query.
  const length=request.headers.get('content-length');if(length!==null&&length!=='0')return json({status:'invalid'},400);
  if(request.body){const reader=request.body.getReader();try{for(;;){const {done,value}=await reader.read();if(done)break;if(value.byteLength){await reader.cancel();return json({status:'invalid'},400);}}}finally{reader.releaseLock();}}
  if(env.STK_RUNNER_ACCESS_MODE==='owner-staging')return json({status:'not_live'});
  if(env.STK_RUNNER_ACCESS_MODE!=='public'||env.STK_RUNNER_STAGE_IDENTITY_KEY||env.STK_RUNNER_STAGE_SUBJECT_HASHES||!env.STK_RUNNER_PUBLIC_DB)return json({status:'unavailable'},503);
  const day=Math.floor(now/86400),today=empty(),seven=empty(),thirty=empty();
  const x=await env.STK_RUNNER_PUBLIC_DB.prepare("SELECT json_group_array(json_object('day',day,'kind',kind,'total',total)) rows FROM runner_public_daily WHERE day BETWEEN ? AND ? AND kind IN ('public:registration','public:sign_in','public:import','public:sync','public:status','public:remove','public:delete','public:conflict','public:rate_limited')").bind(day-30,day).first<{rows:string}>();
  if(!x)return json({status:'unavailable'},503);
  const rows=JSON.parse(x.rows);if(!Array.isArray(rows)||rows.length>31*kinds.length)return json({status:'unavailable'},503);
  for(const row of rows){const kind=typeof row.kind==='string'?row.kind.slice(7):'';if(!kinds.includes(kind as Kind)||!Number.isSafeInteger(row.day)||row.day<day-30||row.day>day||!Number.isSafeInteger(row.total)||row.total<1)return json({status:'unavailable'},503);const k=kind as Kind;if(row.day===day)today[k]+=row.total;else{thirty[k]+=row.total;if(row.day>=day-7)seven[k]+=row.total;}}
  return json({status:'ready',utc_date:new Date(day*86400000).toISOString().slice(0,10),today,seven,thirty});
 }catch{return json({status:'unavailable'},503);}
}
