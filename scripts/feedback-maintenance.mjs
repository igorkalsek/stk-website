// Operator planning and synthetic rehearsal only; no network, credentials, production
// binding, scheduler or production database access. A matching recovery comparison
// is a necessary diagnostic, not authorization to restore/reopen a real database.
import { createHash } from 'node:crypto';
const TABLES=['runner_accounts','runner_sessions','runner_oauth_pending','runner_public_rate','runner_public_daily','runner_profiles','runner_account_identity','feedback_edition','feedback_maintenance','feedback_snapshot','feedback_course','feedback_alias','feedback_actor','feedback_entry','feedback_release'];
const EMAIL_TABLES=['runner_email_identities','runner_email_google_proof','runner_email_pending','runner_email_session_proof','runner_email_maintenance','runner_email_recovery'];
const DIRECTORY_TABLES=['runner_directory_notice'];
const seconds=x=>Number.isSafeInteger(x)&&x>=0;
export const retentionSql={
 audit:'SELECT COUNT(*) AS expired, MIN(expires_at) AS oldest FROM feedback_entry WHERE expires_at<=?',
 deleteBatch:'DELETE FROM feedback_entry WHERE (edition_uid,account_id) IN (SELECT edition_uid,account_id FROM feedback_entry WHERE expires_at<=? ORDER BY expires_at,edition_uid,account_id LIMIT 100)',
 active:'SELECT COUNT(*) AS active FROM feedback_entry WHERE expires_at>?'
};
export function rehearseRetention(db,now,maxBatches=3){
 if(!seconds(now)||!Number.isInteger(maxBatches)||maxBatches<1||maxBatches>3)throw Error('bounded retention parameters required');
 const count=()=>db.prepare(retentionSql.audit).get(now);
 const before=count(),active=db.prepare(retentionSql.active).get(now).active;let batches=0,after=before;
 while(after.expired>0&&batches<maxBatches){db.prepare(retentionSql.deleteBatch).run(now);batches++;const next=count();if(next.expired>=after.expired||after.expired-next.expired>100)throw Error('purge mismatch');after=next;}
 if(db.prepare(retentionSql.active).get(now).active!==active)throw Error('active rows changed');
 return {before:before.expired,purged:before.expired-after.expired,remaining:after.expired,batches,status:after.expired?'HOLD_COLLECTION_BACKLOG':'PASS_EXPIRED_ACTIVE_ROWS_REMOVED'};
}
const sig=rows=>createHash('sha256').update(JSON.stringify(rows.map(x=>JSON.stringify(Object.entries(x).sort(([a],[b])=>a.localeCompare(b)))).sort())).digest('hex');
export function compareRecovery(candidate,current,proof){
 if(!candidate||!current||proof?.trustedCurrent!==true||proof?.frozen!==true||proof?.isolated!==true)return {status:'BLOCK_NO_TRUSTED_CURRENT_STATE',mismatches:[]};
 const mismatches=[];
 try{
  for(const name of [...TABLES,...EMAIL_TABLES,...DIRECTORY_TABLES]){
   // Compare schema plus exact logical row sets in memory. Never print rows, IDs or hashes.
   const c=candidate.prepare('PRAGMA table_info('+name+')').all(),t=current.prepare('PRAGMA table_info('+name+')').all();
   if((EMAIL_TABLES.includes(name)||DIRECTORY_TABLES.includes(name))&&!c.length&&!t.length)continue;
   if(!c.length||!t.length||sig(c)!==sig(t)){mismatches.push(name);continue;}
   if(sig(candidate.prepare('SELECT * FROM '+name).all())!==sig(current.prepare('SELECT * FROM '+name).all()))mismatches.push(name);
  }
  const names=db=>db.prepare("SELECT name,type,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND type IN ('table','index','trigger') ORDER BY name").all();
  if(sig(names(candidate))!==sig(names(current)))mismatches.push('schema');
 }catch{return{status:'BLOCK_INVALID_OR_INCOMPLETE_DATABASE',mismatches:[]};}
 return {status:mismatches.length?'BLOCK_RESTORED_STATE_DIFFERS':'MATCHED_NOT_AUTHORIZED_TO_REOPEN',mismatches};
}
