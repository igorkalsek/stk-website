/** Edition-specific, verified organizer information from the existing Additional API
 * note field. Never publish arbitrary internal notes or infer from old editions. */
export const PRACTICAL_MARKER = 'STK_PRIHOD_V1:';
export type PracticalKind = 'parking' | 'transport' | 'accommodation' | 'bib';
export type PracticalLink = { kind: PracticalKind; url: string; sl?: string; en?: string };
export type PracticalTransfer = { status: 'available' | 'limited' | 'closed' | 'not_allowed'; url: string; sl: string; en: string; fee?: string; deadline?: string; expires?: string };
export type PracticalEdition = { year: string; row: string; date: string; title: string; place: string; checked: string; transfer?: PracticalTransfer; links: PracticalLink[] };
const kinds: PracticalKind[] = ['parking','transport','accommodation','bib'];
const statuses = ['available','limited','closed','not_allowed'] as const;
const iso = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,10) === x;
const str = (x: unknown, n=300): x is string => typeof x === 'string' && !!x.trim() && x.length <= n && !/[\r\n]/.test(x);
const safeUrl = (u: unknown): u is string => {
  if (!str(u,1200)) return false;
  try {const x=new URL(u);return ['http:','https:'].includes(x.protocol)&&!x.username&&!x.password&&!/\s/.test(u);} catch{return false}
};
export function parsePracticalEdition(notes: unknown): PracticalEdition | undefined {
  if(typeof notes!=='string')return;
  const lines=notes.split(/\r?\n/).filter(l=>l.startsWith(PRACTICAL_MARKER));
  if (lines.length!==1) return;
  try {
    const x=JSON.parse(lines[0].slice(PRACTICAL_MARKER.length));
    if(!x || typeof x!=='object' || typeof x.year!=='string' || !/^20\d{2}$/.test(x.year) || typeof x.row!=='string' || !/^[1-9]\d*$/.test(x.row) || !iso(x.date) || !x.date.startsWith(x.year+'-') || !str(x.title,250) || !str(x.place,150) || !iso(x.checked)) return;
    if(!Array.isArray(x.links)||x.links.length>4) return;
    const seen=new Set<string>(); const links:PracticalLink[]=[];
    for (const l of x.links) {
      if(!l || !kinds.includes(l.kind) || seen.has(l.kind) || !safeUrl(l.url) || (l.sl!==undefined&&!str(l.sl,240)) || (l.en!==undefined&&!str(l.en,240)) || Boolean(l.sl)!==Boolean(l.en))return;
      seen.add(l.kind);links.push({kind:l.kind,url:l.url,...(l.sl?{sl:l.sl,en:l.en}:{})});
    }
    let transfer:PracticalTransfer|undefined;
    if(x.transfer!==undefined){
      const t=x.transfer;
      if(!t || !statuses.includes(t.status) || !safeUrl(t.url) || !str(t.sl,300)||!str(t.en,300)|| (t.fee!==undefined&&!str(t.fee,35)) || (t.deadline!==undefined&&!iso(t.deadline)) || (t.expires!==undefined&&!iso(t.expires)) || (t.deadline&&t.expires&&t.deadline>t.expires)) return;
      transfer={status:t.status,url:t.url,sl:t.sl,en:t.en,...(t.fee?{fee:t.fee}:{}),...(t.deadline?{deadline:t.deadline}:{}),...(t.expires?{expires:t.expires}:{})};
    }
    if(!links.length&&!transfer)return;
    return {year:x.year,row:x.row,date:x.date,title:x.title,place:x.place,checked:x.checked,links,...(transfer?{transfer}:{})};
  } catch{return}
}
export const getPracticalEdition=(event: {year?:string;row?:string;date?:string;naziv_prireditve?:string;place?:string;additionalData?:{practical?:PracticalEdition}|null}|null|undefined):PracticalEdition|undefined=>{
  const p=event?.additionalData?.practical;
  return p && p.year===event?.year && p.row===event.row && p.date===event.date && p.title===event.naziv_prireditve && p.place===event.place?p:undefined;
};
