import { getSavedRaceKey, type SavedRace } from './utils-saved-races.js';
import { isDistanceInRange } from './utils-distance-filter.js';
import { PREFERENCE_DISTANCE_BUCKETS } from './utils-race-preferences.js';
// The reviewed branch preview can exercise the future default without changing production.
// A production release requires an explicit build flag; guided=0 always restores the legacy UI.
export const guidedMyRaces = (search = typeof window !== 'undefined' ? window.location?.search ?? '' : '', defaultEnabled = typeof window!=='undefined'&&(import.meta.env?.PUBLIC_STK_GUIDED_DEFAULT==='true'||window.location?.hostname==='dot-moji-teki-guided-2026123.stk-website.pages.dev')) => {
 const override=new URLSearchParams(search).get('guided');return override==='1'||override!=='0'&&defaultEnabled;
};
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
