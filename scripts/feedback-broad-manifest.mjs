// Reviewed, operator-only expansion. No credentials, network, production binding,
// activation, renewals, auto-approval or Master mutations. Exact digest is mandatory.
import {dayInLjubljana} from './feedback-manifest.mjs';
const DAY=86400, YEAR=365*DAY, MAX=1500;
const validDate=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const integer=v=>Number.isSafeInteger(v)&&v>0;
const norm=s=>String(s).normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
const digest=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v))))).map(b=>b.toString(16).padStart(2,'0')).join('');
const unique=(xs,label)=>{if(new Set(xs).size!==xs.length)throw Error('duplicate '+label)};
const evidence=new Set(['confirmed_schedule_elapsed','editorial_result_binding','organizer_recap','organizer_stage_results','reviewed_results_with_end','reviewed_results_scoped','retrospective_corroborated','federation_recap']);
async function item(x,now,asOf,isExisting=false){
 const i=x?.identity;
 if(!i||!/^R\d{6}$/.test(x.raceId)||!validDate(i.date)||Number(i.date.slice(0,4))!==i.year||!integer(i.row)||i.row<2||i.row>999999||[i.title,i.place,i.region].some(v=>typeof v!=='string'||!v.trim()||v.length>300)||x.edition!=='e_'+x.raceId+'_'+i.date||x.legacyEditionId!==x.raceId+'|'+i.date||x.snapshot!=='s_'+(await digest(i)).slice(0,32)||typeof x.proofUrl!=='string'||!x.proofUrl.startsWith('https://')||new URL(x.proofUrl).username||new URL(x.proofUrl).password||x.mode!=='whole_event_only'||!integer(x.completedAt)||!integer(x.verifiedAt)||!integer(x.verifiedUntil)||x.completedAt>x.verifiedAt||x.verifiedAt>now||x.verifiedUntil<=x.verifiedAt||dayInLjubljana(x.completedAt)<i.date||dayInLjubljana(x.completedAt)>=asOf)throw Error('invalid canonical identity or evidence');
 if(!isExisting&&(!evidence.has(x.evidenceKind)||typeof x.evidenceScope!=='string'||x.evidenceScope.trim().length<10||x.evidenceScope.length>3000||x.completionEndDate!==dayInLjubljana(x.completedAt)||x.verifiedUntil!==x.verifiedAt+YEAR||x.verifiedUntil<=now||now-x.verifiedAt>DAY))throw Error('invalid broad evidence or freshness');
}
export async function validateBroadManifest(packet,approvedDigest,now){
 const m=packet?.manifest;
 if(!m||packet.status!=='REVIEW_ONLY'||approvedDigest!==packet.digest||approvedDigest!==await digest(m)||!integer(now)||!integer(m.generatedAt)||now<m.generatedAt||now-m.generatedAt>DAY||!validDate(m.asOf)||m.asOf!==dayInLjubljana(m.generatedAt)||!String(m.proposalPolicy).startsWith('whole-event-private-expansion-v2;')||!Array.isArray(m.existingUnchanged)||!Array.isArray(m.items)||!m.items.length||m.existingUnchanged.length+m.items.length>MAX)throw Error('exact current reviewed expansion approval required');
 const all=[...m.existingUnchanged,...m.items];
 unique(all.map(x=>x.edition),'canonical UID');unique(all.map(x=>x.legacyEditionId),'race/date');
 unique(all.map(x=>x.identity.year+':'+x.identity.row),'Master row');
 unique(all.map(x=>[x.identity.date,norm(x.identity.title),norm(x.identity.place)].join('|')),'physical edition');
 // Multiple races may share an official event page only with individually reviewed,
 // precise scope and distinct canonical identities. No guessed age/distance.
 for(const x of m.existingUnchanged)await item(x,now,m.asOf,true);
 for(const x of m.items)await item(x,now,m.asOf);
 for(const x of m.items){const shared=all.filter(y=>y.proofUrl===x.proofUrl);if(shared.length>1&&typeof x.evidenceScope!=='string')throw Error('shared proof requires explicit scope');}
 return m;
}
export async function stageBroadManifest(db,packet,approvedDigest,now){
 const m=await validateBroadManifest(packet,approvedDigest,now);
 if(!db?.prepare||typeof db.batch!=='function')throw Error('isolated or separately authorised exact database binding required');
 const q=(sql,...args)=>db.prepare(sql).bind(...args);
 const read=async(x)=>q("SELECT e.state,e.race_id,e.canonical_date,e.verified_at,e.verified_until,e.completed_at,e.proof_url,s.snapshot_version,s.year,s.master_row,s.event_date,s.title,s.event_place,s.event_region,s.sealed,(SELECT COUNT(*) FROM feedback_course c WHERE c.edition_uid=e.edition_uid) courses FROM feedback_edition e JOIN feedback_snapshot s ON s.edition_uid=e.edition_uid AND s.snapshot_version=e.current_snapshot WHERE e.edition_uid=?",x.edition).first();
 const same=(r,x,state)=>!!r&&r.state===state&&r.race_id===x.raceId&&r.canonical_date===x.identity.date&&r.verified_at===x.verifiedAt&&r.verified_until===x.verifiedUntil&&r.completed_at===x.completedAt&&r.proof_url===x.proofUrl&&r.snapshot_version===x.snapshot&&r.year===x.identity.year&&r.master_row===x.identity.row&&r.event_date===x.identity.date&&r.title===x.identity.title&&r.event_place===x.identity.place&&r.event_region===x.identity.region&&r.sealed===1&&r.courses===0;
 // Do not renew, close, reopen or change approved existing identities.
 const existingOpen=await q("SELECT COUNT(*) n FROM feedback_edition WHERE state='open'").first();if(existingOpen?.n!==m.existingUnchanged.length)throw Error('existing roster differs');
 for(const x of m.existingUnchanged)if(!same(await read(x),x,'open'))throw Error('existing approved roster mismatch');
 for(const x of m.items){const duplicate=await q("SELECT e.edition_uid FROM feedback_edition e LEFT JOIN feedback_snapshot s ON s.edition_uid=e.edition_uid AND s.snapshot_version=e.current_snapshot WHERE e.edition_uid=? OR (e.race_id=? AND e.canonical_date=?) OR (s.year=? AND s.master_row=?) OR (s.event_date=? AND s.title=? AND s.event_place=?) LIMIT 1",x.edition,x.raceId,x.identity.date,x.identity.year,x.identity.row,x.identity.date,x.identity.title,x.identity.place).first();if(duplicate)throw Error('existing edition requires explicit reconciliation');}
 let count=0;
 for(let start=0;start<m.items.length;start+=20){
  const batch=m.items.slice(start,start+20),statements=[];
  for(const x of batch){
   statements.push(q("INSERT INTO feedback_edition(edition_uid,race_id,canonical_date,opens_at,closes_at,verified_at,verified_until,proof_url,completed_at) VALUES (?,?,?,?,?,?,?,?,?)",x.edition,x.raceId,x.identity.date,now,now+1,x.verifiedAt,x.verifiedUntil,x.proofUrl,x.completedAt));
   statements.push(q("INSERT INTO feedback_snapshot(edition_uid,snapshot_version,year,master_row,title,event_date,event_place,event_region) VALUES (?,?,?,?,?,?,?,?)",x.edition,x.snapshot,x.identity.year,x.identity.row,x.identity.title,x.identity.date,x.identity.place,x.identity.region));
   statements.push(q("UPDATE feedback_snapshot SET sealed=1 WHERE edition_uid=? AND snapshot_version=?",x.edition,x.snapshot));
   statements.push(q("UPDATE feedback_edition SET current_snapshot=? WHERE edition_uid=? AND state='review'",x.snapshot,x.edition));
  }
  await db.batch(statements);for(const x of batch){if(!same(await read(x),x,'review'))throw Error('manifest readback mismatch');count++;}
 }
 for(const x of m.existingUnchanged)if(!same(await read(x),x,'open'))throw Error('existing approved roster mismatch after staging');
 return {status:'STAGED_REVIEW_ONLY',count,existingUnchanged:m.existingUnchanged.length,digest:approvedDigest};
}
