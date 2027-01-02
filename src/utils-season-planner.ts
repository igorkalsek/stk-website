import { automaticCourseDistance, automaticDisciplineChoice, unavailableForAutomaticPlan, variableCourseDistance } from './utils-race-recommendation.js';
import { isDisciplineProgrammeLine, isStructuredStartLine } from './utils-race-detail-view.js';
import { personalRaceCalendar, selectedRaceDayChoice, raceDayChoices, raceDayEditionMatches } from './utils-race-day.js';
import { isDistanceInRange, parseRaceDistancesKm, type DistanceFilterValue } from './utils-distance-filter.js';
import { getStableEventId, normalizeFinderSearchText, type PublicRaceEvent } from './utils-event-detail.js';
import { MAX_SAVED_RACES, SAVED_RACES_STORAGE_KEY, getSavedRaceKey, isPlanCommitment, sameSavedRaceEdition, sameSavedRaceTitle, isSavedRaceStatus, normalizeSavedRaceInput, readSavedRaces, validateSavedRace, type MinimalStorage, type SavedRace } from './utils-saved-races.js';
import {rankRacesForPreferences, validateRacePreferences, type RacePreferencesV1, type RacePreferenceReasonKey} from './utils-race-preferences.js';
import type { PublicYear } from './utils-public-year.js';

export type PlannerPreferences = { year: PublicYear; from: number; to: number; surface: string; region: string; bucket: DistanceFilterValue; maxKm: number; gap: number; monthly: boolean; mode?: 'short' | 'calendar'; family: boolean; query: string; personal?: RacePreferencesV1; };
export type PlannerEvent = PublicRaceEvent & { familyFriendly: boolean };
export type PlannerPick = { event: PlannerEvent; key: string; km: number | null; raceDayChoice?: string; eligibleKms?: number[] };
export type PlannerStamp = { key: string; title: string; date: string; km: number | null; deadline?: string; raceDayChoice?: string };
const DAY = 86400000;
export const seasonDays = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
export const plannerKey = (event: PlannerEvent) => getSavedRaceKey({ year: event.year, eventId: getStableEventId(event) });
export const plannerMonth = (date: string) => Number(date.slice(5, 7));
const choicesCache=new WeakMap<PlannerEvent,Map<'sl'|'en',ReturnType<typeof raceDayChoices>>>();
const cachedChoices=(event:PlannerEvent,language:'sl'|'en'='sl')=>{let cache=choicesCache.get(event);if(!cache){cache=new Map();choicesCache.set(event,cache);}let result=cache.get(language);if(!result){result=raceDayChoices(event,language);cache.set(language,result);}return result;};
export function plannerDisciplineChoices(p:PlannerPick, language:'sl'|'en'='sl') {
  return cachedChoices(p.event,language).filter(c=>p.km===null||c.distance===p.km);
}
export function plannerPickDate(p:PlannerPick):string|null {
  const all=cachedChoices(p.event);
  if(!all.length){const lines=(p.event.publicNotes||'').split(/\r?\n/);const count=parseRaceDistancesKm(p.event.distances).length;
    // A one-distance legacy start line may omit course metadata, but the verified edition date remains usable. A structured multi-course programme must not invent a discipline date.
    return lines.some(isDisciplineProgrammeLine)||count>1&&lines.some(isStructuredStartLine)?null:p.event.date;
  }
  const choices=plannerDisciplineChoices(p);
  if(p.raceDayChoice)return choices.find(c=>c.key===p.raceDayChoice)?.day??null;
  if(!choices.length||choices.some(c=>!c.day))return null;
  const days=new Set(choices.map(c=>c.day!));return days.size===1?[...days][0]:null;
}
export function automaticPlannerPick(p:PlannerPick,km:number):PlannerPick {
 const choice=automaticDisciplineChoice(p.event,km,cachedChoices(p.event));
 return {...p,km,raceDayChoice:choice};
}
export const plannerOrderDate=(p:PlannerPick)=>plannerPickDate(p)??p.event.date;
const byDate = (a: PlannerPick, b: PlannerPick) => plannerOrderDate(a).localeCompare(plannerOrderDate(b)) || a.key.localeCompare(b.key);
export function plannerGoalPool(events:PlannerEvent[],pref:PlannerPreferences,today:string):PlannerPick[]{
 return events.filter(e=>e.year===pref.year&&(e.date>=today||cachedChoices(e).some(c=>c.day&&c.day>=today))).map(event=>({event,key:plannerKey(event),km:plannerDistances(event,plannerGoalPreferences(pref)).filter(k=>!variableCourseDistance(event,k,cachedChoices(event))).at(-1)??null})).sort(byDate);
}
export const plannerGoalPreferences=(pref:PlannerPreferences):PlannerPreferences=>({...pref,from:1,to:12,surface:'',region:'',bucket:'all',maxKm:0,query:'',family:false});
export const plannerPickDistances=(p:PlannerPick,pref:PlannerPreferences)=>plannerDistances(p.event,pref).filter(k=>!p.eligibleKms||p.eligibleKms.includes(k));

export const plannerDistances = (event: PlannerEvent, pref: PlannerPreferences) => [...new Set(parseRaceDistancesKm(event.distances))]
  .filter(km => (!pref.maxKm || km <= pref.maxKm) && isDistanceInRange(km, pref.bucket)).sort((a,b) => a-b);

/** Saved preferences are soft ranking hints. Explicit planner criteria stay authoritative. */
export function plannerPersonalPreferences(pref: PlannerPreferences): RacePreferencesV1 | null {
  const p=validateRacePreferences(pref.personal);
  if(!p?.active)return null;
  const remaining=validateRacePreferences({...p,distanceBuckets:pref.bucket!=='all'||pref.maxKm?[]:p.distanceBuckets,surfaceCategories:pref.surface?[]:p.surfaceCategories,regions:pref.region?[]:p.regions,familyFriendly:pref.family?false:p.familyFriendly});
  return remaining?.active?remaining:null;
}
export function plannerPickReasons(pick:PlannerPick,pref:PlannerPreferences):RacePreferenceReasonKey[]{
  const preferences=plannerPersonalPreferences(pref);
  if(!preferences)return [];
  // Match the displayed discipline, not merely another distance offered by the event.
  const event={...pick.event,distances:pick.km===null?'':String(pick.km)};
  return rankRacesForPreferences({events:[event],preferences})[0]?.reasonKeys??[];
}
const preferenceScore=(pick:PlannerPick,pref:PlannerPreferences)=>plannerPickReasons(pick,pref).reduce((n,k)=>n+({'preferred-distance':5,'preferred-surface':4,'preferred-region':3,'family-friendly':2}[k]),0);

export function plannerPool(events: PlannerEvent[], pref: PlannerPreferences, today: string, saved: SavedRace[]): PlannerPick[] {
  const busy = new Map<string, Set<string>>();
  const savedByKey=new Map(saved.map(r=>[getSavedRaceKey(r),r]));
  const seen = new Set<string>();
  for (const [key,dates] of planCommitmentDates(events,saved)) {
    for(const date of dates){const set=busy.get(date)??new Set<string>();set.add(key);busy.set(date,set);}
  }
  return events.flatMap(event => {
    const key = plannerKey(event);
    const existing=savedByKey.get(key);
    if (existing && (existing.status!=='following' || !sameSavedRaceEdition(existing,{year:event.year,eventId:getStableEventId(event),date:event.date,title:event.title}))) return [];
    if (seen.has(key) || event.year !== pref.year || unavailableForAutomaticPlan(event)
        || pref.region && pref.region !== event.region || pref.surface && normalizeFinderSearchText(pref.surface) !== normalizeFinderSearchText(event.surface)
        || pref.query && !normalizeFinderSearchText([event.title,event.place,event.region].join(' ')).includes(normalizeFinderSearchText(pref.query))) return [];
    const validDate=(p:PlannerPick)=>{const date=plannerPickDate(p);if(!date)return false;const m=plannerMonth(date),commits=busy.get(date);return date>=today&&m>=pref.from&&m<=pref.to&&(!commits||commits.size===1&&commits.has(key));};
    const distances = plannerDistances(event,pref);
    const eligible=distances.filter(km=>automaticCourseDistance(event,km,cachedChoices(event))&&validDate(automaticPlannerPick({event,key,km},km)));
    if (!eligible.length && (distances.length||pref.maxKm||pref.bucket!=='all'||!validDate({event,key,km:null}))) return [];
    seen.add(key);
    const pick={event,key,km:eligible.at(-1)??null,eligibleKms:eligible};return [pick.km===null?pick:automaticPlannerPick(pick,pick.km)];
  }).sort(byDate);
}

export function plannerCommitments(events: PlannerEvent[], pref: PlannerPreferences, saved: SavedRace[]) {
  const live = new Map(events.map(event => [plannerKey(event), event]));
  return saved.filter(race => race.year === pref.year && isPlanCommitment(race))
    .map(race => {
      const key = getSavedRaceKey(race), event = live.get(key);
      // A reused row must not replace the identity of a saved race.
      const match = event && sameSavedRaceTitle(event.title,race.title) && (event.date===race.date || !events.some(e=>e!==event&&e.year===event.year&&sameSavedRaceTitle(e.title,event.title))) ? event : undefined;
      const item={savedRace:race,event:match??null,key,status:'upcoming' as const};
      const personal=raceDayEditionMatches(item)?personalRaceCalendar(item,'sl'):undefined;
      const date=personal?.input?.date??match?.date??race.date;
      return { key, date, title: race.title, familyFriendly: match?.familyFriendly === true,...(personal?.unresolved?{dateUnconfirmed:true as const}:{}) };
    });
}

// Shared automatic recommendation rule for the planner, personal cards and
// season/region discovery. A generic one-click proposal must not offer a race
// with an uncertain course date or a collision with any actual commitment.
export function planCommitmentDates(events:PlannerEvent[], saved:SavedRace[]):Map<string,Set<string>> {
  const live=new Map(events.map(e=>[plannerKey(e),e])), map=new Map<string,Set<string>>();
  for(const race of saved.filter(isPlanCommitment)){
    const key=getSavedRaceKey(race),event=live.get(key),dates=new Set<string>();
    const exact=event&&sameSavedRaceEdition(race,{year:event.year,eventId:getStableEventId(event),title:event.title,date:event.date});
    if(exact&&event){
      const item={savedRace:race,event,key,status:'upcoming' as const};
      const calendar=personalRaceCalendar(item,'sl');
      if(calendar.selected?.day)dates.add(calendar.selected.day);
      else {
        dates.add(event.date);
        for(const c of raceDayChoices(event,'sl'))if(c.day)dates.add(c.day);
      }
    }else {
      dates.add(race.date);
      const savedDay=race.raceDayChoice?.split('|')[0];if(savedDay&&/^\d{4}-\d{2}-\d{2}$/.test(savedDay))dates.add(savedDay);
      if(event&&sameSavedRaceTitle(race.title,event.title))dates.add(event.date);
    }
    map.set(key,dates);
  }
  return map;
}
export function availablePersonalRecommendations(events:PlannerEvent[], saved:SavedRace[], today:string):PlannerEvent[] {
  const keys=new Set(saved.map(getSavedRaceKey));
  const busy=new Set([...planCommitmentDates(events,saved).values()].flatMap(dates=>[...dates]));
  return events.filter(event=>{
    if(keys.has(plannerKey(event))||event.date<today||unavailableForAutomaticPlan(event)||busy.has(event.date))return false;
    const distances=parseRaceDistancesKm(event.distances);
    if(!distances.length)return !event.publicNotes?.split(/\r?\n/).some(isDisciplineProgrammeLine);
    const eligible=distances.filter(km=>automaticCourseDistance(event,km,cachedChoices(event)));
    if(!eligible.length)return false;
    return eligible.every(km=>{
      const pick=automaticPlannerPick({event,key:plannerKey(event),km},km);
      const day=plannerPickDate(pick);
      return !!day&&day>=today&&!busy.has(day);
    });
  });
}

export function monthlyPlannerPreferences(pref: PlannerPreferences, today: string, commitments: ReturnType<typeof plannerCommitments>): PlannerPreferences {
  const alreadyFamilyFriendly = pref.mode === 'calendar' && pref.family && commitments.some(c =>
    c.familyFriendly && c.date >= today && plannerMonth(c.date) >= pref.from && plannerMonth(c.date) <= pref.to);
  return alreadyFamilyFriendly ? { ...pref, family: false } : pref;
}

const weekend = (date: string) => {
  const t = Date.parse(date + 'T00:00:00Z'), day = new Date(t).getUTCDay();
  return day === 0 ? t - DAY : day === 6 ? t : null;
};
export const plannerOverlap = (a: string, b: string) => a === b || (weekend(a) !== null && weekend(a) === weekend(b));

export function monthlyPlannerPool(pool: PlannerPick[], pref: PlannerPreferences, commitments: ReturnType<typeof plannerCommitments>, savedKeys: Set<string>, anchorKey = '') {
  return pool.flatMap(p=>{
    if(p.key===anchorKey)return [p];if(savedKeys.has(p.key))return [];
    const fits=(x:PlannerPick)=>{const date=plannerPickDate(x);return !!date&&!commitments.some(c=>plannerMonth(c.date)===plannerMonth(date)||plannerOverlap(c.date,date)||Math.abs(seasonDays(c.date,date))<pref.gap);};
    const distances=plannerPickDistances(p,pref),eligible=distances.filter(km=>fits(automaticPlannerPick(p,km)));
    if(eligible.length)return [automaticPlannerPick({...p,eligibleKms:eligible},eligible.at(-1)!)];
    return !distances.length&&fits(p)?[p]:[];
  });
}

export const plannerPicksCompatible = (a: PlannerPick, b: PlannerPick, pref: PlannerPreferences) => {
 const ad=plannerPickDate(a),bd=plannerPickDate(b);if(!ad||!bd)return false;
 return a.key!==b.key&&ad!==bd&&(pref.mode!=='calendar'||!plannerOverlap(ad,bd))&&(!(pref.monthly||pref.mode==='calendar')||plannerMonth(ad)!==plannerMonth(bd))&&Math.abs(seasonDays(ad,bd))>=pref.gap;
};
const compatible=plannerPicksCompatible;

function chooseDistance(pick: PlannerPick, pref: PlannerPreferences, index: number, anchor?: PlannerPick): PlannerPick {
  if (anchor?.key === pick.key) return anchor;
  const allOptions = plannerPickDistances(pick,pref);
  const personal=plannerPersonalPreferences(pref);
  const matching=allOptions.filter(km=>personal?.distanceBuckets.some(bucket=>isDistanceInRange(km,bucket)));
  const eligible=matching.length?matching:allOptions;
  const adult=eligible.filter(km=>km>=3);
  // With no explicit short/family intent, do not choose a children's dash merely because it is first. The runner can still select every published discipline.
  const options=!pref.family&&!personal?.familyFriendly&&adult.length?adult:eligible;
  if (!options.length) return pick;
  const max = anchor?.km ?? (pref.maxKm || 0);
  // No inferred fitness or progression without an explicitly selected distance.
  if(!max)return automaticPlannerPick(pick,options[0]);
  const target = max * (anchor && plannerOrderDate(pick) >= plannerOrderDate(anchor) ? .65 : [0.52,0.68,0.86][Math.min(2,index)]);
  return automaticPlannerPick(pick, options.reduce((a,b) => Math.abs(a-target) <= Math.abs(b-target) ? a : b));
}

// A bounded search (three picks or one per month). A state keeps the best prefix per endpoint,
// length, family-match bit and anchor bit. Future compatibility depends only
// on the last date because picks are in chronological order.
export function buildPlannerPlan(pool: PlannerPick[], pref: PlannerPreferences, anchor?: PlannerPick): PlannerPick[] {
  const rows = [...pool].map(p=>p.key===anchor?.key?anchor:p).sort((a,b)=>a.event.date.localeCompare(b.event.date)||byDate(a,b));
  if (anchor && !rows.some(x=>x.key===anchor.key)) return [];
  type Node = { picks: PlannerPick[]; score: number; flags: number };
  const states: Map<string,Node>[] = [];
  let best: Node | undefined;
  for (let i=0;i<rows.length;i++) {
    const candidate=rows[i];
    const current=new Map<string,Node>();
    const retain=(picks: PlannerPick[],score:number, flags:number)=>{
      const key=picks.length+':'+flags+':'+plannerOrderDate(picks.at(-1)!);
      if ((current.get(key)?.score ?? -Infinity) < score) current.set(key,{picks,score,flags});
    };
    const flag=(candidate.event.familyFriendly?1:0) | (candidate.key===anchor?.key?2:0);
    const choices=new Map<number,PlannerPick>();const scores=new Map<number|null,number>();
    const atIndex=(index:number)=>{const slot=Math.min(2,index);let p=choices.get(slot);if(!p){p=chooseDistance(candidate,pref,slot,anchor);choices.set(slot,p);}return p;};
    const quality=(p:PlannerPick)=>{if(!scores.has(p.km))scores.set(p.km,(p.km===null?-16:p.km<3&&!pref.family&&!plannerPersonalPreferences(pref)?.familyFriendly&&(!pref.maxKm||pref.maxKm>=3)?-8:0)+preferenceScore(p,pref)*2);return scores.get(p.km)!;};
    const solo=atIndex(0);
    retain([solo],quality(solo),flag);
    for(let j=0;j<i;j++){
      for(const path of states[j].values()){
        if(path.picks.length >= (pref.mode === 'calendar' ? pref.to - pref.from + 1 : 3))continue;
        const pick=atIndex(path.picks.length);
        const prev=path.picks.at(-1)!;
        if(!compatible(prev,pick,pref)||plannerOrderDate(prev)>=plannerOrderDate(pick))continue;
        const gap=seasonDays(plannerOrderDate(prev),plannerOrderDate(pick));
        const irregular=Math.abs(gap-(pref.monthly?28:Math.max(pref.gap,14)));
        const desc=prev.km!==null&&pick.km!==null && (anchor?.km||pref.maxKm) && (!anchor || plannerOrderDate(pick)<=plannerOrderDate(anchor)) ? Math.max(0,prev.km-pick.km):0;
        retain([...path.picks,pick], path.score+quality(pick)-irregular*.3-desc*.45, path.flags|flag);
      }
    }
    states.push(current);
    for(const node of current.values()){
      if(pref.family && !(node.flags&1) || anchor && !(node.flags&2))continue;
      if(!best || node.picks.length>best.picks.length || node.picks.length===best.picks.length&&node.score>best.score)best=node;
    }
  }
  return best?.picks??[];
}

export function plannerAlternatives(plan: PlannerPick[], replaceKey: string, pool: PlannerPick[], pref: PlannerPreferences, anchorKey = ''): PlannerPick[] {
  const old=plan.find(p=>p.key===replaceKey);
  if (!old || old.key===anchorKey) return [];
  const kept=plan.filter(p=>p.key!==replaceKey);
  return pool
    .filter(p=>!pref.family || p.event.familyFriendly || kept.some(k=>k.event.familyFriendly))
    .flatMap(p=> {
      const km=plannerPickDistances(p,pref);
      const choices:PlannerPick[]=km.filter(n=>p.key!==old.key||n!==old.km).map(n=>automaticPlannerPick(p,n));if(!km.length&&p.key!==old.key)choices.push({...p,km:null,raceDayChoice:undefined});
      return choices.filter(x=>(pref.mode!=='calendar'||plannerMonth(plannerOrderDate(x))===plannerMonth(plannerOrderDate(old)))&&!kept.some(k=>!compatible(k,x,pref))).sort((a,b)=>Math.abs((a.km??0)-(old.km??0))-Math.abs((b.km??0)-(old.km??0))).slice(0,1);
    })
    .sort((a,b)=>Number(plannerMonth(plannerOrderDate(a))!==plannerMonth(plannerOrderDate(old)))-Number(plannerMonth(plannerOrderDate(b))!==plannerMonth(plannerOrderDate(old)))
      || preferenceScore(b,pref)-preferenceScore(a,pref)
      || Math.abs(seasonDays(plannerOrderDate(old),plannerOrderDate(a)))-Math.abs(seasonDays(plannerOrderDate(old),plannerOrderDate(b))) || byDate(a,b))
    .slice(0,3);
}

export const sortPlannerPlan = (plan: PlannerPick[]) => [...plan].sort(byDate);

// A storage adapter can normalize optional-field order (notably the account
// adapter). Verify the canonical records, not the serialized property order.
type PlannerSaveFailure = 'storage'|'invalid'|'edition'|'commitment'|'discipline'|'limit'|'verification';
type PlannerSaveResult = {ok:true;added:number}|{ok:false;added:0;reason:PlannerSaveFailure};
const failSave=(reason:PlannerSaveFailure):PlannerSaveResult=>({ok:false,added:0,reason});
const canonicalRaces=(raw:unknown):SavedRace[]|null=>{
  if(!raw||typeof raw!=='object')return null;
  const data=raw as {version?:number;races?:unknown[]};
  if(data.version!==2||!Array.isArray(data.races)||data.races.length>MAX_SAVED_RACES)return null;
  const races=data.races.map(r=>validateSavedRace(r));
  if(races.some(r=>!r)||data.races.some(r=>!isSavedRaceStatus((r as SavedRace)?.status)))return null;
  const valid=races as SavedRace[];
  return new Set(valid.map(getSavedRaceKey)).size===valid.length?valid:null;
};
const canonicalText=(races:SavedRace[])=>JSON.stringify({version:2,races});
const verifyWrite=(storage:MinimalStorage,races:SavedRace[])=>{
  const normalized=canonicalRaces({version:2,races});
  if(!normalized)return false;
  const expected=canonicalText(normalized);
  storage.setItem(SAVED_RACES_STORAGE_KEY,canonicalText(races));
  const actual=canonicalRaces(JSON.parse(storage.getItem(SAVED_RACES_STORAGE_KEY)??'null'));
  return actual!==null&&canonicalText(actual)===expected;
};
/** Remove only the specific saved race's main-goal marker, preserving all other fields. */
export function clearPlannerGoal(storage:MinimalStorage|null,key:string):PlannerSaveResult {
  if(!storage)return failSave('storage');
  try{
    const raw=JSON.parse(storage.getItem(SAVED_RACES_STORAGE_KEY)??'null');
    const old=canonicalRaces(raw);
    if(!old)return failSave('invalid');
    const exact=old.find(r=>getSavedRaceKey(r)===key&&r.seasonGoal&&r.status!=='completed');
    if(!exact)return failSave('edition');
    const races=(raw.races as SavedRace[]).map(r=>{if(getSavedRaceKey(r)!==getSavedRaceKey(exact))return r;const {seasonGoal,...rest}=r;return rest;});
    return verifyWrite(storage,races)?{ok:true,added:0}:failSave('verification');
  }catch{return failSave('storage');}
}

export function savePlannerRaces(storage: MinimalStorage | null, plan: PlannerPick[], goalKey = ''):PlannerSaveResult {
  if (!storage || !plan.length) return failSave('storage');
  try {
    let source=storage.getItem(SAVED_RACES_STORAGE_KEY);
    if(source===null){ readSavedRaces(storage); source=storage.getItem(SAVED_RACES_STORAGE_KEY); }
    const raw=source===null?{version:2,races:[]}:JSON.parse(source);
    const races=canonicalRaces(raw);
    if(!races)return failSave('invalid');
    const keys=new Set(races.map(getSavedRaceKey));
    const additions:SavedRace[]=[];
    const selectedGoal=plan.find(p=>p.key===goalKey);
    const byKey=new Map<string,SavedRace>(races.map(r=>[getSavedRaceKey(r),r]));
    const updates=new Map<string,PlannerPick>();
    for(const p of plan){
      if(updates.has(p.key))return failSave('invalid');
      if(p.raceDayChoice&&!plannerDisciplineChoices(p).some(c=>c.key===p.raceDayChoice))return failSave('discipline');
      const valid=normalizeSavedRaceInput({eventId:getStableEventId(p.event),year:p.event.year,date:p.event.date,title:p.event.title,status:'planning',
        ...(p.km!==null?{plannedKm:p.km}:{}), ...(p.raceDayChoice?{raceDayChoice:p.raceDayChoice}:{}), ...(p.key===selectedGoal?.key?{seasonGoal:true}:{})});
      if(!valid || getSavedRaceKey(valid)!==p.key)return failSave('invalid');
      const prior=byKey.get(p.key);
      if(prior){
        if(!sameSavedRaceEdition(prior,valid))return failSave('edition');
        if(prior.status==='completed'||prior.completedKm!==undefined||prior.completedTimeSeconds!==undefined)return failSave('commitment');
        // A proposal cannot silently alter a commitment, including one made
        // after the proposal was generated. Goal designation is metadata only.
        if(isPlanCommitment(prior)&&!(prior.status==='planning'&&p.key===selectedGoal?.key)&&(prior.plannedKm!==undefined&&prior.plannedKm!==p.km||prior.raceDayChoice!==undefined&&prior.raceDayChoice!==p.raceDayChoice))return failSave('commitment');
      }
      updates.set(p.key,p);
      if(!keys.has(p.key)) additions.push(valid);
    }
    if(races.length+additions.length>MAX_SAVED_RACES)return failSave('limit');
    const existing=(raw.races as SavedRace[]).map((race:SavedRace)=>{
      const key=getSavedRaceKey(race), pick=updates.get(key);
      if(race.status==='completed'||(!pick&&race.year!==selectedGoal?.event.year))return race;
      const {seasonGoal,plannedKm,raceDayChoice,...base}=race;
      if(isPlanCommitment(race)&&!(race.status==='planning'&&pick&&key===selectedGoal?.key))return {...race,...(selectedGoal&&key===selectedGoal.key?{seasonGoal:true as const}:selectedGoal&&race.year===selectedGoal.event.year?{seasonGoal:undefined}: {})};
      const km=pick?pick.km:plannedKm;
      const changedDistance=Boolean(pick&&km!==plannedKm);
      const resolved=pick?{savedRace:race,event:pick.event,key,status:'upcoming' as const}:undefined;
      const selected=resolved&&raceDayChoice&&raceDayEditionMatches(resolved)?selectedRaceDayChoice(resolved,raceDayChoices(resolved.event,'sl')):undefined;
      const preserveChoice=Boolean(raceDayChoice&&(!changedDistance||selected?.distance===km));
      return {...base,...(pick&&race.status==='following'?{status:'planning' as const}:{}),...(pick?.raceDayChoice?{raceDayChoice:pick.raceDayChoice}:preserveChoice?{raceDayChoice}:{}),...(km!=null?{plannedKm:km}:{}),...(key===selectedGoal?.key?{seasonGoal:true as const}:!selectedGoal&&seasonGoal?{seasonGoal:true as const}:{})};
    });
    const next=canonicalRaces({version:2,races:[...additions,...existing]});
    if(!next)return failSave('invalid');
    if(canonicalText(next)===canonicalText(races))return {ok:true,added:0};
    return verifyWrite(storage,[...additions,...existing])?{ok:true,added:additions.length+races.filter(r=>r.status==='following'&&updates.has(getSavedRaceKey(r))).length}:failSave('verification');
  }catch{return failSave('storage');}
}
