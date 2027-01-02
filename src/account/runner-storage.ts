import type {RunnerDirectoryNotice} from './runner-directory-contract.js';
import { SAVED_RACES_STORAGE_KEY, LEGACY_SAVED_RACES_STORAGE_KEY, getSavedRaceKey, MAX_SAVED_RACES, parseSavedRacesJson, type MinimalStorage } from '../utils-saved-races.js';
import { COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY, getCompletedRaceSnapshotKey, validateCompletedRaceSnapshotsState } from '../utils-completed-snapshots.js';
import type {RunnerProfile} from './runner-profile-contract.js';
import { parseAccount, parseImport, type AccountView, type ImportData } from './runner-account-contract.js';
import { dispatchSavedRacesChanged } from '../saved-races-events.js';
const optedInToStage=()=>{try{if(new URLSearchParams(location.search).get('stk_account_preview')==='1')sessionStorage.setItem('stkPublicAccountStage','1');return sessionStorage.getItem('stkPublicAccountStage')==='1';}catch{return false;}};
export const stagingAccountEnabled=import.meta.env?.PUBLIC_STK_RUNNER_ACCOUNT_STAGING==='true'&&typeof window!=='undefined'&&location.origin==='https://tekaski-koledar.si'&&optedInToStage();
export const publicAccountEnabled=(import.meta.env?.PUBLIC_STK_RUNNER_ACCOUNT_ENABLED==='true'||stagingAccountEnabled)&&typeof window!=='undefined'&&location.origin==='https://tekaski-koledar.si';
export const accountPreviewEnabled=publicAccountEnabled;
const hasSessionHint=()=>{try{return document.cookie.split(';').some(v=>v.trim()==='__Host-stk-runner-hint=1');}catch{return false;}};
const endpoint='/api/runner-account';
export type RunnerApi={ok:boolean;signedIn?:boolean;data?:AccountView;canDelete?:boolean;code?:string;url?:string;context?:string;profile?:RunnerProfile;races?:AccountView["races"];snapshots?:AccountView["snapshots"];feedback?:unknown[];emailLogin?:boolean;canChangeEmail?:boolean;canLinkEmail?:boolean;hasGoogleLogin?:boolean;hasRecovery?:boolean;recoveryCode?:string;directoryNotice?:RunnerDirectoryNotice};
export const runnerCall=async(action:string,b?:object):Promise<{r:Response;v:RunnerApi}>=>{const r=await fetch(endpoint+'?action='+action,{method:b===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000),...(b===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(b)})});let v:RunnerApi;try{v=await r.json();}catch{v={ok:false};}return{r,v};};
export const getGuestStorage=():MinimalStorage|null=>{try{return window.localStorage;}catch{return null;}};
type Mode='loading'|'guest'|'account'|'unavailable';
const GUEST_OVERRIDE='stkAccountGuestMode';
export const guestOverride=()=>{try{return typeof window!=='undefined'&&window.sessionStorage.getItem(GUEST_OVERRIDE)==='true';}catch{return false;}};
export const hasRunnerSessionHint=hasSessionHint;
export const clearGuestOverride=()=>{try{window.sessionStorage.removeItem(GUEST_OVERRIDE);}catch{}};
let mode:Mode=accountPreviewEnabled&&!guestOverride()&&(!publicAccountEnabled||hasSessionHint())?'loading':'guest';
let view:AccountView|null=null,context='',canDelete=false,working:ImportData|null=null;
let revisionGeneration=0,dirty=false,flight:Promise<boolean>|null=null,loading:Promise<void>|null=null,blocked=false;
let message='';let timer:ReturnType<typeof setTimeout>|undefined;
const extra=new Map<string,string>(); // planner draft and local-only auxiliary flags never contaminate guest storage
const lang=()=>document.documentElement.lang==='en';
const t=(sl:string,en:string)=>lang()?en:sl;
function report(text:string){message=text;if(typeof document==='undefined'||!accountPreviewEnabled)return;queueMicrotask(()=>window.dispatchEvent(new Event('stk:account-sync-changed')));let box=document.querySelector<HTMLElement>('[data-account-sync-status]');
 if(!box){box=document.createElement('aside');box.dataset.accountSyncStatus='true';box.setAttribute('role','status');box.setAttribute('aria-live','polite');box.style.cssText='position:fixed;bottom:12px;left:12px;right:12px;max-width:680px;margin:auto;padding:10px 14px;border:1px solid #9db8a8;background:#f4faf5;color:#174e48;border-radius:12px;z-index:10000;box-shadow:0 2px 12px #0002;font:inherit';document.body.append(box);}
 box.replaceChildren();box.hidden=!text;if(!text)return;box.append(document.createTextNode(text));
 if(blocked&&working){const exp=document.createElement('button');exp.type='button';exp.textContent=t('Izvozi osnutek','Export draft');exp.style.marginLeft='10px';exp.addEventListener('click',()=>{const draft=cleanWorking();if(!draft)return;const url=URL.createObjectURL(new Blob([JSON.stringify({kind:'stk-my-races-backup',version:1,exportedAt:new Date().toISOString(),savedRaces:{version:2,races:draft.races},completedSnapshots:{version:1,snapshots:draft.snapshots}})],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='stk-neshranjeni-osnutek.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1200);});box.append(exp);}
 if(mode==='unavailable'&&!blocked){const reload=document.createElement('button');reload.textContent=t('Poskusi znova','Try again');reload.type='button';reload.style.marginLeft='10px';reload.onclick=()=>location.reload();box.append(reload);const guest=document.createElement('button');guest.type='button';guest.textContent=t('Uporabi brez računa','Use without account');guest.style.marginLeft='10px';guest.onclick=()=>{try{window.sessionStorage.setItem(GUEST_OVERRIDE,'true');location.reload();}catch{}};box.append(guest);}
 if(blocked){const b=document.createElement('button');b.type='button';b.textContent=t('Osveži račun','Reload account');b.style.marginLeft='10px';b.addEventListener('click',()=>{if(confirm(t('Neshranjene spremembe v tem zavihku se zavržejo. Nadaljujem?','Discard unconfirmed changes in this tab?'))){dirty=false;blocked=false;void refreshRunnerStorage(true);}});box.append(b);}
}
function accept(v:RunnerApi){if(!v.data||!Number.isSafeInteger(v.data.revision)||typeof v.context!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(v.context))throw Error('invalid account');const {revision,...d}=v.data;const a=parseAccount(d);if(!a)throw Error('invalid account');view={revision,...a};context=v.context;canDelete=v.canDelete===true;working={races:a.races,snapshots:a.snapshots};mode='account';}
function setMode(m:Mode){mode=m;view=null;context='';working=null;canDelete=false;extra.clear();dirty=false;blocked=false;revisionGeneration++;}
export function isRunnerAccount(){return accountPreviewEnabled&&mode==='account';}
export function getRunnerAccount(){return{mode,view,context,canDelete,dirty:dirty||!!flight,blocked,message};}
export async function refreshRunnerStorage(reloadView=false):Promise<void>{
 if(!accountPreviewEnabled||typeof window==='undefined'||guestOverride()||(publicAccountEnabled&&mode==='guest'&&!hasSessionHint()))return;
 if(loading)return loading;if(dirty||flight||blocked)return;
 const previous=mode,oldContext=context,oldRevision=view?.revision;
 loading=(async()=>{try{const {r,v}=await runnerCall('session');if(!r.ok){if(r.status===404&&!publicAccountEnabled){setMode('guest');return;}throw Error();}if(!v.signedIn){setMode('guest');report('');return;}
  const q=await runnerCall('data');if(q.r.status===401){setMode('guest');report('');return;}if(!q.r.ok)throw Error();if(dirty||flight)return;accept(q.v);if(oldContext&&oldContext!==context)extra.clear();report('');
 }catch{if(dirty||flight)return;setMode('unavailable');report(t('Račun ni dosegljiv. Osvežite stran; podatkov gostujočega seznama ne spreminjamo.','Account unavailable. Refresh; guest data will not be changed.'));}
 finally{if(previous!==mode||oldContext!==context||oldRevision!==view?.revision||reloadView){// A mounted planner can hold a guest storage handle; reload before any guest/account boundary changes.
 if(reloadView||(previous==='account'&&(mode!=='account'||oldContext!==context))||(previous==='guest'&&mode!=='guest')||(previous==='unavailable'&&mode==='account')){location.reload();return;}window.dispatchEvent(new Event('stk:account-loaded'));dispatchSavedRacesChanged();}}})();
 try{await loading;}finally{loading=null;}
}
export function readyRunnerStorage(){if(!accountPreviewEnabled)return Promise.resolve();return mode==='loading'||(publicAccountEnabled&&mode==='guest'&&hasSessionHint())?refreshRunnerStorage():Promise.resolve();}
function schedule(){dirty=true;revisionGeneration++;report(t('Sinhronizacija … sprememba še ni potrjena.','Syncing … change not yet confirmed.'));if(timer)clearTimeout(timer);timer=setTimeout(()=>void flushRunnerStorage(),10);}
const cleanWorking=():ImportData|null=>{if(!working)return null;const byKey=new Map(working.races.map(r=>[getSavedRaceKey(r),r]));return parseImport({races:working.races,snapshots:working.snapshots.filter(s=>{const r=byKey.get(getCompletedRaceSnapshotKey(s));return r?.status==='completed'&&r.date===s.date&&r.title===s.title;})});};
export function flushRunnerStorage():Promise<boolean>{
 if(flight)return flight;if(!dirty)return Promise.resolve(!blocked);if(!view||!working||!context||blocked)return Promise.resolve(false);
 const payload=cleanWorking();if(!payload){blocked=true;report(t('Sprememba ni veljavna; račun ni spremenjen.','Invalid change; account unchanged.'));return Promise.resolve(false);}
 const sentRevision=view.revision,sentContext=context,gen=revisionGeneration;
 flight=(async()=>{try{const {r,v}=await runnerCall('sync',{context:sentContext,revision:sentRevision,data:payload});
  if(r.status===401||v.code==='session_changed'){setMode('unavailable');location.reload();return false;}
  if(!r.ok||!v.data||v.context!==sentContext)throw Error(r.status===409?'conflict':'error');
  const saved=view&&working;const newest=working;accept(v);if(gen!==revisionGeneration&&saved&&newest){working=newest;dirty=true;}else{dirty=false;report(t('Sinhronizirano v Moj STK.','Synced to My STK.'));setTimeout(()=>{if(!dirty&&!blocked)report('');},2400);}return true;
 }catch(e){blocked=true;report(t('Sprememba ni potrjena. Druga naprava ali povezava je morda spremenila stanje. Osvežite račun pred novim poskusom.','Change not confirmed. Another device or connection may have changed state. Reload before trying again.'));return false;}
 finally{flight=null;window.dispatchEvent(new Event('stk:account-sync-changed'));if(dirty&&!blocked)setTimeout(()=>void flushRunnerStorage(),0);}})();return flight;
}
export async function settleRunnerStorage(){for(let i=0;i<10&&(dirty||flight);i++){if(!await flushRunnerStorage())return false;}return !dirty&&!flight&&!blocked;}
// All account storage is tab memory. Only the authenticated server persists it.
// Local preferences, analytics consent and guest races are never written by this adapter.
const adapter:MinimalStorage={getItem(key){if(mode!=='account'||!working)return null;if(key===SAVED_RACES_STORAGE_KEY)return JSON.stringify({version:2,races:working.races});if(key===COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY)return JSON.stringify({version:1,snapshots:working.snapshots});if(key===LEGACY_SAVED_RACES_STORAGE_KEY)return null;return extra.get(key)??null;},
 setItem(key,value){if(mode!=='account'||!working||blocked)throw Error('account unavailable');if(key===SAVED_RACES_STORAGE_KEY){const d=parseSavedRacesJson(value);if(!d)throw Error('invalid races');if(working.races.length===MAX_SAVED_RACES&&d.races.some(r=>!working!.races.some(x=>getSavedRaceKey(x)===getSavedRaceKey(r)))&&working.races.some(r=>!d.races.some(x=>getSavedRaceKey(x)===getSavedRaceKey(r))))throw Error('account limit');if(JSON.stringify(d.races)===JSON.stringify(working.races))return;working={...working,races:d.races};schedule();}else if(key===COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY){const d=validateCompletedRaceSnapshotsState(JSON.parse(value));if(!d)throw Error('invalid completed snapshots');if(JSON.stringify(d.snapshots)===JSON.stringify(working.snapshots))return;working={...working,snapshots:d.snapshots};schedule();}else if(key!==LEGACY_SAVED_RACES_STORAGE_KEY){extra.set(key,value);}},
 removeItem(key){if(key===SAVED_RACES_STORAGE_KEY||key===COMPLETED_RACE_SNAPSHOTS_STORAGE_KEY)throw Error('explicit account deletion required');extra.delete(key);}};
export const getRunnerStorage=():MinimalStorage|null=>!accountPreviewEnabled||mode==='guest'?getGuestStorage():mode==='account'?adapter:null;
export function adoptRunnerAccount(v:RunnerApi){if(dirty||flight||blocked)throw Error('sync pending');accept(v);window.dispatchEvent(new Event('stk:account-loaded'));dispatchSavedRacesChanged();}
let sessionChannel:BroadcastChannel|undefined;
export function notifyRunnerSessionChanged(){try{sessionChannel?.postMessage('changed');}catch{}}
if(accountPreviewEnabled&&typeof window!=='undefined'){
 try{sessionChannel=new BroadcastChannel('stk-account-session');sessionChannel.onmessage=()=>{if(!guestOverride()&&(mode==='account'||(mode==='guest'&&hasSessionHint()))){setMode('unavailable');location.reload();}};}catch{}
 window.addEventListener('beforeunload',event=>{if(dirty||flight||blocked){event.preventDefault();event.returnValue=true;}});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!dirty&&!flight&&!blocked)void refreshRunnerStorage();});
 window.addEventListener('pagehide',()=>{if(mode==='account')document.documentElement.style.visibility='hidden';});
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
}
