import type {Database} from './store.js';
const specs=[
 {name:'runner_email_pending',key:'token_hash',where:'expires_at<=?'},
 {name:'runner_email_google_proof',key:'session_hash',where:'expires_at<=?'},
 {name:'runner_email_session_proof',key:'session_hash',where:'expires_at<=?'},
 {name:'runner_public_rate',key:'(kind,bucket,rate_key)',select:'kind,bucket,rate_key',where:"kind GLOB 'email-*' AND expires_at<=?"}
] as const;
export type EmailMaintenance={status:'NOT_CONFIGURED'|'READY'|'HOLD';purged:number;remaining:number|null};
export async function maintainEmailLogin(db:Database,now:number):Promise<EmailMaintenance>{
 if(!Number.isSafeInteger(now)||now<1)throw Error('invalid time');
 const q=(sql:string,...args:unknown[])=>db.prepare(sql).bind(...args);
 const status=async(s:'READY'|'HOLD')=>q("INSERT INTO runner_email_maintenance(singleton,status,checked_at) VALUES(1,'"+s+"',?) ON CONFLICT(singleton) DO UPDATE SET status=excluded.status,checked_at=excluded.checked_at",now).run();
 let purged=0,remaining=0;
 try{
  // Existing feedback-only deployments have no email tables. Never create or mutate them here.
  const schema=await q("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name GLOB 'runner_email_*'").first<{n:number}>();
  if(!schema?.n)return {status:'NOT_CONFIGURED',purged:0,remaining:null};
  await status('HOLD');
  for(const spec of specs){
   const count=async()=>{const r=await q('SELECT COUNT(*) n FROM '+spec.name+' WHERE '+spec.where,now).first<{n:number}>();if(!r||!Number.isSafeInteger(r.n)||r.n<0)throw Error('email cleanup count');return r.n;};
   let n=await count();
   for(let i=0;i<3&&n>0;i++){
    const selection='select' in spec?spec.select:spec.key;
    await q('DELETE FROM '+spec.name+' WHERE '+spec.key+' IN (SELECT '+selection+' FROM '+spec.name+' WHERE '+spec.where+' ORDER BY expires_at,'+selection+' LIMIT 100)',now).run();
    const after=await count();if(after>=n||n-after>100)throw Error('email cleanup mismatch');purged+=n-after;n=after;
   }
   remaining+=n;
  }
  if(remaining)return {status:'HOLD',purged,remaining};
  await status('READY');return {status:'READY',purged,remaining:0};
 }catch{try{await status('HOLD');}catch{}return {status:'HOLD',purged,remaining:null};}
}
