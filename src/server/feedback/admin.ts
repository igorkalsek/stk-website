import {FEEDBACK_POLICY_VERSION, FEEDBACK_ADMIN_NOTICE_VERSION, isAnswer, isTopic, isFeedbackId, rev} from '../../feedback/contract.js';
import {parseRunnerDisplayName} from '../../account/runner-profile-contract.js';
import {PUBLIC_POLICY_VERSION} from '../../account/account-public-config.js';
import type {PublicAccountEnv} from '../account/public-account.js';
import {FeedbackStore} from './store.js';
const kinds=['impressions','clicks','submitted'] as const;
type Kind=typeof kinds[number];
const empty=()=>({impressions:0,clicks:0,submitted:0});
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
export async function feedbackAdminRead(env:PublicAccountEnv,offset:number,now:number) {
 const db=env.STK_RUNNER_PUBLIC_DB;
 if(!db||env.STK_FEEDBACK_STORAGE_READY!=='true'||env.STK_FEEDBACK_ADMIN_SCHEMA_READY!=='true'||env.STK_FEEDBACK_ADMIN_POLICY_APPROVED!==FEEDBACK_ADMIN_NOTICE_VERSION)throw Error('admin unavailable');
 // All reads are private and bounded. Old feedback has no notice marker: never join a name/reference.
 // No raw IDs, contact data, session material, personal times, IP, or other account information.
 const quick=env.STK_FEEDBACK_UX_SCHEMA_READY==='true';
 const entries=await db.prepare(`SELECT json_group_array(json_object(
 'edition',edition,'year',year,'row',row,'title',title,'date',date,'displayName',displayName,'accountRef',accountRef,
 'answer',answer,'strength',strength,'improve',improve,'state',state,'createdAt',createdAt,'updatedAt',updatedAt,'expiresAt',expiresAt,'revision',revision)) rows FROM (
 SELECT f.edition_uid edition,s.year year,s.master_row row,s.title title,s.event_date date,
 CASE WHEN f.admin_notice=? AND a.policy_version=? THEN p.display_name ELSE NULL END displayName,
 CASE WHEN f.admin_notice=? AND a.policy_version=? THEN substr(a.account_id,1,8) ELSE '' END accountRef,
 f.answer answer,${quick?'COALESCE(f.strength_detail,f.strength)':'f.strength'} strength,${quick?'COALESCE(f.improve_detail,f.improve)':'f.improve'} improve,CASE WHEN e.current_snapshot IS NOT f.snapshot_version THEN 'archived' ELSE f.state END state,
 f.created_at createdAt,f.updated_at updatedAt,f.expires_at expiresAt,f.revision revision
 FROM feedback_entry f JOIN feedback_snapshot s ON s.edition_uid=f.edition_uid AND s.snapshot_version=f.snapshot_version
 JOIN feedback_edition e ON e.edition_uid=f.edition_uid JOIN runner_accounts a ON a.account_id=f.account_id LEFT JOIN runner_profiles p ON p.account_id=f.account_id
 WHERE f.expires_at>? ORDER BY f.created_at DESC,f.edition_uid,f.account_id LIMIT 51 OFFSET ?)`).bind(FEEDBACK_ADMIN_NOTICE_VERSION,PUBLIC_POLICY_VERSION,FEEDBACK_ADMIN_NOTICE_VERSION,PUBLIC_POLICY_VERSION,now,offset).first<{rows:string}>();
 const summaryRow=await db.prepare(`SELECT COUNT(*) active,COALESCE(SUM(state='accepted'),0) accepted,COALESCE(SUM(state='hold'),0) hold,COALESCE(SUM(state='rejected'),0) rejected${quick?",COALESCE(SUM(strength IS NOT NULL OR improve IS NOT NULL OR strength_detail IS NOT NULL OR improve_detail IS NOT NULL),0) detailed":''} FROM feedback_entry WHERE expires_at>?`).bind(now).first<Record<string,number>>();
 const open=(await new FeedbackStore(db,env.STK_FEEDBACK_COLLECT==='true'&&env.STK_FEEDBACK_POLICY_APPROVED===FEEDBACK_POLICY_VERSION,false).discovery(now)).items.length;
 if(!entries||!summaryRow||!Object.values(summaryRow).every(count)||summaryRow.active!==summaryRow.accepted+summaryRow.hold+summaryRow.rejected)throw Error('invalid summary');
 const rows=JSON.parse(entries.rows||'[]') as Record<string,unknown>[];
 if(!Array.isArray(rows)||rows.length>51||rows.some(r=>!isFeedbackId(r.edition)||!Number.isInteger(r.year)||!Number.isInteger(r.row)||typeof r.title!=='string'||r.title.length>300||typeof r.date!=='string'||!/^20\d\d-\d\d-\d\d$/.test(r.date)||!(r.displayName===null||typeof r.displayName==='string')||typeof r.accountRef!=='string'||r.accountRef.length>8||!isAnswer(r.answer)||!(r.strength===null||isTopic(r.strength))||!(r.improve===null||isTopic(r.improve))||!['accepted','hold','rejected','archived'].includes(String(r.state))||!rev(r.createdAt)||!rev(r.updatedAt)||!rev(r.expiresAt)||r.expiresAt<=now||!rev(r.revision)||r.revision<1))throw Error('invalid rows');
 let telemetry:unknown=null;
 if(env.STK_FEEDBACK_TELEMETRY_ENABLED==='true')try{
  const day=Math.floor(now/86400);
 const q=await db.prepare("SELECT json_group_array(json_object('day',day,'kind',kind,'total',total)) rows FROM runner_public_daily WHERE day BETWEEN ? AND ? AND kind IN ('public:feedback_impressions','public:feedback_clicks','public:feedback_submitted')").bind(day-90,day).first<{rows:string}>();
 if(!q)throw Error('telemetry unavailable');
 const data=JSON.parse(q.rows||'[]') as {day:number;kind:string;total:number}[];
 if(!Array.isArray(data)||data.length>273||data.some(x=>!Number.isSafeInteger(x.day)||x.day<day-90||x.day>day||!kinds.includes(x.kind.slice('public:feedback_'.length) as Kind)||!count(x.total)))throw Error('invalid telemetry');
 const today=empty(),seven=empty(),thirty=empty();
 for(const x of data){const k=x.kind.slice('public:feedback_'.length) as Kind;if(x.day===day)today[k]+=x.total;else if(x.day>=day-30){thirty[k]+=x.total;if(x.day>=day-7)seven[k]+=x.total;}}
  telemetry={version:1,firstEventDate:data.length?new Date(Math.min(...data.map(x=>x.day))*86400000).toISOString().slice(0,10):null,utcDate:new Date(day*86400000).toISOString().slice(0,10),today,seven,thirty};
 }catch{/* An unavailable independent aggregate must never be shown as zero or hide the response review. */}
 return {status:'ready',offset,more:rows.length>50,entries:rows.slice(0,50).map(r=>({...r,displayName:parseRunnerDisplayName(r.displayName)??null})),summary:{open,...summaryRow},telemetry};
}
