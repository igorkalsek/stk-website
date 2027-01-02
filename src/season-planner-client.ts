import { automaticCourseDistance, unavailableForAutomaticPlan, variableCourseDistance } from './utils-race-recommendation.js';
import {openSmartPreferences} from './account/smart-preferences-client.js';
import {unmatchedPreferenceGroups} from './utils-smart-race-preferences.js';
import { guidedMyRaces } from './utils-guided-my-races.js';
import { courseFacts } from './utils-course-facts.js';
import {getRunnerStorage,getRunnerAccount,getGuestStorage,runnerCall,settleRunnerStorage} from './account/runner-storage.js';
import { attachAdditionalDataByMasterRow, fetchAdditionalEventData, type AdditionalEventData } from './utils-additional.js';
import { getTodayIsoInLjubljana } from './utils-date.js';
import { formatEnglishSurface } from './utils-english.js';
import { DISTANCE_FILTER_VALUES, type DistanceFilterValue } from './utils-distance-filter.js';
import { findAmbiguousRaceRows, mapPublicRaceEvent, normalizeFinderSearchText, toApiRecords } from './utils-event-detail.js';
import { parseFinderUrlState } from './utils-finder-url-state.js';
import { getSavedRaceDetailPath } from './utils-my-races.js';
import { buildMasterApiPath, isSupportedPublicYear, SUPPORTED_PUBLIC_YEARS, type PublicYear } from './utils-public-year.js';
import { buildRegistrationDeadlineViews } from './utils-registration-deadlines.js';
import { buildPlannerPlan, monthlyPlannerPool, monthlyPlannerPreferences, plannerCommitments, planCommitmentDates, plannerMonth, plannerOverlap, plannerAlternatives, plannerDistances, plannerKey, plannerPool, plannerGoalPool, plannerGoalPreferences, plannerPickDistances, plannerDisciplineChoices, plannerPickDate, plannerOrderDate, plannerPicksCompatible, plannerPickReasons, plannerPersonalPreferences, savePlannerRaces, clearPlannerGoal, seasonDays, sortPlannerPlan, type PlannerEvent, type PlannerPick, type PlannerPreferences, type PlannerStamp } from './utils-season-planner.js';
import { raceDayChoices } from './utils-race-day.js';
import { readSavedRaces, isPlanCommitment, sameSavedRaceEdition, type MinimalStorage } from './utils-saved-races.js';
import { dispatchSavedRacesChanged } from './saved-races-events.js';
import { hasExplicitFamilyOffer } from './utils-home-stats.js';
import { trackStkEvent,trackRunnerFeature } from './lib/stkAnalytics.js';
import {getRacePreferenceReasonLabels,readRacePreferences,validateRacePreferences,summarizeRacePreferences,type RacePreferencesV1} from './utils-race-preferences.js';
import {renderCardRaceMark} from './utils-card-race-mark.js';
import {selectPublicPlacePhoto} from './utils-place-photo.js';
import {getRacePlaceThumbnail} from './race-place-thumbnails.js';
import {resolveNearbyEditionLocation} from './utils-nearby-races.js';
import {NEARBY_EDITION_BINDINGS} from './data/nearby-geography.js';
import {NEARBY_EDITION_LOCATIONS} from './finder/nearby-production-index.js';
import photoCatalogue from './data/place-photo-candidates.json' with {type:'json'};

const API='https://stk-master-api.igor-kalsek.workers.dev';
const STORAGE='stkSeasonPlannerV1';
const mounted=new WeakMap<HTMLElement,()=>void>();
const text=(value:unknown)=>String(value??'').replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]??v));
const sl={
 mode:'Način načrtovanja', shortMode:'Moj glavni izziv', calendarMode:'Tek vsak mesec',
 shortHint:'Do trije teki, vključno z glavnim.',
 calendarHint:'Dopolnite prazne mesece. Obstoječi teki ostanejo.',
 inPlan:'Že v Načrtu', emptyMonth:'Ni ustreznega predloga', pastMonth:'Mesec je že minil',
 overlap:'Isti vikend imate v Načrtu:', savedOverlap:'Nekateri shranjeni teki so isti dan ali isti vikend.',
 pickGoal:'Izberite glavni tek', searchGoal:'Poiščite tek po imenu ali kraju', applyGoal:'Zamenjajte glavni tek', noGoal:'Brez glavnega teka', goalSaved:'Že v Mojih tekih', distance:'Izbrana razdalja', selectRace:'Izberite za načrt', selected:'Izbrano', notSelected:'Ni izbrano', more:'Več dejanj', addOnly:'Dodajte samo ta tek', remove:'Odstranite predlog',
 title:'Predlog sezone', summary:'Izberite teke, ki jih želite dodati v Načrt.', edit:'Prilagodite sezono', make:'Pripravite predlog',
 goal:'Glavni tek', pin:'Določite kot glavni tek', unpin:'Sprostite glavni tek v predlogu', replace:'Zamenjajte', details:'Podrobnosti', close:'Zaprite', confirm:'Potrdite zamenjavo', save:(n:number)=>n===0?'Dodajte v načrt':`Dodajte ${n} ${n===1?'tek':n===2?'teka':n<5?'teke':'tekov'} v načrt`, open:'Odprite Načrt', saved:'Izbrani teki so v Načrtu. Prijavljeni teki ostanejo nespremenjeni.', errorSave:'Shranjevanje ni potrjeno. Osvežite načrt in preverite shranjene teke pred ponovnim poskusom.',
 year:'Leto', from:'Od meseca', to:'Do meseca', surface:'Podlaga', region:'Regija', km:'Najdaljša razdalja posameznega teka', bucket:'Razpon razdalje', gap:'Najmanj dni med teki', monthly:'Največ en tek na mesec', family:'Vsaj en družinam prijazen tek', query:'Iskalni izraz', all:'Vse', any:'Brez omejitve', length:'Razdalja ni objavljena',
 interval:'Razmik med teki', day:'dni', deadline:'Rok prijave', early:'Rok za cenejšo prijavo', expired:' (potekel)', noDeadline:'Rok ni objavljen', failedDeadline:'Rok trenutno ni preverljiv', note:'To ni prijava na tek.',
 loading:'Nalagamo potrjene teke …', error:'Koledarja ni bilo mogoče naložiti. Poskusite znova.', retry:'Poskusite znova', noMatch:'Ni tekov, ki bi ustrezali vsem željam. Poskusite razširiti obdobje, regijo ali razdaljo.', partial:'Za te želje je na voljo manj kot tri teke. Pogojev nismo spremenili.', invalid:'Končni mesec ne more biti pred začetnim.', anchorBlocked:'Glavni tek ne ustreza novim željam. Najprej ga odklenite ali ohranite prejšnje želje.',
 refresh:'Pripravite nov predlog', stale:'Podatki o vsaj enem teku so se spremenili. Načrt ni bil samodejno spremenjen. Pred shranjevanjem preverite nov predlog.', liveChanged:'Sprememba na profilu', currentDate:'Objavljeni datum', unavailable:'Tega teka ni mogoče zanesljivo povezati z aktualnim javnim profilom.',
 changeTitle:'Zamenjajte izbrani tek', changeDescription:'Drugi teki, vključno z glavnim tekom, ostanejo v načrtu.', noAlternatives:'Z istimi željami ni primerne zamenjave. Prilagodite želje, če želite širši izbor.',
 sameMonth:'Isti mesec', differentMonth:'Drug mesec', sameEvent:'Druga razdalja na istem teku', fits:'Ustreza izbranim pogojem', locked:'Ostane pri zamenjavah', familyLabel:'Družinam prijazno',
 imported:'Preneseni so podprti filtri iz Iskalnika. Druge filtre lahko nastavite v željah.', shortCount:(n:number)=>n===1?'1 tek':n===2?'2 teka':n<5?n+' teki':n+' tekov'
};
const en:typeof sl={
 mode:'Planning mode', shortMode:'My main challenge', calendarMode:'A race every month',
 shortHint:'Up to three races, including your goal.',
 calendarHint:'Fill empty months. Saved races stay in your plan.',
 inPlan:'Already in Plan', emptyMonth:'No matching race', pastMonth:'This month has passed',
 overlap:'Already in Plan that weekend:', savedOverlap:'Some saved races fall on the same day or weekend.',
 pickGoal:'Choose a goal race', searchGoal:'Search by name or place', applyGoal:'Change goal race', noGoal:'No goal race', goalSaved:'In My races', distance:'Selected distance', selectRace:'Select for plan', selected:'Selected', notSelected:'Not selected', more:'More actions', addOnly:'Add only this race', remove:'Remove suggestion',
 title:'Season suggestions',summary:'Pick races that fit together.',edit:'Customize your season',make:'Build plan',goal:'Goal race',pin:'Make goal race',unpin:'Release goal in suggestion',replace:'Replace',details:'Details',close:'Close',confirm:'Confirm replacement',save:(n:number)=>n===0?'Add to plan':`Add ${n} ${n===1?'race':'races'} to plan`,open:'View saved races',saved:'Plan saved. Registered races were not changed.',errorSave:'Save was not confirmed. Refresh your plan and check your saved races before trying again.',
 year:'Year',from:'From month',to:'To month',surface:'Surface',region:'Region',km:'Maximum km',bucket:'Distance range',gap:'Minimum days between races',monthly:'At most one race a month',family:'At least one family-friendly race',query:'Search term',all:'Any',any:'No limit',length:'Distance not published',
 interval:'Days between races',day:'days',deadline:'Registration deadline',early:'Early entry deadline',expired:' (passed)',noDeadline:'No published deadline',failedDeadline:'Deadline currently unavailable',note:'This does not register you for a race.',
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
 return {year,from:m,to:Math.min(12,m+2),surface:'',region:'',bucket:'all',maxKm:0,gap:14,monthly:true,mode:'short',family:false,query:''};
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
    ||[p.monthly,p.family].some(x=>typeof x!=='boolean')||!Array.isArray(x.picks)||x.picks.length<1||(p.mode!==undefined&&p.mode!=='short'&&p.mode!=='calendar')||x.picks.length>(p.mode==='calendar'?p.to-p.from+1:3)||!x.picks.every(isStamp)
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
 const vals=buildRegistrationDeadlineViews({todayIso:today,eventDate:p.event.date,registrationDeadline:a?.registrationDeadline,earlyRegistrationDeadline:a?.earlyRegistrationDeadline}).filter(v=>!guidedMyRaces()||v.kind!=='early'||v.state!=='past');
 return { raw:a?[a.registrationDeadline,a.earlyRegistrationDeadline].join('|'):'', label:vals.length?vals.map(v=>(v.kind==='early'?l.early:l.deadline)+': '+f(v.date)+(v.state==='past'?l.expired:'')).join(' · '):(data.available?l.noDeadline:l.failedDeadline) };
}
const fmtSurface=(v:string,lang:'sl'|'en')=>
 lang==='en'?formatEnglishSurface(v):v.charAt(0).toUpperCase()+v.slice(1);

export function mountSeasonPlanner(mount:HTMLElement, language:'sl'|'en', onSaved=()=>{}) {
 const previous=mounted.get(mount);if(previous){previous();return;}
 const l=language==='sl'?sl:en, locale=language==='sl'?'sl-SI':'en-GB';
 const store=getRunnerStorage();
 const params=new URLSearchParams(location.search);
 const guided=guidedMyRaces();
 const fromSeason=params.get('plannerFrom')==='season';
 const fromSaved=params.get('plannerFrom')==='saved-race';
 const imported=params.get('plannerFrom')==='finder'||fromSeason;
 const today=()=>getTodayIsoInLjubljana();
 let record=imported?null:readRecord(store);
 const savedGoal=fromSaved ? readSavedRaces(store).state.races.find(r=>r.year===params.get('year')&&r.eventId.toLowerCase()===params.get('goal')&&r.date===params.get('goalDate')&&r.status!=='completed'&&r.date>=today()) : undefined;
 const protectedSavedGoal=savedGoal&&readSavedRaces(store).state.races.find(r=>r.year===savedGoal.year&&r.seasonGoal&&r.eventId!==savedGoal.eventId&&r.status!=='completed'&&r.date>=today());
 const protectedGoal=Boolean(record?.anchor || protectedSavedGoal);
 let pref=record?.pref ?? (imported?finderPrefs(defaults(today()),params,today()):defaults(today()));
 let catalog:Catalog|null=null, plan:PlannerPick[]=[], anchorKey=record?.anchor??'', snapshots:PlannerStamp[]=record?.picks??[], stale=false;
 let reopenCalendar=pref.mode==='calendar'&&Boolean(record);
 let guidedStep=guided&&!record&&!fromSaved&&!imported?1:3;
 let guidedModeChosen=guidedStep>1;
 let draftGoalKey='',draftGoalKm='',draftGoalQuery='',draftGoalChoice='';
 const rejectedPicks=new Set<string>();
 if(fromSeason)pref={...pref,from:1,to:12};
 const draftGoal=protectedGoal?(!record?.anchor?protectedSavedGoal:undefined):savedGoal;
 if(draftGoal&&isSupportedPublicYear(draftGoal.year)){
   const month=plannerMonth(draftGoal.date), start=draftGoal.year===today().slice(0,4)?Number(today().slice(5,7)):1;
   pref={...defaults(today()),year:draftGoal.year,from:Math.max(start,month-3),to:Math.min(12,month+2)};
   snapshots=[]; anchorKey=''; reopenCalendar=false;
 }
 let notice=fromSeason?(language==='sl'?'Izbrana je regija z zemljevida.':'The region from your map is selected.'):imported?l.imported:'', success=false, loading=false, failed=false, edit=false, loadSeq=0, lastFetch=0;
 const excluded=new Set<string>();
 const accepted=new Set<string>();
 let saving=false, personalLoaded=false;
 const personalPromise=async():Promise<RacePreferencesV1|null>=>{
   const account=getRunnerAccount();
   if(account.mode==='account'){try{const {r,v}=await runnerCall('profile');return r.ok&&getRunnerAccount().context===account.context?validateRacePreferences(v.profile?.preferences):null;}catch{return null;}}
   return account.mode==='guest'?readRacePreferences(getGuestStorage()).preferences:null;
 };
 const generated=()=>{if((!guided||guidedStep===3)&&plan.length&&!stale)trackRunnerFeature('planner_preview_generated');};
 const markAccepted=()=>{if(accepted.size)for(const p of plan)if(accepted.has(p.key))excluded.add(p.key);};
 const photo=(p:PlannerPick)=>{
  const e=p.event;
  // Match the profile's approved illustration first, using the same fail-closed thumbnail selector as Finder and My races.
  const thumbnail=getRacePlaceThumbnail(e,language);
  if(thumbnail)return '<figure class="sp-photo"><img src="'+text(thumbnail.src)+'" alt="'+text(thumbnail.alt)+'" width="320" height="180" loading="lazy" decoding="async"></figure>';
  const binding=resolveNearbyEditionLocation(e,NEARBY_EDITION_LOCATIONS)?NEARBY_EDITION_BINDINGS.find(b=>b.year===e.year&&b.masterRow===Number(e.row)&&b.expectedDate===e.date&&b.expectedTitle===e.naziv_prireditve&&b.expectedPlace===e.place&&b.expectedRegion===e.region):null;
  const img=selectPublicPlacePhoto(binding?.placeId,photoCatalogue.entries,language);
  return img?'<figure class="sp-photo"><img src="'+text(img.src)+'" alt="'+text(img.alt)+'" width="100" height="76" loading="lazy" decoding="async"><figcaption>'+(language==='sl'?'Kraj':'Place')+' · <a href="'+text(img.source)+'" target="_blank" rel="noopener noreferrer">'+text(img.author)+'</a> · <a href="'+text(img.licenseUrl)+'" target="_blank" rel="noopener noreferrer">'+text(img.license)+'</a> · '+(language==='sl'?'izrez':'crop')+'</figcaption></figure>':renderCardRaceMark('sp-photo sp-photo-fallback');
 };
 let alternatives:PlannerPick[]=[];let replaceKey='';
 let pendingSavedGoal=fromSaved;
 const shortDate=(date:string)=>new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
 const kmText=(km:number|null)=>km===null?l.length:new Intl.NumberFormat(locale,{maximumFractionDigits:2}).format(km)+' km';
 const savedRaces=()=>readSavedRaces(store).state.races;
 const designatedGoal=()=>savedRaces().find(r=>r.year===pref.year&&r.seasonGoal&&r.status!=='completed'&&r.date>=today());
 const designationLabel=(r:NonNullable<ReturnType<typeof designatedGoal>>)=>r.title+' · '+shortDate(r.date)+(r.plannedKm?' · '+kmText(r.plannedKm):'');
 const prefillDesignated=()=>{const r=designatedGoal();if(!r)return;const key=r.year+':'+r.eventId;if(!goalPool().some(p=>p.key===key))return;draftGoalKey=key;draftGoalKm=r.plannedKm===undefined?'':String(r.plannedKm);draftGoalChoice=r.raceDayChoice??'';};
 const confirmGoalChange=(p:PlannerPick|undefined)=>{const prior=designatedGoal();if(!p||!prior||prior.year+':'+prior.eventId===p.key)return true;return confirm(language==='sl'?'Zamenjate glavni cilj '+prior.title+' z '+p.event.displayTitle+'? Prejšnji tek ostane v načrtu.':'Replace your main goal '+prior.title+' with '+p.event.displayTitle+'? The earlier race stays in your plan.');};
 const saveFailure=(reason?:string)=>reason==='limit'?(language==='sl'?'Dosežena je največja količina shranjenih tekov.':'The saved-race limit has been reached.'):reason==='edition'||reason==='commitment'||reason==='discipline'?(language==='sl'?'Izbrani tek se ne ujema več s shranjenim načrtom ali disciplino. Obstoječi teki niso bili spremenjeni. Preverite predlog.':'A selected race no longer matches the saved plan or discipline. Existing races were not changed. Review your suggestion.'):reason==='storage'?(language==='sl'?'Shranjevanje ni bilo mogoče. Preverite povezavo ali osvežite stran.':'Could not save. Check the connection or refresh the page.'):l.errorSave;
 const explainPick=(p:PlannerPick)=>{const name=p.event.displayTitle||p.event.title;if(savedPickConflict(p))return language==='sl'?'Tek '+name+' se ne ujema s shranjeno izvedbo ali prijavljeno disciplino.':'Race '+name+' conflicts with the saved edition or registered discipline.';if(hasSavedConflict(p))return language==='sl'?'Tek '+name+' je na isti dan kot že načrtovan tek.':'Race '+name+' falls on the same day as a planned race.';return language==='sl'?'Tek '+name+' ne ustreza več izbranemu obdobju, disciplini ali podatkom koledarja.':'Race '+name+' no longer matches the selected period, discipline or calendar data.';};

 const commitments=()=>plannerCommitments(catalog?.events??[],pref,savedRaces());
 const suggestionPreferences=()=>monthlyPlannerPreferences(pref,today(),commitments());
 const getPool=()=>plannerPool(catalog?.events??[],pref,today(),savedRaces());
 const goalPool=()=>(guided?plannerGoalPool(catalog?.events??[],pref,today()):plannerPool(catalog?.events??[],pref,today(),savedRaces().filter(r=>!isPlanCommitment(r)))).filter(p=>{
   const prior=savedRaces().find(r=>r.year+':'+r.eventId===p.key);
   return !prior||prior.status!=='completed'&&sameSavedRaceEdition(prior,{year:p.event.year,eventId:p.key.split(':')[1],date:p.event.date,title:p.event.title});
 });
 const goalDistances=(event:PlannerEvent)=>{
   const prior=savedRaces().find(r=>r.year+':'+r.eventId===plannerKey(event));
   return plannerDistances(event,guided?plannerGoalPreferences(pref):pref).filter(k=>(!guided||!variableCourseDistance(event,k))&&(!prior||prior.status!=='registered'||prior.plannedKm===undefined||prior.plannedKm===k));
 };
 const distancesFor=(pick:PlannerPick)=>pick.key===anchorKey?goalDistances(pick.event):plannerPickDistances(pick,pref);
 const savedPickConflict=(p:PlannerPick)=>{
   const r=savedRaces().find(x=>x.year+':'+x.eventId===p.key);
   return !!r&&(r.status==='completed'||!sameSavedRaceEdition(r,{year:p.event.year,eventId:p.key.split(':')[1],date:p.event.date,title:p.event.title})||r.status==='registered'&&(r.plannedKm!==undefined&&r.plannedKm!==p.km||r.raceDayChoice!==undefined&&r.raceDayChoice!==p.raceDayChoice));
 };
 const hasSavedConflict=(p:PlannerPick)=>{const date=plannerPickDate(p);return !!date&&[...planCommitmentDates(catalog?.events??[],savedRaces())].some(([key,dates])=>key!==p.key&&dates.has(date));};
 const includeGoal=(pool:PlannerPick[],pinned?:PlannerPick)=>pinned?[...pool.filter(p=>p.key!==pinned.key),pinned]:pool;
 const validPick=(p:PlannerPick)=>{const current=(p.key===anchorKey?goalPool():suggestions(getPool())).find(x=>x.key===p.key);return !!current&&(!p.raceDayChoice||plannerDisciplineChoices({...p,event:current.event}).some(c=>c.key===p.raceDayChoice))&&(p.km===null||distancesFor({...current,km:p.km}).includes(p.km))&&!savedPickConflict(p)&&!hasSavedConflict(p)&&(!plannerPickDate(p)||plannerOrderDate(p)>=today());};
 const suggestions=(pool:PlannerPick[], goal=anchorKey)=>pref.mode==='calendar'
   ? monthlyPlannerPool(pool,pref,commitments(),new Set(savedRaces().filter(r=>r.status!=='following').map(r=>r.year+':'+r.eventId)),goal)
   : pool;
 const canRetainDistance=(event:PlannerEvent,km:number|null)=>{
   const liveDistances=guided&&plannerKey(event)===anchorKey?goalDistances(event):plannerDistances(event,pref);
   return km===null?liveDistances.length===0:liveDistances.includes(km);
 };
 const stamp=(p:PlannerPick):PlannerStamp=>({...{key:p.key,title:p.event.naziv_prireditve,date:p.event.date,km:p.km,...(p.raceDayChoice?{raceDayChoice:p.raceDayChoice}:{})},deadline:ownerDeadline(p).raw});
 const ownerDeadline=(p:PlannerPick)=>deadlineLabelForPick(catalog??{events:[],deadlines:new Map(),available:false},p,today(),l,shortDate);
 const current=(s:PlannerStamp)=>catalog?.events.find(p=>plannerKey(p)===s.key && normalizeFinderSearchText(p.naziv_prireditve)===normalizeFinderSearchText(s.title));
 const matchSaved=()=>{
  stale=false;
  accepted.clear();
  plan=snapshots.flatMap(s=>{
   const event=current(s);
   if(!event){stale=true;return [];}
   const prior=savedRaces().find(r=>r.year+':'+r.eventId===s.key&&isPlanCommitment(r)&&sameSavedRaceEdition(r,{year:event.year,eventId:s.key.split(':')[1],date:event.date,title:event.title}));
   if(prior&&prior.plannedKm===(s.km??undefined)&&prior.raceDayChoice===s.raceDayChoice){accepted.add(s.key);excluded.add(s.key);}
   if(s.key!==anchorKey&&!accepted.has(s.key)&&(unavailableForAutomaticPlan(event)||s.km!==null&&!automaticCourseDistance(event,s.km))||s.date!==event.date||!canRetainDistance(event,s.km)||s.raceDayChoice&&!plannerDisciplineChoices({event,key:s.key,km:s.km}).some(c=>c.key===s.raceDayChoice)||(plannerPickDate({event,key:s.key,km:s.km,raceDayChoice:s.raceDayChoice})??event.date)<today())stale=true;
   return [{event,key:s.key,km:s.km,...(s.raceDayChoice?{raceDayChoice:s.raceDayChoice}:{})}];
  });
 };
 const build=(pool=getPool(), pinned=plan.find(p=>p.key===anchorKey))=>{
   plan=buildPlannerPlan(suggestions(includeGoal(pool,pinned),pinned?.key),suggestionPreferences(),pinned);if(guided&&pinned&&!plan.length)plan=[pinned]; excluded.clear();markAccepted();
   if(pref.mode==='calendar'&&pinned&&savedRaces().some(r=>r.year+':'+r.eventId===pinned.key&&isPlanCommitment(r)))excluded.add(pinned.key);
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
  const selected=plan.filter(p=>!excluded.has(p.key)&&!accepted.has(p.key));
  const allAccepted=plan.length>0&&plan.every(p=>accepted.has(p.key));
  const known=selected.flatMap(p=>p.km===null?[]:[p.km]);
  const missing=selected.length-known.length;
  const period=new Intl.DateTimeFormat(locale,{month:'short',timeZone:'UTC'});
  const monthLabel=(m:number)=>period.format(new Date(Date.UTC(Number(pref.year),m-1,1)));
  const calendar=pref.mode==='calendar';
  const fullMonth=(m:number)=>new Intl.DateTimeFormat(locale,{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(Number(pref.year),m-1,1)));
  const savedCommitments=commitments();
  const existing=calendar?savedCommitments:[];
  const displayedPlanDate=(key:string,date:string)=>{const p=plan.find(p=>p.key===key);return accepted.has(key)?savedCommitments.find(c=>c.key===key)?.date??(p?plannerOrderDate(p):date):p?plannerOrderDate(p):date;};
  const prefDescription=[(pref.from===pref.to?monthLabel(pref.from):monthLabel(pref.from)+' – '+monthLabel(pref.to))+' '+pref.year, pref.surface&&fmtSurface(pref.surface,language), pref.maxKm&&(language==='sl'?'Do ':'Up to ')+kmText(pref.maxKm), pref.region, !calendar&&pref.monthly&&l.monthly].filter(Boolean).join(' · ');
  const optionYear=SUPPORTED_PUBLIC_YEARS.map(y=>option(y,y,pref.year)).join('');
  const savedKeys=new Set(readSavedRaces(store).state.races.map(r=>r.year+':'+r.eventId));
  const goals=[...goalPool()].sort((a,b)=>{const savedDelta=Number(savedKeys.has(b.key))-Number(savedKeys.has(a.key));if(savedDelta)return savedDelta;if(guided){const score=(p:PlannerPick)=>Math.max(0,...goalDistances(p.event).map(k=>plannerPickReasons({...p,km:k},pref).length));const delta=score(b)-score(a);if(delta)return delta;}return 0;});
  const goalOptions='<option value="" disabled'+(guidedStep===2&&(draftGoalKey||anchorKey)?'':' selected')+'>'+l.pickGoal+'</option>'+goals.filter(p=>guidedStep===2||stale||p.key!==anchorKey).map(p=>option(p.key,p.event.displayTitle+' · '+p.event.place+' · '+shortDate(p.event.date)+(raceDayChoices(p.event,'sl').some(c=>c.day&&c.day!==p.event.date)?(language==='sl'?' (začetek prireditve)':' (event starts)'):'')+(unavailableForAutomaticPlan(p.event)?(language==='sl'?' · Prijava omejena':' · Entry restricted'):'')+(savedKeys.has(p.key)?' · '+l.goalSaved:''),guidedStep===2?(draftGoalKey||anchorKey):'')).join('');
  const anchor=plan.find(p=>p.key===anchorKey);
  const monthsCovered=new Set([...existing.map(p=>p.date),...selected.map(p=>displayedPlanDate(p.key,p.event.date))].map(plannerMonth).filter(m=>m>=pref.from&&m<=pref.to)).size;
  const saveLabel=l.save(selected.length);
  const previousGoal=designatedGoal();const replacement=previousGoal&&selected.some(p=>p.key===anchorKey)&&previousGoal.year+':'+previousGoal.eventId!==anchorKey?previousGoal:null;
  const icons={ target:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>', sliders:'<path d="M4 7h16M4 17h16m-11-3v6m6-16v6"/>', check:'<path d="m5 12 4 4L19 6"/>', calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4M8 14h2m4 0h2m-8 3h2m4 0h2"/>' };
  const icon=(name:keyof typeof icons)=>'<svg class="sp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">'+icons[name]+'</svg>';
  const field=(title:string,name:string,opts:string)=>'<label>'+title+'<select name="'+name+'">'+opts+'</select></label>';
  const checkbox=(title:string,name:string,checked:boolean)=>'<label class="sp-check"><input name="'+name+'" type="checkbox"'+(checked?' checked':'')+'> '+title+'</label>';
  const currentNotice=notice||(calendar?'':!plan.length&&!stale?l.noMatch:plan.length<3&&!stale?l.partial:'');
  const modeButton=(value:'short'|'calendar',label:string)=>'<button type="button" class="sp-mode-button" data-planner-action="mode" data-key="'+value+'" aria-pressed="'+(value===(pref.mode??'short'))+'" aria-label="'+label+'">'+(value==='short'?icon('target'):'<svg class="sp-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4"/></svg>')+'<strong>'+label+'</strong></button>';
  const items=calendar?Array.from({length:pref.to-pref.from+1},(_,i)=>pref.from+i).flatMap(m=>{
    const picks=snapshots.filter(s=>plannerMonth(displayedPlanDate(s.key,s.date))===m);
    const scheduled=existing.filter(c=>plannerMonth(c.date)===m&&!picks.some(s=>s.key===c.key));
    const key=pref.year+'-'+String(m).padStart(2,'0');
    return [{month:m,scheduled,past:key<today().slice(0,7),empty:!picks.length&&!scheduled.length},...picks];
  }):snapshots;
  const guidedSteps=guided?'<nav class="mg-steps" aria-label="'+(language==='sl'?'Koraki načrtovanja':'Planning steps')+'">'+[language==='sl'?'Način':'Mode',language==='sl'?'Cilj ali ritem':'Goal or schedule',language==='sl'?'Predlog':'Review'].map((name,i)=>'<button type="button" class="'+(guidedStep===i+1?'active':'')+'" data-planner-action="guided-step" data-key="'+(i+1)+'"'+(guidedStep===i+1?' aria-current="step"':'')+(i===1&&!guidedModeChosen||i===2&&guidedStep!==3&&(guidedStep===2?!calendar:!plan.length)?' disabled':'')+'><b>'+(i+1)+'</b> '+name+'</button>').join('')+'</nav>':'';
  const guideLabels=guided&&pref.personal?.active?[
    ...pref.personal.surfaceCategories.map(k=>({road:language==='sl'?'Cesta':'Road',trail:'Trail',mountain:language==='sl'?'Gorski':'Mountain'}[k])),
    ...pref.personal.distanceBuckets.map(k=>({'up-to-5':'≤ 5 km','over-5-to-10':'5–10 km','over-10-to-half':'10–21 km','over-half-to-marathon':'21–42 km','ultra':'> 42 km'}[k])),
    ...pref.personal.regions
  ]:[];
  const guidedPref=guided?'<div class="mg-pref-source">'+(guideLabels.length?guideLabels.map(x=>'<span class="mg-pref-chip">'+text(x)+'</span>').join(''):'')+'<button type="button" class="sp-text" data-planner-action="preferences">'+(guideLabels.length?(language==='sl'?'Uredite želje':'Edit preferences'):(language==='sl'?'Prilagodite priporočila':'Personalize suggestions'))+'</button></div>':'';
  const backButton='<button type="button" class="button button-secondary-light mg-back" data-planner-action="guided-back">← '+(language==='sl'?'Nazaj':'Back')+'</button>';
  const forwardButton='<button type="submit" class="button button-primary">'+(language==='sl'?'Prikažite predlog':'Show suggestions')+' →</button>';
  const existingGoal=designatedGoal();
  const goalMatch=existingGoal&&goalPool().some(p=>p.key===existingGoal.year+':'+existingGoal.eventId);
  const planHelp='<details class="mg-context-help"><summary aria-label="'+(language==='sl'?'Pomoč za načrtovalnik':'Planner help')+'">ⓘ</summary><span>'+(language==='sl'?'Predlog lahko spreminjate. Shranjeni teki ostanejo, glavni tek pa se zamenja le po potrditvi.':'Adjust the proposal freely. Saved races stay, and replacing the main race requires confirmation.')+'</span></details>';
  const knownGoal=existingGoal?'<aside class="mg-saved-goal" data-planner-saved-goal><strong>'+(language==='sl'?'Vaš trenutni glavni tek':'Your current main race')+'</strong><p>'+text(designationLabel(existingGoal))+'</p>'+(goalMatch?'<button type="button" class="button button-secondary-light button-small" data-planner-action="continue-goal">'+(language==='sl'?'Nadaljujte s tem ciljem':'Continue with this goal')+'</button>':'<small>'+(language==='sl'?'Preverite izvedbo na kartici teka.':'Check the race edition on its card.')+'</small>')+' <button type="button" class="sp-text" data-planner-action="change-goal">'+(language==='sl'?'Zamenjajte cilj':'Change goal')+'</button> <button type="button" class="sp-text" data-planner-action="clear-goal" data-key="'+text(existingGoal.year+':'+existingGoal.eventId)+'">'+(language==='sl'?'Odstranite oznako cilja':'Remove goal marker')+'</button></aside>':'';
  if(guided&&guidedStep===1){
    mount.innerHTML='<div class="sp-surface mg-wizard">'+guidedSteps+'<h2 tabindex="-1" data-sp-heading>'+(language==='sl'?'Kaj želite načrtovati?':'What would you like to plan?')+'</h2>' +guidedPref+planHelp+knownGoal+'<div class="mg-choice-grid"><button class="mg-action" data-planner-action="guided-mode" data-key="short"><span class="mg-icon">'+icon('target')+'</span><span><strong>'+(language==='sl'?'Moj glavni izziv':'My main challenge')+'</strong><small>'+(language==='sl'?'Izberite ciljno tekmo in do dva spremljevalna teka.':'Choose a goal race and up to two supporting races.')+'</small></span><i>›</i></button><button class="mg-action" data-planner-action="guided-mode" data-key="calendar"><span class="mg-icon">'+icon('calendar')+'</span><span><strong>'+(language==='sl'?'Tek vsak mesec':'A race every month')+'</strong><small>'+l.calendarHint+'</small></span><i>›</i></button></div></div>';return;
  }
  if(guided&&guidedStep===2){
    mount.innerHTML='<div class="sp-surface mg-wizard">'+guidedSteps+'<h2 tabindex="-1" data-sp-heading>'+(calendar?(language==='sl'?'Izberite obdobje sezone':'Choose the season period'):(language==='sl'?'Izberite glavni cilj svoje sezone':'Choose your main goal for the season'))+'</h2>'+guidedPref+planHelp+(!calendar?knownGoal:'')+(calendar?'<form data-sp-form><div class="sp-grid mg-period">'+field(l.year,'year',optionYear)+field(l.from,'from',months(pref.from))+field(l.to,'to',months(pref.to))+'</div><input type="hidden" name="maxKm" value="'+pref.maxKm+'"><input type="hidden" name="gap" value="'+pref.gap+'"><input type="hidden" name="surface" value="'+text(pref.surface)+'"><input type="hidden" name="region" value="'+text(pref.region)+'"><input type="hidden" name="bucket" value="'+text(pref.bucket)+'"><input type="hidden" name="query" value="'+text(pref.query)+'">'+(pref.family?'<input type="hidden" name="family" value="1">':'')+'<div class="mg-step-actions">'+backButton+forwardButton+'</div></form>':'<form data-sp-goal-form class="mg-goal-form"><label>'+l.searchGoal+'<input type="search" data-sp-goal-search placeholder="'+(language==='sl'?'Npr. Radenci':'e.g. Radenci')+'"></label><label>'+(guideLabels.length?(language==='sl'?'Vsi teki · najprej shranjeni, nato po željah':'All races · saved first, then preferences'):l.goal)+'<select name="quickGoal" size="5" required>'+goalOptions+'</select></label><p data-sp-goal-empty hidden role="status">'+(language==='sl'?'Ni zadetkov. Poskusite drugo ime ali kraj.':'No matches. Try another name or place.')+'</p>'+(guided?'<label data-mg-goal-distance hidden>'+l.distance+'<select name="goalKm"></select></label><label data-mg-goal-course hidden>'+(language==='sl'?'Disciplina ali štartni val':'Discipline or start wave')+'<select name="goalCourse"></select></label>':'')+'<div class="mg-step-actions">'+backButton+forwardButton+'</div></form>')+'</div>';const goalForm=mount.querySelector<HTMLFormElement>('[data-sp-goal-form]');if(goalForm){goalForm.querySelector('.mg-step-actions')?.insertAdjacentHTML('beforebegin','<p class="mg-selection-hint" data-goal-help role="status"></p>');const search=goalForm.querySelector<HTMLInputElement>('[data-sp-goal-search]');if(search)search.value=draftGoalQuery;syncGoalDistance(goalForm);const km=goalForm.querySelector<HTMLSelectElement>('[name=goalKm]');if(km&&draftGoalKm&&[...km.options].some(o=>o.value===draftGoalKm))km.value=draftGoalKm;syncGoalCourse(goalForm,draftGoalChoice);if(search?.value)search.dispatchEvent(new Event('input',{bubbles:true}));}if(focus)mount.querySelector<HTMLElement>('[data-sp-heading]')?.focus();return;
  }
  mount.innerHTML='<div class="sp-surface'+(guided?' mg-review':'')+'">'+guidedSteps+'<div class="sp-head"><h2 tabindex="-1" data-sp-heading>'+(guided?(language==='sl'?'Vaš predlog sezone':'Your season suggestions'):l.title)+'</h2>'+'</div><div class="sp-plan-start"><div class="sp-modes" role="group" aria-label="'+l.mode+'">'+modeButton('short',l.shortMode)+modeButton('calendar',l.calendarMode)+'</div><p class="sp-mode-hint">'+(calendar?l.calendarHint:guided&&language==='sl'?'Največ trije teki, vključno z glavnim.':l.shortHint)+'</p>'+ (!guided&&plannerPersonalPreferences(pref)?'<p class="sp-personal-hint">'+(language==='sl'?'Upoštevamo vaše shranjene želje. Izbrani pogoji imajo prednost.':'Your saved preferences guide suggestions. Explicit criteria take priority.')+'</p>':'')+
   '</div><div class="sp-controls"><details class="sp-quick-goal"'+(guided&&!calendar?' hidden':'')+'><summary>'+icon('target')+'<strong>'+(anchor?l.goal+': '+text(anchor.event.displayTitle):(guided&&calendar?(language==='sl'?'Neobvezno: glavni cilj':'Optional: goal race'):l.pickGoal))+'</strong>'+(anchor?'<span class="sp-change-goal">'+(language==='sl'?'Zamenjajte':'Change')+'</span>':'')+'</summary><form data-sp-goal-form><label>'+l.searchGoal+'<input type="search" data-sp-goal-search></label><label>'+l.goal+'<select name="quickGoal" size="4" required>'+goalOptions+'</select></label><p data-sp-goal-empty hidden role="status">'+(language==='sl'?'Ni zadetkov. Poskusite drugo ime ali kraj.':'No matches. Try another name or place.')+'</p>'+(guided?'<label data-mg-goal-distance hidden>'+l.distance+'<select name="goalKm"></select></label><label data-mg-goal-course hidden>'+(language==='sl'?'Disciplina ali štartni val':'Discipline or start wave')+'<select name="goalCourse"></select></label>':'')+'<button class="button button-secondary-light" type="submit">'+l.applyGoal+'</button></form></details>'+
   '<details class="sp-choices"'+(edit?' open':'')+'><summary>'+icon('sliders')+'<strong>'+(guided?(language==='sl'?'Dodatne prilagoditve':'Additional adjustments'):l.edit)+'</strong><span>'+text(prefDescription)+'</span></summary><form data-sp-form><div class="sp-grid">'+
   (guided?'<div class="mg-filter"><h3>▦ '+(language==='sl'?'Kdaj?':'When?')+'</h3>':'')+field(l.year,'year',optionYear)+field(l.from,'from',months(pref.from))+field(l.to,'to',months(pref.to))+(guided?'</div><div class="mg-filter"><h3>◎ '+(language==='sl'?'Kakšni teki?':'Which races?')+'</h3>':'')+
   (guided?'<details class="mg-advanced-filter"><summary>'+(language==='sl'?'Regija':'Region')+'</summary>':'')+field(l.region,'region',option('',guided&&pref.personal?.regions.length?(language==='sl'?'Po mojih željah':'Use my preferences'):l.all,pref.region)+regionOptions().map(x=>option(x,x,pref.region)).join(''))+(guided?'</details>':'')+
   field(guided?(language==='sl'?'Najdaljša razdalja':'Max distance'):l.km,'maxKm',[...new Set([0,5,10,15,20,30,42,60,100,pref.maxKm])].sort((a,b)=>a-b).map(k=>option(k,k?kmText(k):guided&&pref.personal?.distanceBuckets.length?(language==='sl'?'Po mojih željah':'Use my preferences'):l.any,pref.maxKm)).join(''))+
   (pref.bucket!=='all'?field(l.bucket,'bucket',DISTANCE_FILTER_VALUES.map((v,i)=>option(v,ranges[i],pref.bucket)).join('')):'')+
   field(l.surface,'surface',option('',guided&&pref.personal?.surfaceCategories.length?(language==='sl'?'Po mojih željah':'Use my preferences'):l.all,pref.surface)+surfaceOptions().map(x=>option(x,fmtSurface(x,language),pref.surface)).join(''))+
   (guided?'</div><div class="mg-filter"><h3>↔ '+(language==='sl'?'Kako pogosto?':'How often?')+'</h3>':'')+field(l.gap,'gap',[0,7,14,21,28].map(v=>option(v,v?String(v):l.any,pref.gap)).join(''))+
   (pref.query?'<label>'+l.query+'<input name="query" value="'+text(pref.query)+'" maxlength="120"></label>':'')+
   (guided?'<div class="sp-checks">'+(calendar?'':checkbox(l.monthly,'monthly',pref.monthly))+'<details class="mg-advanced-filter"><summary>'+(language==='sl'?'Družinske želje':'Family preferences')+'</summary>'+checkbox(l.family,'family',pref.family)+'</details></div></div></div>':'</div><div class="sp-checks">'+(calendar?'':checkbox(l.monthly,'monthly',pref.monthly))+checkbox(l.family,'family',pref.family)+'</div>')+'<button class="button button-primary" type="submit">'+(guided?(language==='sl'?'Prilagodite predlog':'Update suggestions'):l.make)+'</button></form></details></div>'+
   '<div class="sp-summary" aria-live="polite"><strong><span aria-hidden="true">✓</span> '+(language==='sl'?'Izbor: ':'Selected: ')+text(l.shortCount(selected.length))+'</strong><strong>'+ (known.length?text(kmText(known.reduce((sum,km)=>sum+km,0))):'–')+'</strong>'+(missing?'<small>'+(language==='sl'?'Brez razdalje: ':'Without distance: ')+missing+'</small>':'')+(calendar?'<small>'+(language==='sl'?'Pokriti meseci: ':'Months covered: ')+monthsCovered+'/'+(pref.to-pref.from+1)+'</small>':'')+'</div>'+
   (stale?'<div class="sp-warning" role="status">'+l.stale+' <button class="button button-secondary-light" data-planner-action="refresh">'+l.refresh+'</button>'+(anchorKey?' <button class="button button-secondary-light" data-planner-action="unlock">'+l.unpin+'</button>':'')+'</div>':'')+
   (currentNotice?'<p class="sp-message" role="status">'+text(currentNotice)+'</p>':'')+
   '<ol class="sp-races">'+(items.length?items.map((s,i)=>{
    if('month' in s)return '<li class="sp-month" data-sp-month="'+s.month+'"><strong>'+text(fullMonth(s.month))+'</strong>'+
      (s.scheduled.length?'<span>'+l.inPlan+': '+s.scheduled.map(c=>text(c.title)+(c.dateUnconfirmed?' ('+(language==='sl'?'datum discipline ni potrjen':'discipline date not confirmed')+')':'')).join(', ')+'</span>'+
        (s.scheduled.some(c=>existing.some(other=>other.key!==c.key&&plannerOverlap(c.date,other.date)))?'<span class="sp-changed">'+l.savedOverlap+'</span>':''):s.empty?'<span>'+(s.past?l.pastMonth:l.emptyMonth)+'</span>':'')+'</li>';
    const p=plan.find(x=>x.key===s.key);
    if(!p)return '<li class="sp-race"><div><strong>'+text(s.title)+'</strong><p>'+text(shortDate(s.date))+' · '+l.unavailable+'</p></div></li>';
    const locked=anchorKey===p.key, d=ownerDeadline(p);
    const changed=s.date!==p.event.date||!canRetainDistance(p.event,s.km);
    const prev=calendar?undefined:snapshots[i-1];
    const personalReasons=getRacePreferenceReasonLabels(plannerPickReasons(p,pref),language);
    const reason=locked?l.locked:personalReasons.length?personalReasons.join(' · '):guided?(calendar?(language==='sl'?'Zapolni prosti mesec':'Fills an open month'):prev?l.interval+': '+seasonDays(displayedPlanDate(prev.key,prev.date),displayedPlanDate(s.key,s.date))+' '+l.day:(language==='sl'?'Ustreza obdobju in izbranim pogojem':'Matches the period and selected criteria')):calendar?[p.event.surface&&fmtSurface(p.event.surface,language),p.event.region].filter(Boolean).join(' · ')||l.fits:prev?l.interval+': '+seasonDays(displayedPlanDate(prev.key,prev.date),displayedPlanDate(s.key,s.date))+' '+l.day:l.fits;
    const clashes=existing.filter(c=>c.key!==p.key&&plannerOverlap(c.date,plannerOrderDate(p)));
    const distances=distancesFor(p);
    const alreadyAccepted=accepted.has(p.key);
    const courses=guided?courseFacts({...p.event,additionalData:catalog?.deadlines.get(p.key)??null}).filter(c=>c.km===p.km):[];
    const gain=courses.length&&courses.every(c=>c.gain!==undefined&&Number.isFinite(c.gain)&&c.gain===courses[0].gain)?courses[0].gain:undefined;
    const usefulDeadline=guided&&d.label!==l.noDeadline&&d.label!==l.failedDeadline;
    const guidedFacts=guided?[fmtSurface(p.event.surface,language),p.event.region,].filter(Boolean).join(' · '):'';
    const personal=guided?plannerPersonalPreferences(pref):null;const missingGroups=personal&&!locked?unmatchedPreferenceGroups(personal,plannerPickReasons(p,pref),language):[];const partial=missingGroups.length?' · '+(language==='sl'?'Alternativa: ':'Alternative: ')+missingGroups.join(', '):'';
    const displayDate=displayedPlanDate(s.key,s.date),dateUnconfirmed=(alreadyAccepted&&savedCommitments.some(c=>c.key===s.key&&c.dateUnconfirmed))||!plannerPickDate(p);
    const variable=guided&&p.km===null&&plannerDistances(p.event,plannerGoalPreferences(pref)).some(k=>variableCourseDistance(p.event,k));
    const distanceControl=distances.length>1&&!stale&&!alreadyAccepted?'<label class="sp-distance"><span class="sp-sr">'+l.distance+' · '+text(p.event.displayTitle)+'</span><select data-sp-distance data-key="'+text(p.key)+'">'+distances.map(k=>option(k,kmText(k),s.km??'')).join('')+'</select></label>':text(variable?(language==='sl'?'Spremenljiva razdalja (krogi)':'Variable distance (laps)'):kmText(s.km));
    const choiceOptions=guided?plannerDisciplineChoices(p,language):[];
    const courseControl=choiceOptions.length>1&&!stale&&!alreadyAccepted?'<label class="sp-distance sp-course"><span class="sr-only">'+(language==='sl'?'Disciplina ali štartni val':'Discipline or start wave')+' · '+text(p.event.displayTitle)+'</span><select data-sp-course data-key="'+text(p.key)+'">'+option('',language==='sl'?'Izberite disciplino':'Choose discipline',p.raceDayChoice??'')+choiceOptions.map(c=>option(c.key,c.label+(c.day?' · '+shortDate(c.day):' · '+(language==='sl'?'datum ni potrjen':'date unconfirmed')),p.raceDayChoice??'')).join('')+'</select></label>':choiceOptions.length===1?' · '+text(choiceOptions[0].rawName):'';
    return '<li class="sp-race'+(locked?' sp-anchor':'')+'">'+(dateUnconfirmed?'<span class="sp-changed">'+(language==='sl'?'Datum discipline ni potrjen':'Discipline date not confirmed')+'</span>':'<time datetime="'+text(displayDate)+'">'+text(shortDate(displayDate))+'</time>') + photo(p) + '<div class="sp-race-info"><h3><a href="'+text(getSavedRaceDetailPath(p.event,language)+(guided?'?guided=1&from_plan='+p.event.year:''))+'"'+(guided?' target="_blank" rel="noopener noreferrer" title="'+(language==='sl'?'Profil teka v novem zavihku; predlog ostane odprt.':'Race profile opens in a new tab; your draft stays open.')+'"':'')+'>'+text(p.event.displayTitle)+'</a>'+(locked?'<span class="sp-goal"><span aria-hidden="true">★</span> <span>'+l.goal+'</span></span>':'')+'</h3><p>'+text(p.event.place)+' · '+distanceControl+courseControl+(p.event.familyFriendly?' · '+l.familyLabel:'')+'</p>'+
    '<small>'+text(reason+partial+(locked&&unavailableForAutomaticPlan(p.event)?(language==='sl'?' · Prijava omejena, preverite pri organizatorju':' · Entry restricted, check with the organiser'):''))+(guidedFacts?' · '+text(guidedFacts):'')+(guided?'<span data-sp-gain data-key="'+text(p.key)+'">'+(gain!==undefined?' · '+gain+' m+':'')+'</span>':'')+' <span '+(guided&&!usefulDeadline?'class="mg-deadline-quiet"':'')+' data-sp-deadline data-key="'+text(p.key)+'">'+text(guided&& !usefulDeadline?'':d.label)+'</span></small>'+(clashes.length?'<strong class="sp-changed">'+l.overlap+' '+clashes.map(c=>text(c.title)).join(', ')+'</strong>':'')+(changed?'<strong class="sp-changed">'+l.liveChanged+' · '+l.currentDate+': '+text(shortDate(p.event.date))+'</strong>':'')+'</div><div class="sp-row-actions">'+
    (alreadyAccepted?'<span class="sp-accepted">✓ '+l.inPlan+'</span>':!stale?'<label class="sp-select-race"><input type="checkbox" data-sp-select data-key="'+text(p.key)+'" aria-label="'+text(l.selectRace+' · '+p.event.displayTitle)+'"'+(!excluded.has(p.key)?' checked':'')+'><span aria-hidden="true">'+(excluded.has(p.key)?l.notSelected:l.selected)+'</span></label>':'')+
    (!locked&&!stale&&!alreadyAccepted?'<button class="button button-secondary-light button-small sp-replace" data-planner-action="replace" data-key="'+text(p.key)+'"'+(calendar?' aria-label="'+text((language==='sl'?'Drug tek · ':'Another race · ')+fullMonth(plannerMonth(p.event.date)))+'"':'')+'>'+l.replace+'</button>':'')+
    (!stale&&!alreadyAccepted?'<details class="sp-more"><summary aria-label="'+text(l.more+' · '+p.event.displayTitle)+'"><span aria-hidden="true">⋯</span></summary><div class="sp-menu-actions"><button type="button" class="sp-text" data-planner-action="pin" data-key="'+text(p.key)+'">'+(locked?l.unpin:l.pin)+'</button><button type="button" class="sp-text" data-planner-action="accept" data-key="'+text(p.key)+'">'+l.addOnly+'</button><button type="button" class="sp-text" data-planner-action="remove" data-key="'+text(p.key)+'">'+l.remove+'</button></div></details>':'')+'</div></li>';
   }).join(''):'')+'</ol>'+
   (plan.length&&!stale?'<div class="sp-save">'+(guided?backButton:'')+'<button class="button button-primary" data-planner-action="'+(success||allAccepted?'open':'save')+'"'+(success||allAccepted?'':' aria-describedby="sp-save-note"')+(!success&&!allAccepted&&!selected.length?' disabled':'')+'>'+icon('check')+'<span>'+(success||allAccepted?l.open:saveLabel)+'</span></button>'+(!success&&!allAccepted?'<small id="sp-save-note">'+(guided?(language==='sl'?'Obstoječi teki v vašem načrtu ostanejo. ':'Existing races stay in your plan. '):'')+l.note+(guided&&replacement?' '+text(language==='sl'?'Glavni cilj: '+replacement.title+' → '+(anchor?.event.displayTitle??'')+'.':'Main goal: '+replacement.title+' → '+(anchor?.event.displayTitle??'')+'.'):'')+'</small>':'')+'</div>':guided?'<div class="mg-step-actions">'+backButton+'</div>':'')+
   '</div><dialog class="sp-dialog" data-sp-dialog aria-labelledby="sp-alts-title"></dialog>';
  if(saving)mount.querySelectorAll<HTMLButtonElement|HTMLInputElement|HTMLSelectElement>('button,input,select').forEach(e=>e.disabled=true);
  if(focus)mount.querySelector<HTMLElement>(focus)?.focus();
 };
 const syncGoalDistance=(form:HTMLFormElement)=>{
   if(!guided)return;
   const goal=form.querySelector<HTMLSelectElement>('[name=quickGoal]'), km=form.querySelector<HTMLSelectElement>('[name=goalKm]');
   if(!goal||!km)return;
   const choice=goalPool().find(p=>p.key===goal.value), distances=choice?goalDistances(choice.event):[];
   const wrap=km.closest<HTMLElement>('[data-mg-goal-distance]')!;
   const old=km.dataset.goalKey===goal.value?km.value:'';
   const existing=choice?savedRaces().find(r=>r.year+':'+r.eventId===choice.key&&r.date===choice.event.date&&r.title===choice.event.naziv_prireditve):undefined;
   const suggested=old&&distances.includes(Number(old))?old:existing?.plannedKm&&distances.includes(existing.plannedKm)?String(existing.plannedKm):distances.length===1?String(distances[0]):'';
   km.dataset.goalKey=goal.value;
   km.innerHTML=(distances.length>1?option('',language==='sl'?'Izberite razdaljo':'Choose distance',''):'')+distances.map(k=>option(k,kmText(k)+(choice&&!automaticCourseDistance(choice.event,k)?(language==='sl'?' · Preverite pogoje discipline':' · Check discipline eligibility'):''),suggested)).join('');
   km.value=suggested;km.required=distances.length>1;km.disabled=!distances.length;wrap.hidden=distances.length<=1;syncGoalCourse(form,existing?.raceDayChoice);
 };
 const syncGoalForward=(form:HTMLFormElement)=>{
   const goal=form.querySelector<HTMLSelectElement>('[name=quickGoal]'), km=form.querySelector<HTMLSelectElement>('[name=goalKm]'), course=form.querySelector<HTMLSelectElement>('[name=goalCourse]');
   const submit=form.querySelector<HTMLButtonElement>('button[type=submit]');
   if(submit&&goal){submit.disabled=!goal.value||Boolean(goal.selectedOptions[0]?.hidden)||Boolean(km?.required&&!km.value)||Boolean(course?.required&&!course.value);const step=mount.querySelector<HTMLButtonElement>('[data-planner-action=guided-step][data-key="3"]');if(step)step.disabled=submit.disabled;const hint=form.querySelector<HTMLElement>('[data-goal-help]');if(hint)hint.textContent=!goal.value?(language==='sl'?'Najprej izberite tek.':'Choose a race first.'):km?.required&&!km.value?(language==='sl'?'Izberite razdaljo za prikaz predloga.':'Choose a distance to see suggestions.'):course?.required&&!course.value?(language==='sl'?'Izberite disciplino ali štartni val.':'Choose the discipline or start wave.') : '';}
 };
 const syncGoalCourse=(form:HTMLFormElement,prior?:string)=>{
   const select=form.querySelector<HTMLSelectElement>('[name=goalCourse]'),goal=form.querySelector<HTMLSelectElement>('[name=quickGoal]'),km=form.querySelector<HTMLSelectElement>('[name=goalKm]');if(!select||!goal||!km)return;
   const p=goalPool().find(x=>x.key===goal.value), n=km.value?Number(km.value):null;
   const choices=p&&n!==null?plannerDisciplineChoices({...p,km:n},language):[];
   const selected=[prior,select.value].find(k=>choices.some(c=>c.key===k))??(choices.length===1?choices[0].key:'');
   select.innerHTML=option('',language==='sl'?'Izberite disciplino':'Choose discipline',selected)+choices.map(c=>option(c.key,c.label+(c.day?' · '+shortDate(c.day):' · '+(language==='sl'?'datum ni potrjen':'date unconfirmed')),selected)).join('');
   select.value=selected;select.required=choices.length>1;select.disabled=!choices.length;select.closest<HTMLElement>('label')!.hidden=choices.length<=1;syncGoalForward(form);
 };
 const openReplace=(key:string)=>{
   const dialog=mount.querySelector<HTMLDialogElement>('[data-sp-dialog]');
   if(!dialog)return;
   replaceKey=key; alternatives=plannerAlternatives(plan,key,suggestions(getPool()),suggestionPreferences(),anchorKey);if(guided)alternatives.sort((a,b)=>Number(rejectedPicks.has(a.key))-Number(rejectedPicks.has(b.key)));
   const old=plan.find(x=>x.key===key);
   if(old && plannerDistances(old.event,pref).length>1) alternatives=alternatives.filter(x=>x.key!==key);
   const targetFocus=mount.querySelector<HTMLElement>('[data-planner-action="replace"][data-key="'+CSS.escape(key)+'"]');
   dialog.addEventListener('close',()=>targetFocus?.focus(),{once:true});
   dialog.innerHTML='<div class="sp-dialog-top"><h2 id="sp-alts-title">'+l.changeTitle+'</h2><button class="button button-secondary-light button-small" data-planner-action="close">'+l.close+'</button></div><p>'+l.changeDescription+'</p>'+
   (alternatives.length?'<form data-sp-replacement>'+alternatives.map((x,i)=>'<label class="sp-option"><input type="radio" name="choice" value="'+i+'"'+(i===0?' checked':'')+'><span><strong>'+text(x.event.displayTitle)+'</strong><small>'+text(shortDate(plannerOrderDate(x)))+' · '+text(x.event.place)+' · '+text(kmText(x.km))+'</small></span><em>'+
    (x.key===key?l.sameEvent:plannerOrderDate(x).slice(0,7)===(old?plannerOrderDate(old).slice(0,7):'')?l.sameMonth:l.differentMonth)+'</em></label>').join('')+'<button class="button button-primary" type="submit">'+l.confirm+'</button></form>':'<p role="status">'+l.noAlternatives+'</p>');
   dialog.showModal();
 };
 async function loadYear(year:PublicYear, revisit=false, requestedProposal=false) {
   const seq=++loadSeq;loading=true;failed=false;if(!revisit)render();
   try{
    const personal=personalLoaded?Promise.resolve(null):personalPromise();
    const add=fetchAdditionalEventData(year).then(rows=>({rows,available:true}),()=>({rows:[],available:false}));
    const response=await fetch(API+buildMasterApiPath(year),{headers:{Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw Error('Master unavailable');const raw=await response.json();
    if(raw?.ok===false||!(Array.isArray(raw)||Array.isArray(raw?.data)||Array.isArray(raw?.rows)||Array.isArray(raw?.events)))throw Error('Master payload');
    const rows=toApiRecords(raw);
    const ambiguous=findAmbiguousRaceRows(rows);
    const events:(PlannerEvent & {additionalData:AdditionalEventData|null})[]=rows.flatMap(row=>{const p=mapPublicRaceEvent(row,year,0);return p&&/^\d+$/.test(p.row)&&!ambiguous.has(p.row)?[{...p,familyFriendly:hasExplicitFamilyOffer(p.publicNotes),additionalData:null}]:[];});
    const result=await personal;if(seq!==loadSeq)return;
    if(!personalLoaded){personalLoaded=true;pref={...pref,personal:result?.active?result:undefined};}
    catalog={events,deadlines:new Map(),available:false};lastFetch=Date.now();
    if(pendingSavedGoal){
      pendingSavedGoal=false;
      const goal=draftGoal&&goalPool().find(p=>p.event.date===draftGoal.date&&p.key===draftGoal.year+':'+draftGoal.eventId&&normalizeFinderSearchText(p.event.naziv_prireditve)===normalizeFinderSearchText(draftGoal.title));
      if(goal){
        anchorKey=goal.key;
        build(getPool(),draftGoal?.plannedKm&&goalDistances(goal.event).includes(draftGoal.plannedKm)?{...goal,km:draftGoal.plannedKm,...(draftGoal.raceDayChoice?{raceDayChoice:draftGoal.raceDayChoice}:{})}:goal);
        notice=protectedGoal?(language==='sl'?'Obstoječi glavni tek je ohranjen. Za zamenjavo uporabite izbiro glavnega teka.':'Your existing goal was kept. Use the goal race selector to change it.'):(language==='sl'?'Izhodišče je izbrani shranjeni tek. Predlog še ni shranjen.':'Your saved race is the starting point. This draft is not saved.');
        if(!protectedGoal&&plan.length){
          generated();
          // Count only a genuine generated suggestion, with the established aggregate event.
          try {
            const key='stk-saved-goal-generated:'+goal.key;
            if(!sessionStorage.getItem(key)){sessionStorage.setItem(key,'1');trackStkEvent({event_type:'season_plan_generated',placement:'my_races',runner_mode:getRunnerAccount().mode,results_count:plan.length});}
          } catch { /* no additional tracking if storage is unavailable */ }
        }
      } else {
        if(snapshots.length)matchSaved();else {build();generated();}
        notice=protectedGoal?(language==='sl'?'Obstoječi glavni tek je ohranjen. Za zamenjavo uporabite izbiro glavnega teka.':'Your existing goal was kept. Use the goal race selector to change it.') : l.unavailable;
      }
    }else if(reopenCalendar){
      reopenCalendar=false;
      const goal=snapshots.find(s=>s.key===anchorKey), pool=getPool();
      const anchored=goal&&current(goal)?goalPool().find(p=>p.key===goal.key):undefined;
      if(goal&&(!anchored||goal.date!==anchored.event.date||!canRetainDistance(anchored.event,goal.km)))matchSaved();
      else {build(pool,anchored&&goal?{...anchored,km:goal.km}:undefined);if(!revisit)generated();}
    }else if(snapshots.length)matchSaved();else if(!guided||guidedStep===3){build();if(!revisit)generated();}
    if(requestedProposal && plan.length && !stale)trackStkEvent({event_type:'season_plan_generated',placement:'my_races',runner_mode:getRunnerAccount().mode,results_count:plan.length});
    // A slow deadline source must not hold back the plan or rerender the
    // controls while the runner is choosing an alternative.
    void add.then(result=>{
      if(seq!==loadSeq||!catalog)return;
      const deadlines=new Map<string,AdditionalEventData>();
      for(const ev of attachAdditionalDataByMasterRow(events,result.rows,year)) {
        if(ev.additionalData?.reliability==='visoka')deadlines.set(plannerKey(ev),ev.additionalData);
      }
      catalog={events,deadlines,available:result.available};
      if(guided)mount.querySelectorAll<HTMLElement>('[data-sp-gain]').forEach(node=>{const pick=plan.find(p=>p.key===node.dataset.key);if(!pick)return;const courses=courseFacts({...pick.event,additionalData:deadlines.get(pick.key)??null}).filter(c=>c.km===pick.km);const gain=courses.length&&courses.every(c=>c.gain!==undefined&&Number.isFinite(c.gain)&&c.gain===courses[0].gain)?courses[0].gain:undefined;node.textContent=gain!==undefined?' · '+gain+' m+':'';});
      mount.querySelectorAll<HTMLElement>('[data-sp-deadline]').forEach(node=>{
        const pick=plan.find(p=>p.key===node.dataset.key);
        if(pick){const label=ownerDeadline(pick).label;node.textContent=guided&&(label===l.noDeadline||label===l.failedDeadline)?'':label;}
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
 if(guided)document.addEventListener('click',e=>{
   const link=e.target instanceof Element?e.target.closest<HTMLAnchorElement>('[data-language-switch]'):null;
   if(!link||mount.closest('[data-my-races-panel]')?.hasAttribute('hidden')||guidedStep===1||success||e.defaultPrevented)return;
   if(!confirm(language==='sl'?'Menjava jezika ponovno odpre načrtovalnik. Neshranjeni predlog ni shranjen. Želite nadaljevati?':'Changing language reopens the planner. Your unsaved draft will be lost. Continue?'))e.preventDefault();
 });
 mounted.set(mount,refresh);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh();});
 window.addEventListener('pageshow',e=>{if(e.persisted)refresh();});
 mount.addEventListener('click',async e=>{
   const btn=e.target instanceof Element?e.target.closest<HTMLButtonElement>('[data-planner-action]'):null;
   if(!btn)return;const act=btn.dataset.plannerAction??'',key=btn.dataset.key??'';
   edit=Boolean(mount.querySelector('.sp-choices[open]'));
   if(guided&&act==='preferences'){void openSmartPreferences(language,btn,{onSaved:p=>{pref={...pref,personal:p.active?p:undefined};}});return;}
   if(act==='retry'){void loadYear(pref.year);return;}
   if(act==='close'){mount.querySelector<HTMLDialogElement>('dialog')?.close();return;}
   if(act==='open'){document.querySelector<HTMLButtonElement>('[data-my-races-tab="plan"]')?.click();return;}
   if(loading || saving || !catalog)return;
   if(guided&&act==='clear-goal'){
     const exact=designatedGoal();
     if(!exact||exact.year+':'+exact.eventId!==key)return;
     if(!confirm(language==='sl'?'Odstranite samo oznako glavnega cilja? Tek in drugi podatki ostanejo.':'Remove only the main goal marker? The race and its other data stay.'))return;
     saving=true;const r=clearPlannerGoal(store,key);const done=r.ok&&await settleRunnerStorage();saving=false;
     if(!done){notice=r.ok?l.errorSave:saveFailure('reason' in r?r.reason:undefined);render('[data-sp-heading]');return;}
     if(anchorKey===key)anchorKey='';if(draftGoalKey===key){draftGoalKey='';draftGoalKm='';draftGoalChoice='';}record=null;try{store?.removeItem(STORAGE);}catch{}plan=[];snapshots=[];excluded.clear();accepted.clear();guidedStep=1;guidedModeChosen=false;notice='';dispatchSavedRacesChanged();onSaved();render('[data-sp-heading]');return;
   }
   if(guided&&(act==='continue-goal'||act==='change-goal')){
     draftGoalKey='';draftGoalKm='';draftGoalQuery='';draftGoalChoice='';anchorKey='';plan=[];snapshots=[];accepted.clear();excluded.clear();pref={...pref,mode:'short',from:1,to:12};guidedModeChosen=true;guidedStep=2;stale=false;notice='';if(act==='continue-goal')prefillDesignated();render('[data-sp-heading]');if(act==='change-goal')mount.querySelector<HTMLInputElement>('[data-sp-goal-search]')?.focus();return;
   }
   if(guided&&(act==='guided-back'||act==='guided-step')){
     const next=act==='guided-back'?Math.max(1,guidedStep-1):Number(key);
     if(next===guidedStep)return;
     if(guidedStep===2){const f=mount.querySelector<HTMLFormElement>('[data-sp-goal-form]');const periodForm=mount.querySelector<HTMLFormElement>('[data-sp-form]');if(periodForm&&next===1){const data=new FormData(periodForm);const from=Number(data.get('from')),to=Number(data.get('to'));if(from<=to)pref={...pref,from,to};}if(f){draftGoalKey=String(new FormData(f).get('quickGoal')??'');draftGoalKm=String(new FormData(f).get('goalKm')??'');draftGoalChoice=String(new FormData(f).get('goalCourse')??'');draftGoalQuery=f.querySelector<HTMLInputElement>('[data-sp-goal-search]')?.value??'';}if(next===3){(f??mount.querySelector<HTMLFormElement>('[data-sp-form]'))?.requestSubmit();return;}}
     if(next===3&&(!plan.length||!guidedModeChosen)||next===2&&!guidedModeChosen)return;
     guidedStep=next;render('[data-sp-heading]');return;
   }
   if(guided&&act==='guided-mode'&&(key==='short'||key==='calendar')){
     if(guidedModeChosen&&key===(pref.mode??'short')){guidedStep=2;render('[data-sp-heading]');return;}
     if(stale||anchorKey){if(anchorKey&&!confirm(language==='sl'?'Spremeniti način načrtovanja? Shranjeni teki ostanejo.':'Change planning mode? Saved races stay unchanged.'))return;}
     guidedModeChosen=true;draftGoalKey='';draftGoalKm='';draftGoalQuery='';draftGoalChoice='';rejectedPicks.clear();anchorKey='';pref={...pref,mode:key,from:1,to:12};plan=[];snapshots=[];notice='';stale=false;edit=false;guidedStep=2;if(key==='short')prefillDesignated();render('[data-sp-heading]');return;
   }
   if(act==='mode'&&(key==='short'||key==='calendar')&&key!==(pref.mode??'short')){
     const pinned=plan.find(p=>p.key===anchorKey);
     pref={...pref,mode:key,...(key==='calendar'?{from:1,to:12}:{})};
     notice='';edit=false;
     if(!stale){build(getPool(),pinned);generated();}
     render('[data-planner-action="mode"][data-key="'+key+'"]');return;
   }
   if(!loading&&act==='replace'&&!stale){openReplace(key);return;}
   if(act==='pin'&&!stale&&plan.some(p=>p.key===key)) {anchorKey=anchorKey===key?'':key; excluded.delete(key);success=false;notice='';render('[data-sp-heading]');return;}
   if(act==='unlock'&&stale){anchorKey='';notice='';render('[data-sp-heading]');return;}
   if(act==='refresh'){
    const pinned=plan.find(p=>p.key===anchorKey), pool=getPool();
    if(anchorKey&&(!pinned||!guided&&(!goalPool().some(x=>x.key===anchorKey)||pinned.km!==null&&!plannerDistances(pinned.event,pref).includes(pinned.km)))) { notice=l.anchorBlocked;render('[data-sp-heading]');return; }
    notice='';build(pool,pinned);generated();
    if(plan.length)trackStkEvent({event_type:'season_plan_generated',placement:'my_races',runner_mode:getRunnerAccount().mode,results_count:plan.length});
    render('[data-sp-heading]');return;
   }
   if(act==='remove'&&!stale&&!accepted.has(key)&&plan.some(p=>p.key===key)){
    plan=plan.filter(p=>p.key!==key);snapshots=snapshots.filter(p=>p.key!==key);excluded.delete(key);if(anchorKey===key)anchorKey='';success=false;notice='';render('[data-sp-heading]');return;
   }
   if(act==='accept'&&!stale&&!accepted.has(key)){
    const pick=plan.find(p=>p.key===key);if(!pick)return;
    if(guided&&plannerDisciplineChoices(pick).length>1&&!pick.raceDayChoice){notice=language==='sl'?'Najprej izberite disciplino.':'Choose the discipline first.';render('[data-sp-heading]');return;}
    if(!validPick(pick)){notice=explainPick(pick);render('[data-sp-heading]');return;}
    const existing=savedRaces().find(r=>r.year+':'+r.eventId===key);
    const chosenGoal=anchorKey===key||existing?.seasonGoal?key:'';
    if(chosenGoal&&!confirmGoalChange(pick))return;
    const before=JSON.stringify(savedRaces());saving=true;render();
    const saved=savePlannerRaces(store,[pick],chosenGoal);const confirmed=saved.ok&&await settleRunnerStorage();saving=false;
    if(!confirmed){notice=saved.ok?l.errorSave:saveFailure('reason' in saved?saved.reason:undefined);render('[data-sp-heading]');return;}
    accepted.add(key);excluded.add(key);notice=l.saved;success=false;
    if(saved.added>0)trackStkEvent({event_type:'season_plan_saved',placement:'my_races',runner_mode:getRunnerAccount().mode,results_count:saved.added});
    if(JSON.stringify(savedRaces())!==before)trackRunnerFeature('planner_race_accepted');
    dispatchSavedRacesChanged();onSaved();render('[data-sp-heading]');return;
   }
   if(act==='save'&&!stale){
    // Re-check the saved list in case another tab added a conflicting commitment.
    const selected=plan.filter(p=>!excluded.has(p.key));
    if(!selected.length)return;
    if(guided&&selected.some(p=>plannerDisciplineChoices(p).length>1&&!p.raceDayChoice)){notice=language==='sl'?'Pred shranjevanjem izberite disciplino pri označenih tekih.':'Choose the discipline for the selected races before saving.';render('[data-sp-heading]');return;}
    const invalid=selected.find(p=>!validPick(p));if(invalid){notice=explainPick(invalid);render('[data-sp-heading]');return;}
    const clash=selected.find((p,i)=>selected.slice(i+1).some(q=>!plannerPicksCompatible(p,q,pref)));if(clash){notice=language==='sl'?'Izbrani teki niso več časovno združljivi. Spremenite izbor.':'The selected races no longer fit together. Change the selection.';render('[data-sp-heading]');return;}
    if(!confirmGoalChange(selected.find(p=>p.key===anchorKey)))return;
    const before=JSON.stringify(savedRaces());saving=true;render();const r=savePlannerRaces(store,selected,anchorKey);const confirmed=r.ok&&await settleRunnerStorage();saving=false;success=confirmed;notice=confirmed?l.saved:r.ok?l.errorSave:saveFailure('reason' in r?r.reason:undefined);
    if(confirmed){
     if(JSON.stringify(savedRaces())!==before)trackRunnerFeature('planner_plan_applied');
     if(r.added>0)trackStkEvent({event_type:'season_plan_saved',placement:'my_races',runner_mode:getRunnerAccount().mode,results_count:r.added});
     const keptGoal=pref.mode==='calendar' ? plan.find(p=>p.key===anchorKey&&savedRaces().some(r=>r.year+':'+r.eventId===p.key&&r.seasonGoal)) : undefined;
     const acceptedPicks=plan.filter(p=>accepted.has(p.key));
     const stored=sortPlannerPlan([...new Map([...selected,...acceptedPicks,...(keptGoal?[keptGoal]:[])].map(p=>[p.key,p])).values()]);
     record={v:1,pref,anchor:stored.some(p=>p.key===anchorKey)?anchorKey:'',picks:stored.map(stamp)};
     try {
      store?.setItem(STORAGE,JSON.stringify(record));
      if((imported||fromSaved) && store?.getItem(STORAGE)===JSON.stringify(record)){
       const url=new URL(location.href);url.searchParams.delete('plannerFrom');url.searchParams.delete('goal');url.searchParams.delete('goalDate');
       history.replaceState(history.state,'',url.pathname+url.search+url.hash);
      }
     } catch{/* races remain saved even if the draft preferences do not persist */}
     dispatchSavedRacesChanged(); onSaved();
     if(pref.mode==='calendar'){anchorKey=record.anchor;build(getPool(),plan.find(p=>p.key===anchorKey));notice='';}
     render();
     const planTab=document.querySelector<HTMLButtonElement>('[data-my-races-tab="plan"]');
     planTab?.click();planTab?.focus();
     const feedback=document.querySelector<HTMLElement>('[data-sp-plan-feedback]');
     if(feedback){feedback.hidden=false;feedback.textContent=l.saved;}
     return;
    }
    render('[data-sp-heading]');
   }
 });
 mount.addEventListener('input',e=>{
   const field=e.target;
   if(!(field instanceof HTMLInputElement)||!field.hasAttribute('data-sp-goal-search'))return;
   const q=normalizeFinderSearchText(field.value);
   const select=mount.querySelector<HTMLSelectElement>('select[name="quickGoal"]');
   if(!select)return;
   for(const node of select.options)node.hidden=Boolean(q)&&(!node.value||!normalizeFinderSearchText(node.text).includes(q));
   if(q&&(!select.selectedOptions[0]||select.selectedOptions[0].hidden)) select.selectedIndex=[...select.options].findIndex(x=>!x.hidden&&!x.disabled);
   const empty=select.form?.querySelector<HTMLElement>('[data-sp-goal-empty]');if(empty)empty.hidden=!q||[...select.options].some(o=>!o.hidden&&!o.disabled);if(select.form)syncGoalDistance(select.form);
 });
 mount.addEventListener('change',e=>{
   const field=e.target;
   if(!(field instanceof HTMLInputElement||field instanceof HTMLSelectElement))return;
   if(guided&&field instanceof HTMLSelectElement&&field.name==='quickGoal'&&field.form){syncGoalDistance(field.form);return;}if(guided&&field instanceof HTMLSelectElement&&field.name==='goalKm'&&field.form){syncGoalCourse(field.form);return;}if(guided&&field instanceof HTMLSelectElement&&field.name==='goalCourse'&&field.form){syncGoalForward(field.form);return;}
   const key=field.dataset.key??'', pick=plan.find(p=>p.key===key);
   if(!pick||stale||saving||accepted.has(key))return;
   const selector=(field.matches('[data-sp-distance]')?'[data-sp-distance]':'[data-sp-select]')+'[data-key="'+CSS.escape(key)+'"]';
   if(field instanceof HTMLInputElement&&field.hasAttribute('data-sp-select')){
    if(field.checked)excluded.delete(key);else excluded.add(key);
   }else if(field instanceof HTMLSelectElement&&(field.hasAttribute('data-sp-distance')||field.hasAttribute('data-sp-course'))){
    const km=field.hasAttribute('data-sp-distance')?Number(field.value):pick.km; if(km!==null&&!distancesFor(pick).includes(km))return;
    const next={...pick,km,raceDayChoice:field.hasAttribute('data-sp-course')?field.value||undefined:undefined};
    if(guided&&key===anchorKey){if(hasSavedConflict(next)){notice=language==='sl'?'Na dan izbrane discipline je že drug tek v načrtu.':'Another race is planned on that discipline date.';render();return;}const priorExcluded=new Set(excluded);build(getPool(),next);for(const k of priorExcluded)if(plan.some(x=>x.key===k)&&k!==anchorKey)excluded.add(k);}else {if(plan.some(p=>p.key!==key&&!excluded.has(p.key)&&!plannerPicksCompatible(p,next,pref))||hasSavedConflict(next)){notice=language==='sl'?'Izbrana disciplina se časovno prekriva z načrtom. Izberite drugo.':'This discipline conflicts with your plan. Choose another.';render();return;}plan=sortPlannerPlan(plan.map(p=>p.key===key?next:p));snapshots=plan.map(stamp);}
   }else return;
   success=false;notice='';render(selector);
 });
 mount.addEventListener('submit',e=>{
   const form=e.target;if(!(form instanceof HTMLFormElement)||(!form.hasAttribute('data-sp-form')&&!form.hasAttribute('data-sp-replacement')&&!form.hasAttribute('data-sp-goal-form')))return;
   e.preventDefault();if(loading||saving||!catalog)return;const values=new FormData(form);
   if(form.hasAttribute('data-sp-goal-form')){
    const key=values.get('quickGoal');
    if(typeof key!=='string'||!key)return;
    const pool=getPool(), prior=plan.find(p=>p.key===key), next=goalPool().find(p=>p.key===key);
    if(key&&!next)return;
    const distances=next?goalDistances(next.event):[];const raw=values.get('goalKm');
    if(guided&&next&&distances.length>1&&(!raw||!distances.includes(Number(raw)))){syncGoalDistance(form);form.querySelector<HTMLSelectElement>('[name=goalKm]')?.reportValidity();return;}
    const course=String(values.get('goalCourse')??'');
    const pinned=guided&&next&&raw&&distances.includes(Number(raw))?{...next,km:Number(raw),...(course?{raceDayChoice:course}:{})}:guided&&next&&distances.length===1?{...next,km:distances[0],...(course?{raceDayChoice:course}:{})}:next&&prior&&canRetainDistance(next.event,prior.km)?{...next,km:prior.km}:next;
    if(guided&&pinned&&savedPickConflict(pinned)){notice=language==='sl'?'Ta tek je že v načrtu. Disciplino uredite na kartici teka.':'This race is already planned. Edit the discipline on its race card.';form.querySelector('[data-sp-error]')?.remove();form.insertAdjacentHTML('beforeend','<p data-sp-error role="alert">'+text(notice)+'</p>');return;}
    if(guided&&pinned&&hasSavedConflict(pinned)){notice=language==='sl'?'Na dan izbrane discipline je že drug tek v načrtu.':'Another race is planned on the selected discipline date.';form.querySelector('[data-sp-error]')?.remove();form.insertAdjacentHTML('beforeend','<p data-sp-error role="alert">'+text(notice)+'</p>');return;}
    anchorKey=pinned?.key??'';if(guided&&pinned){draftGoalKey=pinned.key;draftGoalKm=pinned.km===null?'':String(pinned.km);draftGoalChoice=pinned.raceDayChoice??'';draftGoalQuery=form.querySelector<HTMLInputElement>('[data-sp-goal-search]')?.value??'';}notice='';edit=false;
    if(guided&&guidedStep===2&&pinned){const month=plannerMonth(plannerOrderDate(pinned));pref={...pref,from:Math.max(1,month-3),to:Math.min(12,month+2)};guidedStep=3;build(getPool(),pinned);}else build(pool,pinned);generated();if(anchorKey)excluded.delete(anchorKey);render('[data-sp-heading]');return;
   }
   if(form.hasAttribute('data-sp-replacement')){
    const picked=alternatives[Number(values.get('choice'))];if(!picked||!values.has('choice')||stale)return;
    const still=plannerAlternatives(plan,replaceKey,suggestions(getPool()),suggestionPreferences(),anchorKey).find(p=>p.key===picked.key&&p.km===picked.km);
    if(!still)return;
    if(guided&&replaceKey!==still.key)rejectedPicks.add(replaceKey);if(excluded.delete(replaceKey))excluded.add(still.key);
    mount.querySelector<HTMLDialogElement>('dialog')?.close(); plan=sortPlannerPlan(plan.map(p=>p.key===replaceKey?still:p));snapshots=plan.map(stamp);success=false;notice='';trackRunnerFeature('planner_race_replaced');render('[data-sp-heading]');return;
   }
   const y=String(values.get('year'));
   const next:PlannerPreferences={year:isSupportedPublicYear(y)?y:pref.year,from:Number(values.get('from')),to:Number(values.get('to')),maxKm:Number(values.get('maxKm')),gap:Number(values.get('gap')),
    surface:String(values.get('surface')??''),region:String(values.get('region')??''),monthly:pref.mode==='calendar'?pref.monthly:values.has('monthly'),mode:pref.mode,personal:pref.personal,family:values.has('family'),
    query:String(values.get('query')??'').trim().slice(0,120),bucket:(String(values.get('bucket')??'all') as DistanceFilterValue)};
   if(next.from>next.to){edit=true;notice=l.invalid; const msg=mount.querySelector<HTMLElement>('.sp-message');if(msg)msg.textContent=notice;else form.insertAdjacentHTML('beforeend','<p class="sp-message" role="alert">'+text(notice)+'</p>');return;}
   const requestedGoal=next.year===pref.year?anchorKey:'';
   const oldPinned=plan.find(p=>p.key===requestedGoal&&p.key===anchorKey);
   const candidates=plannerPool(catalog.events,next,today(),readSavedRaces(store).state.races);
   const pinned=oldPinned??candidates.find(p=>p.key===requestedGoal);
   if(requestedGoal&&(!pinned||!guided&&(!candidates.some(p=>p.key===pinned.key)||pinned.km!==null&&!plannerDistances(pinned.event,next).includes(pinned.km)))) {
    edit=true;notice=l.anchorBlocked;form.querySelector('[data-sp-error]')?.remove();form.insertAdjacentHTML('beforeend','<p data-sp-error role="alert">'+text(notice)+'</p>');return;
   }
   const changedYear=next.year!==pref.year;pref=next;notice='';edit=false;success=false;if(guided)guidedStep=3;
   if(changedYear){catalog=null;plan=[];snapshots=[];anchorKey='';void loadYear(pref.year,false,true);return;}
   anchorKey=pinned?.key??'';build(candidates,pinned);generated();
   if(plan.length)trackStkEvent({event_type:'season_plan_generated',placement:'my_races',runner_mode:getRunnerAccount().mode,results_count:plan.length});
   render('[data-sp-heading]');
 });
 if(guided)window.addEventListener('stk:preferences-saved',()=>{void personalPromise().then(p=>{pref={...pref,personal:p?.active?p:undefined};if(guidedStep===3){notice=language==='sl'?'Želje so posodobljene. Pripravite nov predlog, če jih želite uporabiti.':'Preferences updated. Build a new plan to use them.';render();}else if(guidedStep===1)render();else {const hint=mount.querySelector('.mg-pref-source');if(hint){const button=hint.querySelector('button');const summary=p?.active?summarizeRacePreferences(p,language).visible:'';const chip=document.createElement('span');chip.className='mg-pref-chip';chip.textContent=summary;hint.replaceChildren(...(summary?[chip]:[]));if(button)hint.append(button);}}});});
 void loadYear(pref.year);
}

