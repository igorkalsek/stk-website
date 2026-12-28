import {PREFERENCE_DISTANCE_BUCKETS,PREFERENCE_SURFACE_CATEGORIES,type RacePreferencesV1} from '../utils-race-preferences.js';
export const PROFILE_CONSENT_VERSION='2027-01-01-v3';
export const PROFILE_NAME_CHOICE_VERSION='2027-01-01-name-v1';
export type SeasonGoals=Partial<Record<'2026'|'2027',number>>;
export const PROFILE_REGIONS=['Pomurska','Podravska','Koroška','Savinjska','Zasavska','Posavska','Jugovzhodna','Primorsko-notranjska','Osrednjeslovenska','Gorenjska','Goriška','Obalno-kraška'] as const;
export type ContactChoices={alerts:boolean;news:boolean};
export type RunnerProfile={accountEmail?:string|null;accountEmailOptOut?:boolean;revision:number;displayName:string|null;seasonGoals:SeasonGoals;preferences:RacePreferencesV1;email:string|null;alerts:boolean;news:boolean;consentVersion:string|null;consentAt:number|null};
export const emptyPreferences=():RacePreferencesV1=>({version:1,distanceBuckets:[],surfaceCategories:[],regions:[],familyFriendly:false,active:false});
const rec=(v:unknown):Record<string,unknown>|null=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;
function list<T extends string>(v:unknown,allowed:readonly T[]):T[]|null{if(!Array.isArray(v)||v.length>allowed.length||v.some(x=>typeof x!=='string'||!allowed.includes(x as T))||new Set(v).size!==v.length)return null;return [...v].sort() as T[];}
export function parseProfilePreferences(v:unknown):RacePreferencesV1|null{const x=rec(v);if(!x||Object.keys(x).length!==6||x.version!==1||typeof x.familyFriendly!=='boolean'||typeof x.active!=='boolean')return null;const distanceBuckets=list(x.distanceBuckets,PREFERENCE_DISTANCE_BUCKETS),surfaceCategories=list(x.surfaceCategories,PREFERENCE_SURFACE_CATEGORIES),regions=list(x.regions,PROFILE_REGIONS);if(!distanceBuckets||!surfaceCategories||!regions)return null;return{version:1,distanceBuckets,surfaceCategories,regions,familyFriendly:x.familyFriendly,active:!!(distanceBuckets.length||surfaceCategories.length||regions.length||x.familyFriendly)};}
export function parseSeasonGoals(v:unknown):SeasonGoals|null{const x=rec(v);if(!x||Object.keys(x).some(k=>!['2026','2027'].includes(k))||Object.values(x).some(n=>typeof n!=='number'||!Number.isInteger(n)||n<1||n>200))return null;return {...x} as SeasonGoals;}
export function parseContactChoices(v:unknown):ContactChoices|null{const x=rec(v);return x&&Object.keys(x).length===2&&typeof x.alerts==='boolean'&&typeof x.news==='boolean'?{alerts:x.alerts,news:x.news}:null;}
export function validContactEmail(v:unknown):v is string{return typeof v==='string'&&v.length<=254&&/^[^\s\u0000-\u001f\u007f@]+@[^\s\u0000-\u001f\u007f@]+\.[^\s\u0000-\u001f\u007f@]+$/u.test(v);}

// A private label chosen by the runner, or initialized once from the verified Google given name.
export function parseRunnerDisplayName(value:unknown):string|null|undefined{
 if(value===null)return null;
 if(typeof value!=='string'||value.length>60||/[\p{C}]/u.test(value))return undefined;
 const name=value.normalize('NFC').trim().replace(/ +/g,' ');
 if(!name)return null;
 if([...name].length>40||!/[\p{L}\p{N}]/u.test(name)||!/^[-\p{L}\p{M}\p{N} .’']+$/u.test(name))return undefined;
 return name;
}
export function displayInitials(name:string):string{
 const words=name.split(/ +/).filter(Boolean);
 const chars=words.length>1?[...words[0]].slice(0,1).concat([...words[words.length-1]].slice(0,1)):[...words[0]??''].slice(0,2);
 return chars.join('').toLocaleUpperCase('sl-SI');
}
