import {DIRECTORY_NOTICE_VERSION,type RunnerDirectoryNotice} from '../../account/runner-directory-contract.js';
import {PUBLIC_POLICY_VERSION} from '../../account/account-public-config.js';
import {parseRunnerDisplayName,validContactEmail,PROFILE_CONSENT_VERSION} from '../../account/runner-profile-contract.js';
import {FEEDBACK_ADMIN_NOTICE_VERSION} from '../../feedback/contract.js';
import {normalizeLoginEmail} from './email-login.js';
import {openProfileDirectoryContact} from './profile.js';
import type {Database} from './store.js';
import type {PublicAccountEnv} from './public-account.js';
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const b64=(b:Uint8Array)=>btoa(String.fromCharCode(...b));
const from64=(s:string)=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const digest=async(secret:string,data:string)=>crypto.subtle.sign('HMAC',await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']),enc.encode(data));
const hmac=async(secret:string,data:string)=>b64(new Uint8Array(await digest(secret,data))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
async function key(secret:string){return crypto.subtle.importKey('raw',await digest(secret,'stk-runner-directory-login-email-encryption-v1'),'AES-GCM',false,['encrypt','decrypt']);}
const aad=(owner:string)=>enc.encode('stk-directory:'+owner+':'+DIRECTORY_NOTICE_VERSION);
async function seal(email:string,owner:string,secret:string){const iv=crypto.getRandomValues(new Uint8Array(12));return b64(iv)+'.'+b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(owner)},await key(secret),enc.encode(email))));}
async function open(cipher:string,owner:string,secret:string){const [i,c,...rest]=cipher.split('.');if(rest.length||!i||!c)throw Error('invalid directory email');const value=dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(i),additionalData:aad(owner)},await key(secret),from64(c)));if(!validContactEmail(value)||normalizeLoginEmail(value)!==value)throw Error('invalid directory email');return value;}
export function directoryGrantEnabled(env:PublicAccountEnv){return env.STK_RUNNER_ACCESS_MODE==='public'&&env.STK_RUNNER_POLICY_APPROVED===PUBLIC_POLICY_VERSION&&env.STK_RUNNER_PROFILE_ENABLED==='true'&&env.STK_RUNNER_DIRECTORY_SCHEMA_READY==='true'&&env.STK_RUNNER_EMAIL_SCHEMA_READY==='true'&&env.STK_RUNNER_DIRECTORY_ENABLED==='true'&&env.STK_RUNNER_DIRECTORY_POLICY_APPROVED===DIRECTORY_NOTICE_VERSION;}
export class DirectoryStore{
 constructor(private db:Database,private secret:string,private allowed:boolean,private feedbackAllowed:boolean){}
 private q(sql:string,...p:unknown[]){return this.db.prepare(sql).bind(...p);}
 private async reveal(owner:string,cipher:string|null){return cipher?open(cipher,owner,this.secret):null;}
 async status(owner:string):Promise<RunnerDirectoryNotice>{const r=await this.q('SELECT notice_version,accepted_at,login_email_cipher FROM runner_directory_notice WHERE account_id=?',owner).first<{notice_version:string;accepted_at:number;login_email_cipher:string|null}>();return {version:r?.notice_version??null,acceptedAt:r?.accepted_at??null,signInEmail:await this.reveal(owner,r?.login_email_cipher??null),canGrant:this.allowed};}
 async grant(owner:string,sessionHash:string,now:number,email:unknown):Promise<'ok'|'fresh_required'|'invalid'|'disabled'|'email_not_available'>{
  if(!this.allowed)return 'disabled';
  if(email!==null&&normalizeLoginEmail(email)===null)return 'invalid';
  const verified=typeof email==='string'?normalizeLoginEmail(email):null;
  const cipher=verified?await seal(verified,owner,this.secret):null;
  const emailHash=verified?await hmac(this.secret,'email-login:'+verified):null;
  const permit="EXISTS(SELECT 1 FROM runner_sessions s JOIN runner_accounts a USING(account_id) WHERE s.token_hash=? AND s.account_id=? AND s.expires_at>? AND s.created_at<=? AND s.created_at>? AND a.policy_version=?)";
  const emailPermit="EXISTS(SELECT 1 FROM runner_email_session_proof p JOIN runner_sessions s ON s.token_hash=p.session_hash JOIN runner_email_identities i ON i.account_id=s.account_id AND i.email_hash=p.email_hash WHERE p.session_hash=? AND s.account_id=? AND p.email_hash=? AND p.expires_at>? AND s.expires_at>?) AND NOT EXISTS(SELECT 1 FROM runner_account_identity WHERE account_id=? AND email_opt_out=1)";
  // Check fresh proof and current alias in the same SQL as the opt-in write. A subsequent alias change/opt-out invokes a clearing trigger.
  const changed=await this.q('INSERT INTO runner_directory_notice(account_id,notice_version,accepted_at,login_email_cipher) SELECT ?,?,?,? WHERE '+permit+(emailHash?' AND '+emailPermit:'')+' ON CONFLICT(account_id) DO UPDATE SET notice_version=excluded.notice_version,accepted_at=excluded.accepted_at,login_email_cipher=excluded.login_email_cipher RETURNING account_id',owner,DIRECTORY_NOTICE_VERSION,now,cipher,sessionHash,owner,now,now,now-900,PUBLIC_POLICY_VERSION,...(emailHash?[sessionHash,owner,emailHash,now,now,owner]:[])).first<{account_id:string}>();
  return changed?.account_id===owner?'ok':emailHash?'email_not_available':'fresh_required';
 }
 async revoke(owner:string,sessionHash:string,now:number){
  // No write quota or fresh login required for withdrawal; the active session is still mandatory.
  await this.q('DELETE FROM runner_directory_notice WHERE account_id=? AND EXISTS(SELECT 1 FROM runner_sessions WHERE token_hash=? AND account_id=? AND expires_at>?)',owner,sessionHash,owner,now).run();
  return !!await this.q('SELECT 1 FROM runner_sessions WHERE token_hash=? AND account_id=? AND expires_at>?',sessionHash,owner,now).first();
 }
 async directory(offset:number,now:number){
  if(!this.allowed)throw Error('directory disabled');
  // Existing v1-authorized identity fields remain intact. Newly joined metadata is null without a separately recorded current notice.
  // Resolve by full internal account ID only; never join using the exported eight-character label.
  const feedbackSelect=this.feedbackAllowed?"CASE WHEN approved=1 THEN (SELECT COUNT(*) FROM feedback_entry f WHERE f.account_id=q.id AND f.admin_notice=? AND f.state='accepted' AND f.expires_at>?) ELSE NULL END":"NULL";
  const sql=`SELECT json_group_array(json_object('id',id,'created',created,'active',active,'cipher',cipher,'accountCipher',accountCipher,'displayName',displayName,'alerts',alerts,'news',news,'approved',approved,'loginMethod',loginMethod,'loginEmail',loginEmail,'policyVersion',policyVersion,'notificationVersion',notificationVersion,'notificationAt',notificationAt,'feedbackCount',${feedbackSelect})) rows FROM (SELECT a.account_id id,a.created_at created,a.last_active_at active,p.contact_cipher cipher,i.email_cipher accountCipher,CASE WHEN a.policy_version=? THEN p.display_name ELSE NULL END displayName,COALESCE(p.alerts,0) alerts,COALESCE(p.news,0) news,CASE WHEN n.notice_version=? AND a.policy_version=? THEN 1 ELSE 0 END approved,CASE WHEN n.notice_version=? AND a.policy_version=? THEN CASE WHEN a.subject_hash LIKE 'email:%' AND e.email_hash IS NOT NULL THEN 'email' WHEN a.subject_hash NOT LIKE 'email:%' AND e.email_hash IS NULL THEN 'google' WHEN a.subject_hash NOT LIKE 'email:%' AND e.email_hash IS NOT NULL THEN 'google_email' ELSE NULL END ELSE NULL END loginMethod,CASE WHEN n.notice_version=? AND a.policy_version=? AND e.email_hash IS NOT NULL AND COALESCE(i.email_opt_out,0)=0 THEN n.login_email_cipher ELSE NULL END loginEmail,CASE WHEN n.notice_version=? AND a.policy_version=? THEN n.notice_version ELSE NULL END policyVersion,CASE WHEN n.notice_version=? AND a.policy_version=? AND p.contact_cipher IS NOT NULL AND (p.alerts=1 OR p.news=1) AND p.consent_version='${PROFILE_CONSENT_VERSION}' AND p.consent_at>0 THEN p.consent_version ELSE NULL END notificationVersion,CASE WHEN n.notice_version=? AND a.policy_version=? AND p.contact_cipher IS NOT NULL AND (p.alerts=1 OR p.news=1) AND p.consent_version='${PROFILE_CONSENT_VERSION}' AND p.consent_at>0 THEN p.consent_at ELSE NULL END notificationAt FROM runner_accounts a LEFT JOIN runner_profiles p USING(account_id) LEFT JOIN runner_account_identity i USING(account_id) LEFT JOIN runner_email_identities e USING(account_id) LEFT JOIN runner_directory_notice n USING(account_id) ORDER BY a.created_at DESC,a.account_id LIMIT 51 OFFSET ?) q`;
  const notices=Array.from({length:6},()=>[DIRECTORY_NOTICE_VERSION,PUBLIC_POLICY_VERSION]).flat();
  const x=await this.q(sql,...(this.feedbackAllowed?[FEEDBACK_ADMIN_NOTICE_VERSION,now]:[]),PUBLIC_POLICY_VERSION,...notices,offset).first<{rows:string}>();
  type Row={id:string;created:number;active:number;cipher:string|null;accountCipher:string|null;displayName:string|null;alerts:number;news:number;approved:number;loginMethod:'google'|'email'|'google_email'|null;loginEmail:string|null;policyVersion:string|null;notificationVersion:string|null;notificationAt:number|null;feedbackCount:number|null};
  const rows=JSON.parse(x?.rows??'[]') as Row[];if(!Array.isArray(rows)||rows.length>51)throw Error('invalid directory');
  return {detailsVersion:2,offset,more:rows.length>50,accounts:await Promise.all(rows.slice(0,50).map(async r=>({id:r.id.slice(0,8),created:r.created,active:r.active,email:r.cipher?await openProfileDirectoryContact(r.cipher,r.id,this.secret,'notification'):null,accountEmail:r.accountCipher?await openProfileDirectoryContact(r.accountCipher,r.id,this.secret,'support'):null,displayName:parseRunnerDisplayName(r.displayName)??null,alerts:r.alerts===1,news:r.news===1,details:r.approved===1?{loginMethod:r.loginMethod,signInEmail:await this.reveal(r.id,r.loginEmail),policyVersion:r.policyVersion,notificationConsentVersion:r.notificationVersion,notificationConsentAt:r.notificationAt,feedbackCount:r.feedbackCount}:{loginMethod:null,signInEmail:null,policyVersion:null,notificationConsentVersion:null,notificationConsentAt:null,feedbackCount:null}})))};
 }
}
