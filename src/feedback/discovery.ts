import { feedbackProfileEligible,parseFeedbackIdentity,type FeedbackIdentity } from './contract.js';
import type { PublicRaceEvent } from '../utils-event-detail.js';

export const feedbackDiscoveryEnabled=()=>import.meta.env?.PUBLIC_STK_FEEDBACK_ENABLED==='true';
const buildKeys=()=>import.meta.env?.PUBLIC_STK_FEEDBACK_ELIGIBLE_KEYS;
export const feedbackIdentity=(e:PublicRaceEvent):FeedbackIdentity=>({year:Number(e.year),row:Number(e.row),date:e.date,title:e.naziv_prireditve,place:e.place,region:e.region});
export const feedbackIdentityKey=(x:FeedbackIdentity)=>JSON.stringify([x.year,x.row,x.date,x.title,x.place,x.region]);
export type Discovery={items:FeedbackIdentity[];validUntil:number};
export function parseDiscovery(value:unknown,keys:unknown,now:number):Discovery{
 const empty={items:[],validUntil:now};
 if(!value||typeof value!=='object')return empty;
 const v=value as {ok?:unknown;items?:unknown;validUntil?:unknown};
 if(v.ok!==true||!Array.isArray(v.items)||v.items.length>307||!Number.isSafeInteger(v.validUntil)||Number(v.validUntil)<=now||Number(v.validUntil)>now+600)return empty;
 const parsed=v.items.map(parseFeedbackIdentity);if(parsed.some(x=>!x))return empty;
 const items=(parsed as FeedbackIdentity[]).filter(x=>feedbackProfileEligible(keys,x.year,x.row));
 if(new Set(items.map(x=>x.year+':'+x.row)).size!==items.length)return empty;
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

export function completedFeedbackLink(event:PublicRaceEvent|null,lang:'sl'|'en',path:string,escape:(s:string)=>string){
 if(!feedbackDiscoveryEnabled()||!event||!feedbackProfileEligible(buildKeys(),event.year,event.row))return '';
 const identity=parseFeedbackIdentity(feedbackIdentity(event));if(!identity)return '';
 // The canonical detail URL is constructed by the existing race-detail helper.
 const url=new URL(path,'https://tekaski-koledar.si');
 if(url.origin!=='https://tekaski-koledar.si'||!/^\/(?:tek|en\/races)\/20\d{2}\/r\d{6}-[a-z0-9-]+\/$/.test(url.pathname))return '';
 url.searchParams.set('feedback','1');url.hash='race-feedback';
 return '<a hidden class="feedback-completed-link" data-feedback-completed="'+escape(JSON.stringify(identity))+'" href="'+escape(url.pathname+url.search+url.hash)+'">'+(lang==='en'?'Share your experience (private) →':'Delite svojo izkušnjo (zasebno) →')+'</a>';
}
let completedWatch=false;
function refreshCompletedLinks(d:Discovery){
 const keys=new Set(d.validUntil>epoch()?d.items.map(feedbackIdentityKey):[]);
 document.querySelectorAll<HTMLAnchorElement>('[data-feedback-completed]').forEach(a=>{
  try{const id=parseFeedbackIdentity(JSON.parse(a.dataset.feedbackCompleted||''));a.hidden=!id||!keys.has(feedbackIdentityKey(id));}catch{a.hidden=true;}
 });
}
export function refreshCompletedFeedbackPrompts(){
 if(!feedbackDiscoveryEnabled()||typeof document==='undefined'||!document.querySelector('[data-feedback-completed]'))return;
 refreshCompletedLinks(currentDiscovery());
 if(!completedWatch){completedWatch=true;watchDiscovery(refreshCompletedLinks);}
}
