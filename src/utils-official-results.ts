import { OFFICIAL_RESULTS } from './data/official-results.js';
import { safeHttpUrl, type PublicRaceEvent } from './utils-event-detail.js';
import { getTodayIsoInLjubljana } from './utils-date.js';
import { renderActionIcon } from './utils-action-icons.js';

export type OfficialResultLink = { url: string; provider: string; sourceUrl: string; label?: string };
export type OfficialResultsEdition = {
  edition: { year: string; row: string; date: string; name: string; place: string };
  checked: string;
  links: readonly OfficialResultLink[];
};
type EventIdentity = Pick<PublicRaceEvent,'year'|'row'|'date'|'naziv_prireditve'|'place'>;
const same = (e:EventIdentity, b:OfficialResultsEdition['edition']) => e.year===b.year && e.row===b.row && e.date===b.date && e.naziv_prireditve===b.name && e.place===b.place;
export function getOfficialResultLinks(event:EventIdentity,todayIso=getTodayIsoInLjubljana(),catalogue:readonly OfficialResultsEdition[]=OFFICIAL_RESULTS):OfficialResultLink[] {
  // A reused row, changed date or title, future event, or duplicated binding fails closed.
  if (!event.date || event.date >= todayIso || !/^\d{4}-\d{2}-\d{2}$/.test(event.date))return [];
  const matches=catalogue.filter(x=>same(event,x.edition));
  if(matches.length!==1)return [];
  const unique=new Map<string,OfficialResultLink>();
  for(const link of matches[0].links){
    const url=safeHttpUrl(link.url),sourceUrl=safeHttpUrl(link.sourceUrl);
    if(!url||!sourceUrl||!link.provider.trim()||!url.startsWith('https://')||!sourceUrl.startsWith('https://'))continue;
    if(!unique.has(url))unique.set(url,{...link,url,sourceUrl});
  }
  return [...unique.values()];
}
// Use a year with a published result catalogue, not the current calendar year.
export const latestOfficialResultsYear = (todayIso=getTodayIsoInLjubljana()) =>
  OFFICIAL_RESULTS.some(item => item.edition.year === '2027' && item.edition.date < todayIso && item.links.length) ? '2027' : '2026';
const escapeHtml=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function renderOfficialResults(event:EventIdentity,lang:'sl'|'en',placement:'race_detail'|'my_races'|'finder_results'|'personalized_results',todayIso=getTodayIsoInLjubljana(),catalogue:readonly OfficialResultsEdition[]=OFFICIAL_RESULTS):string{
  const links=getOfficialResultLinks(event,todayIso,catalogue);if(!links.length)return '';
  const label=lang==='en'?'Official results':'Uradni rezultati';
  const icon='<span class="action-icon">'+renderActionIcon('cup')+'</span>';
  const mainClass=placement==='race_detail'?'button button-primary event-detail-top-action':'button button-small button-secondary-light';
  const attrs=' data-analytics-link-type="official_results_click" data-stk-event-id="R'+escapeHtml(event.row.padStart(6,'0'))+'" data-stk-event-year="'+escapeHtml(event.year)+'" data-stk-event-date="'+escapeHtml(event.date)+'" data-stk-event-name="'+escapeHtml(event.naziv_prireditve)+'" data-analytics-placement="'+placement+'"';
  const a=(link:OfficialResultLink,title:string,classes:string,showIcon:boolean)=>'<a class="'+classes+'" href="'+escapeHtml(link.url)+'" target="_blank" rel="noopener noreferrer"'+attrs+'>'+(showIcon?icon:'')+'<span>'+escapeHtml(title)+'</span></a>';
  const visible=placement==='race_detail'?' data-race-archive-only':'';
  if(links.length===1){
    const item=links[0];return '<div class="official-results-control" data-official-results'+visible+'>'+a(item,item.label?label+' · '+item.label:label,mainClass,true)+'</div>';
  }
  return '<details class="official-results-control official-results-menu" data-official-results'+visible+'><summary class="'+mainClass+'">'+icon+'<span>'+label+'</span><span aria-hidden="true">▾</span></summary><div class="official-results-options">'+links.map(link=>a(link,link.label||link.provider,'button button-small button-secondary-light',false)).join('')+'</div></details>';
}
