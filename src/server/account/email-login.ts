import {emptyAccount} from '../../account/runner-account-contract.js';
import type {Database} from './store.js';
export const safeFeedbackReturn=(p:unknown):p is string=>typeof p==='string'&&/^\/(?:tek|en\/races)\/20\d{2}\/r\d{6}-[a-z0-9-]+\/$/.test(p)&&p.length<=300;
export type LoginMail={to:string;link:string;language:'sl'|'en'};
export type LoginSender=(mail:LoginMail)=>Promise<void>;
const encode=(b:Uint8Array)=>btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export const randomEmailToken=()=>encode(crypto.getRandomValues(new Uint8Array(32)));
export const isEmailToken=(s:unknown):s is string=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s);
export const emailTokenHash=async(s:string)=>encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));
async function digest(key:string,s:string){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);return encode(new Uint8Array(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(s))));}
// Do not normalize plus/dots or rely on provider-specific aliases. Preserve local-part case.
export function normalizeLoginEmail(v:unknown){if(typeof v!=='string')return null;const x=v.trim();if(x.length>254||!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,63}$/.test(x))return null;const [local,domain]=x.split('@');if(local.length>64||local.startsWith('.')||local.endsWith('.')||local.includes('..')||domain.includes('..')||domain.split('.').some(s=>s.length>63||s.startsWith('-')||s.endsWith('-')))return null;return local+'@'+domain.toLowerCase();}
export function resendLoginSender(apiKey:string,from:string,request:typeof fetch=fetch):LoginSender {
 return async({to,link,language})=>{
  const en=language==='en';
  const subject=en?'Sign in to My STK':'Prijava v Moj STK';
  const text=(en?'Open your one-time sign-in link (valid for 10 minutes) in the browser where you requested it. If you did not request it, ignore this email.':'Odprite enkratno prijavno povezavo (velja 10 minut) v brskalniku, kjer ste jo zahtevali. Če prijave niste zahtevali, sporočilo prezrite.')+'\n\n'+link;
  const response=await request('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},body:JSON.stringify({from,to:[to],subject,text}),redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error('mail unavailable');
 };
}
const readyPredicate="EXISTS(SELECT 1 FROM runner_email_maintenance WHERE singleton=1 AND status='READY' AND checked_at<=? AND checked_at>?)";
type Pending={email_hash:string;owner:string|null;link_session_hash:string|null;old_email_hash:string|null;recovery_hash:string|null;return_path:string;feedback_path:string|null;policy_version:string;expires_at:number};
export class EmailLogin {
 constructor(private db:Database,private subjectSecret:string,private rateSecret:string,private sender:LoginSender,private origin:string){}
 private q(sql:string,...p:unknown[]){return this.db.prepare(sql).bind(...p);}
 private async limit(kind:string,identity:string,now:number,span:number,cap:number){const bucket=Math.floor(now/span);return !!await this.q('INSERT INTO runner_public_rate(kind,bucket,rate_key,hits,expires_at) VALUES(?,?,?,1,?) ON CONFLICT(kind,bucket,rate_key) DO UPDATE SET hits=hits+1 WHERE hits<? RETURNING hits',kind,bucket,identity,(bucket+1)*span,cap).first();}
 private async count(kind:string,now:number){try{await this.q('INSERT INTO runner_public_daily(day,kind,total) VALUES(?,?,1) ON CONFLICT(day,kind) DO UPDATE SET total=total+1',Math.floor(now/86400),'public:email_'+kind).run();}catch{}}
 async authorizeFinish(ip:string,now:number){const rateIp=await digest(this.rateSecret,'email-finish:'+Math.floor(now/600)+':'+ip);return await this.limit('email-finish-ip',rateIp,now,600,20)&&await this.limit('email-finish-daily','all',now,86400,500);}
 async googleAccount(owner:string){return !!await this.q("SELECT 1 FROM runner_accounts WHERE account_id=? AND subject_hash NOT LIKE 'email:%'",owner).first();}
 async unlinkWithGoogle(sh:string,owner:string,now:number){
  if(!this.db.batch||!await this.canLink(sh,owner,now)||!await this.googleAccount(owner)||!await this.hasEmailLogin(owner))return false;
  const proof='EXISTS(SELECT 1 FROM runner_email_google_proof p JOIN runner_sessions s ON s.token_hash=p.session_hash WHERE p.session_hash=? AND p.expires_at>? AND s.expires_at>? AND s.account_id=?)';
  const after='NOT EXISTS(SELECT 1 FROM runner_email_identities WHERE account_id=?) AND '+proof;
  try{
   const [deleted]=await this.db.batch([
    this.q('DELETE FROM runner_email_identities WHERE account_id=? AND '+proof,owner,sh,now,now,owner),
    this.q('DELETE FROM runner_sessions WHERE account_id=? AND token_hash<>? AND '+after,owner,sh,owner,sh,now,now,owner),
    this.q('DELETE FROM runner_email_pending WHERE owner=? AND '+after,owner,owner,sh,now,now,owner)
   ]);
   if(deleted.meta.changes!==1)return false;
  }catch{return false;}
  await this.count('unlinked',now);return true;
 }
 async hasEmailLogin(owner:string){return !!await this.q('SELECT 1 FROM runner_email_identities WHERE account_id=?',owner).first();}
 async recordGoogleProof(sh:string,now:number){await this.q('INSERT INTO runner_email_google_proof(session_hash,expires_at) VALUES(?,?) ON CONFLICT(session_hash) DO UPDATE SET expires_at=excluded.expires_at',sh,now+600).run();}
 async canLink(sh:string,owner:string,now:number){return !!await this.q('SELECT 1 FROM runner_email_google_proof p JOIN runner_sessions s ON s.token_hash=p.session_hash WHERE p.session_hash=? AND p.expires_at>? AND s.expires_at>? AND s.account_id=?',sh,now,now,owner).first();}
 private async owner(hash:string){return (await this.q('SELECT account_id FROM runner_email_identities WHERE email_hash=?',hash).first<{account_id:string}>())?.account_id??null;}
 async ready(now:number){try{if(!this.db.batch)return false;const r=await this.q("SELECT 1 FROM runner_email_maintenance WHERE singleton=1 AND status='READY' AND checked_at<=? AND checked_at>? AND (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('runner_email_identities','runner_email_pending','runner_email_google_proof','runner_email_session_proof','runner_email_maintenance','runner_email_recovery'))=6",now,now-86400).first();return !!r;}catch{return false;}}
 async freshEmailProof(sh:string,owner:string,now:number){const r=await this.q('SELECT i.email_hash FROM runner_email_session_proof p JOIN runner_sessions s ON s.token_hash=p.session_hash JOIN runner_email_identities i ON i.account_id=s.account_id AND i.email_hash=p.email_hash WHERE p.session_hash=? AND p.expires_at>? AND s.expires_at>? AND s.account_id=?',sh,now,now,owner).first<{email_hash:string}>();return r?.email_hash??null;}
 async hasRecovery(owner:string){return !!await this.q('SELECT 1 FROM runner_email_recovery WHERE account_id=?',owner).first();}
 async generateRecovery(sh:string,owner:string,now:number){
  if(!this.db.batch||!await this.ready(now)||await this.googleAccount(owner)||!await this.freshEmailProof(sh,owner,now))return null;
  const rate=await digest(this.rateSecret,'recovery-generation:'+Math.floor(now/3600)+':'+owner);
  if(!await this.limit('email-recovery-generate',rate,now,3600,3))return null;
  const code=randomEmailToken(),codeHash=await digest(this.subjectSecret,'recovery-code:'+code);
  const proof="EXISTS(SELECT 1 FROM runner_email_session_proof p JOIN runner_sessions s ON s.token_hash=p.session_hash JOIN runner_email_identities i ON i.account_id=s.account_id AND i.email_hash=p.email_hash JOIN runner_accounts a ON a.account_id=i.account_id WHERE p.session_hash=? AND p.expires_at>? AND s.expires_at>? AND s.account_id=? AND a.subject_hash LIKE 'email:%') AND "+readyPredicate;
  try{
   const [,inserted]=await this.db.batch([
    this.q('DELETE FROM runner_email_recovery WHERE account_id=? AND '+proof,owner,sh,now,now,owner,now,now-86400),
    this.q('INSERT INTO runner_email_recovery(code_hash,account_id,created_at) SELECT ?,?,? WHERE '+proof,codeHash,owner,now,sh,now,now,owner,now,now-86400)
   ]);
   if(inserted.meta.changes!==1)return null;
  }catch{return null;}
  await this.count('recovery_generated',now);return code;
 }
 async openSession(sh:string,owner:string,emailHash:string,now:number,expiry:number){
  if(!this.db.batch)return false;
  const [created]=await this.db.batch([
   this.q("INSERT INTO runner_sessions(token_hash,account_id,created_at,expires_at) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM runner_email_identities WHERE account_id=? AND email_hash=?) AND EXISTS(SELECT 1 FROM runner_email_maintenance WHERE singleton=1 AND status='READY' AND checked_at<=? AND checked_at>?)",sh,owner,now,expiry,owner,emailHash,now,now-86400),
   this.q('INSERT INTO runner_email_session_proof(session_hash,email_hash,expires_at) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM runner_sessions WHERE token_hash=? AND account_id=?)',sh,emailHash,now+600,sh,owner)
  ]);
  return created.meta.changes===1;
 }
 async start(email:string,browser:string,back:string,policyVersion:string,now:number,ip:string,link?:{owner:string;sessionHash:string;oldEmailHash?:string},feedbackPath?:string,recoveryCode?:string){
  await this.count('requested',now);
  const emailHash=await digest(this.subjectSecret,'email-login:'+email);
  // Hashed, short-lived rate buckets and hard global cap strictly below free daily quota.
  const rateEmail=await digest(this.rateSecret,'email-hour:'+Math.floor(now/3600)+':'+email);
  const rateIp=await digest(this.rateSecret,'email-hour:'+Math.floor(now/3600)+':'+ip);
  if(!await this.limit('email-ip',rateIp,now,3600,8)||!await this.limit('email-address',rateEmail,now,3600,3)||!await this.limit('email-daily','all',now,86400,50)){await this.count('limited',now);return;}
  const existing=await this.owner(emailHash);
  let recovery:{codeHash:string;owner:string;oldEmailHash:string}|undefined;
  if(recoveryCode){
   const codeHash=await digest(this.subjectSecret,'recovery-code:'+recoveryCode);
   // No response distinguishes a missing/used code, taken email or no delivery.
   const proof=await this.q("SELECT r.account_id,i.email_hash FROM runner_email_recovery r JOIN runner_email_identities i USING(account_id) JOIN runner_accounts a USING(account_id) WHERE r.code_hash=? AND a.subject_hash LIKE 'email:%'",codeHash).first<{account_id:string;email_hash:string}>();
   if(!proof||existing){await this.count('recovery_unavailable',now);return;}
   recovery={codeHash,owner:proof.account_id,oldEmailHash:proof.email_hash};
  }
  if(link&&existing&&(existing!==link.owner||!!link.oldEmailHash)){await this.count('conflict',now);return;}
  const token=randomEmailToken(),th=await emailTokenHash(token),bh=await emailTokenHash(browser);
  await this.q('DELETE FROM runner_email_pending WHERE token_hash IN (SELECT token_hash FROM runner_email_pending WHERE expires_at<=? OR browser_hash=? LIMIT 100)',now,bh).run();
  await this.q('DELETE FROM runner_email_google_proof WHERE session_hash IN (SELECT session_hash FROM runner_email_google_proof WHERE expires_at<=? LIMIT 100)',now).run();
  const ins=await this.q('INSERT INTO runner_email_pending(token_hash,browser_hash,email_hash,owner,link_session_hash,old_email_hash,recovery_hash,return_path,feedback_path,policy_version,expires_at) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM runner_email_pending)<100 AND '+readyPredicate,th,bh,emailHash,recovery?.owner??link?.owner??existing,link?.sessionHash??null,recovery?.oldEmailHash??link?.oldEmailHash??null,recovery?.codeHash??null,back,feedbackPath??null,policyVersion,now+600,now,now-86400).run();
  if(ins.meta.changes!==1)return;
  // Fragment avoids API/CDN/referrer logs. No GET consumes the token. Same-browser cookie binds the action.
  const linkUrl=this.origin+back+'#stk-email-login='+token;
  try{await this.sender({to:email,link:linkUrl,language:back==='/en/my-races/'?'en':'sl'});await this.count('sent',now);}
  catch{await this.q('DELETE FROM runner_email_pending WHERE token_hash=?',th).run();await this.count('failed',now);}
 }
 async finish(token:string,browser:string,policyVersion:string,now:number,active?:{owner:string;sessionHash:string}){
  const th=await emailTokenHash(token),bh=await emailTokenHash(browser);
  const p=await this.q('DELETE FROM runner_email_pending WHERE token_hash=? AND browser_hash=? AND expires_at>? AND policy_version=? AND '+readyPredicate+' RETURNING email_hash,owner,link_session_hash,old_email_hash,recovery_hash,return_path,feedback_path,policy_version,expires_at',th,bh,now,policyVersion,now,now-86400).first<Pending>();
  if(!p)return null;
  let owner=p.owner,created=false;
  if(p.recovery_hash){
   if(active||!owner||!p.old_email_hash||!this.db.batch||p.old_email_hash===p.email_hash)return null;
   // Exactly one email-only account and unused recovery code, with unchanged old alias.
   const proof="EXISTS(SELECT 1 FROM runner_email_recovery r JOIN runner_accounts a USING(account_id) WHERE r.code_hash=? AND r.account_id=? AND a.subject_hash LIKE 'email:%') AND "+readyPredicate;
   const changed='EXISTS(SELECT 1 FROM runner_email_identities i WHERE i.account_id=? AND i.email_hash=? AND i.verified_at=?) AND '+proof;
   try{
    const [updated,,,consumed]=await this.db.batch([
     this.q('UPDATE runner_email_identities SET email_hash=?,policy_version=?,verified_at=? WHERE account_id=? AND email_hash=? AND '+proof,p.email_hash,p.policy_version,now,owner,p.old_email_hash,p.recovery_hash,owner,now,now-86400),
     this.q('DELETE FROM runner_sessions WHERE account_id=? AND '+changed,owner,owner,p.email_hash,now,p.recovery_hash,owner,now,now-86400),
     this.q('DELETE FROM runner_email_pending WHERE owner=? AND '+changed,owner,owner,p.email_hash,now,p.recovery_hash,owner,now,now-86400),
     this.q('DELETE FROM runner_email_recovery WHERE code_hash=? AND '+changed,p.recovery_hash,owner,p.email_hash,now,p.recovery_hash,owner,now,now-86400)
    ]);
    if(updated.meta.changes!==1||consumed.meta.changes!==1)return null;
   }catch{return null;}
   await this.count('recovered',now);
  }else if(p.link_session_hash){
   if(!owner||active?.owner!==owner||active.sessionHash!==p.link_session_hash)return null;
   if(p.old_email_hash){
    // Fresh proof of previous mailbox + confirmed proof of new mailbox. No support-side reset.
    if(!this.db.batch||await this.freshEmailProof(active.sessionHash,owner,now)!==p.old_email_hash||p.old_email_hash===p.email_hash)return null;
    // The unique email constraint aborts the entire batch on a conflicting identity. No sessions revoked on failed change.
    const expected='EXISTS(SELECT 1 FROM runner_email_session_proof p JOIN runner_sessions s ON s.token_hash=p.session_hash WHERE p.session_hash=? AND p.email_hash=? AND p.expires_at>? AND s.expires_at>? AND s.account_id=?) AND '+readyPredicate;
    const changed='EXISTS(SELECT 1 FROM runner_email_identities i WHERE i.account_id=? AND i.email_hash=? AND i.verified_at=?) AND '+expected;
    try{
     const [updated]=await this.db.batch([
      this.q('UPDATE runner_email_identities SET email_hash=?,policy_version=?,verified_at=? WHERE account_id=? AND email_hash=? AND '+expected,p.email_hash,p.policy_version,now,owner,p.old_email_hash,active.sessionHash,p.old_email_hash,now,now,owner,now,now-86400),
      this.q('DELETE FROM runner_sessions WHERE account_id=? AND token_hash<>? AND '+changed,owner,active.sessionHash,owner,p.email_hash,now,active.sessionHash,p.old_email_hash,now,now,owner,now,now-86400),
      this.q('DELETE FROM runner_email_pending WHERE owner=? AND '+changed,owner,owner,p.email_hash,now,active.sessionHash,p.old_email_hash,now,now,owner,now,now-86400),
      this.q('DELETE FROM runner_email_recovery WHERE account_id=? AND '+changed,owner,owner,p.email_hash,now,active.sessionHash,p.old_email_hash,now,now,owner,now,now-86400),
      this.q('DELETE FROM runner_email_session_proof WHERE session_hash=? AND '+changed,active.sessionHash,owner,p.email_hash,now,active.sessionHash,p.old_email_hash,now,now,owner,now,now-86400)
     ]);
     if(updated.meta.changes!==1)return null;
    }catch{return null;}
    await this.count('changed',now);
   }else{
    if(!await this.canLink(active.sessionHash,owner,now))return null;
    // Unique alias and fresh session are checked in the same SQL statement; never merge.
    await this.q('INSERT INTO runner_email_identities(email_hash,account_id,policy_version,verified_at) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM runner_email_google_proof p JOIN runner_sessions s ON s.token_hash=p.session_hash WHERE p.session_hash=? AND p.expires_at>? AND s.expires_at>? AND s.account_id=?) AND '+readyPredicate+' ON CONFLICT DO NOTHING',p.email_hash,owner,p.policy_version,now,active.sessionHash,now,now,owner,now,now-86400).run();
    const found=await this.q('SELECT account_id FROM runner_email_identities WHERE email_hash=?',p.email_hash).first<{account_id:string}>();
    if(found?.account_id!==owner)return null;
    await this.count('linked',now);
   }
  }else{
   if(active)return null;
   if(owner){
    if(await this.owner(p.email_hash)!==owner)return null;
    const updated=await this.q('UPDATE runner_email_identities SET policy_version=?,verified_at=? WHERE email_hash=? AND account_id=?',p.policy_version,now,p.email_hash,owner).run();
    if(updated.meta.changes!==1)return null;
   }else{
    if(!this.db.batch)return null;
    const uuid=crypto.randomUUID();
    // Independent, opaque primary subject never identifies an address. Unique alias is the only email identity.
    // Cloudflare D1 batch is a single transaction: conflict/exception rolls back the newly inserted account.
    try{
     await this.db.batch([
      this.q('INSERT INTO runner_accounts(account_id,subject_hash,payload,created_at,updated_at) SELECT ?,?,?,?,? WHERE '+readyPredicate,uuid,'email:'+uuid,JSON.stringify(emptyAccount()),now,now,now,now-86400),
      this.q('INSERT INTO runner_email_identities(email_hash,account_id,policy_version,verified_at) VALUES(?,?,?,?)',p.email_hash,uuid,p.policy_version,now)
     ]);
    }catch{return null;}
    owner=uuid;created=true;
   }
   await this.count('completed',now);
  }
  return {owner,created,emailHash:p.email_hash,changed:!!p.old_email_hash,recovered:!!p.recovery_hash,back:p.return_path,feedbackPath:safeFeedbackReturn(p.feedback_path)?p.feedback_path:null,linked:!!p.link_session_hash};
 }
}
