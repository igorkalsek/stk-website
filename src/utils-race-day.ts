import { buildDisciplineCalendarChoices, getRaceCalendarStartTime, buildIcsFilename, type CalendarEventLinkInput } from './utils-calendar.js';
import { buildProfileNotes, isStructuredStartLine, isDisciplineProgrammeLine, type ProfileStart, type DetailEvent } from './utils-race-detail-view.js';
import { safeHttpUrl, type PublicRaceEvent } from './utils-event-detail.js';
import { buildEditionMultiStartMapLinks, buildNearbyMapLink } from './utils-nearby-index.js';
import { NEARBY_EDITION_LOCATIONS } from './finder/nearby-production-index.js';
import { getGpxLinks, hasOrganizerConfirmedGpxEdition } from './utils-gpx.js';
import type { SavedRaceResolution } from './utils-my-races.js';
import { renderActionIcon, type RaceActionIcon } from './utils-action-icons.js';

export const RACE_DAY_WINDOW = 14;
const en = (lang: 'sl' | 'en') => lang === 'en';
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const dateValue = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0,10) === s ? Date.parse(`${s}T00:00:00Z`) : NaN;
export const raceDayDays = (date: string, today: string) => {
  // ISO calendar-day arithmetic avoids DST and the visitor's time zone.
  try { return (dateValue(date)-dateValue(today))/86400000; } catch { return NaN; }
};
export const raceDayEditionMatches = (item: SavedRaceResolution): item is SavedRaceResolution & {event: PublicRaceEvent} => Boolean(item.event && !item.ambiguousMasterIdentity && item.savedRace.year===item.event.year && item.savedRace.date===item.event.date && item.savedRace.title===item.event.title);

export type Choice = { key: string; label: string; rawName: string; day?: string; time?: string; place: string; kind?: ProfileStart['kind']; distance?: number; calendar?: CalendarEventLinkInput };
const nameKey = (s:string) => s.trim().normalize('NFC').toLocaleLowerCase('sl-SI');
export function raceDayChoices(event:PublicRaceEvent, lang:'sl'|'en'): Choice[] {
  // Calendar export omits undated disciplines, but personal choices must keep them.
  // Only an edition-bound, final structured programme can supply a start.
  const lines=(event.publicNotes||'').trim().split(/\r?\n/);
  const programme=lines.filter(line=>isStructuredStartLine(line)||isDisciplineProgrammeLine(line));
  if(programme.length!==1||programme[0]!==lines.at(-1))return [];
  const validated=buildDisciplineCalendarChoices(event,'sl');
  const localized=lang==='sl'?validated:buildDisciplineCalendarChoices(event,lang);
  const {starts}=buildProfileNotes(event,lang);
  const choices=starts.flatMap(s=>{
    const matching=validated.filter(c=>c.name===s.name&&c.input.date===s.date);
    const date=matching.length===1?matching[0].input.date:undefined;
    const time=matching.length===1?matching[0].input.startTime:undefined;
    const calendar=matching.length===1?localized.find(c=>c.input.uid===matching[0].input.uid)?.input:undefined;
    const distance=s.distance?Number(s.distance.replace(',','.')):NaN;
    const label=(en(lang)&&s.englishName?s.englishName:s.name);
    const distanceLabel=Number.isFinite(distance)&&distance>0?`${new Intl.NumberFormat(en(lang)?'en-GB':'sl-SI',{maximumFractionDigits:2}).format(distance)} km · `:'';
    return [{key:`${date||'undated'}|${nameKey(s.name)}`,label:distanceLabel+label,rawName:s.name,day:date,time,place:s.place||'',kind:s.kind,...(calendar?{calendar}:{}),...(Number.isFinite(distance)&&distance>0?{distance}:{})}];
  });
  const counts=new Map<string,number>();choices.forEach(c=>counts.set(c.key,(counts.get(c.key)||0)+1));
  return choices.filter(c=>counts.get(c.key)===1&&c.key.length<=200);
}
export function selectedRaceDayChoice(item:SavedRaceResolution, choices:Choice[]): Choice|undefined {
  const selected=item.savedRace.raceDayChoice;
  if(selected)return choices.find(x=>x.key===selected);
  if(choices.length===1)return choices[0];
  const planned=item.savedRace.plannedKm;
  const matching=planned===undefined?[]:choices.filter(c=>c.distance===planned);
  return matching.length===1&&choices.every(c=>c.distance!==undefined)?matching[0]:undefined;
}
/** One edition-bound source for saved race dates, calendar actions and exports.
 * Explicit unknown/stale selections never silently turn into the festival start.
 * Untouched generic entries preserve the existing event-date fallback. */
export function personalRaceCalendar(item:SavedRaceResolution, language:'sl'|'en', fallbackLocation=''){
  const event=item.event;
  const matches=raceDayEditionMatches(item);
  const choices=matches?raceDayChoices(item.event,language):[];
  const selected=selectedRaceDayChoice(item,choices);
  const explicit=Boolean(item.savedRace.raceDayChoice&&item.savedRace.raceDayChoice!=='none');
  const unresolved=Boolean(item.ambiguousMasterIdentity||explicit&&(!matches||!selected)||selected&&!selected.calendar);
  const multiDay=choices.some(c=>c.day!==event?.date);
  const generic:CalendarEventLinkInput|undefined=event&&!item.ambiguousMasterIdentity?{
    title:event.title+(multiDay?(language==='en'?' – event start day':' – prvi dan prireditve'):''),
    date:event.date,startTime:getRaceCalendarStartTime(event),location:event.place||fallbackLocation,
    noticeUrl:event.noticeUrl,registrationUrl:event.registrationUrl,language,
    ...(multiDay?{uid:buildIcsFilename({title:event.title,date:event.date}).replace(/\.ics$/,'')+'@slovenski-tekaski-koledar'}:{})
  }:undefined;
  const input=unresolved?undefined:selected?.calendar??generic;
  return {choices,selected,unresolved,generic,input,multiDay,matches};
}
export function personalUpcomingRace(item:SavedRaceResolution,today:string):boolean{
  if(item.savedRace.status==='completed'||!item.event)return false;
  const {input,unresolved}=personalRaceCalendar(item,'sl');
  if(unresolved)return item.status==='upcoming'; // remain visible for correction, never export an invented date
  return Boolean(input&&input.date>=today);
}
export function effectiveRaceDayDate(item:SavedRaceResolution):string {
  const base=item.event?.date||item.savedRace.date;
  if(!raceDayEditionMatches(item)||item.savedRace.status==='completed')return base;
  return selectedRaceDayChoice(item,raceDayChoices(item.event,'sl'))?.day||base;
}
export function sortByRaceDayDate<T extends SavedRaceResolution>(items:T[]):T[] {
  return items.map(item=>({item,date:effectiveRaceDayDate(item)})).sort((a,b)=>a.date.localeCompare(b.date)||(a.item.event?.title||a.item.savedRace.title).localeCompare(b.item.event?.title||b.item.savedRace.title,'sl-SI')).map(x=>x.item);
}
export function raceDayEligible(item:SavedRaceResolution,today:string):boolean {
  if(!raceDayEditionMatches(item)||item.savedRace.status==='completed')return false;
  const d=raceDayDays(effectiveRaceDayDate(item),today);
  return d>=0&&d<=RACE_DAY_WINDOW;
}
export function hasUpcomingRaceDayAfterFirstDay(item:SavedRaceResolution,today:string):boolean {
  return raceDayEditionMatches(item)&&item.event.date<today&&raceDayEligible(item,today);
}

type Action={label:string;url:string;type:string;icon:RaceActionIcon};
const gpxCourse=(s:string)=>nameKey(s).replace(/\s*[–—-]\s*(?:prvi|drugi) val$/u,'');
export function raceDayActions(event:DetailEvent,choice:Choice|undefined,choices:Choice[],lang:'sl'|'en'):Action[] {
  const isEn=en(lang), actions:Action[]=[];
  const multi=buildEditionMultiStartMapLinks(event,lang);
  const baseMap=buildNearbyMapLink(event,NEARBY_EDITION_LOCATIONS,lang);
  const add=(a:Action)=>{if(safeHttpUrl(a.url)&&!actions.some(x=>x.url===a.url))actions.push(a);};
  const singleStart = choices.length===1 || (!choices.length && event.distances.split(/[;,]/).filter(x=>x.trim()).length===1);
  const point=multi?.links.find(x=>choice&&(choice.kind==='kids'?x.role==='youth_start':!choice.kind?x.role==='adult_start':false));
  if(point)add({label:isEn?'Directions to start':'Navigacija do štarta',url:point.url,type:'map_click',icon:'start'});
  else if(!multi&&baseMap.kind==='arrival'&&baseMap.url)add({label:isEn?'Directions to arrival point':'Navigacija do točke prihoda',url:baseMap.url,type:'map_click',icon:'location'});
  else if(!multi&&baseMap.url&&baseMap.label===(isEn?'Verified start':'Potrjen štart')&&singleStart)add({label:isEn?'Directions to start':'Navigacija do štarta',url:baseMap.url,type:'map_click',icon:'start'});
  const verified=getGpxLinks(event).filter(x=>x.year===Number(event.year)||hasOrganizerConfirmedGpxEdition(event));
  const matching=choice?verified.filter(x=>gpxCourse(x.route)===gpxCourse(choice.rawName)||(choice.distance!==undefined&&choices.filter(c=>c.distance===choice.distance).length===1&&nameKey(x.route).replace(',','.')===`${choice.distance} km`)):(choices.length<=1&&verified.length===1?verified:[]);
  if(matching.length===1)add({label:matching[0].kind==='ZIP'?'GPX · ZIP':'GPX',url:matching[0].url,type:'gpx_click',icon:'route'});
  if(event.noticeUrl)add({label:isEn?'Official information':'Uradni razpis',url:event.noticeUrl,type:'official_notice_click',icon:'notice'});
  if(event.additionalData?.routeUrl)add({label:isEn?'Route':'Trasa',url:event.additionalData.routeUrl,type:'route_click',icon:'route'});
  if(multi&&!point){for(const x of multi.links)add({label:x.label,url:x.url,type:'map_click',icon:x.role==='adult_start'||x.role==='youth_start'?'start':'route'});}
  if(!multi&&!actions.some(a=>a.type==='map_click')){
    // Never use an exact event pin as the selected course's start when multiple starts are present.
    const anyPin=baseMap.label===(isEn?'Verified start':'Potrjen štart');
    const query=[event.place,event.region].filter(Boolean).join(', ');
    const url=anyPin&&!singleStart&&query?`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`:baseMap.url;
    if(url)add({label:isEn?'Map of the area':'Zemljevid kraja',url,type:'map_click',icon:'location-approximate'});
  }
  return actions;
}
const dateLabel=(date:string,lang:'sl'|'en')=>new Intl.DateTimeFormat(en(lang)?'en-GB':'sl-SI',{timeZone:'UTC',weekday:'short',day:'numeric',month:'long',year:'numeric'}).format(new Date(`${date}T00:00:00Z`));
function relative(days:number,lang:'sl'|'en') {if(days===0)return en(lang)?'Today':'Danes';if(days===1)return en(lang)?'Tomorrow':'Jutri';return en(lang)?`${days} days to go`:`Čez ${days} dni`;}
export function renderRaceDayPanel(item:SavedRaceResolution,lang:'sl'|'en',today:string,disciplineOutside=false):string {
  if(!raceDayEligible(item,today)||!raceDayEditionMatches(item))return '';
  const event=item.event, isEn=en(lang), personal=personalRaceCalendar(item,lang), choices=personal.choices, choice=personal.selected;
  const date=choice?.day||event.date, days=personal.unresolved?NaN:raceDayDays(date,today);
  const time=choice?choice.time:choices.length?undefined:getRaceCalendarStartTime(event);
  const location=choice?.place||event.place;
  const actions=raceDayActions(event,choice,choices,lang);
  const option=disciplineOutside?'':choices.length>1?`<label class="rd-discipline">${isEn?'Discipline or start wave':'Disciplina ali štartni val'}<select data-race-day-choice aria-label="${isEn?'Choose discipline or start wave':'Izberite disciplino ali štartni val'}"><option value="">${isEn?'Choose a discipline':'Izberite disciplino'}</option>${choices.map(c=>`<option value="${esc(c.key)}"${choice?.key===c.key?' selected':''}>${esc(c.label)}</option>`).join('')}</select></label>`:choice?`<div class="rd-discipline"><span>${isEn?'Discipline':'Disciplina'}</span><strong>${esc(choice.label)}</strong></div>`:'';
  const text=!choice&&choices.length>1?(isEn?'Choose your discipline to see its verified start.':'Izberite disciplino za prikaz njenega potrjenega štarta.'):time?(isEn?'Start time from the current race information. Check the organiser’s latest instructions.':'Ura iz aktualnih podatkov o teku. Pred odhodom preverite najnovejša navodila organizatorja.'):(isEn?'Start time is not confirmed. Check the organiser’s official information.':'Ura štarta še ni potrjena. Preverite uradne informacije organizatorja.');
  const link=(a:Action,i:number)=>`<a class="button rd-link${i===0?' rd-primary':' button-secondary-light'}" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer" data-analytics-link-type="${a.type}" data-analytics-placement="my_races" data-stk-event-id="R${esc(event.row.padStart(6,'0'))}" data-stk-event-year="${esc(event.year)}" data-stk-event-date="${esc(event.date)}" data-stk-event-name="${esc(event.naziv_prireditve)}"><span class="action-icon">${renderActionIcon(a.icon)}</span>${esc(a.label)}</a>`;
  const heading=personal.unresolved?(isEn?'Discipline date not confirmed':'Datum discipline ni potrjen'):choice||choices.length===0?dateLabel(date,lang):isEn?'Race begins '+dateLabel(event.date,lang):'Prvi dan prireditve: '+dateLabel(event.date,lang);
  return `<section class="rd-panel" data-race-day-panel data-race-day-key="${esc(item.key)}" aria-label="${isEn?'Race day':'Dan tekme'}"><div class="rd-date"><strong>${esc(heading)}</strong>${days>=0?`<span class="rd-countdown">${esc(relative(days,lang))}</span>`:''}</div>${option}<div class="rd-facts"><div><span>${isEn?'Start time':'Štart'}</span><strong class="${time?'rd-time':'rd-time-unknown'}">${esc(time||(isEn?'Not confirmed':'Ni potrjena'))}</strong></div><div><span>${choice?.place?(isEn?'Start venue':'Kraj štarta'):(isEn?'Race location':'Kraj prireditve')}</span><strong>${esc(location||(isEn?'Not confirmed':'Ni potrjen'))}</strong></div></div><p class="rd-note${time?'':' rd-note-warning'}">${esc(text)}</p>${actions.some(a=>a.type==='map_click')&&!actions.some(a=>a.label===(isEn?'Directions to start':'Navigacija do štarta'))?`<p class="rd-map-note">${isEn?'Map links may be area references, not verified start points.':'Zemljevid kraja ni potrjena točka štarta.'}</p>`:''}${actions.length?`<div class="rd-actions">${actions.map(link).join('')}</div>`:''}</section>`;
}

export function parseCompletedTime(value:string):number|null {
  const trimmed=value.trim();if(!trimmed)return null;
  const match=/^(\d{1,3}):([0-5]\d):([0-5]\d)$/.exec(trimmed);
  if(!match)return NaN;
  const seconds=Number(match[1])*3600+Number(match[2])*60+Number(match[3]);return seconds>0?seconds:NaN;
}
export const formatCompletedTime=(seconds:number)=>`${String(Math.floor(seconds/3600)).padStart(2,'0')}:${String(Math.floor(seconds/60)%60).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
export function renderCompletedTimeEditor(item:SavedRaceResolution,lang:'sl'|'en',account=false,compact=false,shortSummary=false):string{
  const isEn=en(lang),value=item.savedRace.completedTimeSeconds===undefined?'':formatCompletedTime(item.savedRace.completedTimeSeconds);
  const form=`<form data-completed-time data-time-key="${esc(item.key)}"><label>${isEn?'Personal time (hh:mm:ss)':'Osebni čas (hh:mm:ss)'}<input type="text" name="time" value="${esc(value)}" placeholder="01:45:00" inputmode="text" maxlength="9" autocomplete="off"></label><button class="button button-small" type="submit">${isEn?'Save':'Shranite'}</button><p class="muted-note">${account?(isEn?'Private account; synced after confirmation.':'Zasebni račun; sinhronizirano po potrditvi.'):(isEn?'Stored only in this browser.':'Samo v tem brskalniku.')}</p><p role="status" data-completed-time-feedback></p></form>`;
  return compact?form:`<details class="rd-completed-time"><summary>${esc(value?((compact||shortSummary)?(isEn?'Edit time':'Uredite čas'):`${value} · ${isEn?'Edit time':'Uredite čas'}`):(isEn?'Record my time':'Vpišite svoj čas'))}</summary>${form}</details>`;
}
