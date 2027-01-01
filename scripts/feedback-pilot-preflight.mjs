// READ-ONLY: creates a proposed whole-event review queue from captured public results
// and authorized canonical identity records. Never produces SQL, enables flags or
// enrolls a race. Run with a fresh directory containing the documented JSON inputs.
import { readFile,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const str=v=>String(v??'').trim();
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const dayDiff=(a,b)=>(Date.parse(a+'T00:00:00Z')-Date.parse(b+'T00:00:00Z'))/86400000;
const match=(a,b)=>a.length===b.length&&a.every((x,i)=>str(x)===str(b[i]));
const sheetDate=v=>{const s=str(v);if(day(s))return s;const x=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);if(!x)return '';const d=x[3]+'-'+x[1].padStart(2,'0')+'-'+x[2].padStart(2,'0');return day(d)?d:'';};
const https=v=>{try{return new URL(v).protocol==='https:'}catch{return false;}};
const resultIdentity=x=>[str(x.edition.year),str(x.edition.row),str(x.edition.date),str(x.edition.name),str(x.edition.place)];
export function prepareQueue({asOf,masters,identity:ids,results,probes={}}){
 if(!day(asOf)||!Array.isArray(results)||!ids||!Array.isArray(ids.publicIdentity)||!Array.isArray(ids.publicIds)||!Array.isArray(ids.registry)||ids.publicIdentity.length!==ids.publicIds.length)throw Error('invalid or inconsistent input');
 const i=ids.publicIdentity,p=ids.publicIds,r=ids.registry;
 if(!match(i[0],['Datum','Prireditev','Kraj','Regija'])||!match(p[0],['race_key','race_id','edition_year','edition_id'])||!match(r[0].slice(0,2),['race_key','race_id']))throw Error('identity headings changed');
 const pub=i.slice(1).map((x,n)=>({date:sheetDate(x[0]),title:str(x[1]),place:str(x[2]),region:str(x[3]),key:str(p[n+1][0]),raceId:str(p[n+1][1]),year:str(p[n+1][2]),editionId:str(p[n+1][3])}));
 const reg=r.slice(1).map(x=>({key:str(x[0]),raceId:str(x[1]),alias:str(x[3])}));
 const rows=[];
 for(const result of results){
  const [year,row,date,title,place]=resultIdentity(result);const reasons=[],hold=[];
  const m=(masters[year]||[]).filter(x=>str(x.row)===row);const master=m.length===1?m[0]:null;let registry=null;
  if(!day(date)||date>=asOf||date.slice(0,4)!==year||!/^\d+$/.test(row)||Number(row)<2)reasons.push('DATE_OR_ROW_INVALID');
  if(results.filter(x=>str(x.edition.year)===year&&str(x.edition.row)===row).length!==1)reasons.push('DUPLICATE_RESULT_BINDING');
  if(!master||!match([master.datum,master.naziv_prireditve,master.kraj],[date,title,place]))reasons.push('MASTER_IDENTITY_MISMATCH');
  if(master&&(!str(master.regija)||str(master.status_dogodka).toLowerCase()!=='potrjeno'||str(master.vidno_v_javnem_koledarju).toUpperCase()!=='DA'))reasons.push('MASTER_NOT_CONFIRMED_VISIBLE');
  if(master){
   const pm=pub.filter(x=>match([x.date,x.title,x.place,x.region],[date,title,place,master.regija]));
   if(pm.length!==1)reasons.push('PUBLIC_LS_IDENTITY_MISMATCH');
   else{
    const x=pm[0],exact=reg.filter(y=>y.key===x.key),registryMatch=exact.length===1&&exact[0].raceId===x.raceId&&/^R\d{6}$/.test(x.raceId)&&x.year===year&&x.editionId===x.raceId+'|'+date;
    if(!registryMatch||pub.filter(y=>y.editionId===x.editionId).length!==1)reasons.push('REGISTRY_IDENTITY_UNPROVEN');else registry=x;
   }
  }
  const sources=(result.links||[]).filter(x=>https(x.url)&&https(x.sourceUrl)&&str(x.provider)).map(x=>({url:x.url,sourceUrl:x.sourceUrl,provider:x.provider,...(x.label?{label:x.label}:{}),probe:probes[x.url]||null}));
  if(!sources.length)reasons.push('NO_REVIEWED_OFFICIAL_LINK');
  if(sources.some(x=>results.filter(z=>(z.links||[]).some(l=>l.url===x.url)).length>1))hold.push('SHARED_RESULT_SOURCE_EDITION_REVIEW');
  if(!day(result.checked)||result.checked<=date||result.checked>asOf||dayDiff(asOf,result.checked)>14)hold.push('RESULT_PROOF_RECHECK_NEEDED');
  if(sources.length&&!sources.some(x=>x.probe?.status>=200&&x.probe?.status<300&&x.probe?.https===true))hold.push('LINK_HEADERS_UNCONFIRMED');
  // Never infer adult participation or final completion from a distance, a registration link or elapsed time alone.
  const notes=str(master?.opombe_javne??'');
  const text=title.normalize('NFKC').toLocaleLowerCase('sl-SI');
  const youthScope=/(?:prvenstvo|tekmovanje)[^.;|]{0,50}(?:pionir|mladinsk|šolsk|otrošk)|(?:izključno|samo)\s+(?:za\s+)?(?:pionir|mladinsk|šolsk|otrošk|predšol)|(?:prvenstvo|tekmovanje)\s+(?:u\s?1[246])/iu.test(notes);
  if(/šolsk|otrošk|mladinsk|pionir|vrtec|predšol|u\s?1[246]/iu.test(text)||youthScope)hold.push('AGE_OR_YOUTH_EDITION_REVIEW');
  if(/večdnev|več.dnev|dvodnev|tri[d-]?dnev|\b[234567]\s*[-–]?\s*dnev|\b[234567]\s*dni\b|\d{1,2}\.\s*[-–]\s*\d{1,2}\.|\b24\s*(ur|h)\b|\bbackyard\b/i.test(title+' '+notes))hold.push('MULTIDAY_OR_LONG_EVENT_FINALITY_REVIEW');
  const status=reasons.length?'BLOCK':hold.length?'REVIEW':'CANDIDATE_WHOLE_EVENT';
  rows.push({year,row,date,title,place,region:str(master?.regija),raceId:registry?.raceId||null,registryKey:registry?.key||null,legacyEditionId:registry?.editionId||null,reviewedResultOn:result.checked,sources,mode:'whole_event_only',status,reasons:[...reasons,...hold],approval:'NOT_ENROLLED',completedAt:null,verifiedAt:null,editionUid:null});
 }
 const collisions=new Map();
 for(const x of rows)if(x.legacyEditionId){const a=collisions.get(x.legacyEditionId)||[];a.push(x);collisions.set(x.legacyEditionId,a);}
 for(const a of collisions.values())if(a.length>1)for(const x of a){x.status='BLOCK';x.reasons.push('DUPLICATE_EDITION_ID');}
 const offered=rows.filter(x=>x.status==='CANDIDATE_WHOLE_EVENT');
 const coverage={results:rows.length,candidate:offered.length,review:rows.filter(x=>x.status==='REVIEW').length,blocked:rows.filter(x=>x.status==='BLOCK').length,enrolled:0};
 return{asOf,policy:'preflight-only; prior reviewed results and reachability are evidence leads, not automatic proof of final adult participation; controller reviews exact edition, final result scope and completion evidence before enrollment; no discipline IDs inferred',coverage,rows};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const [dir,asOf]=process.argv.slice(2);if(!dir||!day(asOf))throw Error('Usage: node scripts/feedback-pilot-preflight.mjs <captured-inputs-dir> YYYY-MM-DD');
 const read=async n=>JSON.parse(await readFile(join(dir,n),'utf8'));
 const masters={'2026':(await read('master-2026.json')).data,'2027':(await read('master-2027.json')).data};
 const out=prepareQueue({asOf,masters,identity:await read('registry-readonly.json'),results:await read('official-results.json'),probes:await read('link-probes.json')});
 await writeFile(join(dir,'feedback-eligibility-review.json'),JSON.stringify(out,null,2)+'\n');
 console.log(JSON.stringify(out.coverage));
}
