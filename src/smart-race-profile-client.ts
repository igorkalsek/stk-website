import { SAVED_RACES_CHANGED_EVENT } from './saved-races-events.js';
import { getEventDatePhase, getTodayIsoInLjubljana } from './utils-date.js';
/** Only presents existing state; never sets, stores or syncs a runner status. */
export function initSmartRaceProfile(root: ParentNode=document){
  const grid=root.querySelector<HTMLElement>('[data-event-detail-view]');
  if(!grid || grid.dataset.smartProfileInitialized==='true')return;
  grid.dataset.smartProfileInitialized='true';
  const date=grid.dataset.analyticsEventDate||'';
  const plan=grid.querySelector<HTMLElement>('[data-smart-group="smart-plan"]');
  const recommendation=grid.querySelector<HTMLElement>('[data-smart-profile-recommendation]');
  const control=grid.querySelector<HTMLSelectElement>('[data-race-status-control]');
  const update=()=>{
    const active=Boolean(plan&&control?.value==='registered'&&getEventDatePhase(date)!=='past');
    plan?.classList.toggle('smart-profile-recommended',active);
    if(recommendation) recommendation.hidden=!active;
    // Keep visual and focus order stable; do not auto-open panels or move focused controls.
  };
  if(control){
    control.addEventListener('change',update);
    window.addEventListener(SAVED_RACES_CHANGED_EVENT,update);
    window.addEventListener('stk:account-loaded',()=>queueMicrotask(update));
    window.addEventListener('pageshow',update);
    update();
    // The existing saved-race controller can set select.value asynchronously.
    queueMicrotask(update);
  }
  const reveal=(hash:string)=>{
    let id='';try{id=decodeURIComponent(hash.slice(1));}catch{return}
    const target=id && document.getElementById(id);if(!target)return;
    for(let n:HTMLElement|null=target;n;n=n.parentElement)if(n instanceof HTMLDetailsElement)n.open=true;
    const descendant=target.querySelector<HTMLDetailsElement>('details.race-editorial-disclosure');if(descendant)descendant.open=true;
  };
  reveal(location.hash);
  window.addEventListener('hashchange',()=>reveal(location.hash));
  root.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach(a=>a.addEventListener('click',()=>reveal(a.hash)));
  const transfers=[...grid.querySelectorAll<HTMLElement>('[data-smart-transfer][data-transfer-expires]')];
  const originalLabels=new Map(transfers.map(row=>[row,row.querySelector<HTMLElement>('[data-smart-transfer-status]')?.textContent??'']));
  const refreshTransfers=()=>{
    const today=getTodayIsoInLjubljana();
    for(const row of transfers){
      const expired=Boolean(row.dataset.transferExpires && today>row.dataset.transferExpires);
      const label=row.querySelector<HTMLElement>('[data-smart-transfer-status]');
      if(label) label.textContent=expired?(label.dataset.transferExpiredLabel||originalLabels.get(row)||''):(originalLabels.get(row)||'');
      row.classList.toggle('smart-transfer-expired',expired);
    }
    update();
  };
  if(transfers.length){
    refreshTransfers();
    window.setInterval(()=>{if(document.visibilityState!=='hidden')refreshTransfers()},60_000);
    window.addEventListener('pageshow',refreshTransfers);
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshTransfers()});
  }
}
