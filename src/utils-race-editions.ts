import { buildEnglishEventDetailPath, buildEventDetailPath, type PublicRaceEvent } from './utils-event-detail.js';
import { getOfficialResultLinks } from './utils-official-results.js';
import { EDITION_PAIRS } from './data/race-edition-pairs.js';

export type EditionIdentity = Pick<PublicRaceEvent,'year'|'row'|'date'|'naziv_prireditve'|'place'|'region'>;
export type EditionPair = { previous: EditionIdentity; next: EditionIdentity };
export type RelatedEditionLink = { href:string; year:string; direction:'previous'|'next'; hasResults:boolean };
const key=(event:EditionIdentity)=>event.year+':'+event.row;
const same=(a:EditionIdentity,b:EditionIdentity)=>key(a)===key(b)&&a.date===b.date&&
  a.naziv_prireditve===b.naziv_prireditve&&a.place===b.place&&a.region===b.region;
const valid=(event:EditionIdentity)=>/^202[67]$/.test(event.year)&&/^\d+$/.test(event.row)&&
  /^\d{4}-\d{2}-\d{2}$/.test(event.date)&&event.date.slice(0,4)===event.year&&
  Boolean(event.naziv_prireditve.trim()&&event.place.trim()&&event.region.trim());

/** Only reviewed public 1:1 edition pairs. Reused rows, unavailable snapshots and duplicates fail closed. */
export function resolveRelatedEditionLink(current:EditionIdentity,publicEvents:readonly PublicRaceEvent[],locale:'sl'|'en',todayIso:string,pairs:readonly EditionPair[]=EDITION_PAIRS): RelatedEditionLink | null {
  const relevant=pairs.filter(pair=>key(pair.previous)===key(current)||key(pair.next)===key(current));
  if(relevant.length!==1)return null;
  const pair=relevant[0];
  if(!valid(pair.previous)||!valid(pair.next)||pair.previous.year!=='2026'||pair.next.year!=='2027'||pair.previous.date>=pair.next.date)return null;
  // Neither endpoint may occur in a second pair, even if its identity differs.
  if(pairs.filter(p=>[p.previous,p.next].some(e=>key(e)===key(pair.previous))).length!==1||
     pairs.filter(p=>[p.previous,p.next].some(e=>key(e)===key(pair.next))).length!==1)return null;
  const from=key(current)===key(pair.previous)?pair.previous:pair.next;
  const target=from===pair.previous?pair.next:pair.previous;
  if(!same(current,from))return null;
  const matchesFrom=publicEvents.filter(event=>key(event)===key(from));
  const matchesTarget=publicEvents.filter(event=>key(event)===key(target));
  if(matchesFrom.length!==1||matchesTarget.length!==1||!same(matchesFrom[0],from)||!same(matchesTarget[0],target))return null;
  const event=matchesTarget[0];
  const direction=from===pair.previous?'next':'previous';
  const href=locale==='en'?buildEnglishEventDetailPath(event):buildEventDetailPath(event);
  return {href,year:event.year,direction,hasResults:direction==='previous'&&getOfficialResultLinks(event,todayIso).length>0};
}
