// Only called when the dedicated feature flag is enabled; no extra requests otherwise.
type Turnstile = {render: (element: HTMLElement, options: Record<string,unknown>)=>string; remove:(id:string)=>void};
const api = () => (window as Window & {turnstile?:Turnstile}).turnstile;
let pending: Promise<number>|undefined;
let readyUntil = 0;
let retryAfter = 0;
let queue: (()=>void)[] = [];
const status = async () => {
  const response = await fetch('/api/site-event',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(5000)});
  if(!response.ok) return null;
  return await response.json() as {enabled?:boolean;verified?:boolean;validForSeconds?:number};
};
const getChallenge = async (sitekey:string):Promise<string> => {
  if (!sitekey) return '';
  // Existing proposal form may already load the Turnstile script.
  if (!api()) {
    if (!document.querySelector('script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]')) {
      const script=document.createElement('script');script.async=true;
      script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      document.head.append(script);
    }
    const deadline=Date.now()+8000;
    while(!api() && Date.now()<deadline) await new Promise(resolve=>window.setTimeout(resolve,100));
  }
  const widget=api();if(!widget || !document.body) return '';
  return await new Promise<string>(resolve=>{
    const slot=document.createElement('div');
    // No modal or page blocking. Any interactive verification can be ignored.
    slot.style.cssText='max-width:100%;margin-inline:auto;width:300px';
    document.body.append(slot);
    let id:string|undefined, done=false;
    const finish=(token='')=>{
      if(done)return;done=true;window.clearTimeout(timer);
      if(id!==undefined)try{widget.remove(id);}catch{}
      slot.remove();resolve(token);
    };
    const timer=window.setTimeout(()=>finish(),15000);
    try {
      id=widget.render(slot,{sitekey,action:'analytics-session',appearance:'interaction-only',
        language:window.location.pathname.startsWith('/en/')?'en':'sl',callback:(token:string)=>finish(token),
        'error-callback':()=>finish(),'expired-callback':()=>finish(),'timeout-callback':()=>finish(),retry:'never'});
      if(done && id!==undefined)try{widget.remove(id);}catch{}
    }catch{finish();}
  });
};
const establish=async(sitekey:string,stillAllowed:()=>boolean)=>{
  try{
    const first=await status();
    if(!first || first.enabled!==true || !stillAllowed())return 0;
    if(first.verified===true)return Math.max(0,(first.validForSeconds||0)-10);
    const token=await getChallenge(sitekey);
    if(!token || !stillAllowed())return 0;
    const response=await fetch('/api/site-event',{method:'POST',credentials:'same-origin',cache:'no-store',
      headers:{'content-type':'text/plain;charset=utf-8'},body:JSON.stringify({analytics_gate:token}),signal:AbortSignal.timeout(6000)});
    if(!response.ok)return 0;
    // Confirm browser accepted the HttpOnly cookie; never submit on a false proof.
    const confirmed=await status();
    return confirmed?.enabled===true && confirmed.verified===true ? Math.max(0,(confirmed.validForSeconds||0)-10) : 0;
  }catch{return 0;}
};
export function withAnalyticsSession(sitekey:string,stillAllowed:()=>boolean,send:()=>void){
  if(!stillAllowed())return;
  if(Date.now()<readyUntil){send();return;}
  if(Date.now()<retryAfter)return;
  if(queue.length<15)queue.push(send);
  if(pending)return;
  pending=establish(sitekey,stillAllowed);
  void pending.then(seconds=>{
    const ok=Number.isFinite(seconds)&&seconds>0;
    // Recheck near-expiry server-side on each page; expiry is not a tracking ID.
    if(ok)readyUntil=Date.now()+Math.min(seconds,60)*1000;
    else retryAfter=Date.now()+60_000;
    const batch=queue;queue=[];pending=undefined;
    if(ok&&stillAllowed())for(const fn of batch)try{fn();}catch{}
  });
}
