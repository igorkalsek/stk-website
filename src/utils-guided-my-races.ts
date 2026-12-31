import { getSavedRaceKey, type SavedRace } from './utils-saved-races.js';
import { isDistanceInRange } from './utils-distance-filter.js';
import { PREFERENCE_DISTANCE_BUCKETS } from './utils-race-preferences.js';
export const guidedMyRaces = (search = typeof window !== 'undefined' ? window.location?.search ?? '' : '') => new URLSearchParams(search).get('guided')==='1';
export const canBulkRemoveRace=(race:SavedRace)=>race.status!=='completed'&&race.completedKm===undefined&&race.completedTimeSeconds===undefined;
export function removeSelectedUncompleted(current:SavedRace[], keys:ReadonlySet<string>, expected:SavedRace[]){
 if(!keys.size)return null;
 const matches=current.filter(r=>keys.has(getSavedRaceKey(r)));
 if(matches.length!==keys.size || matches.some(r=>!canBulkRemoveRace(r)||!expected.some(e=>getSavedRaceKey(e)===getSavedRaceKey(r)&&JSON.stringify(e)===JSON.stringify(r))))return null;
 return current.filter(r=>!keys.has(getSavedRaceKey(r)));
}
export function mostCommonRecordedDistance(km:number[]){
 const counts=PREFERENCE_DISTANCE_BUCKETS.map(key=>({key,count:km.filter(n=>Number.isFinite(n)&&n>0&&isDistanceInRange(n,key)).length})).sort((a,b)=>b.count-a.count);
 return counts[0].count>=2&&counts[0].count>counts[1].count?counts[0]:null;
}
