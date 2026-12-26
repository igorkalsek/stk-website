import { getSeasonSummary, normalizeBasicSurface, normalizeCanonicalSeasonRegionKey } from './utils-my-season.js';
import { getVerifiedCompletedEvent, getVerifiedCompletionDate } from './utils-completed-snapshots.js';
import { inferCompletedRaceKm } from './utils-saved-races.js';
import { SUPPORTED_PUBLIC_YEARS, type PublicYear } from './utils-public-year.js';
import { buildProfileNotes, type DetailEvent } from './utils-race-detail-view.js';
import { parseRaceDistancesKm } from './utils-distance-filter.js';
import type { SavedRaceResolution } from './utils-my-races.js';

export const completedRaceDistance = (item: SavedRaceResolution, today: string) =>
  item.savedRace.completedKm ?? inferCompletedRaceKm({}, getVerifiedCompletedEvent(item, today)?.distances);

const standardRoadDistance = (km: number) => [5,10,21.1,42.2].find(d => km === d || (d===21.1 && Math.abs(km-21.0975)<0.00001) || (d===42.2 && Math.abs(km-42.195)<0.00001));
const publishedStandardDistance=(raw:string,category:number)=>raw.split(';').some(part=>{const hit=/^\s*(\d+(?:[.,]\d+)?)\s*(?:km)?\s*$/i.exec(part);return hit&&standardRoadDistance(Number(hit[1].replace(',','.')))===category;});
type PersonalRecord = { category:number; seconds:number; title:string; item:SavedRaceResolution };
export function buildSeasonPlus(items: SavedRaceResolution[], year: PublicYear, today:string) {
  const { completed, completedCount } = getSeasonSummary(items,year,today);
  const known = completed.map(item => ({item, date:getVerifiedCompletionDate(item,today), km:completedRaceDistance(item,today)}));
  const months=Array.from({length:12},()=>0);
  for(const entry of known)if(entry.date) months[Number(entry.date.slice(5,7))-1]++;
  const distance=known.filter(x=>typeof x.km==='number'&&Number.isFinite(x.km)&&x.km>0);
  const totalKm=distance.length?Math.round(distance.reduce((s,x)=>s+x.km!,0)*100)/100:null;
  const regional=new Map<string,number>(),surfaceCounts={road:0,trail:0,mountain:0,unknown:0};
  const records = new Map<number,PersonalRecord>();
  for(const {item,date,km} of known){
    // Historical reference is retained for editing, but ambiguous/unresolved metadata cannot earn a geographic record.
    const verifiedEvent=getVerifiedCompletedEvent(item,today);
    const edition=verifiedEvent ?? (date&&!item.event?item.snapshot:null);
    if (!date||!edition) {surfaceCounts.unknown++;continue;}
    const region=normalizeCanonicalSeasonRegionKey(edition.region);if(region)regional.set(region,(regional.get(region)||0)+1);
    const surface=normalizeBasicSurface(edition.surface);surfaceCounts[surface??'unknown']++;
    // Personal records are self-entered times over standard road distances; never assert certification or official placement.
    const seconds=item.savedRace.completedTimeSeconds, category=km===undefined?undefined:standardRoadDistance(km);
    if(surface!=='road'||category===undefined||typeof seconds!=='number'||!Number.isFinite(seconds)||seconds<=0||!verifiedEvent||!publishedStandardDistance(verifiedEvent.distances,category))continue;
    const existing=records.get(category);
    if(!existing||seconds<existing.seconds)records.set(category,{category,seconds,title:edition.title,item});
  }
  const prevYear=String(Number(year)-1) as PublicYear;
  const previous=SUPPORTED_PUBLIC_YEARS.includes(prevYear)?getSeasonSummary(items,prevYear,today).completed:undefined;
  const cutoff=today.slice(0,4)===year?today.slice(5):today.slice(0,4)>year?'12-31':null;
  // A prior year's personal history may be incomplete; use equivalent calendar dates and label as saved records.
  const comparable=previous&&cutoff?previous.filter(item=>{const date=getVerifiedCompletionDate(item,today);return date&&date.slice(5)<=cutoff;}):[];
  const previousKnown=previous?.some(item=>getVerifiedCompletionDate(item,today))??false;
  const previousCount=previousKnown&&cutoff?comparable.length:null;
  const previousMonths=previousCount!==null?Array.from({length:12},(_,i)=>comparable.filter(item=>Number(getVerifiedCompletionDate(item,today)?.slice(5,7))===i+1).length):null;
  const currentComparable=known.filter(x=>x.date&&cutoff&&x.date.slice(5)<=cutoff).length;
  return {completedCount,months,knownDateCount:months.reduce((a,b)=>a+b,0),totalKm,missingDistance:known.length-distance.length,regional,surfaceCounts,records:[...records.values()].sort((a,b)=>a.category-b.category),previousCount,previousMonths,currentComparable,prevYear,cutoff};
}

/** A comparison of the runner's self-entered times at exactly matching event names,
 * places, surfaces and distances, not an assertion that routes are unchanged. */
export function findRepeatRaceComparison(items:SavedRaceResolution[],year:PublicYear,today:string){
  const previous=String(Number(year)-1) as PublicYear;
  if(!SUPPORTED_PUBLIC_YEARS.includes(previous))return null;
  const normalized=(value:string)=>value.trim().normalize('NFC').toLocaleLowerCase('sl-SI').replace(/\s+/g,' ');
  const keyOf=(item:SavedRaceResolution)=>{
    const event=getVerifiedCompletedEvent(item,today),km=completedRaceDistance(item,today),seconds=item.savedRace.completedTimeSeconds;
    if(!event||typeof km!=='number'||!Number.isFinite(km)||km<=0||typeof seconds!=='number'||!Number.isFinite(seconds)||seconds<=0)return null;
    const surface=normalizeBasicSurface(event.surface);if(!surface||!event.place.trim())return null;
    // Remove only the edition year and a leading ordinal; require an exact remaining name.
    const name=normalized(event.naziv_prireditve).replace(new RegExp('(?:[ .–-]+)'+item.savedRace.year+'$'),'').replace(/^\d+\.\s+/,'').trim();
    if(name.length<5)return null;
    return {key:JSON.stringify([name,normalized(event.place),surface,km]),title:event.title,km,seconds,date:event.date};
  };
  const b=getSeasonSummary(items,previous,today).completed.map(keyOf).filter(x=>x!==null);
  const a=getSeasonSummary(items,year,today).completed.map(keyOf).filter(x=>x!==null);
  const matches=a.flatMap(current=>{const candidates=b.filter(old=>old.key===current.key);return candidates.length===1&&a.filter(x=>x.key===current.key).length===1?[{current,previous:candidates[0]}]:[];});
  return matches.sort((x,y)=>y.current.date.localeCompare(x.current.date))[0]??null;
}

/** Keep the runner's recorded completion; grant regional/surface/month achievements
 * only when edition identity is verified (or the matching saved snapshot survives). */
export function trustedSeasonAchievementItems(items:SavedRaceResolution[],year:PublicYear,today:string){
  return getSeasonSummary(items,year,today).completed.map(item=>{
    if(getVerifiedCompletedEvent(item,today))return item;
    if(!item.event&&getVerifiedCompletionDate(item,today)&&item.snapshot)return item;
    return {...item,event:null,snapshot:null};
  });
}

/** Elevation must belong to the completed discipline, never a multi-course maximum. */
export function verifiedCompletedElevation(item: SavedRaceResolution,today:string):number|null {
  const event=getVerifiedCompletedEvent(item,today) as DetailEvent|null;
  const km=completedRaceDistance(item,today);if(!event||km===undefined||!Number.isFinite(km))return null;
  const surface=normalizeBasicSurface(event.surface);if(surface!=='trail'&&surface!=='mountain')return null;
  const distances=[...new Set(parseRaceDistancesKm(event.distances))];if(!distances.includes(km))return null;
  const rows=buildProfileNotes(event,'sl').starts.filter(start=>Number(start.distance.replace(',','.'))===km&&!start.kind);
  if(rows.length){const values=rows.map(row=>!row.tentative&&!row.approximateElevation&&row.elevation&&/^\d+$/.test(row.elevation)?Number(row.elevation):NaN);return values.every(x=>Number.isSafeInteger(x)&&x>0)&&new Set(values).size===1?values[0]:null;}
  // When the official published event has only one distance, its high-reliability additional gain applies to that distance.
  const raw=event.additionalData?.elevationGain?.trim()??'';
  return distances.length===1&&/^\d+(?:[.,]\d+)?\s*(?:km)?$/iu.test(event.distances.trim())&&/^\d+$/.test(raw)&&Number.isSafeInteger(Number(raw))&&Number(raw)>0?Number(raw):null;
}
export function getSeasonMilestones(items:SavedRaceResolution[],year:PublicYear,today:string){
  const completed=getSeasonSummary(items,year,today).completed;
  const candidates=completed.map(item=>({item,km:completedRaceDistance(item,today),elevation:verifiedCompletedElevation(item,today)}));
  const longest=candidates.filter(x=>typeof x.km==='number'&&Number.isFinite(x.km)&&x.km>0).sort((a,b)=>b.km!-a.km!)[0];
  const elevation=candidates.filter(x=>x.elevation!==null).sort((a,b)=>b.elevation!-a.elevation!)[0];
  return {longest,elevation};
}
