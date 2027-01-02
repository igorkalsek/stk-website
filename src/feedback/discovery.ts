import {observeFeedbackPrompt} from './telemetry.js';
import { feedbackProfileEligible,feedbackEligibleKeys,FEEDBACK_DISCOVERY_MAX,parseFeedbackIdentity,type FeedbackIdentity } from './contract.js';
import type { PublicRaceEvent } from '../utils-event-detail.js';
import {getRunnerAccount,guestOverride,hasRunnerSessionHint} from '../account/runner-storage.js';

export const feedbackDiscoveryEnabled=()=>import.meta.env?.PUBLIC_STK_FEEDBACK_ENABLED==='true';
const buildKeys=()=>import.meta.env?.PUBLIC_STK_FEEDBACK_ELIGIBLE_KEYS;
export const feedbackIdentity=(e:PublicRaceEvent):FeedbackIdentity=>({year:Number(e.year),row:Number(e.row),date:e.date,title:e.naziv_prireditve,place:e.place,region:e.region});
export const feedbackIdentityKey=(x:FeedbackIdentity)=>JSON.stringify([x.year,x.row,x.date,x.title,x.place,x.region]);
export type Discovery={items:FeedbackIdentity[];validUntil:number};
export function parseDiscovery(value:unknown,keys:unknown,now:number):Discovery{
 const empty={items:[],validUntil:now};
 if(!value||typeof value!=='object')return empty;
 const v=value as {ok?:unknown;items?:unknown;validUntil?:unknown};
 if(v.ok!==true||!Array.isArray(v.items)||v.items.length>FEEDBACK_DISCOVERY_MAX||!Number.isSafeInteger(v.validUntil)||Number(v.validUntil)<=now||Number(v.validUntil)>now+600)return empty;
 const parsed=v.items.map(parseFeedbackIdentity);if(parsed.some(x=>!x))return empty;
 // Validate every identity before filtering; a duplicate outside build keys also fails closed.
 const candidates=parsed as FeedbackIdentity[];
 if(new Set(candidates.map(x=>x.year+':'+x.row)).size!==candidates.length)return empty;
 const allow=feedbackEligibleKeys(keys);if(!allow)return empty;
 const items=candidates.filter(x=>allow.has(x.year+':'+x.row));
 return {items,validUntil:Number(v.validUntil)};
}
export const discoveryFinderPath=(lang:'sl'|'en',year:number)=> (lang==='en'?'/en/find-races/':'/iskalnik-tekov/')+'?year='+year+'&feedback=1';
let current:Discovery={items:[],validUntil:0},pending:Promise<Discovery>|null=null;
const epoch=()=>Math.floor(Date.now()/1000);
export const currentDiscovery=()=>current.validUntil>epoch()?current:{items:[],validUntil:epoch()};
export function loadDiscovery(force=false):Promise<Discovery>{
 if(!feedbackDiscoveryEnabled()||typeof window==='undefined')return Promise.resolve({items:[],validUntil:epoch()});
 if(pending)return pending;
 if(!force&&current.validUntil>epoch())return Promise.resolve(current);
 pending=(async()=>{try{
   const r=await fetch('/api/runner-account?action=feedback-discovery',{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)});
   current=r.ok?parseDiscovery(await r.json(),buildKeys(),epoch()):{items:[],validUntil:epoch()+60};
  }catch{current={items:[],validUntil:epoch()+60};}
  finally{pending=null;}return current;})();
 return pending;
}
export function eventInDiscovery(e:PublicRaceEvent,d:Discovery){
 const parsed=parseFeedbackIdentity(feedbackIdentity(e));
 return !!parsed&&d.validUntil>epoch()&&d.items.some(i=>feedbackIdentityKey(i)===feedbackIdentityKey(parsed));
}
// At most one bounded fetch per page / five-minute lease; clear when stale even
// on a backgrounded tab and revalidate on navigation back or visibility.
let started=false,timer:number|undefined;
const listeners=new Set<(d:Discovery)=>void>();
async function publish(force=false){
 const d=await loadDiscovery(force);
 listeners.forEach(fn=>fn(d));
 if(timer)window.clearTimeout(timer);
 if(d.items.length)timer=window.setTimeout(()=>{listeners.forEach(fn=>fn(currentDiscovery()));if(!document.hidden)void publish(true);},Math.max(1000,(d.validUntil-epoch())*1000));
}
export function watchDiscovery(fn:(d:Discovery)=>void){
 if(!feedbackDiscoveryEnabled()||typeof window==='undefined')return ()=>{};
 listeners.add(fn);fn(currentDiscovery());
 if(!started){started=true;void publish();document.addEventListener('visibilitychange',()=>{if(!document.hidden)void publish(true);});window.addEventListener('pageshow',e=>{if(e.persisted)void publish(true);});}
 else if(current.validUntil<=epoch())void publish();
 return ()=>listeners.delete(fn);
}

// Owner state is deliberately tab-memory only, with no answers, account IDs or
// tracking data in markup/storage. Unknown, incomplete or archived snapshots
// cannot establish that an edition has not already been answered.
type OwnIdentity=FeedbackIdentity&{state:string;expiresAt:number};
type Ownership={context:string;items:OwnIdentity[];complete:boolean;validUntil:number};
let ownership:Ownership|null=null;
export function publishFeedbackOwnership(context:string,items:OwnIdentity[],complete:boolean){
 const verified=items.map(x=>{const id=parseFeedbackIdentity({year:x.year,row:x.row,date:x.date,title:x.title,place:x.place,region:x.region});return id?{...id,state:x.state,expiresAt:x.expiresAt}:null;});
 ownership={context,items:verified.filter((x):x is OwnIdentity=>x!==null),complete:complete&&!verified.includes(null),validUntil:epoch()+300};
 refreshContextLinks(currentDiscovery());
}
export function clearFeedbackOwnership(){ownership=null;refreshContextLinks(currentDiscovery());}
function promptState(id:FeedbackIdentity):'invite'|'owned'|'managed'|'unknown'{
 const account=getRunnerAccount();
 if(!hasRunnerSessionHint()&&account.mode==='guest')return 'invite';
 if(guestOverride()||account.mode!=='account'||!hasRunnerSessionHint()||!ownership||ownership.context!==account.context||ownership.validUntil<=epoch())return 'unknown';
 const active=ownership.items.filter(x=>x.expiresAt>epoch());
 const owned=active.find(x=>feedbackIdentityKey(x)===feedbackIdentityKey(id));
 if(owned)return owned.state==='accepted'?'owned':'managed';
 // A previously archived snapshot may have a different identity. Suppress
 // new prompts rather than guessing that its edition is unrelated.
 return !account.dirty&&!account.blocked&&ownership.complete&&!active.some(x=>x.state==='archived')?'invite':'unknown';
}
type Placement='completed'|'confirmation'|'results'|'finder';
export function feedbackContextLink(event:PublicRaceEvent|null,lang:'sl'|'en',path:string,escape:(s:string)=>string,placement:Placement='completed'){
 if(!feedbackDiscoveryEnabled()||!event||!feedbackProfileEligible(buildKeys(),event.year,event.row))return '';
 const identity=parseFeedbackIdentity(feedbackIdentity(event));if(!identity)return '';
 const url=new URL(path,'https://tekaski-koledar.si');
 if(url.origin!=='https://tekaski-koledar.si'||!/^\/(?:tek|en\/races)\/20\d{2}\/r\d{6}-[a-z0-9-]+\/$/.test(url.pathname))return '';
 url.searchParams.set('feedback','1');url.hash='race-feedback';
 const href=url.pathname+url.search+url.hash;
 const css=placement==='finder'?'button button-small button-primary search-detail-cta':placement==='confirmation'?'button button-small button-primary feedback-context-confirmation':'feedback-completed-link';
 return '<a hidden class="'+css+'" data-feedback-context="'+escape(JSON.stringify(identity))+'" data-feedback-placement="'+placement+'" data-feedback-lang="'+lang+'" data-feedback-href="'+escape(href)+'"'+(placement==='completed'?' data-feedback-completed="'+escape(JSON.stringify(identity))+'"':'')+' href="'+escape(href)+'">'+(lang==='en'?'Share your experience →':'Delite svojo izkušnjo →')+'</a>';
}
export const completedFeedbackLink=feedbackContextLink;
export function setFeedbackContextSurface(root:HTMLElement,event:PublicRaceEvent|null,lang:'sl'|'en',path:string,escape:(s:string)=>string){
 root.innerHTML=feedbackContextLink(event,lang,path,escape,'confirmation');refreshCompletedFeedbackPrompts();
 if(root.firstElementChild&&hasRunnerSessionHint()&&!guestOverride()&&ownership&&ownership.validUntil<=epoch())void import('./client.js').then(m=>m.refreshContextualOwnerState());
}
// The personal invitation is derived from verified completed races across
// loaded years and the existing owner inventory. Never guess when either is unknown.
let pendingContext='',pendingCandidates:FeedbackIdentity[]=[];
const pendingSignatures=new WeakMap<HTMLElement,string>();
export function setPendingFeedbackCandidates(events:PublicRaceEvent[]){
 const account=getRunnerAccount();
 pendingContext=account.mode==='account'?account.context:'';
 const parsed=events.map(e=>parseFeedbackIdentity(feedbackIdentity(e))).filter((x):x is FeedbackIdentity=>!!x);
 pendingCandidates=[...new Map(parsed.map(x=>[feedbackIdentityKey(x),x])).values()].sort((a,b)=>b.date.localeCompare(a.date)||a.row-b.row);
 refreshCompletedFeedbackPrompts();
}
function renderPendingCard(d:Discovery){
 const host=document.querySelector<HTMLElement>('[data-feedback-pending]');
 if(!host)return;
 const account=getRunnerAccount(),en=host.dataset.feedbackLanguage==='en';
 const keys=new Set(d.validUntil>epoch()?d.items.map(feedbackIdentityKey):[]);
 const confirmation=document.querySelector('[data-feedback-placement=confirmation]:not([hidden])');
 const matches=!confirmation&&account.mode==='account'&&account.context===pendingContext&&hasRunnerSessionHint()&&!guestOverride()?pendingCandidates.filter(id=>keys.has(feedbackIdentityKey(id))&&promptState(id)==='invite'):[];
 const wasHidden=host.hidden;host.hidden=matches.length===0;
 if(wasHidden!==host.hidden)window.dispatchEvent(new Event('stk:feedback-pending-updated'));
 if(!matches.length){host.replaceChildren();pendingSignatures.delete(host);return;}
 const signature=JSON.stringify(matches.map(feedbackIdentityKey));
 if(pendingSignatures.get(host)===signature)return;
 pendingSignatures.set(host,signature);
 const heading=document.createElement('h2');heading.textContent=en?'Your races, your experience':'Vaši teki, vaše izkušnje';
 const p=document.createElement('p'),n=matches.length;
 p.textContent=en?`You have ${n} completed ${n===1?'race':'races'} awaiting feedback. Help improve future races in a few taps.`:
 n===1?'Za en opravljen tek še niste delili mnenja. Pomagajte izboljšati prihodnje prireditve.':`Za ${n} ${n===2?'opravljena teka':n===3||n===4?'opravljene teke':'opravljenih tekov'} še niste delili mnenja. Pomagajte izboljšati prihodnje prireditve.`;
 const copy=document.createElement('div');copy.append(heading,p);
 const button=document.createElement('button');button.type='button';button.className='button button-primary button-small';button.textContent=en?'Share feedback':'Delite izkušnje';
 button.onclick=async()=>{if(button.disabled||promptState(matches[0])!=='invite')return;button.disabled=true;try{await (await import('./client.js')).openPendingFeedback(en?'en':'sl',matches[0]);}finally{button.disabled=false;}};
 host.replaceChildren(copy,button);observeFeedbackPrompt(button,true);
}
let completedWatch=false;
function refreshContextLinks(d:Discovery){
 if(typeof document==='undefined')return;
 const keys=new Set(d.validUntil>epoch()?d.items.map(feedbackIdentityKey):[]);
 const links=[...document.querySelectorAll<HTMLAnchorElement>('[data-feedback-context]')];
 const confirmation=links.find(a=>a.dataset.feedbackPlacement==='confirmation'&&!a.closest<HTMLElement>('[data-my-races-completion]')?.hidden);
 let shownConfirmation='';
 // Render the confirmation first so the same card does not get a duplicate
 // invitation while it is visible. Preserve the regular card after dismissal.
 const ordered=confirmation?[confirmation,...links.filter(x=>x!==confirmation)]:links;
 for(const a of ordered){
  try{const id=parseFeedbackIdentity(JSON.parse(a.dataset.feedbackContext||''));if(!id){a.hidden=true;continue;}
   const key=feedbackIdentityKey(id),open=keys.has(key),mode=promptState(id),where=a.dataset.feedbackPlacement,en=a.dataset.feedbackLang==='en';
   const explicit=where==='finder';
   const ownerLink=(en?'/en/my-races/':'/moji-teki/')+'?year='+id.year+'&view=season#my-feedback';
   let label='',href=a.dataset.feedbackHref||'';
   if(open&&mode==='invite')label=where==='confirmation'?(en?'Would you recommend it? Share feedback':'Bi ta tek priporočili? Delite izkušnjo'):where==='results'?(en?'Did you take part? Share feedback':'Ste tekli? Delite izkušnjo'):explicit?(en?'Share feedback':'Delite izkušnjo'):(en?'Share your experience →':'Delite svojo izkušnjo →');
   else if(open&&mode==='owned'&&where!=='confirmation')label=en?'Feedback submitted · Edit':'Izkušnja oddana · Uredite';
   else if((mode==='owned'||mode==='managed')&&where==='completed'){label=en?'Feedback submitted · Manage':'Izkušnja oddana · Upravljajte';href='#my-feedback';}
   else if(open&&explicit){label=mode==='managed'?(en?'Feedback submitted':'Izkušnja oddana'):(en?'View runner feedback':'Poglejte izkušnje tekačev');if(mode==='managed')href=ownerLink;else {const neutral=new URL(href,'https://tekaski-koledar.si');neutral.searchParams.delete('feedback');href=neutral.pathname+neutral.search+neutral.hash;}}
   if(where==='confirmation'&&(a!==confirmation||mode!=='invite'))label='';
   if(where==='completed'&&shownConfirmation===key&&mode==='invite')label='';
   a.hidden=!label;if(label){a.href=href;a.textContent=label;if(where==='confirmation')shownConfirmation=key;}observeFeedbackPrompt(a,!!label&&mode==='invite'&&open);
  }catch{a.hidden=true;}
 }
 const progress=document.querySelector<HTMLElement>('[data-ms-feedback-progress]');
 if(progress){
   const completedLinks=[...document.querySelectorAll<HTMLAnchorElement>('[data-my-season-app] [data-feedback-context]')];
   const available=new Map<string,'invite'|'owned'|'managed'>();
   for(const a of completedLinks)try{const id=parseFeedbackIdentity(JSON.parse(a.dataset.feedbackContext||''));if(!id)continue;const key=feedbackIdentityKey(id),mode=promptState(id);if(keys.has(key)&&mode==='invite'||mode==='owned'||mode==='managed')available.set(key,mode);}catch{}
   const total=available.size,done=[...available.values()].filter(mode=>mode!=='invite').length;
   progress.hidden=!total||getRunnerAccount().mode!=='account';
   if(!progress.hidden){const en=progress.dataset.language==='en';progress.textContent=en?'Feedback submitted: '+done+' / '+total+' eligible completed races':'Oddana mnenja: '+done+' / '+total+' tekov, za katere lahko delite izkušnjo';}
 }
 renderPendingCard(d);
 const ownerHost=document.querySelector<HTMLElement>('[data-feedback-own]');
 document.querySelectorAll<HTMLElement>('[data-feedback-manage-shortcut]').forEach(a=>{a.hidden=!ownerHost||ownerHost.hidden||!ownership||getRunnerAccount().mode!=='account'||ownership.context!==getRunnerAccount().context||guestOverride()||!hasRunnerSessionHint()||!ownership.items.some(x=>x.expiresAt>epoch());const parent=a.closest<HTMLElement>('[data-feedback-discovery=my-races]');if(parent)parent.hidden=a.hidden&&!!parent.querySelector('[data-feedback-discovery-link][hidden]');});
 // Keep actual edit controls unavailable whenever the current public lease is
 // closed; owner withdrawal/export remain independent of it.
 document.querySelectorAll<HTMLElement>('[data-feedback-owner-edit]').forEach(a=>{a.hidden=getRunnerAccount().mode!=='account'||!hasRunnerSessionHint()||guestOverride()||!ownership||ownership.context!==getRunnerAccount().context||!keys.has(a.dataset.feedbackOwnerEdit||'');});
}
export function refreshCompletedFeedbackPrompts(){
 if(typeof document==='undefined')return;
 refreshContextLinks(currentDiscovery());
 if(!feedbackDiscoveryEnabled())return;
 // An empty personal invitation mount is not a discovery surface. Guest
 // override/unknown account (and accounts with no completed candidates) must
 // not add any requests merely because that empty section exists.
 const account=getRunnerAccount();
 const pendingEligible=pendingCandidates.length>0&&account.mode==='account'&&account.context===pendingContext&&hasRunnerSessionHint()&&!guestOverride();
 if(!document.querySelector('[data-feedback-context],[data-feedback-owner-edit]')&&!pendingEligible)return;
 if(!completedWatch){completedWatch=true;watchDiscovery(d=>{refreshContextLinks(d);if(d.items.length&&ownership&&ownership.validUntil<=epoch()&&hasRunnerSessionHint()&&!guestOverride()&&document.querySelector('[data-feedback-context],[data-feedback-pending]')&&!document.querySelector('dialog.stk-feedback-form[open]'))void import('./client.js').then(m=>m.refreshContextualOwnerState());});window.addEventListener('stk:account-sync-changed',()=>refreshContextLinks(currentDiscovery()));}
 // My races already loads its owner inventory. Only explicit result/discovery
 // lists without that surface need one bounded contextual account read.
 if(!document.querySelector('[data-feedback-own]')&&hasRunnerSessionHint()&&!guestOverride())void import('./client.js').then(m=>m.initFeedbackSurfaces());
}
