// Private operator: whole-event only. No public/admin route, no automatic approval,
// no Master write and no production binding. Even a staged manifest remains REVIEW.
export const dayInLjubljana=n=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Ljubljana',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(n*1000));
const finite=n=>Number.isSafeInteger(n)&&n>0;
const dayDiff=(a,b)=>(Date.parse(a+'T00:00:00Z')-Date.parse(b+'T00:00:00Z'))/86400000;
const day=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const normalized=s=>String(s).normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
const digest=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v))))).map(b=>b.toString(16).padStart(2,'0')).join('');
const unique=(xs,label)=>{if(new Set(xs).size!==xs.length)throw Error('duplicate '+label);};
export async function prepareManifest(queue,decisions,now){
 if(!finite(now)||!queue||!Array.isArray(queue.rows)||queue.asOf!==dayInLjubljana(now)||!Array.isArray(decisions)||!decisions.length||decisions.length>307)throw Error('fresh exact queue and reviewed selection required');
 unique(decisions.map(x=>x.legacyEditionId),'review decision');
 const items=[];
 for(const a of decisions){
  const found=queue.rows.filter(r=>r.legacyEditionId===a.legacyEditionId);
  if(found.length!==1)throw Error('ambiguous edition');
  const r=found[0],source=r.sources.find(x=>x.url===a.proofUrl&&x.probe?.https===true&&x.probe.status>=200&&x.probe.status<300);
  if(r.status!=='CANDIDATE_WHOLE_EVENT'||r.approval!=='NOT_ENROLLED'||!/^R\d{6}$/.test(r.raceId)||r.legacyEditionId!==r.raceId+'|'+r.date||!day(r.date)||r.date.slice(0,4)!==String(r.year)||!/^\d+$/.test(r.row)||Number(r.row)<2||!r.title||!r.place||!r.region||!source||!day(r.reviewedResultOn)||dayDiff(queue.asOf,r.reviewedResultOn)<0||dayDiff(queue.asOf,r.reviewedResultOn)>14)throw Error('candidate is not eligible for staging');
  // Evidence and 16+ whole-event scope must be explicitly reviewed, not inferred from calendar dates.
  if(a.confirmedCompletion!==true||a.confirmedAgeScope!==true||a.confirmedDistinctEdition!==true||!finite(a.completedAt)||!finite(a.verifiedAt)||a.completedAt>a.verifiedAt||a.verifiedAt>now||now-a.verifiedAt>=14*86400||dayInLjubljana(a.completedAt)<r.date||dayInLjubljana(a.completedAt)>=queue.asOf)throw Error('fresh human-reviewed completion proof required');
  const edition='e_'+r.raceId+'_'+r.date;
  const identity={year:Number(r.year),row:Number(r.row),date:r.date,title:r.title,place:r.place,region:r.region};
  const snapshot='s_'+(await digest(identity)).slice(0,32);
  items.push({edition,raceId:r.raceId,legacyEditionId:r.legacyEditionId,snapshot,identity,proofUrl:a.proofUrl,completedAt:a.completedAt,verifiedAt:a.verifiedAt,verifiedUntil:a.verifiedAt+14*86400,mode:'whole_event_only'});
 }
 unique(items.map(x=>x.edition),'canonical UID');unique(items.map(x=>x.identity.year+':'+x.identity.row),'Master row');
 unique(items.map(x=>[x.identity.date,normalized(x.identity.title),normalized(x.identity.place)].join('|')),'physical edition identity');
 unique(items.map(x=>x.proofUrl),'result scope');
 items.sort((a,b)=>a.edition.localeCompare(b.edition));
 const manifest={asOf:queue.asOf,generatedAt:now,items};
 return {manifest,digest:await digest(manifest),status:'REVIEW_ONLY'};
}
export async function stageManifest(db,packet,approvedDigest,now){
 // Approval is the externally recorded digest of the exact reviewed manifest, not an inferred permission.
 // All staged rows remain REVIEW. No activation/lease change, no existing edition update.
 const m=packet?.manifest;
 if(!m||packet.status!=='REVIEW_ONLY'||approvedDigest!==packet.digest||approvedDigest!==await digest(m)||!finite(now)||m.asOf!==dayInLjubljana(now)||now<m.generatedAt||now-m.generatedAt>86400||!m.items.length||m.items.length>307||typeof db.batch!=='function')throw Error('exact current manifest approval and batch binding required');
 unique(m.items.map(x=>x.edition),'UID');unique(m.items.map(x=>x.legacyEditionId),'edition');
 unique(m.items.map(x=>x.identity.year+':'+x.identity.row),'Master row');
 unique(m.items.map(x=>[x.identity.date,normalized(x.identity.title),normalized(x.identity.place)].join('|')),'physical identity');
 unique(m.items.map(x=>x.proofUrl),'proof scope');
 const q=(sql,...args)=>db.prepare(sql).bind(...args);
 // Read all selected keys before any writes. Existing nonidentical UID/date/row is a hard stop, not an alias.
 for(const x of m.items){
  if(x.mode!=='whole_event_only'||!/^R\d{6}$/.test(x.raceId)||!day(x.identity.date)||x.identity.date.slice(0,4)!==String(x.identity.year)||!Number.isInteger(x.identity.row)||x.identity.row<2||!x.identity.title||!x.identity.place||!x.identity.region||x.edition!=='e_'+x.raceId+'_'+x.identity.date||x.legacyEditionId!==x.raceId+'|'+x.identity.date||x.snapshot!=='s_'+(await digest(x.identity)).slice(0,32)||typeof x.proofUrl!=='string'||new URL(x.proofUrl).protocol!=='https:'||!finite(x.completedAt)||!finite(x.verifiedAt)||x.completedAt>x.verifiedAt||x.verifiedAt>now||x.verifiedUntil!==x.verifiedAt+14*86400||x.verifiedUntil<=now||dayInLjubljana(x.completedAt)<x.identity.date||dayInLjubljana(x.completedAt)>=m.asOf)throw Error('stale or invalid manifest item');
  const existing=await q("SELECT e.edition_uid FROM feedback_edition e LEFT JOIN feedback_snapshot s ON s.edition_uid=e.edition_uid AND s.snapshot_version=e.current_snapshot WHERE e.edition_uid=? OR (e.race_id=? AND e.canonical_date=?) OR (s.year=? AND s.master_row=?) OR (s.event_date=? AND s.title=? AND s.event_place=?) LIMIT 1",x.edition,x.raceId,x.identity.date,x.identity.year,x.identity.row,x.identity.date,x.identity.title,x.identity.place).first();
  if(existing)throw Error('existing edition requires explicit reconciliation');
 }
 let count=0;
 // Bounded batches; a failed/partial staging remains REVIEW and requires reconciliation before retry.
 for(let start=0;start<m.items.length;start+=20){
  const statements=[];
  for(const x of m.items.slice(start,start+20)){
   statements.push(q("INSERT INTO feedback_edition(edition_uid,race_id,canonical_date,opens_at,closes_at,verified_at,verified_until,proof_url,completed_at) VALUES (?,?,?,?,?,?,?,?,?)",x.edition,x.raceId,x.identity.date,now,now+1,x.verifiedAt,x.verifiedUntil,x.proofUrl,x.completedAt));
   statements.push(q("INSERT INTO feedback_snapshot(edition_uid,snapshot_version,year,master_row,title,event_date,event_place,event_region) VALUES (?,?,?,?,?,?,?,?)",x.edition,x.snapshot,x.identity.year,x.identity.row,x.identity.title,x.identity.date,x.identity.place,x.identity.region));
   statements.push(q("UPDATE feedback_snapshot SET sealed=1 WHERE edition_uid=? AND snapshot_version=?",x.edition,x.snapshot));
   statements.push(q("UPDATE feedback_edition SET current_snapshot=? WHERE edition_uid=? AND state='review'",x.snapshot,x.edition));
  }
  await db.batch(statements);
  for(const x of m.items.slice(start,start+20)){
   const r=await q("SELECT e.state,e.race_id,e.canonical_date,e.verified_at,e.verified_until,e.completed_at,e.proof_url,s.snapshot_version,s.year,s.master_row,s.event_date,s.title,s.event_place,s.event_region,s.sealed,(SELECT COUNT(*) FROM feedback_course c WHERE c.edition_uid=e.edition_uid) courses FROM feedback_edition e JOIN feedback_snapshot s ON s.edition_uid=e.edition_uid AND s.snapshot_version=e.current_snapshot WHERE e.edition_uid=?",x.edition).first();
   if(!r||r.state!=='review'||r.race_id!==x.raceId||r.canonical_date!==x.identity.date||r.verified_at!==x.verifiedAt||r.verified_until!==x.verifiedUntil||r.completed_at!==x.completedAt||r.proof_url!==x.proofUrl||r.snapshot_version!==x.snapshot||r.year!==x.identity.year||r.master_row!==x.identity.row||r.event_date!==x.identity.date||r.title!==x.identity.title||r.event_place!==x.identity.place||r.event_region!==x.identity.region||r.sealed!==1||r.courses!==0)throw Error('manifest readback mismatch');
   count++;
  }
 }
 return {status:'STAGED_REVIEW_ONLY',count,digest:approvedDigest};
}
