import {getSavedRaceKey, validateSavedRace, MAX_SAVED_RACES, type SavedRace, type SavedRaceStatus, isSavedRaceStatus} from '../utils-saved-races.js';
import {getCompletedRaceSnapshotKey, validateCompletedRaceSnapshot, type CompletedRaceSnapshot} from '../utils-completed-snapshots.js';

export const ACCOUNT_MAX_BYTES = 380_000;
export const ACCOUNT_MAX_TOMBSTONES = 2000;
export type AccountData = {races: SavedRace[]; snapshots: CompletedRaceSnapshot[]; deleted: string[]};
export type AccountView = AccountData & {revision: number};
export type ImportData = Omit<AccountData, 'deleted'>;
export type Conflict = {key:string; local:SavedRace; remote:SavedRace; identityMismatch:boolean};
export const emptyAccount = (): AccountData => ({races:[],snapshots:[],deleted:[]});
const obj=(v:unknown):Record<string,unknown>|null => v && typeof v==='object' && !Array.isArray(v) ? v as Record<string,unknown> : null;
const size=(v:unknown)=>new TextEncoder().encode(JSON.stringify(v)).length;
const equal=(a:object,b:object)=>Object.keys(a).length===Object.keys(b).length && Object.entries(a).every(([k,v])=>Object.hasOwn(b,k)&&(b as Record<string,unknown>)[k]===v);
const exact=(v:unknown,keys:string[])=>{const x=obj(v);return x && Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)) ? x : null;};
const uniq=<T>(a:T[], key:(x:T)=>string)=>new Set(a.map(key)).size===a.length;
const safeText=(v:string)=>!/[\u0000-\u001f\u007f]/u.test(v);
const exactRace=(raw:unknown):SavedRace|null=>{const v=validateSavedRace(raw);return v&&obj(raw)&&equal(raw as object,v)&&isSavedRaceStatus(obj(raw)?.status)&&safeText(v.eventId)&&safeText(v.title)&&safeText(v.date)?v:null;};
const exactSnapshot=(raw:unknown):CompletedRaceSnapshot|null=>{const v=validateCompletedRaceSnapshot(raw);return v&&obj(raw)&&equal(raw as object,v)&&[v.eventId,v.title,v.place,v.region,v.surface].every(safeText)?v:null;};
export function parseImport(v:unknown):ImportData|null{
 const o=exact(v,['races','snapshots']);if(!o||!Array.isArray(o.races)||!Array.isArray(o.snapshots)||o.races.length>MAX_SAVED_RACES||o.snapshots.length>MAX_SAVED_RACES||size(v)>ACCOUNT_MAX_BYTES)return null;
 const races=o.races.map(exactRace),snapshots=o.snapshots.map(exactSnapshot);
 if(races.some(x=>!x)||snapshots.some(x=>!x))return null;
 const r=races as SavedRace[],s=snapshots as CompletedRaceSnapshot[];
 if(!uniq(r,getSavedRaceKey)||!uniq(s,getCompletedRaceSnapshotKey))return null;
 const completed=new Map(r.filter(x=>x.status==='completed').map(x=>[getSavedRaceKey(x),x]));
 if(s.some(x=>{const a=completed.get(getCompletedRaceSnapshotKey(x));return !a||x.date!==a.date||x.title!==a.title;}))return null;
 return {races:r,snapshots:s};
}
export function parseAccount(v:unknown):AccountData|null{
 const o=exact(v,['races','snapshots','deleted']);if(!o||!Array.isArray(o.deleted)||o.deleted.length>ACCOUNT_MAX_TOMBSTONES||!o.deleted.every(x=>typeof x==='string'&&x.length<=85&&/^\d{4}:.+$/u.test(x)&&safeText(x))||new Set(o.deleted).size!==o.deleted.length||size(v)>ACCOUNT_MAX_BYTES)return null;
 const d=parseImport({races:o.races,snapshots:o.snapshots});if(!d||d.races.some(x=>(o.deleted as string[]).includes(getSavedRaceKey(x))))return null;
 return {...d,deleted:o.deleted as string[]};
}
export function previewImport(local:ImportData,remote:AccountData){
 const byKey=new Map(remote.races.map(x=>[getSavedRaceKey(x),x]));
 const localS=new Map(local.snapshots.map(x=>[getCompletedRaceSnapshotKey(x),x]));
 const remoteS=new Map(remote.snapshots.map(x=>[getCompletedRaceSnapshotKey(x),x]));
 const missing:SavedRace[]=[],conflicts:Conflict[]=[],unchanged:string[]=[],deleted:string[]=[];
 for(const a of local.races){const k=getSavedRaceKey(a),r=byKey.get(k);
  if(remote.deleted.includes(k)){deleted.push(k);continue;}
  if(!r){missing.push(a);continue;}
  const ls=localS.get(k),rs=remoteS.get(k);
  if(equal(a,r)&&(!ls||!rs||equal(ls,rs))){unchanged.push(k);continue;}
  conflicts.push({key:k,local:a,remote:r,identityMismatch:a.date!==r.date||a.title!==r.title});
 }
 return {missing,conflicts,unchanged,deleted};
}
export function applyImport(local:ImportData,remote:AccountData,choices:unknown):AccountData|null{
 const preview=previewImport(local,remote),c=obj(choices);if(!c||Object.keys(c).length!==preview.conflicts.length||remote.races.length+preview.missing.length>MAX_SAVED_RACES)return null;
 const r=new Map(remote.races.map(x=>[getSavedRaceKey(x),x]));
 const s=new Map(remote.snapshots.map(x=>[getCompletedRaceSnapshotKey(x),x]));
 const ls=new Map(local.snapshots.map(x=>[getCompletedRaceSnapshotKey(x),x]));
 for(const a of preview.missing){const k=getSavedRaceKey(a);r.set(k,a);if(ls.has(k))s.set(k,ls.get(k)!);}
 for(const k of preview.unchanged){const a=r.get(k);const x=ls.get(k);if(a&&x&&a.status==='completed'&&!s.has(k))s.set(k,x);}
 for(const a of preview.conflicts){const choice=Object.hasOwn(c,a.key)?c[a.key]:null;
  if(choice!=='local'&&choice!=='remote')return null;
  if(choice==='local'){if(a.identityMismatch)return null;r.set(a.key,a.local);if(ls.has(a.key))s.set(a.key,ls.get(a.key)!);else s.delete(a.key);}
 }
 const next={races:[...r.values()],snapshots:[...s.values()].filter(x=>{const a=r.get(getCompletedRaceSnapshotKey(x));return a?.status==='completed'&&a.date===x.date&&a.title===x.title;}),deleted:remote.deleted};
 return parseAccount(next);
}
export function changeStatus(data:AccountData,key:string,status:SavedRaceStatus):AccountData|null{
 const race=data.races.find(x=>getSavedRaceKey(x)===key);if(!race||!isSavedRaceStatus(status))return null;
 // Future completion is not inferred; date and identity cannot be modified.
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Ljubljana'}).format(new Date());
 if(status==='completed'&&(race.date>today||!/^\d{4}-\d{2}-\d{2}$/.test(race.date)))return null;
 return parseAccount({...data,races:data.races.map(x=>getSavedRaceKey(x)===key?{...x,status}:x),snapshots:data.snapshots.filter(x=>getCompletedRaceSnapshotKey(x)!==key||status==='completed')});
}
export function removeAccountRace(data:AccountData,key:string):AccountData|null{
 if(!data.races.some(x=>getSavedRaceKey(x)===key)||data.deleted.length>=ACCOUNT_MAX_TOMBSTONES)return null;
 return parseAccount({races:data.races.filter(x=>getSavedRaceKey(x)!==key),snapshots:data.snapshots.filter(x=>getCompletedRaceSnapshotKey(x)!==key),deleted:[...data.deleted,key]});
}

/** Atomic update from an authenticated, already-hydrated account view. Legacy
 * imports are a separate operation: never implicitly revive tombstones. */
export function applyAccountSync(raw:unknown,current:AccountData):AccountData|null{
 const next=parseImport(raw);if(!next)return null;
 const old=new Map(current.races.map(r=>[getSavedRaceKey(r),r]));
 const active=new Set(next.races.map(getSavedRaceKey));
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Ljubljana'}).format(new Date());
 for(const r of next.races){const previous=old.get(getSavedRaceKey(r));
  if(previous&&(r.date!==previous.date||r.title!==previous.title))return null;
  if(r.status==='completed'&&previous?.status!=='completed'&&(!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||r.date>today||!Number.isFinite(Date.parse(r.date+'T00:00:00Z'))||new Date(r.date+'T00:00:00Z').toISOString().slice(0,10)!==r.date))return null;
 }
 const deleted=[...new Set([...current.deleted,...current.races.map(getSavedRaceKey).filter(k=>!active.has(k))])].filter(k=>!active.has(k));
 return parseAccount({...next,deleted});
}
