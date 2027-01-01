import type {Database} from '../account/store.js';
import {parseFeedbackSummary,type FeedbackEntryInput,type FeedbackWithdrawal} from '../../feedback/contract.js';
type Edition={edition_uid:string;year:number;master_row:number;snapshot_version:string;title:string;event_date:string;event_place:string;event_region:string;state:string;opens_at:number;closes_at:number;verified_until:number};
type Entry={edition_uid:string;course_uid:string|null;answer:string;strength:string|null;improve:string|null;state:string;policy_version:string;generation:string;revision:number;created_at:number;updated_at:number;expires_at:number};
const ownCols='edition_uid,course_uid,answer,strength,improve,state,policy_version,generation,revision,created_at,updated_at,expires_at';
const existsSession='EXISTS(SELECT 1 FROM runner_sessions WHERE token_hash=? AND account_id=? AND expires_at>?)';
const editionOpen="e.state='open' AND e.opens_at<=? AND e.closes_at>? AND e.verified_until>? AND e.event_date<strftime('%Y-%m-%d',?,'unixepoch')";
const retention=730*86400;
export class FeedbackStore {
 constructor(private db:Database,readonly collecting:boolean,readonly summaries:boolean){}
 private q(sql:string,...args:unknown[]){return this.db.prepare(sql).bind(...args);}
 async catalog(year:number,row:number,date:string,title:string,place:string,region:string,now:number){
  const e=await this.q('SELECT * FROM feedback_edition WHERE year=? AND master_row=? AND event_date=? AND title=? AND event_place=? AND event_region=? AND state<>\'review\' AND verified_until>? AND event_date<strftime(\'%Y-%m-%d\',?,\'unixepoch\')',year,row,date,title,place,region,now,now).first<Edition>();
  if(!e)return null;
  const open=this.collecting&&e.state==='open'&&e.opens_at<=now&&e.closes_at>now;
  let courses:unknown[]=[];
  if(open){const c=await this.q("SELECT json_group_array(json_object('id',course_uid,'sl',label_sl,'en',label_en)) value FROM (SELECT * FROM feedback_course WHERE edition_uid=? ORDER BY course_uid LIMIT 100)",e.edition_uid).first<{value:string}>();courses=JSON.parse(c?.value??'[]');}
  let summary=null;
  if(this.summaries){
   const v=await this.q('SELECT payload FROM feedback_release WHERE edition_uid=? AND snapshot_version=? AND valid_until>? AND NOT EXISTS(SELECT 1 FROM feedback_entry WHERE edition_uid=? AND expires_at<=?)',e.edition_uid,e.snapshot_version,now,e.edition_uid,now).first<{payload:string}>();
   if(v)summary=parseFeedbackSummary(JSON.parse(v.payload));
  }
  return {edition:e.edition_uid,snapshotVersion:e.snapshot_version,year:e.year,date:e.event_date,title:e.title,open,courses,summary};
 }
 private readOne(owner:string,edition:string){return this.q('SELECT '+ownCols+' FROM feedback_entry WHERE account_id=? AND edition_uid=?',owner,edition).first<Entry>();}
 async mine(owner:string,sessionHash:string,now:number){
  // Owner and active session are checked in the SQL as well as by the handler.
  const a=await this.q("SELECT json_group_array(json_object('edition',f.edition_uid,'year',e.year,'row',e.master_row,'title',e.title,'date',e.event_date,'place',e.event_place,'region',e.event_region,'course',f.course_uid,'answer',f.answer,'strength',f.strength,'improve',f.improve,'state',f.state,'revision',f.revision,'generation',f.generation,'createdAt',f.created_at,'expiresAt',f.expires_at)) value FROM feedback_entry f JOIN feedback_edition e USING(edition_uid) WHERE f.account_id=? AND "+existsSession,owner,sessionHash,owner,now).first<{value:string}>();
  return JSON.parse(a?.value??'[]') as unknown[];
 }
 async save(owner:string,sessionHash:string,x:FeedbackEntryInput,now:number){
  if(!this.collecting)return 'closed' as const;
  const courseCheck='( ? IS NULL OR EXISTS (SELECT 1 FROM feedback_course c WHERE c.edition_uid=e.edition_uid AND c.course_uid=?))';
  let changed: {revision:number}|null;
  if(x.revision===0){
   changed=await this.q(`INSERT INTO feedback_entry(edition_uid,account_id,course_uid,answer,strength,improve,policy_version,generation,revision,created_at,updated_at,expires_at)
    SELECT e.edition_uid,?,?,?,?,?,?,?,1,?,?,? FROM feedback_edition e WHERE e.edition_uid=? AND e.snapshot_version=? AND ${editionOpen} AND ${courseCheck} AND ${existsSession}
    ON CONFLICT(edition_uid,account_id) DO NOTHING RETURNING revision`,owner,x.course,x.answer,x.strength,x.improve,x.policyVersion,crypto.randomUUID(),now,now,now+retention,x.edition,x.snapshotVersion,now,now,now,now,x.course,x.course,sessionHash,owner,now).first<{revision:number}>();
  }else{
   changed=await this.q(`UPDATE feedback_entry SET course_uid=?,answer=?,strength=?,improve=?,policy_version=?,revision=revision+1,updated_at=?
    WHERE edition_uid=? AND account_id=? AND generation=? AND revision=? AND state='accepted' AND expires_at>? AND ${existsSession}
    AND EXISTS(SELECT 1 FROM feedback_edition e WHERE e.edition_uid=feedback_entry.edition_uid AND e.snapshot_version=? AND ${editionOpen} AND ${courseCheck}) RETURNING revision`,
    x.course,x.answer,x.strength,x.improve,x.policyVersion,now,x.edition,owner,x.generation,x.revision,now,sessionHash,owner,now,x.snapshotVersion,now,now,now,now,x.course,x.course).first<{revision:number}>();
  }
  if(changed)return 'ok' as const;
  // Retried identical request: return success only for a still valid, unchanged accepted record.
  const e=await this.q('SELECT edition_uid FROM feedback_edition e WHERE e.edition_uid=? AND e.snapshot_version=? AND '+editionOpen+' AND '+existsSession,x.edition,x.snapshotVersion,now,now,now,now,sessionHash,owner,now).first<{edition_uid:string}>();
  if(!e)return 'conflict' as const;
  const prev=await this.readOne(owner,x.edition);
  if(prev&&prev.state==='accepted'&&prev.expires_at>now&&(x.revision===0||prev.generation===x.generation)&&prev.revision===x.revision+1&&prev.course_uid===x.course&&prev.answer===x.answer&&prev.strength===x.strength&&prev.improve===x.improve&&prev.policy_version===x.policyVersion)return 'ok' as const;
  return 'conflict' as const;
 }
 async withdraw(owner:string,sessionHash:string,x:FeedbackWithdrawal,now:number){
  const r=await this.q('DELETE FROM feedback_entry WHERE edition_uid=? AND account_id=? AND generation=? AND revision=? AND '+existsSession+' RETURNING revision',x.edition,owner,x.generation,x.revision,sessionHash,owner,now).first<{revision:number}>();
  if(r)return 'ok' as const;
  const active=await this.q('SELECT 1 active FROM runner_sessions WHERE token_hash=? AND account_id=? AND expires_at>?',sessionHash,owner,now).first<{active:number}>();
  if(!active)return 'conflict' as const;
  return await this.readOne(owner,x.edition)?'conflict' as const:'ok' as const;
 }
 // Deliberately not wired to a live schedule. Production activation requires an approved retention job and proof.
 async cleanupExpired(now:number){return this.q('DELETE FROM feedback_entry WHERE (edition_uid,account_id) IN (SELECT edition_uid,account_id FROM feedback_entry WHERE expires_at<=? ORDER BY expires_at LIMIT 100)',now).run();}
}
