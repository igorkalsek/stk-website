import { isDistanceInRange, parseRaceDistancesKm, type DistanceFilterValue } from './utils-distance-filter.js';
import { getStableEventId, normalizeFinderSearchText, type PublicRaceEvent } from './utils-event-detail.js';
import { MAX_SAVED_RACES, SAVED_RACES_STORAGE_KEY, getSavedRaceKey, isSavedRaceStatus, normalizeSavedRaceInput, readSavedRaces, validateSavedRace, type MinimalStorage, type SavedRace } from './utils-saved-races.js';
import type { PublicYear } from './utils-public-year.js';

export type PlannerPreferences = { year: PublicYear; from: number; to: number; surface: string; region: string; bucket: DistanceFilterValue; maxKm: number; gap: number; monthly: boolean; family: boolean; query: string; };
export type PlannerEvent = PublicRaceEvent & { familyFriendly: boolean };
export type PlannerPick = { event: PlannerEvent; key: string; km: number | null };
export type PlannerStamp = { key: string; title: string; date: string; km: number | null; deadline?: string };
const DAY = 86400000;
export const seasonDays = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
export const plannerKey = (event: PlannerEvent) => getSavedRaceKey({ year: event.year, eventId: getStableEventId(event) });
const month = (date: string) => Number(date.slice(5, 7));
const byDate = (a: PlannerPick, b: PlannerPick) => a.event.date.localeCompare(b.event.date) || a.key.localeCompare(b.key);
export const plannerDistances = (event: PlannerEvent, pref: PlannerPreferences) => [...new Set(parseRaceDistancesKm(event.distances))]
  .filter(km => (!pref.maxKm || km <= pref.maxKm) && isDistanceInRange(km, pref.bucket)).sort((a,b) => a-b);

export function plannerPool(events: PlannerEvent[], pref: PlannerPreferences, today: string, saved: SavedRace[]): PlannerPick[] {
  const busy = new Map<string, Set<string>>();
  const seen = new Set<string>();
  for (const race of saved) {
    if (race.year !== pref.year || !['planning','registered'].includes(race.status)) continue;
    const set = busy.get(race.date) ?? new Set<string>(); set.add(getSavedRaceKey(race)); busy.set(race.date, set);
  }
  return events.flatMap(event => {
    const key = plannerKey(event);
    const commitments = busy.get(event.date);
    const m = month(event.date);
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

const compatible = (a: PlannerPick, b: PlannerPick, pref: PlannerPreferences) =>
  a.key !== b.key && a.event.date !== b.event.date && (!pref.monthly || month(a.event.date) !== month(b.event.date))
  && Math.abs(seasonDays(a.event.date, b.event.date)) >= pref.gap;

function chooseDistance(pick: PlannerPick, pref: PlannerPreferences, index: number, anchor?: PlannerPick): PlannerPick {
  if (anchor?.key === pick.key) return anchor;
  const options = plannerDistances(pick.event,pref);
  if (!options.length) return pick;
  const max = anchor?.km ?? (pref.maxKm || Math.min(20, options.at(-1)!));
  const target = max * (anchor && pick.event.date >= anchor.event.date ? .65 : [0.52,0.68,0.86][index]);
  return {...pick, km: options.reduce((a,b) => Math.abs(a-target) <= Math.abs(b-target) ? a : b)};
}

// A bounded three-slot search. A state keeps the best prefix per endpoint,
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
    const quality=(p:PlannerPick)=>p.km===null ? -16 : 0;
    const solo=chooseDistance(candidate,pref,0,anchor);
    retain([solo],quality(solo),flag);
    for(let j=0;j<i;j++){
      if(!compatible(rows[j],candidate,pref))continue;
      for(const path of states[j].values()){
        if(path.picks.length>=3)continue;
        const pick=chooseDistance(candidate,pref,path.picks.length,anchor);
        const prev=path.picks.at(-1)!;
        const gap=seasonDays(prev.event.date,pick.event.date);
        const irregular=Math.abs(gap-(pref.monthly?28:Math.max(pref.gap,14)));
        const desc=prev.km!==null&&pick.km!==null && (!anchor || pick.event.date<=anchor.event.date) ? Math.max(0,prev.km-pick.km):0;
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
  return pool.filter(p=>!kept.some(k=>!compatible(k,p,pref)))
    .filter(p=>!pref.family || p.event.familyFriendly || kept.some(k=>k.event.familyFriendly))
    .flatMap(p=> {
      const km=plannerDistances(p.event,pref);
      const nearest=km.filter(n=>p.key!==old.key||n!==old.km).sort((a,b)=>Math.abs(a-(old.km??0))-Math.abs(b-(old.km??0))||a-b)[0];
      return nearest!==undefined||(!km.length&&p.key!==old.key)?[{...p,km:nearest??null}]:[];
    })
    .sort((a,b)=>Number(month(a.event.date)!==month(old.event.date))-Number(month(b.event.date)!==month(old.event.date))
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
      const {seasonGoal,plannedKm,...base}=race;
      const km=pick?pick.km:plannedKm;
      return {...base,...(km!=null?{plannedKm:km}:{}),...(key===selectedGoal?.key?{seasonGoal:true}:!selectedGoal&&!pick&&seasonGoal?{seasonGoal:true}:{})};
    });
    const next=JSON.stringify({...raw,races:[...additions,...existing]});
    if(next===source)return {ok:true,added:0};
    storage.setItem(SAVED_RACES_STORAGE_KEY,next);
    return storage.getItem(SAVED_RACES_STORAGE_KEY)===next ? {ok:true,added:additions.length}:{ok:false,added:0};
  }catch{return {ok:false,added:0};}
}

