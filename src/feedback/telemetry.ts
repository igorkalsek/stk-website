// Bounded anonymous page events; no persistent identifiers, no race information.
// At most one viewed invitation and one click per page, independent of rerenders.
import {trackFeedbackPrompt} from '../lib/stkAnalytics.js';
import {guestOverride} from '../account/runner-storage.js';
let displayed=false,clicked=false;
const observed=new WeakSet<HTMLElement>();
let observer:IntersectionObserver|undefined;
const active=(el:HTMLElement)=>!guestOverride()&&el.dataset.feedbackTelemetry==='true'&&!el.hidden&&!el.closest('[hidden]')&&el.isConnected&&el.getClientRects().length>0;
export function observeFeedbackPrompt(el:HTMLElement,eligible:boolean){
 el.dataset.feedbackTelemetry=eligible&&!guestOverride()?'true':'false';
 if(!eligible||guestOverride())return;
 if(observed.has(el))return;observed.add(el);
 el.addEventListener('click',()=>{if(!clicked&&active(el)){clicked=true;trackFeedbackPrompt('click');}}, {capture:true});
 if(typeof IntersectionObserver==='undefined'||displayed)return;
 observer??=new IntersectionObserver(entries=>{
   if(displayed)return;
   if(entries.some(entry=>entry.isIntersecting&&entry.intersectionRatio>=0.5&&active(entry.target as HTMLElement))){
    displayed=true;trackFeedbackPrompt('impression');observer?.disconnect();
   }
 },{threshold:0.5});
 observer.observe(el);
}
