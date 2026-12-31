import { personalRaceCalendar, selectedRaceDayChoice, raceDayChoices, raceDayEditionMatches } from './utils-race-day.js';
import { isDistanceInRange, parseRaceDistancesKm, type DistanceFilterValue } from './utils-distance-filter.js';
import { getStableEventId, normalizeFinderSearchText, type PublicRaceEvent } from './utils-event-detail.js';
import { MAX_SAVED_RACES, SAVED_RACES_STORAGE_KEY, getSavedRaceKey, isSavedRaceStatus, normalizeSavedRaceInput, readSavedRaces, validateSavedRace, type MinimalStorage, type SavedRace } from './utils-saved-races.js';
import {rankRacesForPreferences, validateRacePreferences, type RacePreferencesV1, type RacePreferenceReasonKey} from './utils-race-preferences.js';
import type { PublicYear } from './utils-public-year.js';

export type PlannerPreferences = { year: PublicYear; from: number; to: number; surface: string; region: string; bucket: DistanceFilterValue; maxKm: number; gap: number; monthly: boolean; mode?: 'short' | 'calendar'; family: boolean; query: string; personal?: RacePreferencesV1; };
export type PlannerEvent = PublicRaceEvent & { familyFriendly: boolean };
export type PlannerPick = { event: PlannerEvent; key: string; km: number | null };
export type PlannerStamp = { key: string; title: string; date: string; km: number | null; deadline?: string };
const DAY = 86400000;
export const seasonDays = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
export const plannerKey = (event: PlannerEvent) => getSavedRaceKey({ year: event.year, eventId: getStableEventId(event) });
export const plannerMonth = (date: string) => Number(date.slice(5, 7));
const byDate = (a: PlannerPick, b: PlannerPick) => a.event.date.localeCompare(b.event.date) || a.key.localeCompare(b.key);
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
  const seen = new Set<string>();
  const live=new Map(events.map(event=>[plannerKey(event),event]));
  for (const race of saved) {
    if (race.year !== pref.year || !['planning','registered'].includes(race.status)) continue;
    const key=getSavedRaceKey(race),event=live.get(key);
    const item={savedRace:race,event:event??null,key,status:'upcoming' as const};
    const date=raceDayEditionMatches(item)?personalRaceCalendar(item,'sl').input?.date??race.date:race.date;
    const set = busy.get(date) ?? new Set<string>(); set.add(key); busy.set(date, set);
  }
  return events.flatMap(event => {
    const key = plannerKey(event);
    const commitments = busy.get(event.date);
    const m = plannerMonth(event.date);
    if (seen.has(key) || event.year !== pref.year || event.date < today || m < pref.from || m > pref.to
        || pref.region && pref.region !== event.region || pref.surface && normalizeFinderSearchText(pref.surface) !== normalizeFinderSearchText(event.surface)
        || pref.query && !normalizeFinderSearchText([event.title,event.place,event.region].join(' ')).includes(normalizeFinderSearchText(pref.query))
        || commitments && (commitments.size > 1 || !commitments.has(key))) return [];
    const distances = plannerDistances(event,pref);
    if (!distances.length && (pref.maxKm || pref.bucket !== 'all')) return [];
    seen.add(key);
    return [{ event, key, km: distances.at(-1) ?? null }];
  }).sort(byDate);
}

export function plannerCommitments(events: PlannerEvent[], pref: PlannerPreferences, saved: SavedRace[]) {
  const live = new Map(events.map(event => [plannerKey(event), event]));
  return saved.filter(race => race.year === pref.year && race.status !== 'completed')
    .map(race => {
      const key = getSavedRaceKey(race), event = live.get(key);
      // A reused row must not replace the identity of a saved race.
      const match = event && normalizeFinderSearchText(event.naziv_prireditve) === normalizeFinderSearchText(race.title) ? event : undefined;
      const item={savedRace:race,event:match??null,key,status:'upcoming' as const};
      const personal=raceDayEditionMatches(item)?personalRaceCalendar(item,'sl'):undefined;
      const date=personal?.input?.date??match?.date??race.date;
      return { key, date, title: race.title, familyFriendly: match?.familyFriendly === true,...(personal?.unresolved?{dateUnconfirmed:true as const}:{}) };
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
  return pool.filter(p => p.key === anchorKey || (!savedKeys.has(p.key) && !commitments.some(c =>
    plannerMonth(c.date) === plannerMonth(p.event.date) || plannerOverlap(c.date, p.event.date)
    || Math.abs(seasonDays(c.date, p.event.date)) < pref.gap)));
}

const compatible = (a: PlannerPick, b: PlannerPick, pref: PlannerPreferences) =>
  a.key !== b.key && a.event.date !== b.event.date && (pref.mode !== 'calendar' || !plannerOverlap(a.event.date, b.event.date))
  && (!(pref.monthly || pref.mode === 'calendar') || plannerMonth(a.event.date) !== plannerMonth(b.event.date))
  && Math.abs(seasonDays(a.event.date, b.event.date)) >= pref.gap;

function chooseDistance(pick: PlannerPick, pref: PlannerPreferences, index: number, anchor?: PlannerPick): PlannerPick {
  if (anchor?.key === pick.key) return anchor;
  const allOptions = plannerDistances(pick.event,pref);
  const personal=plannerPersonalPreferences(pref);
  const matching=allOptions.filter(km=>personal?.distanceBuckets.some(bucket=>isDistanceInRange(km,bucket)));
  const eligible=matching.length?matching:allOptions;
  const adult=eligible.filter(km=>km>=3);
  // With no explicit short/family intent, do not choose a children's dash merely because it is first. The runner can still select every published discipline.
  const options=!pref.family&&!personal?.familyFriendly&&adult.length?adult:eligible;
  if (!options.length) return pick;
  const max = anchor?.km ?? (pref.maxKm || 0);
  // No inferred fitness or progression without an explicitly selected distance.
  if(!max)return {...pick,km:options[0]};
  const target = max * (anchor && pick.event.date >= anchor.event.date ? .65 : [0.52,0.68,0.86][Math.min(2,index)]);
  return {...pick, km: options.reduce((a,b) => Math.abs(a-target) <= Math.abs(b-target) ? a : b)};
}

// A bounded search (three picks or one per month). A state keeps the best prefix per endpoint,
// length, family-match bit and anchor bit. Future compatibility depends only
// on the last date because picks are in chronological order.
export function buildPlannerPlan(pool: PlannerPick[], pref: PlannerPreferences, anchor?: PlannerPick): PlannerPick[] {
  const rows = [...pool].sort(byDate);
  if (anchor && !rows.some(x=>x.key===anchor.key)) return [];
  type Node = { picks: PlannerPick[]; score: number; flags: number };
  const states: Map<string,Node>[] = [];
  let best: Node | undefined;
  for (let i=0;i<rows.length;i++) {
    const candidate=rows[i];
    const current=new Map<string,Node>();
    const retain=(picks: PlannerPick[],score:number, flags:number)=>{
      const key=picks.length+':'+flags;
      if ((current.get(key)?.score ?? -Infinity) < score) current.set(key,{picks,score,flags});
    };
    const flag=(candidate.event.familyFriendly?1:0) | (candidate.key===anchor?.key?2:0);
    const choices=new Map<number,PlannerPick>();const scores=new Map<number|null,number>();
    const atIndex=(index:number)=>{const slot=Math.min(2,index);let p=choices.get(slot);if(!p){p=chooseDistance(candidate,pref,slot,anchor);choices.set(slot,p);}return p;};
    const quality=(p:PlannerPick)=>{if(!scores.has(p.km))scores.set(p.km,(p.km===null?-16:p.km<3&&!pref.family&&!plannerPersonalPreferences(pref)?.familyFriendly&&(!pref.maxKm||pref.maxKm>=3)?-8:0)+preferenceScore(p,pref)*2);return scores.get(p.km)!;};
    const solo=atIndex(0);
    retain([solo],quality(solo),flag);
    for(let j=0;j<i;j++){
      if(!compatible(rows[j],candidate,pref))continue;
      for(const path of states[j].values()){
        if(path.picks.length >= (pref.mode === 'calendar' ? pref.to - pref.from + 1 : 3))continue;
        const pick=atIndex(path.picks.length);
        const prev=path.picks.at(-1)!;
        const gap=seasonDays(prev.event.date,pick.event.date);
        const irregular=Math.abs(gap-(pref.monthly?28:Math.max(pref.gap,14)));
        const desc=prev.km!==null&&pick.km!==null && (anchor?.km||pref.maxKm) && (!anchor || pick.event.date<=anchor.event.date) ? Math.max(0,prev.km-pick.km):0;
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
  return pool.filter(p=>(pref.mode !== 'calendar' || plannerMonth(p.event.date) === plannerMonth(old.event.date)) && !kept.some(k=>!compatible(k,p,pref)))
    .filter(p=>!pref.family || p.event.familyFriendly || kept.some(k=>k.event.familyFriendly))
    .flatMap(p=> {
      const km=plannerDistances(p.event,pref);
      const nearest=km.filter(n=>p.key!==old.key||n!==old.km).sort((a,b)=>Math.abs(a-(old.km??0))-Math.abs(b-(old.km??0))||a-b)[0];
      return nearest!==undefined||(!km.length&&p.key!==old.key)?[{...p,km:nearest??null}]:[];
    })
    .sort((a,b)=>Number(plannerMonth(a.event.date)!==plannerMonth(old.event.date))-Number(plannerMonth(b.event.date)!==plannerMonth(old.event.date))
      || preferenceScore(b,pref)-preferenceScore(a,pref)
      || Math.abs(seasonDays(old.event.date,a.event.date))-Math.abs(seasonDays(old.event.date,b.event.date)) || byDate(a,b))
    .slice(0,3);
}

export const sortPlannerPlan = (plan: PlannerPick[]) => [...plan].sort(byDate);

export function savePlannerRaces(storage: MinimalStorage | null, plan: PlannerPick[], goalKey = '') {
  if (!storage || !plan.length) return { ok:false, added:0 };
  try {
    let source=storage.getItem(SAVED_RACES_STORAGE_KEY);
    if(source===null){ readSavedRaces(storage); source=storage.getItem(SAVED_RACES_STORAGE_KEY); }
    const raw=source===null?{version:2,races:[]}:JSON.parse(source);
    if(!raw||raw.version!==2||!Array.isArray(raw.races)||raw.races.length>MAX_SAVED_RACES
       ||raw.races.some((r:SavedRace)=>!validateSavedRace(r)||!isSavedRaceStatus(r.status))) return {ok:false,added:0};
    const keys=new Set(raw.races.map(getSavedRaceKey));
    if(keys.size!==raw.races.length)return {ok:false,added:0};
    const additions:SavedRace[]=[];
    const selectedGoal=plan.find(p=>p.key===goalKey);
    const updates=new Map<string,PlannerPick>();
    for(const p of plan){
      if(updates.has(p.key))return {ok:false,added:0};
      const valid=normalizeSavedRaceInput({eventId:getStableEventId(p.event),year:p.event.year,date:p.event.date,title:p.event.naziv_prireditve,status:'planning',
        ...(p.km!==null?{plannedKm:p.km}:{}), ...(p.key===selectedGoal?.key?{seasonGoal:true}:{})});
      if(!valid || getSavedRaceKey(valid)!==p.key)return {ok:false,added:0};
      updates.set(p.key,p);
      if(!keys.has(p.key)) additions.push(valid);
    }
    if(raw.races.length+additions.length>MAX_SAVED_RACES)return {ok:false,added:0};
    const existing=raw.races.map((race:SavedRace)=>{
      const key=getSavedRaceKey(race), pick=updates.get(key);
      if(race.status==='completed'||(!pick&&race.year!==selectedGoal?.event.year))return race;
      const {seasonGoal,plannedKm,raceDayChoice,...base}=race;
      const km=pick?pick.km:plannedKm;
      const changedDistance=Boolean(pick&&km!==plannedKm);
      const resolved=pick?{savedRace:race,event:pick.event,key,status:'upcoming' as const}:undefined;
      const selected=resolved&&raceDayChoice&&raceDayEditionMatches(resolved)?selectedRaceDayChoice(resolved,raceDayChoices(resolved.event,'sl')):undefined;
      const preserveChoice=Boolean(raceDayChoice&&(!changedDistance||selected?.distance===km));
      return {...base,...(preserveChoice?{raceDayChoice}:{}),...(km!=null?{plannedKm:km}:{}),...(key===selectedGoal?.key?{seasonGoal:true}:!selectedGoal&&!pick&&seasonGoal?{seasonGoal:true}:{})};
    });
    const next=JSON.stringify({...raw,races:[...additions,...existing]});
    if(next===source)return {ok:true,added:0};
    storage.setItem(SAVED_RACES_STORAGE_KEY,next);
    return storage.getItem(SAVED_RACES_STORAGE_KEY)===next ? {ok:true,added:additions.length}:{ok:false,added:0};
  }catch{return {ok:false,added:0};}
}

