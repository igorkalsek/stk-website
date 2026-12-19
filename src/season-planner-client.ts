import { attachAdditionalDataByMasterRow, fetchAdditionalEventData, type AdditionalEventData } from './utils-additional.js';
import { getTodayIsoInLjubljana } from './utils-date.js';
import { DISTANCE_FILTER_VALUES, type DistanceFilterValue } from './utils-distance-filter.js';
import { findAmbiguousRaceRows, mapPublicRaceEvent, normalizeFinderSearchText, toApiRecords } from './utils-event-detail.js';
import { parseFinderUrlState } from './utils-finder-url-state.js';
import { getSavedRaceDetailPath } from './utils-my-races.js';
import { buildMasterApiPath, isSupportedPublicYear, SUPPORTED_PUBLIC_YEARS, type PublicYear } from './utils-public-year.js';
import { buildRegistrationDeadlineViews } from './utils-registration-deadlines.js';
import { buildPlannerPlan, plannerAlternatives, plannerDistances, plannerKey, plannerPool, savePlannerRaces, seasonDays, sortPlannerPlan, type PlannerEvent, type PlannerPick, type PlannerPreferences, type PlannerStamp } from './utils-season-planner.js';
import { readSavedRaces, type MinimalStorage } from './utils-saved-races.js';
import { dispatchSavedRacesChanged } from './saved-races-events.js';
import { hasExplicitFamilyOffer } from './utils-home-stats.js';

const API='https://stk-master-api.igor-kalsek.workers.dev';
const STORAGE='stkSeasonPlannerV1';
const mounted=new WeakMap<HTMLElement,()=>void>();
const text=(value:unknown)=>String(value??'').replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]??v));
const sl={
 title:'Tvoj načrt sezone', summary:'Izberi nekaj tekov, ki sodijo skupaj.', edit:'Uredi želje', make:'Pripravi predlog',
 goal:'Glavni tek', pin:'Določi kot glavni tek', unpin:'Odkleni', replace:'Zamenjaj', details:'Podrobnosti', close:'Zapri', confirm:'Potrdi zamenjavo', save:'Shrani v Moje teke', open:'Poglej shranjene teke', saved:'Načrt je shranjen. Že shranjenih tekov nisem spreminjal.', errorSave:'Shranjevanje ni uspelo. Preveri nastavitve brskalnika ali prostor za shranjene teke.',
 year:'Leto', from:'Od meseca', to:'Do meseca', surface:'Podlaga', region:'Regija', km:'Največ km', bucket:'Razpon razdalje', gap:'Najmanj dni med teki', monthly:'Največ en tek na mesec', family:'Vsaj en družinam prijazen tek', query:'Iskalni izraz', all:'Vse', any:'Brez omejitve', length:'Razdalja ni objavljena',
 interval:'Razmik med teki', day:'dni', deadline:'Rok prijave', early:'Rok za cenejšo prijavo', expired:' (potekel)', noDeadline:'Rok ni objavljen', failedDeadline:'Rok trenutno ni preverljiv', note:'Shranjevanje ne pomeni prijave na tek.',
 loading:'Nalagamo potrjene teke …', error:'Koledarja ni bilo mogoče naložiti. Poskusi znova.', retry:'Poskusi znova', noMatch:'Ni tekov, ki bi ustrezali vsem željam. Poskusi razširiti obdobje, regijo ali razdaljo.', partial:'Za te želje je na voljo manj kot tri teke. Pogojev nismo spremenili.', invalid:'Končni mesec ne more biti pred začetnim.', anchorBlocked:'Glavni tek ne ustreza novim željam. Najprej ga odkleni ali ohrani prejšnje želje.',
 refresh:'Pripravi nov predlog', stale:'Podatki o vsaj enem teku so se spremenili. Načrt ni bil samodejno spremenjen. Pred shranjevanjem preveri nov predlog.', liveChanged:'Sprememba na profilu', currentDate:'Objavljeni datum', unavailable:'Tega teka ni mogoče zanesljivo povezati z aktualnim javnim profilom.',
 changeTitle:'Zamenjaj izbrani tek', changeDescription:'Drugi teki, vključno z glavnim tekom, ostanejo v načrtu.', noAlternatives:'Z istimi željami ni primerne zamenjave. Prilagodi želje, če želiš širši izbor.',
 sameMonth:'Isti mesec', differentMonth:'Drug mesec', sameEvent:'Druga razdalja na istem teku', fits:'Ustreza tvojim željam', locked:'Ostane pri zamenjavah', familyLabel:'Družinam prijazno',
 imported:'Preneseni so podprti filtri iz Iskalnika. Druge filtre lahko nastaviš v željah.', shortCount:(n:number)=>n===1?'1 tek':n===2?'2 teka':n<5?n+' teki':n+' tekov'
};
const en:typeof sl={
 title:'Your season plan',summary:'Pick races that fit together.',edit:'Edit preferences',make:'Build plan',goal:'Goal race',pin:'Make goal race',unpin:'Unlock',replace:'Replace',details:'Details',close:'Close',confirm:'Confirm replacement',save:'Save to My races',open:'View saved races',saved:'Plan saved. Previously saved races were not changed.',errorSave:'Could not save. Check browser storage or the saved-race limit.',
 year:'Year',from:'From month',to:'To month',surface:'Surface',region:'Region',km:'Maximum km',bucket:'Distance range',gap:'Minimum days between races',monthly:'At most one race a month',family:'At least one family-friendly race',query:'Search term',all:'Any',any:'No limit',length:'Distance not published',
 interval:'Days between races',day:'days',deadline:'Registration deadline',early:'Early entry deadline',expired:' (passed)',noDeadline:'No published deadline',failedDeadline:'Deadline currently unavailable',note:'Saving races does not register you for them.',
 loading:'Loading confirmed races …',error:'The calendar could not be loaded. Please try again.',retry:'Try again',noMatch:'No races match all your preferences. Try widening the dates, region or distance.',partial:'Fewer than three races fit. Your preferences were not changed.',invalid:'The last month cannot be before the first.',anchorBlocked:'The goal race does not fit the new preferences. Unlock it first or keep your previous preferences.',
 refresh:'Build a new plan',stale:'The published details for at least one race changed. Your plan was not changed automatically. Review a new plan before saving.',liveChanged:'Published details changed',currentDate:'Published date',unavailable:'This race cannot be reliably matched to a current public profile.',
 changeTitle:'Replace selected race',changeDescription:'The other races, including your goal, stay in your plan.',noAlternatives:'No alternative fits the same preferences. Edit them to widen the selection.',
 sameMonth:'Same month',differentMonth:'Different month',sameEvent:'Another distance at the same event',fits:'Fits your preferences',locked:'Stays when you replace races',familyLabel:'Family-friendly',
 imported:'Supported Find races filters were carried over. Edit your preferences to refine the plan.',shortCount:n=>n===1?'1 race':n+' races'
};
type Catalog = {events:PlannerEvent[]; deadlines:Map<string,AdditionalEventData>; available:boolean};
type RecordV1={v:1; pref:PlannerPreferences; anchor:string; picks:PlannerStamp[]};
const defaults=(today:string):PlannerPreferences=>{
 const year=today<'2027-01-01'?'2027':(SUPPORTED_PUBLIC_YEARS.at(-1)??'2027');
 const m=today.slice(0,4)===year ? Math.max(3,Number(today.slice(5,7))) : 3;
 return {year,from:m,to:Math.min(12,m+2),surface:'',region:'',bucket:'all',maxKm:0,gap:14,monthly:true,family:false,query:''};
};
const validNumber=(v:unknown,min:number,max:number)=>Number.isInteger(v)&&Number(v)>=min&&Number(v)<=max;
const isStamp=(p:unknown):p is PlannerStamp=>{
 if(!p||typeof p!=='object')return false;
 const a=p as PlannerStamp;
 return /^(2026|2027):r[0-9]{6,}$/.test(a.key)&&typeof a.title==='string'&&a.title.length<=250&&/^20\d\d-\d\d-\d\d$/.test(a.date)&&Number.isFinite(Date.parse(a.date+'T00:00:00Z'))
   &&(a.km===null||typeof a.km==='number'&&Number.isFinite(a.km)&&a.km>0&&a.km<=1000);
};
const readRecord=(store:MinimalStorage|null):RecordV1|null=>{
 try {
  const x=JSON.parse(store?.getItem(STORAGE)??'null'); const p=x?.pref;
  if(x?.v!==1||!p||!isSupportedPublicYear(p.year)||!validNumber(p.from,1,12)||!validNumber(p.to,p.from,12)
    ||!validNumber(p.gap,0,45)||!validNumber(p.maxKm,0,300)||!DISTANCE_FILTER_VALUES.includes(p.bucket)
    ||![p.region,p.surface,p.query,x.anchor].every(x=>typeof x==='string'&&x.length<=120)
    ||[p.monthly,p.family].some(x=>typeof x!=='boolean')||!Array.isArray(x.picks)||x.picks.length<1||x.picks.length>3||!x.picks.every(isStamp)
    ||new Set(x.picks.map((p:PlannerStamp)=>p.key)).size!==x.picks.length)return null;
  return x;
 }catch{return null;}
};
function finderPrefs(base:PlannerPreferences, params:URLSearchParams, today:string) {
 const f=parseFinderUrlState(params,today);
 const m=Number(f.month);
 const year=isSupportedPublicYear(params.get('year'))?f.year:base.year;
 const from=year===today.slice(0,4)?Math.max(base.from,Number(today.slice(5,7))):base.from;
 return {...base,year,from:m||from,to:m||Math.min(12,from+2),monthly:m?false:base.monthly,
  region:f.region,surface:f.surface,bucket:DISTANCE_FILTER_VALUES.includes(f.distance as DistanceFilterValue)?f.distance as DistanceFilterValue:'all',family:f.family,query:f.q};
}
function deadlineLabelForPick(data:Catalog,p:PlannerPick,today:string,l:typeof sl, f:(date:string)=>string) {
 const a=data.deadlines.get(p.key);
 const vals=buildRegistrationDeadlineViews({todayIso:today,eventDate:p.event.date,registrationDeadline:a?.registrationDeadline,earlyRegistrationDeadline:a?.earlyRegistrationDeadline});
 return { raw:a?[a.registrationDeadline,a.earlyRegistrationDeadline].join('|'):'', label:vals.length?vals.map(v=>(v.kind==='early'?l.early:l.deadline)+': '+f(v.date)+(v.state==='past'?l.expired:'')).join(' · '):(data.available?l.noDeadline:l.failedDeadline) };
}
const fmtSurface=(v:string,lang:'sl'|'en')=>{
 const n=normalizeFinderSearchText(v);
 if(lang==='sl')return v.charAt(0).toUpperCase()+v.slice(1);
 return (n==='cesta'?'Road':n==='gorski tek'?'Mountain running':n==='cesta/trail'?'Road / trail':n==='trail'?'Trail':v);
};

export function mountSeasonPlanner(mount:HTMLElement, language:'sl'|'en', onSaved=()=>{}) {
 const previous=mounted.get(mount);if(previous){previous();return;}
 const l=language==='sl'?sl:en, locale=language==='sl'?'sl-SI':'en-GB';
 const store=(()=>{try{return window.localStorage;}catch{return null;}})();
 const params=new URLSearchParams(location.search);
 const imported=params.get('plannerFrom')==='finder';
 const today=()=>getTodayIsoInLjubljana();
 let record=imported?null:readRecord(store);
 let pref=record?.pref ?? (imported?finderPrefs(defaults(today()),params,today()):defaults(today()));
 let catalog:Catalog|null=null, plan:PlannerPick[]=[], anchorKey=record?.anchor??'', snapshots:PlannerStamp[]=record?.picks??[], stale=false;
 let notice=imported?l.imported:'', success=false, loading=false, failed=false, edit=false, loadSeq=0, lastFetch=0;
 let alternatives:PlannerPick[]=[];let replaceKey='';
 const shortDate=(date:string)=>new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
 const kmText=(km:number|null)=>km===null?l.length:new Intl.NumberFormat(locale,{maximumFractionDigits:2}).format(km)+' km';
 const getPool=()=>plannerPool(catalog?.events??[],pref,today(),readSavedRaces(store).state.races);
 const stamp=(p:PlannerPick):PlannerStamp=>({...{key:p.key,title:p.event.naziv_prireditve,date:p.event.date,km:p.km},deadline:ownerDeadline(p).raw});
 const ownerDeadline=(p:PlannerPick)=>deadlineLabelForPick(catalog??{events:[],deadlines:new Map(),available:false},p,today(),l,shortDate);
 const current=(s:PlannerStamp)=>catalog?.events.find(p=>plannerKey(p)===s.key && normalizeFinderSearchText(p.naziv_prireditve)===normalizeFinderSearchText(s.title));
 const matchSaved=()=>{
  stale=false;
  plan=snapshots.flatMap(s=>{
   const event=current(s);
   if(!event){stale=true;return [];}
   const km=plannerDistances(event,pref);
   if(s.date!==event.date||event.date<today()||s.km!==null&&!km.includes(s.km))stale=true;
   return [{event,key:s.key,km:s.km}];
  });
 };
 const build=(pool=getPool(), pinned=plan.find(p=>p.key===anchorKey))=>{
   plan=buildPlannerPlan(pool,pref,pinned);
   snapshots=plan.map(stamp); stale=false; success=false;
 };
 const option=(value:string|number,label:string|number,selected:string|number)=>'<option value="'+text(value)+'"'+(String(value)===String(selected)?' selected':'')+'>'+text(label)+'</option>';
 const months=(selected:number)=>Array.from({length:12},(_,i)=>option(i+1,new Intl.DateTimeFormat(locale,{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2027,i,1))),selected)).join('');
 const ranges=language==='sl'?['Vse','Do 5 km','Nad 5 do 10 km','Nad 10 do 21,1 km','Nad 21,1 do 42,2 km','Nad 42,2 km']:['Any','Up to 5 km','Over 5 to 10 km','Over 10 to 21.1 km','Over 21.1 to 42.2 km','Over 42.2 km'];
 const surfaceOptions=()=>[...new Set([pref.surface,...(catalog?.events.map(x=>x.surface)??[])].filter(Boolean))].sort((a,b)=>a.localeCompare(b,locale));
 const regionOptions=()=>[...new Set([pref.region,...(catalog?.events.map(x=>x.region)??[])].filter(Boolean))].sort((a,b)=>a.localeCompare(b,locale));
 const render=(focus='')=>{
  if(loading||failed){
   // Keep the existing screen visible while returning to it to recheck dates.
   if(!catalog||failed){mount.innerHTML=loading?'<p class="notice" role="status">'+l.loading+'</p>':'<p class="notice warning" role="status">'+l.error+'</p><button class="button button-secondary-light" data-planner-action="retry">'+l.retry+'</button>';return;}
  }
  const cleanSize=plan.every(p=>p.km!==null);
  const number=cleanSize&&plan.length?l.shortCount(plan.length)+' · '+kmText(plan.reduce((s,p)=>s+(p.km??0),0)):l.shortCount(plan.length);
  const prefDescription=[pref.year, pref.surface&&fmtSurface(pref.surface,language), pref.maxKm&&(language==='sl'?'Do ':'Up to ')+kmText(pref.maxKm), pref.region, pref.monthly&&l.monthly].filter(Boolean).join(' · ');
  const optionYear=SUPPORTED_PUBLIC_YEARS.map(y=>option(y,y,pref.year)).join('');
  const goals=getPool();
  const goalOptions=option('',l.any,anchorKey)+goals.map(p=>option(p.key,p.event.displayTitle+' · '+shortDate(p.event.date)+' · '+kmText(p.km),anchorKey)).join('');
  const field=(title:string,name:string,opts:string)=>'<label>'+title+'<select name="'+name+'">'+opts+'</select></label>';
  const checkbox=(title:string,name:string,checked:boolean)=>'<label class="sp-check"><input name="'+name+'" type="checkbox"'+(checked?' checked':'')+'> '+title+'</label>';
  const currentNotice=notice||(!plan.length&&!stale?l.noMatch:plan.length<3&&!stale?l.partial:'');
  mount.innerHTML='<div class="sp-surface"><div class="sp-head"><h2 tabindex="-1" data-sp-heading>'+l.title+'</h2><span>'+text(number)+'</span></div><p class="sp-lead">'+l.summary+'</p>'+
   '<details class="sp-choices"'+(edit?' open':'')+'><summary><span>'+text(prefDescription)+'</span><strong>'+l.edit+'</strong></summary><form data-sp-form><div class="sp-grid">'+
   field(l.year,'year',optionYear)+field(l.from,'from',months(pref.from))+field(l.to,'to',months(pref.to))+
   field(l.surface,'surface',option('',l.all,pref.surface)+surfaceOptions().map(x=>option(x,fmtSurface(x,language),pref.surface)).join(''))+
   field(l.region,'region',option('',l.all,pref.region)+regionOptions().map(x=>option(x,x,pref.region)).join(''))+
   field(l.km,'maxKm',[...new Set([0,5,10,15,20,30,42,60,100,pref.maxKm])].sort((a,b)=>a-b).map(k=>option(k,k?kmText(k):l.any,pref.maxKm)).join(''))+
   (pref.bucket!=='all'?field(l.bucket,'bucket',DISTANCE_FILTER_VALUES.map((v,i)=>option(v,ranges[i],pref.bucket)).join('')):'')+
   field(l.gap,'gap',[0,7,14,21,28].map(v=>option(v,v?String(v):l.any,pref.gap)).join(''))+field(l.goal,'goal',goalOptions)+
   (pref.query?'<label>'+l.query+'<input name="query" value="'+text(pref.query)+'" maxlength="120"></label>':'')+
   '</div><div class="sp-checks">'+checkbox(l.monthly,'monthly',pref.monthly)+checkbox(l.family,'family',pref.family)+'</div><button class="button button-primary" type="submit">'+l.make+'</button></form></details>'+
   (stale?'<div class="sp-warning" role="status">'+l.stale+' <button class="button button-secondary-light" data-planner-action="refresh">'+l.refresh+'</button>'+(anchorKey?' <button class="button button-secondary-light" data-planner-action="unlock">'+l.unpin+'</button>':'')+'</div>':'')+
   (currentNotice?'<p class="sp-message" role="status">'+text(currentNotice)+'</p>':'')+
   '<ol class="sp-races">'+(snapshots.length?snapshots.map((s,i)=>{
    const p=plan.find(x=>x.key===s.key);
    if(!p)return '<li class="sp-race"><div><strong>'+text(s.title)+'</strong><p>'+text(shortDate(s.date))+' · '+l.unavailable+'</p></div></li>';
    const locked=anchorKey===p.key, d=ownerDeadline(p);
    const changed=s.date!==p.event.date||s.km!==null&&!plannerDistances(p.event,pref).includes(s.km);
    const prev=snapshots[i-1];
    const reason=locked?l.locked:prev?l.interval+': '+seasonDays(prev.date,s.date)+' '+l.day:l.fits;
    return '<li class="sp-race'+(locked?' sp-anchor':'')+'"><time datetime="'+text(s.date)+'">'+text(shortDate(s.date))+'</time><div><h3><a href="'+text(getSavedRaceDetailPath(p.event,language))+'">'+text(p.event.displayTitle)+'</a>'+(locked?'<span class="sp-goal">'+l.goal+'</span>':'')+'</h3><p>'+text(p.event.place)+' · '+text(kmText(s.km))+(p.event.familyFriendly?' · '+l.familyLabel:'')+'</p>'+
    '<small>'+text(reason)+' · <span data-sp-deadline data-key="'+text(p.key)+'">'+text(d.label)+'</span></small>'+(changed?'<strong class="sp-changed">'+l.liveChanged+' · '+l.currentDate+': '+text(shortDate(p.event.date))+'</strong>':'')+'</div><div class="sp-row-actions">'+
    (!stale?'<button class="sp-text" data-planner-action="pin" data-key="'+text(p.key)+'">'+(locked?l.unpin:l.pin)+'</button>':'')+(!locked&&!stale?'<button class="button button-secondary-light button-small" data-planner-action="replace" data-key="'+text(p.key)+'">'+l.replace+'</button>':'')+'</div></li>';
   }).join(''):'')+'</ol>'+
   (plan.length&&!stale?'<div class="sp-save"><small>'+l.note+'</small><button class="button button-primary" data-planner-action="'+(success?'open':'save')+'">'+(success?l.open:l.save)+'</button></div>':'')+
   '</div><dialog class="sp-dialog" data-sp-dialog aria-labelledby="sp-alts-title"></dialog>';
  if(focus)mount.querySelector<HTMLElement>(focus)?.focus();
 };
 const openReplace=(key:string)=>{
   const dialog=mount.querySelector<HTMLDialogElement>('[data-sp-dialog]');
   if(!dialog)return;
   replaceKey=key; alternatives=plannerAlternatives(plan,key,getPool(),pref,anchorKey);
   const old=plan.find(x=>x.key===key);
   const targetFocus=mount.querySelector<HTMLElement>('[data-planner-action="replace"][data-key="'+CSS.escape(key)+'"]');
   dialog.addEventListener('close',()=>targetFocus?.focus(),{once:true});
   dialog.innerHTML='<div class="sp-dialog-top"><h2 id="sp-alts-title">'+l.changeTitle+'</h2><button class="button button-secondary-light button-small" data-planner-action="close">'+l.close+'</button></div><p>'+l.changeDescription+'</p>'+
   (alternatives.length?'<form data-sp-replacement>'+alternatives.map((x,i)=>'<label class="sp-option"><input type="radio" name="choice" value="'+i+'"'+(i===0?' checked':'')+'><span><strong>'+text(x.event.displayTitle)+'</strong><small>'+text(shortDate(x.event.date))+' · '+text(x.event.place)+' · '+text(kmText(x.km))+'</small></span><em>'+
    (x.key===key?l.sameEvent:x.event.date.slice(0,7)===old?.event.date.slice(0,7)?l.sameMonth:l.differentMonth)+'</em></label>').join('')+'<button class="button button-primary" type="submit">'+l.confirm+'</button></form>':'<p role="status">'+l.noAlternatives+'</p>');
   dialog.showModal();
 };
 async function loadYear(year:PublicYear, revisit=false) {
   const seq=++loadSeq;loading=true;failed=false;if(!revisit)render();
   try{
    const add=fetchAdditionalEventData(year).then(rows=>({rows,available:true}),()=>({rows:[],available:false}));
    const response=await fetch(API+buildMasterApiPath(year),{headers:{Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw Error('Master unavailable');const raw=await response.json();
    if(raw?.ok===false||!(Array.isArray(raw)||Array.isArray(raw?.data)||Array.isArray(raw?.rows)||Array.isArray(raw?.events)))throw Error('Master payload');
    const rows=toApiRecords(raw);
    const ambiguous=findAmbiguousRaceRows(rows);
    const events:(PlannerEvent & {additionalData:AdditionalEventData|null})[]=rows.flatMap(row=>{const p=mapPublicRaceEvent(row,year,0);return p&&/^\d+$/.test(p.row)&&!ambiguous.has(p.row)?[{...p,familyFriendly:hasExplicitFamilyOffer(p.publicNotes),additionalData:null}]:[];});
    if(seq!==loadSeq)return;
    catalog={events,deadlines:new Map(),available:false};lastFetch=Date.now();
    if(snapshots.length)matchSaved();else build();
    // A slow deadline source must not hold back the plan or rerender the
    // controls while the runner is choosing an alternative.
    void add.then(result=>{
      if(seq!==loadSeq||!catalog)return;
      const deadlines=new Map<string,AdditionalEventData>();
      for(const ev of attachAdditionalDataByMasterRow(events,result.rows,year)) {
        if(ev.additionalData?.reliability==='visoka')deadlines.set(plannerKey(ev),ev.additionalData);
      }
      catalog={events,deadlines,available:result.available};
      mount.querySelectorAll<HTMLElement>('[data-sp-deadline]').forEach(node=>{
        const pick=plan.find(p=>p.key===node.dataset.key);
        if(pick)node.textContent=ownerDeadline(pick).label;
      });
    });
   }catch{if(seq!==loadSeq)return;failed=true;}
   finally{
    if(seq===loadSeq){
     loading=false;
     // Keep the draft in the controls, separate from the last submitted preferences.
     const form=revisit?mount.querySelector<HTMLFormElement>('[data-sp-form]'):null;
     const draft=form?new FormData(form):null;
     const focused=form?.contains(document.activeElement)?(document.activeElement as HTMLElement):null;
     if(revisit)edit=Boolean(mount.querySelector('.sp-choices[open]'));
     render();
     const restored=mount.querySelector<HTMLFormElement>('[data-sp-form]');
     if(draft&&restored)for(const field of restored.querySelectorAll<HTMLInputElement|HTMLSelectElement>('select[name], input[name]')){
      if(field instanceof HTMLInputElement&&field.type==='checkbox')field.checked=draft.has(field.name);
      else {
       const value=draft.get(field.name);
       if(typeof value==='string')field.value=value;
      }
     }
     if(focused)restored?.querySelector<HTMLElement>(focused.matches('button[type="submit"]')?'button[type="submit"]':'[name="'+(focused as HTMLInputElement).name+'"]')?.focus({preventScroll:true});
    }
   }
 }
 const refresh=()=>{
   if(!mount.closest('[data-my-races-panel]')?.hasAttribute('hidden')&&!loading&&!mount.querySelector('dialog[open]')&&(!catalog||Date.now()-lastFetch>=90_000))void loadYear(pref.year,Boolean(catalog));
 };
 mounted.set(mount,refresh);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh();});
 window.addEventListener('pageshow',e=>{if(e.persisted)refresh();});
 mount.addEventListener('click',e=>{
   const btn=e.target instanceof Element?e.target.closest<HTMLButtonElement>('[data-planner-action]'):null;
   if(!btn)return;const act=btn.dataset.plannerAction??'',key=btn.dataset.key??'';
   edit=Boolean(mount.querySelector('details[open]'));
   if(act==='retry'){void loadYear(pref.year);return;}
   if(act==='close'){mount.querySelector<HTMLDialogElement>('dialog')?.close();return;}
   if(act==='open'){document.querySelector<HTMLButtonElement>('[data-my-races-tab="plan"]')?.click();return;}
   if(loading || !catalog)return;
   if(!loading&&act==='replace'&&!stale){openReplace(key);return;}
   if(act==='pin'&&!stale&&plan.some(p=>p.key===key)) {anchorKey=anchorKey===key?'':key;success=false;notice='';render('[data-sp-heading]');return;}
   if(act==='unlock'&&stale){anchorKey='';notice='';render('[data-sp-heading]');return;}
   if(act==='refresh'){
    const pinned=plan.find(p=>p.key===anchorKey), pool=getPool();
    if(anchorKey&&(!pinned||!pool.some(x=>x.key===anchorKey)||pinned.km!==null&&!plannerDistances(pinned.event,pref).includes(pinned.km))) { notice=l.anchorBlocked;render('[data-sp-heading]');return; }
    notice='';build(pool,pinned);render('[data-sp-heading]');return;
   }
   if(act==='save'&&!stale){
    // Re-check the saved list in case another tab added a conflicting commitment.
    const allowed=getPool();
    if(plan.some(p=>!allowed.some(x=>x.key===p.key))){stale=true;render('[data-sp-heading]');return;}
    const r=savePlannerRaces(store,plan);success=r.ok;notice=r.ok?l.saved:l.errorSave;
    if(r.ok){
     record={v:1,pref,anchor:anchorKey,picks:plan.map(stamp)};
     try {
      store?.setItem(STORAGE,JSON.stringify(record));
      if(imported && store?.getItem(STORAGE)===JSON.stringify(record)){
       const url=new URL(location.href);url.searchParams.delete('plannerFrom');
       history.replaceState(null,'',url.pathname+url.search+url.hash);
      }
     } catch{/* races remain saved even if the draft preferences do not persist */}
     if(r.added){ dispatchSavedRacesChanged(); onSaved(); }
    }
    render('[data-sp-heading]');
   }
 });
 mount.addEventListener('submit',e=>{
   const form=e.target;if(!(form instanceof HTMLFormElement)||(!form.hasAttribute('data-sp-form')&&!form.hasAttribute('data-sp-replacement')))return;
   e.preventDefault();if(loading||!catalog)return;const values=new FormData(form);
   if(form.hasAttribute('data-sp-replacement')){
    const picked=alternatives[Number(values.get('choice'))];if(!picked||!values.has('choice')||stale)return;
    const still=plannerAlternatives(plan,replaceKey,getPool(),pref,anchorKey).find(p=>p.key===picked.key&&p.km===picked.km);
    if(!still)return;
    mount.querySelector<HTMLDialogElement>('dialog')?.close(); plan=sortPlannerPlan(plan.map(p=>p.key===replaceKey?still:p));snapshots=plan.map(stamp);success=false;notice='';render('[data-sp-heading]');return;
   }
   const y=String(values.get('year'));
   const next:PlannerPreferences={year:isSupportedPublicYear(y)?y:pref.year,from:Number(values.get('from')),to:Number(values.get('to')),maxKm:Number(values.get('maxKm')),gap:Number(values.get('gap')),
    surface:String(values.get('surface')??''),region:String(values.get('region')??''),monthly:values.has('monthly'),family:values.has('family'),
    query:String(values.get('query')??'').trim().slice(0,120),bucket:(String(values.get('bucket')??'all') as DistanceFilterValue)};
   if(next.from>next.to){edit=true;notice=l.invalid; const msg=mount.querySelector<HTMLElement>('.sp-message');if(msg)msg.textContent=notice;else form.insertAdjacentHTML('beforeend','<p class="sp-message" role="alert">'+text(notice)+'</p>');return;}
   const requestedGoal=String(values.get('goal')??'');
   const oldPinned=plan.find(p=>p.key===requestedGoal&&p.key===anchorKey);
   const candidates=plannerPool(catalog.events,next,today(),readSavedRaces(store).state.races);
   const pinned=oldPinned??candidates.find(p=>p.key===requestedGoal);
   if(requestedGoal&&(!pinned||!candidates.some(p=>p.key===pinned.key)||pinned.km!==null&&!plannerDistances(pinned.event,next).includes(pinned.km))) {
    edit=true;notice=l.anchorBlocked;form.querySelector('[data-sp-error]')?.remove();form.insertAdjacentHTML('beforeend','<p data-sp-error role="alert">'+text(notice)+'</p>');return;
   }
   const changedYear=next.year!==pref.year;pref=next;notice='';edit=false;success=false;
   if(changedYear){catalog=null;plan=[];snapshots=[];anchorKey='';void loadYear(pref.year);return;}
   anchorKey=pinned?.key??'';build(candidates,pinned);
   render('[data-sp-heading]');
 });
 void loadYear(pref.year);
}
