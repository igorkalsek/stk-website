import type {Database} from '../account/store.js';
import {FEEDBACK_POLICY_VERSION,FEEDBACK_FUTURE_USE_VERSION,FEEDBACK_METHOD_VERSION,FEEDBACK_DISCOVERY_MAX,FEEDBACK_TOPICS,makeFeedbackSummary,type FeedbackCounts,type FeedbackEntryInput,type FeedbackWithdrawal,type FeedbackIdentity,parseFeedbackIdentity} from '../../feedback/contract.js';
const existsSession='EXISTS(SELECT 1 FROM runner_sessions WHERE token_hash=? AND account_id=? AND expires_at>?)';
// Atomic read/write guard: readiness must be current; even one due row closes newly submitted feedback until a verified cleanup. Rights are independent.
const collectionReady="EXISTS(SELECT 1 FROM feedback_maintenance WHERE singleton=1 AND state='ready' AND checked_at<=? AND valid_until>?) AND NOT EXISTS(SELECT 1 FROM feedback_entry WHERE expires_at<=?)";
const editionOpen="e.state='open' AND e.opens_at<=? AND e.closes_at>? AND e.completed_at<=? AND e.verified_at>=e.completed_at AND e.verified_at<=? AND e.verified_until>? AND s.event_date<? AND s.sealed=1 AND NOT EXISTS(SELECT 1 FROM feedback_release r WHERE r.edition_uid=e.edition_uid) AND "+collectionReady;
const retention=365*86400;
const day=(now:number)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Ljubljana',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now*1000));
type Entry={edition_uid:string;snapshot_version:string;course_uid:string|null;answer:string;strength:string|null;improve:string|null;state:string;policy_version:string;generation:string;revision:number;created_at:number;updated_at:number;expires_at:number};
type Mutation={edition:string;generation:string;revision:number};
type MinePage={items:unknown[];createEpoch:number;version:number;next:string|null};
const ownCols='edition_uid,snapshot_version,course_uid,answer,strength,improve,state,policy_version,generation,revision,created_at,updated_at,expires_at';
const courseCheck='(? IS NULL OR EXISTS (SELECT 1 FROM feedback_course c WHERE c.edition_uid=e.edition_uid AND c.snapshot_version=s.snapshot_version AND c.course_uid=?))';
// Resolve both exact and explicitly reviewed alias identities by their indexes. UNION deduplicates
// the same edition; multiple distinct current editions fail closed in reads AND writes.
const identityCandidates=`SELECT e.edition_uid,s.snapshot_version FROM feedback_snapshot s JOIN feedback_edition e ON e.edition_uid=s.edition_uid AND e.current_snapshot=s.snapshot_version
 WHERE s.year=? AND s.master_row=? AND s.event_date=? AND s.title=? AND s.event_place=? AND s.event_region=? AND s.sealed=1 AND e.state<>'review' AND e.verified_at<=? AND e.verified_until>?
 UNION SELECT e.edition_uid,s.snapshot_version FROM feedback_alias a JOIN feedback_edition e ON e.edition_uid=a.edition_uid AND e.current_snapshot=a.snapshot_version JOIN feedback_snapshot s ON s.edition_uid=e.edition_uid AND s.snapshot_version=e.current_snapshot
 WHERE a.year=? AND a.master_row=? AND a.event_date=? AND a.title=? AND a.event_place=? AND a.event_region=? AND a.verified_until>? AND s.sealed=1 AND e.state<>'review' AND e.verified_at<=? AND e.verified_until>?`;
const identityArgs=(i:FeedbackIdentity,now:number)=>[i.year,i.row,i.date,i.title,i.place,i.region,now,now,i.year,i.row,i.date,i.title,i.place,i.region,now,now,now];
const sourceCheck=`e.edition_uid=(SELECT CASE WHEN COUNT(*)=1 THEN MIN(edition_uid) END FROM (${identityCandidates}))`;
const invalidCohort=(published:string)=>`NOT EXISTS(SELECT 1 FROM feedback_entry bad WHERE bad.edition_uid=e.edition_uid AND bad.snapshot_version=s.snapshot_version AND bad.state='accepted' AND (bad.created_at<e.opens_at OR bad.updated_at>=e.closes_at OR bad.updated_at>${published} OR bad.created_at>bad.updated_at))`;
const countsSql=FEEDBACK_TOPICS.flatMap(t=>[`'s_${t}',SUM(CASE WHEN f.strength='${t}' THEN 1 ELSE 0 END)`,`'i_${t}',SUM(CASE WHEN f.improve='${t}' THEN 1 ELSE 0 END)`]).join(',');
export class FeedbackExportConflict extends Error{}
export class FeedbackExportLimit extends Error{}
export class FeedbackStore {
 constructor(private db:Database,readonly collecting:boolean,readonly summaries:boolean,private readonly adminNoticeReady=false,private readonly adminNoticeApproved=false,private readonly uxSchemaReady=false,private readonly uxApproved=false){}
 private q(sql:string,...args:unknown[]){return this.db.prepare(sql).bind(...args);}
 // Discovery publishes only canonical event identities, never responses, counts or account data.
 // The existing collection gate also applies to every item in this bounded projection.
 async discovery(now:number):Promise<{items:FeedbackIdentity[];validUntil:number}>{
  if(!this.collecting)return {items:[],validUntil:now};
  const r=await this.q(`SELECT json_group_array(json_object('year',year,'row',master_row,'date',event_date,'title',title,'place',event_place,'region',event_region)) items,
    MIN(expires) expires,COUNT(*) n FROM (
    SELECT s.year,s.master_row,s.event_date,s.title,s.event_place,s.event_region,
      MIN(e.closes_at,e.verified_until,(SELECT valid_until FROM feedback_maintenance WHERE singleton=1)) expires
    FROM feedback_edition e JOIN feedback_snapshot s ON s.edition_uid=e.edition_uid AND s.snapshot_version=e.current_snapshot
    WHERE ${editionOpen} ORDER BY s.year,s.master_row LIMIT ${FEEDBACK_DISCOVERY_MAX+1})`,
    now,now,now,now,now,day(now),now,now,now).first<{items:string;expires:number|null;n:number}>();
  if(!r||r.n>FEEDBACK_DISCOVERY_MAX||!r.expires||r.expires<=now)return {items:[],validUntil:now};
  const raw:unknown=JSON.parse(r.items);if(!Array.isArray(raw))return {items:[],validUntil:now};
  const items=raw.map(parseFeedbackIdentity);if(items.some(x=>!x)||new Set(items.map(x=>x!.year+':'+x!.row)).size!==items.length)return {items:[],validUntil:now};
  return {items:items as FeedbackIdentity[],validUntil:Math.min(r.expires,now+300)};
 }
 async catalog(year:number,row:number,date:string,title:string,place:string,region:string,now:number){
  const source=parseFeedbackIdentity({year,row,date,title,place,region});if(!source)return null;
  // One SQLite statement: identity, state, disciplines and released cohort share a snapshot.
  const e=await this.q(`WITH target AS (${identityCandidates}), one AS (
    SELECT e.*,s.year,s.master_row,s.title,s.event_date,s.event_place,s.event_region,s.snapshot_version,s.sealed
    FROM target m JOIN feedback_edition e ON e.edition_uid=m.edition_uid JOIN feedback_snapshot s ON s.edition_uid=m.edition_uid AND s.snapshot_version=m.snapshot_version WHERE (SELECT COUNT(*) FROM target)=1)
  SELECT e.edition_uid,e.snapshot_version,e.year,e.state,e.event_date,
   CASE WHEN ?=1 AND ${editionOpen} THEN 1 ELSE 0 END AS open,
   CASE WHEN e.event_date>=? AND e.completed_at>? THEN 1 ELSE 0 END AS future,
   CASE WHEN ?=1 AND ${editionOpen} THEN (SELECT json_group_array(json_object('id',course_uid,'sl',label_sl,'en',label_en)) FROM
     (SELECT * FROM feedback_course c WHERE c.edition_uid=e.edition_uid AND c.snapshot_version=e.snapshot_version ORDER BY course_uid LIMIT 100)) ELSE '[]' END AS courses,
   CASE WHEN ?=1 AND e.state='closed' AND e.closes_at<=? AND e.completed_at<=? AND e.verified_at>=e.completed_at AND e.event_date<? AND EXISTS(
     SELECT 1 FROM feedback_release r WHERE r.edition_uid=e.edition_uid AND r.snapshot_version=e.snapshot_version AND r.data_version=e.data_version
     AND r.method_version=? AND r.policy_version=? AND r.published_at<=? AND r.valid_until>? AND r.valid_until<=e.verified_until AND ${invalidCohort('r.published_at')})
   AND NOT EXISTS(SELECT 1 FROM feedback_entry f WHERE f.edition_uid=e.edition_uid AND f.snapshot_version=e.snapshot_version AND f.state='accepted' AND f.expires_at<=?)
   THEN (SELECT json_object('n',COUNT(*),'yes',COALESCE(SUM(CASE WHEN f.answer='yes' THEN 1 ELSE 0 END),0),${countsSql}) FROM feedback_entry f
     WHERE f.edition_uid=e.edition_uid AND f.snapshot_version=e.snapshot_version AND f.state='accepted' AND f.policy_version=? AND f.expires_at>?) END AS counts
   FROM one e JOIN feedback_snapshot s ON s.edition_uid=e.edition_uid AND s.snapshot_version=e.snapshot_version`,
   ...identityArgs(source,now),
   +this.collecting,now,now,now,now,now,day(now),now,now,now,day(now),now,
   +this.collecting,now,now,now,now,now,day(now),now,now,now,
   +this.summaries,now,now,day(now),FEEDBACK_METHOD_VERSION,FEEDBACK_POLICY_VERSION,now,now,now,FEEDBACK_POLICY_VERSION,now
  ).first<{edition_uid:string;snapshot_version:string;year:number;state:string;event_date:string;open:number;future:number;courses:string;counts:string|null}>();
  if(!e)return null;
  let summary=null;
  if(e.counts)try{const raw=JSON.parse(e.counts);const c:FeedbackCounts={n:raw.n,yes:raw.yes,strength:{},improve:{}};for(const k of FEEDBACK_TOPICS){c.strength[k]=raw['s_'+k]??0;c.improve[k]=raw['i_'+k]??0;}summary=makeFeedbackSummary(c);}catch{/* an invalid projection must never take down collection */}
  return {edition:e.edition_uid,snapshotVersion:e.snapshot_version,year,date,title,open:!!e.open,courses:JSON.parse(e.courses||'[]'),summary,priorAllowed:!!e.future&&this.summaries,...(this.uxSchemaReady&&this.uxApproved?{quickForm:true}:{})};
 }
 async mine(owner:string,sessionHash:string,now:number,edition:string|null=null,after=''):Promise<MinePage|null>{
  const r=await this.q(`SELECT COALESCE(a.create_epoch,0) epoch,COALESCE(a.data_version,0) version,
   (SELECT json_group_array(json_object('edition',f.edition_uid,'snapshotVersion',f.snapshot_version,'year',s.year,'row',s.master_row,'title',s.title,'date',s.event_date,'place',s.event_place,'region',s.event_region,
   'course',f.course_uid,'courseSL',c.label_sl,'courseEN',c.label_en,'answer',f.answer,'strength',${this.uxSchemaReady?'COALESCE(f.strength_detail,f.strength)':'f.strength'},'improve',${this.uxSchemaReady?'COALESCE(f.improve_detail,f.improve)':'f.improve'},${this.uxSchemaReady?"'futureUse',f.future_use,":""}
   'state',CASE WHEN e.current_snapshot IS NOT f.snapshot_version THEN 'archived' ELSE f.state END,${this.adminNoticeReady?"'adminNotice',f.admin_notice,":""}'revision',f.revision,'generation',f.generation,'createdAt',f.created_at,'updatedAt',f.updated_at,'expiresAt',f.expires_at,'policyVersion',f.policy_version,'evidence',f.evidence))
   FROM (SELECT * FROM feedback_entry WHERE account_id=? AND (? IS NULL OR edition_uid=?) AND edition_uid>? AND expires_at>? ORDER BY edition_uid LIMIT 101) f
   JOIN feedback_snapshot s ON s.edition_uid=f.edition_uid AND s.snapshot_version=f.snapshot_version
   JOIN feedback_edition e ON e.edition_uid=f.edition_uid
   LEFT JOIN feedback_course c ON c.edition_uid=f.edition_uid AND c.snapshot_version=f.snapshot_version AND c.course_uid=f.course_uid) value
   FROM runner_accounts u LEFT JOIN feedback_actor a USING(account_id) WHERE u.account_id=? AND ${existsSession}`,
   owner,edition,edition,after,now,owner,sessionHash,owner,now).first<{epoch:number;version:number;value:string}>();
  if(!r)return null;
  const items=JSON.parse(r.value??'[]') as {edition:string}[];
  const more=items.length>100;return{items:items.slice(0,100),createEpoch:r.epoch,version:r.version,next:more?items[99].edition:null};
 }
 // Detect catalogue transitions during a multi-page export, not just changes to the owner's answers.
 // The edition data_version is monotone, so changing and restoring a snapshot still invalidates the export.
 private async exportStamp(owner:string,sessionHash:string,now:number){
  return this.q(`SELECT COALESCE(a.data_version,0) version,
   (SELECT json_group_array(json_object('edition',x.edition_uid,'version',x.data_version)) FROM
    (SELECT e.edition_uid,e.data_version FROM feedback_entry f JOIN feedback_edition e USING(edition_uid)
      WHERE f.account_id=? AND f.expires_at>? ORDER BY e.edition_uid) x) catalogue
    FROM runner_accounts u LEFT JOIN feedback_actor a USING(account_id) WHERE u.account_id=? AND ${existsSession}`,
   owner,now,owner,sessionHash,owner,now).first<{version:number;catalogue:string}>();
 }
 async exportMine(owner:string,sessionHash:string,now:number){
  const before=await this.exportStamp(owner,sessionHash,now);if(!before)throw new FeedbackExportConflict('account changed');
  let after='',version:number|undefined;const items:unknown[]=[];
  for(let page=0;page<31;page++){
   const r=await this.mine(owner,sessionHash,now,null,after);if(!r||version!==undefined&&version!==r.version)throw new FeedbackExportConflict('account changed');
   version=r.version;items.push(...r.items);if(!r.next){const final=await this.exportStamp(owner,sessionHash,now);if(!final||final.version!==before.version||final.catalogue!==before.catalogue)throw new FeedbackExportConflict('account changed');return items;}after=r.next;
  }
  throw new FeedbackExportLimit('export requires bounded review');
 }
 async save(owner:string,sessionHash:string,x:FeedbackEntryInput,now:number):Promise<Mutation|'closed'|'conflict'>{
  if(!this.collecting)return 'closed';
  const quick=x.futureUse===FEEDBACK_FUTURE_USE_VERSION;
  if(quick&&(!this.uxSchemaReady||!this.uxApproved))return 'closed';
  if(this.uxSchemaReady&&this.uxApproved&&x.revision===0&&!quick)return 'conflict';
  const strength=quick?null:x.strength,improve=quick?null:x.improve;
  const extra=quick?[x.strength,x.improve]:[null,null];
  const openParams=[now,now,now,now,now,day(now),now,now,now];
  const epochCheck='COALESCE((SELECT create_epoch FROM feedback_actor WHERE account_id=?),0)=?';
  let changed:Mutation|null;
  if(x.revision===0){
   changed=await this.q(`INSERT INTO feedback_entry(edition_uid,snapshot_version,account_id,course_uid,answer,strength,improve,policy_version,generation,revision,created_at,updated_at,expires_at${this.adminNoticeReady?',admin_notice':''}${this.uxSchemaReady?',future_use,strength_detail,improve_detail':''})
    SELECT e.edition_uid,s.snapshot_version,?,?,?,?,?,?,?,1,?,?,?${this.adminNoticeReady?',?':''}${this.uxSchemaReady?',?,?,?':''} FROM feedback_edition e JOIN feedback_snapshot s ON s.edition_uid=e.edition_uid AND s.snapshot_version=e.current_snapshot
    WHERE e.edition_uid=? AND s.snapshot_version=? AND ${editionOpen} AND ${sourceCheck} AND ${courseCheck} AND ${existsSession} AND ${epochCheck}
    ON CONFLICT(edition_uid,account_id) DO NOTHING RETURNING edition_uid edition,generation,revision`,
    owner,x.course,x.answer,strength,improve,x.policyVersion,crypto.randomUUID(),now,now,now+retention,...(this.adminNoticeReady?[this.adminNoticeApproved?x.adminNotice??null:null]:[]),...(this.uxSchemaReady?[x.futureUse??null,...extra]:[]),x.edition,x.snapshotVersion,...openParams,...identityArgs(x.source,now),x.course,x.course,sessionHash,owner,now,owner,x.createEpoch).first<Mutation>();
  }else{
   changed=await this.q(`UPDATE feedback_entry SET course_uid=?,answer=?,strength=?,improve=?${this.uxSchemaReady?',strength_detail=?,improve_detail=?':''},revision=revision+1,updated_at=?
    WHERE edition_uid=? AND snapshot_version=? AND account_id=? AND generation=? AND revision=? AND state='accepted' AND expires_at>? AND policy_version=?${this.uxSchemaReady?' AND future_use IS ?':''} AND ${existsSession}
    AND EXISTS(SELECT 1 FROM feedback_edition e JOIN feedback_snapshot s ON s.edition_uid=e.edition_uid AND s.snapshot_version=e.current_snapshot WHERE e.edition_uid=feedback_entry.edition_uid AND s.snapshot_version=feedback_entry.snapshot_version AND ${editionOpen} AND ${sourceCheck} AND ${courseCheck})
    RETURNING edition_uid edition,generation,revision`,x.course,x.answer,strength,improve,...(this.uxSchemaReady?extra:[]),now,x.edition,x.snapshotVersion,owner,x.generation,x.revision,now,x.policyVersion,...(this.uxSchemaReady?[x.futureUse??null]:[]),sessionHash,owner,now,...openParams,...identityArgs(x.source,now),x.course,x.course).first<Mutation>();
  }
  if(changed)return changed;
  // Retry only for the same currently valid response/intent, in one statement; NEVER recreate after an epoch changes.
  const prev=await this.q(`SELECT f.edition_uid edition,f.generation,f.revision FROM feedback_entry f JOIN feedback_edition e USING(edition_uid)
   JOIN feedback_snapshot s ON s.edition_uid=e.edition_uid AND s.snapshot_version=e.current_snapshot
   WHERE f.account_id=? AND f.edition_uid=? AND f.snapshot_version=? AND s.snapshot_version=f.snapshot_version AND f.revision=? AND f.state='accepted' AND f.expires_at>?
   AND f.course_uid IS ? AND f.answer=? AND f.strength IS ? AND f.improve IS ? AND f.policy_version=?${this.uxSchemaReady?' AND f.future_use IS ? AND f.strength_detail IS ? AND f.improve_detail IS ?':''} AND ${editionOpen} AND ${sourceCheck} AND ${existsSession}
   AND ((?=0 AND ${epochCheck}) OR (?<>0 AND f.generation=?))`,owner,x.edition,x.snapshotVersion,x.revision+1,now,x.course,x.answer,strength,improve,x.policyVersion,...(this.uxSchemaReady?[x.futureUse??null,...extra]:[]),...openParams,...identityArgs(x.source,now),sessionHash,owner,now,x.revision,owner,x.createEpoch,x.revision,x.generation).first<Mutation>();
  return prev||'conflict';
 }
 async withdraw(owner:string,sessionHash:string,x:FeedbackWithdrawal,now:number){
  const r=await this.q('DELETE FROM feedback_entry WHERE edition_uid=? AND account_id=? AND generation=? AND revision=? AND '+existsSession+' RETURNING revision',x.edition,owner,x.generation,x.revision,sessionHash,owner,now).first<{revision:number}>();
  if(r)return 'ok' as const;
  const active=await this.q('SELECT 1 active FROM runner_sessions WHERE token_hash=? AND account_id=? AND expires_at>? AND NOT EXISTS(SELECT 1 FROM feedback_entry WHERE account_id=? AND edition_uid=?)',sessionHash,owner,now,owner,x.edition).first<{active:number}>();
  return active?'ok' as const:'conflict' as const;
 }
 // Internal, synthetic review only; no public/admin approval endpoint. No manually supplied counts.
 async approveRelease(edition:string,snapshotVersion:string,expectedVersion:number,now:number){
  if(!this.summaries)return null;
  return this.q(`INSERT INTO feedback_release(edition_uid,snapshot_version,data_version,method_version,policy_version,published_at,valid_until)
   SELECT e.edition_uid,s.snapshot_version,e.data_version,?,?,?,MIN(e.verified_until,MIN(f.expires_at))
   FROM feedback_edition e JOIN feedback_snapshot s ON s.edition_uid=e.edition_uid AND s.snapshot_version=e.current_snapshot
   JOIN feedback_entry f ON f.edition_uid=e.edition_uid AND f.snapshot_version=s.snapshot_version
   WHERE e.edition_uid=? AND s.snapshot_version=? AND e.data_version=? AND e.state='closed' AND e.closes_at<=? AND e.completed_at<=? AND e.verified_at>=e.completed_at AND e.verified_at<=? AND e.verified_until>? AND s.event_date<? AND s.sealed=1 AND f.state='accepted' AND f.policy_version=? AND f.expires_at>?
   AND ${invalidCohort('?')} AND NOT EXISTS(SELECT 1 FROM feedback_entry old WHERE old.edition_uid=e.edition_uid AND old.snapshot_version=s.snapshot_version AND old.state='accepted' AND old.expires_at<=?)
   GROUP BY e.edition_uid HAVING COUNT(*)>=20 AND SUM(f.answer='yes')>=5 AND COUNT(*)-SUM(f.answer='yes')>=5
   ON CONFLICT(edition_uid) DO NOTHING RETURNING edition_uid`,FEEDBACK_METHOD_VERSION,FEEDBACK_POLICY_VERSION,now,edition,snapshotVersion,expectedVersion,now,now,now,now,day(now),FEEDBACK_POLICY_VERSION,now,now,now).first<{edition_uid:string}>();
 }
 // No live schedule. Production activation requires approved cleanup and proof.
 async cleanupExpired(now:number){return this.q('DELETE FROM feedback_entry WHERE (edition_uid,account_id) IN (SELECT edition_uid,account_id FROM feedback_entry WHERE expires_at<=? ORDER BY expires_at,edition_uid,account_id LIMIT 100)',now).run();}
 // Internal operator only. Lease rotates before any reads/deletes, then opens collection only after all due rows are gone.
 // User withdrawal/export and account functions never depend on the lease. No endpoint or scheduler.
 async maintain(now:number){
  if(!Number.isSafeInteger(now)||now<1)throw Error('invalid maintenance time');
  const id=crypto.randomUUID();
  const hold=await this.q("UPDATE feedback_maintenance SET state='hold',run_id=?,checked_at=?,valid_until=? WHERE singleton=1 AND checked_at<=? RETURNING run_id",id,now,now,now).first<{run_id:string}>();
  if(hold?.run_id!==id)throw Error('maintenance lease unavailable');
  const pending=async()=>this.q('SELECT COUNT(*) AS n FROM feedback_entry WHERE expires_at<=?',now).first<{n:number}>();
  let before=0,remaining=0,batches=0;
  try{
   const first=await pending();if(!first)throw Error('maintenance count unavailable');before=remaining=first.n;
   while(remaining>0&&batches<3){
    // Token in the DELETE is essential if overlapping operators rotate the hold.
    await this.q("DELETE FROM feedback_entry WHERE (edition_uid,account_id) IN (SELECT edition_uid,account_id FROM feedback_entry WHERE expires_at<=? ORDER BY expires_at,edition_uid,account_id LIMIT 100) AND EXISTS(SELECT 1 FROM feedback_maintenance WHERE singleton=1 AND state='hold' AND run_id=?)",now,id).run();
    const next=await pending();if(!next||next.n>=remaining||remaining-next.n>100)throw Error('maintenance purge mismatch');remaining=next.n;batches++;
   }
   if(remaining>0)return {status:'HOLD_COLLECTION_BACKLOG',before,remaining,batches};
   // Anonymous counters share the existing verified daily maintenance, no new schedule.
   await this.q("DELETE FROM runner_public_daily WHERE kind IN ('public:feedback_submitted','public:feedback_impressions','public:feedback_clicks') AND day<? AND EXISTS(SELECT 1 FROM feedback_maintenance WHERE singleton=1 AND state='hold' AND run_id=?)",Math.floor(now/86400)-90,id).run();
   const ready=await this.q("UPDATE feedback_maintenance SET state='ready',valid_until=? WHERE singleton=1 AND run_id=? AND state='hold' AND NOT EXISTS(SELECT 1 FROM feedback_entry WHERE expires_at<=?) RETURNING run_id",now+86400,id,now).first<{run_id:string}>();
   if(ready?.run_id!==id)return {status:'HOLD_COLLECTION_CONFLICT',before,remaining,batches};
   return {status:'READY',before,remaining,batches};
  }catch{
   // The durable hold was committed before processing. A lost token must not alter another operator's lease.
   try{await this.q("UPDATE feedback_maintenance SET state='hold',valid_until=checked_at WHERE singleton=1 AND run_id=?",id).run();}catch{/* requests still require a nonexpired ready lease and no expired rows */}
   return {status:'HOLD_COLLECTION_ERROR',before,remaining,batches};
  }
 }

}
