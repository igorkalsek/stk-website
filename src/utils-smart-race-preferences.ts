import { isDistanceInRange } from './utils-distance-filter.js';
import { PREFERENCE_DISTANCE_BUCKETS, getPreferenceComparisonDistances, getRaceSurfaceCategories, hasMeaningfulRacePreferences, type RacePreferencesV1, type RacePreferenceMatch, type RacePreferenceReasonKey, type RacePreferenceDistanceBucket, type RacePreferenceSurfaceCategory } from './utils-race-preferences.js';
import type { SavedRaceResolution } from './utils-my-races.js';
import { getVerifiedCompletedEvent } from './utils-completed-snapshots.js';
import { getStableEventId } from './utils-event-detail.js';

export const preferenceGroupCount=(p:RacePreferencesV1)=>Number(p.distanceBuckets.length>0)+Number(p.surfaceCategories.length>0)+Number(p.regions.length>0)+Number(p.familyFriendly);
export const preferenceMatchDistance=(m:RacePreferenceMatch,p:RacePreferencesV1)=>m.reasonKeys.includes('preferred-distance')?getPreferenceComparisonDistances(m.event.distances).find(k=>p.distanceBuckets.some(b=>isDistanceInRange(k,b))):undefined;
export function unmatchedPreferenceGroups(p:RacePreferencesV1,keys:RacePreferenceReasonKey[],language:'sl'|'en'){
 const en=language==='en',out:string[]=[];
 if(p.distanceBuckets.length&&!keys.includes('preferred-distance'))out.push(en?'distance differs or is unknown':'druga ali neznana razdalja');
 if(p.surfaceCategories.length&&!keys.includes('preferred-surface'))out.push(en?'different or unknown terrain':'druga ali neznana podlaga');
 if(p.regions.length&&!keys.includes('preferred-region'))out.push(en?'different or unknown region':'druga ali neznana regija');
 if(p.familyFriendly&&!keys.includes('family-friendly'))out.push(en?'family offer unconfirmed':'družinska ponudba ni potrjena');
 return out;
}
// Import only explicitly missing groups. Existing preferences always win until a runner edits them.
export function mergeMissingPreferences(current:RacePreferencesV1,local:RacePreferencesV1):RacePreferencesV1{
 const next={...current,distanceBuckets:current.distanceBuckets.length?current.distanceBuckets:local.distanceBuckets,surfaceCategories:current.surfaceCategories.length?current.surfaceCategories:local.surfaceCategories,regions:current.regions.length?current.regions:local.regions,familyFriendly:current.active?current.familyFriendly:local.familyFriendly};
 return {...next,active:hasMeaningfulRacePreferences(next)};
}
export type HabitSuggestion={surface?:RacePreferenceSurfaceCategory;distance?:RacePreferenceDistanceBucket;region?:string;count:number;total:number;kind:'completed'|'saved'};
export function suggestRaceHabit(items:SavedRaceResolution[],p:RacePreferencesV1,today:string):HabitSuggestion|null{
 const seen=new Set<string>();
 const valid=items.flatMap(item=>{
  const r=item.savedRace,e=item.event;
  if(!e||item.ambiguousMasterIdentity||r.year!==e.year||r.eventId!==getStableEventId(e)||r.date!==e.date||r.title!==e.title||seen.has(item.key))return [];
  if(r.status==='completed'&&!getVerifiedCompletedEvent(item,today))return [];
  if(r.status!=='completed'&&e.date<today)return [];
  seen.add(item.key);
  return [{r,e,surfaces:getRaceSurfaceCategories(e.surface),km:r.status==='completed'?r.completedKm:r.plannedKm}];
 });
 // Completed races have priority. If fewer than three, use distinct future saved races; do not combine weak and strong evidence.
 const completed=valid.filter(x=>x.r.status==='completed');
 const planned=valid.filter(x=>x.r.status==='registered'||x.r.status==='planning');
 const following=valid.filter(x=>x.r.status==='following');
 const sample=completed.length>=3?completed:planned.length>=3?planned:following.length>=3?following:[];
 if(sample.length<3)return null;
 const strongest=<K extends string>(keys:readonly K[],matches:(x:typeof sample[number],k:K)=>boolean)=>{
  const counts=keys.map(k=>({key:k,count:sample.filter(x=>matches(x,k)).length})).sort((a,b)=>b.count-a.count);
  return counts[0].count>=3&&counts[0].count/sample.length>=.75&&counts[0].count>counts[1].count?counts[0]:null;
 };
 const surface=strongest(['road','trail','mountain'] as const,(x,k)=>x.surfaces.length===1&&x.surfaces[0]===k);
 const distance=strongest(PREFERENCE_DISTANCE_BUCKETS,(x,k)=>typeof x.km==='number'&&isDistanceInRange(x.km,k)&&getPreferenceComparisonDistances(x.e.distances).includes(x.km));
 // A new category is an explicit addition, never a replacement of existing preferences.
 if(surface&&!p.surfaceCategories.includes(surface.key))return{surface:surface.key,count:surface.count,total:sample.length,kind:sample===completed?'completed':'saved'};
 if(distance&&!p.distanceBuckets.includes(distance.key))return{distance:distance.key,count:distance.count,total:sample.length,kind:sample===completed?'completed':'saved'};
 const regional=[...new Set(sample.map(x=>x.e.region).filter(Boolean))].map(region=>({region,count:sample.filter(x=>x.e.region===region).length})).sort((a,b)=>b.count-a.count);const region=regional[0];
 if(region&&region.count>=3&&region.count/sample.length>=.75&&region.count>(regional[1]?.count??0)&&!p.regions.includes(region.region))return{region:region.region,count:region.count,total:sample.length,kind:sample===completed?'completed':'saved'};
 return null;
}
