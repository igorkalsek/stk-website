import {parseFeedbackEntry,parseFeedbackWithdrawal,isFeedbackId,parseFeedbackIdentity} from '../../feedback/contract.js';
import {FeedbackExportConflict,FeedbackExportLimit,type FeedbackStore} from '../feedback/store.js';
const unexpiredFeedback=(items:unknown[],now:number)=>items.filter(x=>!!x&&typeof x==='object'&&typeof (x as {expiresAt?:unknown}).expiresAt==='number'&&(x as {expiresAt:number}).expiresAt>now);
import {classifyRunnerAudience,isRunnerAudienceAction,isRunnerAudienceMode,type RunnerAudienceAction,type RunnerAudienceMode} from '../../account/runner-audience-contract.js';
import {ProfileStore} from './profile.js';
import {parseContactChoices,parseRunnerDisplayName,validContactEmail,PROFILE_CONSENT_VERSION,PROFILE_NAME_CHOICE_VERSION} from '../../account/runner-profile-contract.js';
import {AccountStore} from './store.js';
import {EmailLogin,normalizeLoginEmail,isEmailToken,randomEmailToken,safeFeedbackReturn} from './email-login.js';
import {EMAIL_LOGIN_POLICY_VERSION} from '../../account/account-public-config.js';
import {DIRECTORY_NOTICE_VERSION} from '../../account/runner-directory-contract.js';
import type {DirectoryStore} from './directory.js';
import type {Provider} from './google.js';
import {ACCOUNT_MAX_BYTES,parseImport,applyImport,applyAccountSync,changeStatus,removeAccountRace,type AccountData,type AccountView} from '../../account/runner-account-contract.js';
import {isSavedRaceStatus} from '../../utils-saved-races.js';
const encode=(b:Uint8Array)=>btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const random=()=>encode(crypto.getRandomValues(new Uint8Array(32)));
const hash=async(s:string)=>encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));
const hmac=async(secret:string,data:string)=>{const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return encode(new Uint8Array(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(data))));};
const validToken=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x);
const cookie=(r:Request,k:string)=>{const v=(r.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(k+'='));return v.length===1?v[0].slice(k.length+1):'';};
const SEC=1000, SESSION=7*24*3600, PENDING=5*60;
const baseHeaders={'Cache-Control':'no-store, private','Pragma':'no-cache','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
const json=(payload:unknown,status=200,cookies:string[]=[])=>
 {const headers=new Headers({...baseHeaders,'Content-Type':'application/json; charset=utf-8'});for(const v of cookies)headers.append('Set-Cookie',v);return new Response(JSON.stringify(payload),{status,headers});};
const redirect=(path:string,cookies:string[])=>{const h=new Headers({...baseHeaders,Location:path});for(const v of cookies)h.append('Set-Cookie',v);return new Response(null,{status:303,headers:h});};
const err=(code:string,status:number)=>json({ok:false,code},status);
const safePath=(x:unknown)=>x==='/en/my-races/'?x:'/moji-teki/';
const asRecord=(x:unknown)=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:null;
async function body(r:Request,limit=ACCOUNT_MAX_BYTES+8000){const len=Number(r.headers.get('Content-Length')||0);if(len>limit)throw Error('size');if(!r.body)throw Error('body');const reader=r.body.getReader(), chunks:Uint8Array[]=[];let total=0;try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit){await reader.cancel();throw Error('size');}chunks.push(value);}const all=new Uint8Array(total);let offset=0;for(const c of chunks){all.set(c,offset);offset+=c.byteLength;}return asRecord(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(all)));}finally{reader.releaseLock();}}
export type PublicAccountPolicy={
 policyVersion:string;
 authorizeStart(request:Request,body:Record<string,unknown>,now:number):Promise<'ok'|'invalid'|'limited'|'unavailable'>;
 authorizeWrite(accountId:string,now:number):Promise<boolean>;
 authorizeFeedbackWrite?(accountId:string,now:number):Promise<number>;
 loginAllowed():boolean;
 onLogin(accountId:string,created:boolean,now:number,recordPolicy?:boolean):Promise<void>;
 onActivity(accountId:string,now:number):Promise<void>;
 onOutcome(kind:'import'|'sync'|'status'|'remove'|'delete'|'conflict',now:number):Promise<void>;
 track?(owner:string,kind:string,now:number):Promise<boolean>;
 trackFeedbackPrompt?(request:Request,kind:'impression'|'click',now:number):Promise<boolean>;
 trackAudience?(request:Request,kind:RunnerAudienceAction,mode:RunnerAudienceMode,now:number):Promise<boolean>;
};
export type AccountConfig={origin:string;store:AccountStore;provider:Provider;subjectSecret:string;localOnly?:boolean;publicPolicy?:PublicAccountPolicy;profile?:ProfileStore;feedback?:FeedbackStore;emailLogin?:EmailLogin;emailLoginMetadata?:EmailLogin;directory?:DirectoryStore;now?:()=>number};
export function createAccountHandler(cfg:AccountConfig){
 const secure=cfg.origin.startsWith('https://');
 if(!secure&&!(cfg.localOnly&&/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(cfg.origin)))throw Error('unsafe origin');
 if(cfg.subjectSecret.length<32)throw Error('secret unavailable');
 const sessionKey=secure?'__Host-stk-runner':'stk-runner-local',browserKey=secure?'__Host-stk-oauth':'stk-oauth-local';
 const ck=(key:string,value:string,max:number)=>`${key}=${value}; Path=/; Max-Age=${max}; HttpOnly; SameSite=Lax${secure?'; Secure':''}`;
 const policy=cfg.publicPolicy;const hint=(value:string,max:number)=>'__Host-stk-runner-hint='+value+'; Path=/; Max-Age='+max+'; SameSite=Lax; Secure';
 const emailBrowserKey=secure?'__Host-stk-email-login':'stk-email-login-local';
 const cb=cfg.origin+'/api/runner-account?action=callback';
 return async(request:Request):Promise<Response>=>{
  const u=new URL(request.url);if(u.origin!==cfg.origin||u.pathname!=='/api/runner-account')return err('not_found',404);
  const a=u.searchParams.get('action')||'session',now=cfg.now?cfg.now():Math.floor(Date.now()/SEC),rawSession=cookie(request,sessionKey);
  try{
   if(request.method==='GET'){
    if(a==='callback'){
     const state=u.searchParams.get('state'),browser=cookie(request,browserKey),code=u.searchParams.get('code');
     if(!validToken(state)||!validToken(browser))return redirect('/moji-teki/?account=login-failed',[]);
     const pending=await cfg.store.consume(await hash(state),await hash(browser),now);
     if(!pending)return redirect('/moji-teki/?account=login-failed',[]);
     const back=safePath(pending.return_path.split('?')[0]);
     const params=new URL(pending.return_path,cfg.origin).searchParams;
     if(policy&&params.get('policy')!==policy.policyVersion)return redirect(back+'?account=login-failed',[ck(browserKey,'',0)]);
     const choice=params.get('contact'),contact=!!cfg.profile&&params.get('consent')===PROFILE_CONSENT_VERSION&&['a','n','an'].includes(choice||'');
     if(params.has('contact')&&!contact)return redirect(back+'?account=login-failed',[ck(browserKey,'',0)]);
     const accountIdentity=!!policy&&!!cfg.profile&&params.get('accountIdentity')==='1';
     const givenName=accountIdentity||!!cfg.profile&&params.get('nameChoice')===PROFILE_NAME_CHOICE_VERSION;
     if(params.has('nameChoice')&&!givenName)return redirect(back+'?account=login-failed',[ck(browserKey,'',0)]);
     const boundOwner=params.get('owner');
     if(!code||code.length>2048||u.searchParams.has('error'))return redirect(back+'?account=login-failed',[ck(browserKey,'',0)]);
     try {
      if(policy&&!policy.loginAllowed())return redirect(back+'?account=login-failed',[ck(browserKey,'',0)]);
      const identity=await cfg.provider.exchange({code,verifier:pending.verifier,nonce:pending.nonce,redirect:cb,contact:contact||accountIdentity,givenName});
      const sub=typeof identity==='string'?identity:identity.subject;
      if(typeof sub!=='string'||!sub||sub.length>255)throw Error('provider');
      const subjectHash=await hmac(cfg.subjectSecret,'google:'+sub);
      if(boundOwner){const active=validToken(rawSession)?await cfg.store.lookup(await hash(rawSession),now):null;if(active?.account_id!==boundOwner||await cfg.store.findUser(subjectHash)!==boundOwner)return redirect(back+'?account=login-failed',[ck(browserKey,'',0)]);}
      const registered=await cfg.store.userWithResult(subjectHash,crypto.randomUUID(),now);const owner=registered.accountId;
      if(registered.created&&givenName&&typeof identity!=='string'){const name=parseRunnerDisplayName(identity.givenName);if(name)try{await cfg.profile!.initializeName(owner,name);}catch{/* Optional name must not prevent sign-in. */}}
      let contactUnavailable=false;
      if(accountIdentity&&typeof identity!=='string'&&validContactEmail(identity.email)){try{await cfg.profile!.rememberAccountEmail(owner,identity.email);}catch{contactUnavailable=true;}}
      if(contact&&typeof identity!=='string'&&validContactEmail(identity.email)){
       // Email is acquired only following explicit choices and verified Google claims.
       try{await cfg.profile!.setContact(owner,identity.email,{alerts:choice!.includes('a'),news:choice!.includes('n')},now,boundOwner?Number(params.get('revision')):undefined);}catch{contactUnavailable=true;}
      }else if(contact)contactUnavailable=true;
      if(policy)await policy.onLogin(owner,registered.created,now,!boundOwner);
      if(validToken(rawSession))await cfg.store.logout(await hash(rawSession));
      const token=random();await cfg.store.session(await hash(token),owner,now,now+SESSION);
      if(cfg.emailLoginMetadata)try{await cfg.emailLoginMetadata.recordGoogleProof(await hash(token),now);}catch{/* Email optional; Google remains available. */}
      return redirect(back+'?account='+(contactUnavailable?'contact-unavailable':'ready'),[ck(browserKey,'',0),ck(sessionKey,token,SESSION),...(policy?[hint('1',SESSION)]:[])]);
     }catch{return redirect(back+'?account=login-failed',[ck(browserKey,'',0)]);}
    }
    if(a==='feedback-discovery'&&cfg.feedback){
     if(u.searchParams.size!==1)return err('invalid_request',400);
     return json({ok:true,...await cfg.feedback.discovery(now)});
    }
    if(a==='feedback-catalog'&&cfg.feedback){
     const q=u.searchParams, keys=['action','year','row','date','title','place','region'];
     if([...q.keys()].some(k=>!keys.includes(k))||keys.some(k=>q.getAll(k).length!==1))return err('invalid_request',400);
     const year=q.get('year')!,row=q.get('row')!,date=q.get('date')!,title=q.get('title')!,place=q.get('place')!,region=q.get('region')!;
     if(!/^20\d{2}$/.test(year)||!/^\d{1,6}$/.test(row)||!parseFeedbackIdentity({year:Number(year),row:Number(row),date,title,place,region}))return err('invalid_request',400);
     return json({ok:true,catalog:await cfg.feedback.catalog(Number(year),Number(row),date,title,place,region,now)});
    }
    const session=validToken(rawSession)?await cfg.store.lookup(await hash(rawSession),now):null;
    if(a==='session')return json({ok:true,signedIn:!!session},200,policy&&!session?[hint('',0)]:[]);
    if(!session)return err('sign_in_required',401);
    if(a==='feedback-mine'&&cfg.feedback){
     const edition=u.searchParams.get('edition'),after=u.searchParams.get('after')||'';
     if([...u.searchParams.keys()].some(k=>!['action','edition','after'].includes(k))||['edition','after'].some(k=>u.searchParams.getAll(k).length>1)||edition!==null&&!isFeedbackId(edition)||after&&!isFeedbackId(after)||edition&&after)return err('invalid_request',400);
     const page=await cfg.feedback.mine(session.account_id,await hash(rawSession),now,edition,after);if(!page)return err('session_changed',409);
     return json({ok:true,feedback:unexpiredFeedback(page.items,cfg.now?cfg.now():Math.floor(Date.now()/SEC)),createEpoch:page.createEpoch,version:page.version,next:page.next,context:await hmac(cfg.subjectSecret,'write:'+rawSession)});
    }
    if(a==='feedback-export'&&cfg.feedback){
     const sh=await hash(rawSession),feedback=await cfg.feedback.exportMine(session.account_id,sh,now),context=await hmac(cfg.subjectSecret,'write:'+rawSession);
     const active=await cfg.store.lookup(sh,cfg.now?cfg.now():Math.floor(Date.now()/SEC));if(active?.account_id!==session.account_id)return err('session_changed',409);
     return json({ok:true,feedback:unexpiredFeedback(feedback,cfg.now?cfg.now():Math.floor(Date.now()/SEC)),context});
    }
if(a==='email-status'&&cfg.emailLoginMetadata){if(u.search!=='?action=email-status')return err('invalid_request',400);try{return json({ok:true,emailLogin:await cfg.emailLoginMetadata.hasEmailLogin(session.account_id),canChangeEmail:!!await cfg.emailLoginMetadata.freshEmailProof(await hash(rawSession),session.account_id,now),canLinkEmail:!!await cfg.emailLoginMetadata.canLink(await hash(rawSession),session.account_id,now),hasGoogleLogin:await cfg.emailLoginMetadata.googleAccount(session.account_id),hasRecovery:await cfg.emailLoginMetadata.hasRecovery(session.account_id)});}catch{return err('unavailable',503);}}
    if(a==='directory-notice-status'&&cfg.directory){if(u.search!=='?action=directory-notice-status')return err('invalid_request',400);return json({ok:true,directoryNotice:await cfg.directory.status(session.account_id)});}
    if(a==='profile'&&cfg.profile){return json({ok:true,profile:await cfg.profile.read(session.account_id)});}
    if(a!=='data'&&a!=='export')return err('not_found',404);
    const data=await cfg.store.read(session.account_id);if(!data)return err('sign_in_required',401);
    if(policy)await policy.onActivity(session.account_id,now);
    if(a==='export'){
     let emailLogin: boolean|undefined;try{if(cfg.emailLoginMetadata)emailLogin=await cfg.emailLoginMetadata.hasEmailLogin(session.account_id);}catch{/* Optional email metadata must not block existing export. */}
     const exportPayload={ok:true,version:1,context:await hmac(cfg.subjectSecret,'write:'+rawSession),races:data.races,snapshots:data.snapshots,...(cfg.profile?{profile:await cfg.profile.read(session.account_id)}:{}),...(emailLogin!==undefined?{emailLogin}:{}),...(cfg.directory?{directoryNotice:await cfg.directory.status(session.account_id)}:{}),...(cfg.feedback?{feedback:await cfg.feedback.exportMine(session.account_id,await hash(rawSession),now)}:{})};
     const active=await cfg.store.lookup(await hash(rawSession),cfg.now?cfg.now():Math.floor(Date.now()/SEC));if(active?.account_id!==session.account_id)return err('session_changed',409);
     return json({...exportPayload,...(exportPayload.feedback?{feedback:unexpiredFeedback(exportPayload.feedback,cfg.now?cfg.now():Math.floor(Date.now()/SEC))}:{})});
    }
    return json({ok:true,data,context:await hmac(cfg.subjectSecret,'write:'+rawSession),canDelete:now-session.created_at<=900});
   }
   if(request.method!=='POST')return err('method',405);
   if(request.headers.get('Origin')!==cfg.origin||request.headers.get('Sec-Fetch-Site')==='cross-site'||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return err('origin',403);
   let b:Record<string,unknown>|null;try{b=await body(request,a==='audience'?256:a.startsWith('directory-notice')?1024:a==='feedback-save'?4096:a.startsWith('feedback-')?2048:policy&&(a==='start'||a==='email-start')?8192:(a==='email-finish'||a==='email-unlink'||a==='email-recovery-generate')?1024:ACCOUNT_MAX_BYTES+8000);}catch{return err('invalid_body',400);}if(!b)return err('invalid_body',400);
   if(a==='email-start'&&cfg.emailLogin&&policy){
    if(u.search!=='?action=email-start')return err('invalid_request',400);
    if(!await cfg.emailLogin.ready(now))return err('unavailable',503);
    const {email:input,linkExisting,changeEmail,recoveryCode,acknowledgeNew,feedbackReturn,emailPolicyVersion,...fields}=b;
    if(changeEmail!==undefined&&changeEmail!==true||changeEmail&&linkExisting||recoveryCode!==undefined&&(!isEmailToken(recoveryCode)||linkExisting||changeEmail))return err('invalid_request',400);
    const email=normalizeLoginEmail(input);
    if(emailPolicyVersion!==EMAIL_LOGIN_POLICY_VERSION)return err('invalid_request',400);
    if(feedbackReturn!==undefined&&(!safeFeedbackReturn(feedbackReturn)||linkExisting||changeEmail))return err('invalid_request',400);
    if(!email||typeof linkExisting!=='boolean'||(linkExisting||changeEmail||recoveryCode?acknowledgeNew!==undefined:acknowledgeNew!==true))return err('invalid_request',400);
    // Exact current public registration checks. No optional marketing/profile consent in this flow.
    if(Object.keys(fields).some(k=>!['returnPath','turnstileToken','ageConfirmed','termsAccepted','policyVersion'].includes(k)))return err('invalid_request',400);
    const allowed=await policy.authorizeStart(request,fields,now);
    if(allowed==='invalid')return err('challenge_failed',400);if(allowed==='limited')return err('rate_limited',429);if(allowed!=='ok')return err('unavailable',503);
    const sh=validToken(rawSession)?await hash(rawSession):null;
    const active=sh?await cfg.store.lookup(sh,now):null;
    if(linkExisting&&(!active||!sh||!await cfg.emailLogin.canLink(sh,active.account_id,now)))return err('fresh_google_required',403);
    const oldEmailHash=changeEmail&&active&&sh?await cfg.emailLogin.freshEmailProof(sh,active.account_id,now):null;
    if(changeEmail&&!oldEmailHash)return err('fresh_email_required',403);
    if(!linkExisting&&!changeEmail&&active)return err('already_signed_in',409);
    const old=cookie(request,emailBrowserKey);
    const browser=isEmailToken(old)?old:randomEmailToken();
    try{await cfg.emailLogin.start(email,browser,safePath(fields.returnPath),EMAIL_LOGIN_POLICY_VERSION,now,request.headers.get('CF-Connecting-IP')!,(linkExisting||changeEmail)&&active&&sh?{owner:active.account_id,sessionHash:sh,...(oldEmailHash?{oldEmailHash}:{})}:undefined,safeFeedbackReturn(feedbackReturn)?feedbackReturn:undefined,isEmailToken(recoveryCode)?recoveryCode:undefined);}catch{/* Generic response to avoid leaking account or delivery state. */}
    return json({ok:true},202,[ck(emailBrowserKey,browser,600)]);
   }
   if(a==='email-finish'&&cfg.emailLogin&&policy){
    if(!await cfg.emailLogin.ready(now))return err('unavailable',503);
    if(u.search!=='?action=email-finish'||!policy.loginAllowed()||Object.keys(b).length!==1||!isEmailToken(b.token))return err('invalid_request',400);
    const browser=cookie(request,emailBrowserKey),ip=request.headers.get('CF-Connecting-IP');if(!isEmailToken(browser)||!ip||ip.length>45||!/^[a-fA-F0-9:.]+$/.test(ip))return err('login_failed',403);
    if(!await cfg.emailLogin.authorizeFinish(ip,now))return err('rate_limited',429);
    const sh=validToken(rawSession)?await hash(rawSession):null;const active=sh?await cfg.store.lookup(sh,now):null;
    const result=await cfg.emailLogin.finish(b.token,browser,EMAIL_LOGIN_POLICY_VERSION,now,active&&sh?{owner:active.account_id,sessionHash:sh}:undefined);
    if(!result)return err('login_failed',403);
    if(result.linked)return json({ok:true,url:result.back+'?account='+(result.changed?'email-changed':'ready')},200,[ck(emailBrowserKey,'',0)]);
    const token=random();if(!await cfg.emailLogin.openSession(await hash(token),result.owner,result.emailHash,now,now+SESSION))return err('login_failed',403);
    await policy.onLogin(result.owner,result.created,now);
    return json({ok:true,url:result.feedbackPath?result.feedbackPath+'?feedback=1#race-feedback':result.back+'?account='+(result.recovered?'recovered':'ready')},200,[ck(emailBrowserKey,'',0),ck(sessionKey,token,SESSION),hint('1',SESSION)]);
   }
   if(a==='start'){
    if(policy){const allowed=await policy.authorizeStart(request,b,now);if(allowed==='invalid')return err('challenge_failed',400);if(allowed==='limited')return err('rate_limited',429);if(allowed!=='ok')return err('unavailable',503);}
    const browser=random(),state=random(),nonce=random(),verifier=random();
    const choices=cfg.profile&&b.contactPolicy===PROFILE_CONSENT_VERSION?parseContactChoices(b.contact):null;
    const contact=!!choices&&(choices.alerts||choices.news);
    const active=validToken(rawSession)?await cfg.store.lookup(await hash(rawSession),now):null;
    const accountIdentity=!!policy&&!!cfg.profile&&!active;
    const givenName=accountIdentity||!!cfg.profile&&b.nameChoice===PROFILE_NAME_CHOICE_VERSION&&!active;
    let path=safePath(b.returnPath)+(policy?'?policy='+policy.policyVersion:'');
    if(accountIdentity)path+=(path.includes('?')?'&':'?')+'accountIdentity=1';
    else if(givenName)path+=(path.includes('?')?'&':'?')+'nameChoice='+PROFILE_NAME_CHOICE_VERSION;
    if(contact){path+=(path.includes('?')?'&':'?')+'consent='+PROFILE_CONSENT_VERSION+'&contact='+(choices!.alerts?'a':'')+(choices!.news?'n':'');if(active){const p=await cfg.profile!.read(active.account_id);path+='&owner='+active.account_id+'&revision='+p.revision;}}
    await cfg.store.pending(await hash(state),{browser_hash:await hash(browser),nonce,verifier,return_path:path,expires_at:now+PENDING},now);
    return json({ok:true,url:await cfg.provider.authorize({state,nonce,challenge:await hash(verifier),redirect:cb,contact:contact||accountIdentity,givenName})},200,[ck(browserKey,browser,PENDING)]);
   }
   if(a==='feedback-telemetry'){
    if(u.search!=='?action=feedback-telemetry'||!policy?.trackFeedbackPrompt||Object.keys(b).length!==1||!(b.kind==='impression'||b.kind==='click'))return err('invalid_request',400);
    return await policy.trackFeedbackPrompt(request,b.kind,now)?json({ok:true}):err('invalid_or_limited',429);
   }
   if(a==='audience'){
    if(!policy?.trackAudience||Object.keys(b).length!==2||!isRunnerAudienceAction(b.kind)||!isRunnerAudienceMode(b.mode))return err('invalid_request',400);
    // Verified real session or explicit unknown; never create a session or touch account state.
    const active=validToken(rawSession)?await cfg.store.lookup(await hash(rawSession),now):null;
    const mode=classifyRunnerAudience(b.mode,!!active,!!rawSession||!!cookie(request,'__Host-stk-runner-hint'));
    return await policy.trackAudience(request,b.kind,mode,now)?json({ok:true}):err('invalid_or_limited',429);
   }
   if(!validToken(rawSession))return err('sign_in_required',401);
   const sh=await hash(rawSession),session=await cfg.store.lookup(sh,now);if(!session)return err('sign_in_required',401);
   if(a==='track'&&policy?.track){if(Object.keys(b).length!==1||typeof b.kind!=='string')return err('invalid_request',400);return await policy.track(session.account_id,b.kind,now)?json({ok:true}):err('invalid_or_limited',429);}
   const context=await hmac(cfg.subjectSecret,'write:'+rawSession);
   if(b.context!==context)return err('session_changed',409);
   if(a==='directory-notice-revoke'&&cfg.directory){if(u.search!=='?action=directory-notice-revoke'||Object.keys(b).length!==2||b.confirm!==true)return err('invalid_request',400);return await cfg.directory.revoke(session.account_id,sh,now)?json({ok:true,directoryNotice:await cfg.directory.status(session.account_id)}):err('session_changed',409);}
   if(a==='email-recovery-generate'&&cfg.emailLogin){
    if(u.search!=='?action=email-recovery-generate'||Object.keys(b).length!==2||b.confirm!==true)return err('invalid_request',400);
    const recoveryCode=await cfg.emailLogin.generateRecovery(sh,session.account_id,now);
    return recoveryCode?json({ok:true,recoveryCode}):err('fresh_email_required',403);
   }
   if(a==='email-unlink'&&cfg.emailLoginMetadata){
    if(u.search!=='?action=email-unlink'||Object.keys(b).length!==2||b.confirm!==true)return err('invalid_request',400);
    return await cfg.emailLoginMetadata.unlinkWithGoogle(sh,session.account_id,now)?json({ok:true}):err('fresh_google_required',403);
   }
   if(a==='feedback-save'||a==='feedback-withdraw'){
    if(!cfg.feedback)return err('disabled',404);
    const {context:_context,...payload}=b;
    if(a==='feedback-save'){
     const x=parseFeedbackEntry(payload);if(!x)return err('invalid_request',422);
     if(!cfg.feedback.collecting)return err('closed',403);
     if(policy){const retry=policy.authorizeFeedbackWrite?await policy.authorizeFeedbackWrite(session.account_id,now):60;if(retry>0){const r=err('rate_limited',429);r.headers.set('Retry-After',String(retry));return r;}}
     const result=await cfg.feedback.save(session.account_id,sh,x,now);
     if(typeof result==='string')return err(result,result==='closed'?403:409);return json({ok:true,mutation:result});
    }else{
     const x=parseFeedbackWithdrawal(payload);if(!x)return err('invalid_request',422);
     // Withdrawal must remain available when collection is disabled or write quota is exceeded.
     if(await cfg.feedback.withdraw(session.account_id,sh,x,now)!=='ok')return err('conflict',409);
    }
    return json({ok:true,withdrawn:true});
   }
   if(a==='logout'){await cfg.store.logout(sh);return json({ok:true},200,[ck(sessionKey,'',0),...(policy?[hint('',0)]:[])]);}
   if(policy&&a!=='delete'&&!await policy.authorizeWrite(session.account_id,now))return err('rate_limited',429);
   if(a==='directory-notice-grant'&&cfg.directory){if(u.search!=='?action=directory-notice-grant'||Object.keys(b).length!==4||b.confirm!==true||b.noticeVersion!==DIRECTORY_NOTICE_VERSION||!(b.signInEmail===null||typeof b.signInEmail==='string'))return err('invalid_request',400);const result=await cfg.directory.grant(session.account_id,sh,now,b.signInEmail);return result==='ok'?json({ok:true,directoryNotice:await cfg.directory.status(session.account_id)}):err(result,result==='invalid'?400:403);}
   if(a==='remove-account-email'&&cfg.profile){if(Object.keys(b).length!==2||b.confirm!==true)return err('invalid_request',400);return await cfg.profile.removeAccountEmail(session.account_id,sh,now)?json({ok:true,profile:await cfg.profile.read(session.account_id)}):err('session_changed',409);}
   if(a==='profile'&&cfg.profile){const choices=parseContactChoices(b.contact);if(!choices||b.contactPolicy!==PROFILE_CONSENT_VERSION||!Number.isSafeInteger(b.revision)||Object.keys(b).some(k=>!['context','revision','preferences','contact','contactPolicy','displayName','seasonGoals'].includes(k))||!['context','revision','preferences','contact','contactPolicy'].every(k=>Object.hasOwn(b,k)))return err('invalid_request',400);
    const result=await cfg.profile.save(session.account_id,sh,b.revision as number,b.preferences,choices,now,b.displayName,b.seasonGoals);if(result!=='ok')return err(result,result==='conflict'?409:400);return json({ok:true,profile:await cfg.profile.read(session.account_id)});}
   if(a==='delete'){
    if(b.confirm!==true||now-session.created_at>900)return err('recent_confirmation_required',403);
    if(!await cfg.store.delete(session.account_id,sh,now))return err('session_changed',409);if(policy)await policy.onOutcome('delete',now);return json({ok:true},200,[ck(sessionKey,'',0),...(policy?[hint('',0)]:[])]);
   }
   const data=await cfg.store.read(session.account_id);if(!data)return err('sign_in_required',401);
   if(!Number.isSafeInteger(b.revision)||b.revision!==data.revision){if(policy)await policy.onOutcome('conflict',now);return err('conflict',409);}
   const {revision,...current}=data;let next:AccountData|null=null;
   if(a==='import'){const local=parseImport(b.local);if(b.consent!==true||!local)return err('invalid_import',400);next=applyImport(local,current,b.choices);}
   else if(a==='sync'){next=applyAccountSync(b.data,current);}
   else if(a==='status'){if(typeof b.key==='string'&&isSavedRaceStatus(b.status))next=changeStatus(current,b.key,b.status);}
   else if(a==='remove'){if(b.confirm===true&&typeof b.key==='string')next=removeAccountRace(current,b.key);}
   else return err('not_found',404);
   if(!next)return err('invalid_change',400);
   if(!await cfg.store.update(session.account_id,revision,next,now,sh)){if(policy)await policy.onOutcome('conflict',now);return err('conflict',409);}
   if(policy){await policy.onOutcome(a as 'sync'|'import'|'status'|'remove',now);await policy.onActivity(session.account_id,now);}
   return json({ok:true,data:{...next,revision:revision+1} satisfies AccountView,context,canDelete:now-session.created_at<=900});
  }catch(e){if(e instanceof FeedbackExportConflict)return err('session_changed',409);if(e instanceof FeedbackExportLimit)return err('export_limit',413);return err('unavailable',503);}
 };
}
