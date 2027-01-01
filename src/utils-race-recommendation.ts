import { isDisciplineProgrammeLine, isStructuredStartLine } from './utils-race-detail-view.js';
import { raceDayChoices } from './utils-race-day.js';
import { extractCheckedRegistrationClosure } from './utils-registration-deadlines.js';
import { parseRaceDistancesKm } from './utils-distance-filter.js';
import type { PublicRaceEvent } from './utils-event-detail.js';

/** The displayed course date must come from the verified edition programme.
 * Never reinterpret the first day of a festival as the date of a different course. */
export function recommendationDay(event:PublicRaceEvent, km?:number): {day:string|null; eventStart:boolean} {
  const choices=raceDayChoices(event,'sl');
  const structured=(event.publicNotes||'').split(/\r?\n/);
  const multipleDays=choices.some(c=>c.day!==event.date);
  if(km===undefined)return {day:event.date,eventStart:multipleDays||structured.some(isDisciplineProgrammeLine)};
  if(!choices.length){
    const uncertain=structured.some(isDisciplineProgrammeLine)||parseRaceDistancesKm(event.distances).length>1&&structured.some(isStructuredStartLine);
    return {day:uncertain?null:event.date,eventStart:false};
  }
  const exact=choices.filter(c=>c.distance===km&&!ageRestrictedCourse(c));
  const days=new Set(exact.map(c=>c.day));
  return {day:exact.length&&days.size===1&&exact[0].day?exact[0].day:null,eventStart:false};
}

/** Only explicit public evidence, not missing links or elapsed deadlines.
 * A temporary dated closure remains a check, not a claim of permanent closure. */
export function unavailableForAutomaticPlan(event:PublicRaceEvent):boolean {
  const notes=event.publicNotes||'';
  return Boolean(extractCheckedRegistrationClosure(event.year,notes,'sl')) || /(?:udeležba|prijava) je možna le na povabilo organizatorja/iu.test(notes)
    || /(?:^|[.!?]\s)Splošne prijave so zaprte[.!?]/mu.test(notes)
    || /organizator na uradni strani navaja, da so prijave zaprte \(preverjeno [\d. ]+\)/iu.test(notes);
}

/** A published lap length is not a fixed race distance. */
export function variableCourseDistance(event:PublicRaceEvent,km:number,choices=raceDayChoices(event,'sl')):boolean {
  const matching=choices.filter(c=>c.distance===km);
  const lap=matching.some(c=>/\bkrog\s+(?:na uro|[–—-]\s*poljubno)|\(na krog\)/iu.test(c.rawName));
  const variableWholeEvent=/\b(?:backyard ultra|poljubno število krogov|šteje število vzponov)\b/iu.test(event.publicNotes||'')&&
    (choices.length<=1||matching.length>0&&matching.every(c=>/\bkrog\b/iu.test(c.rawName)));
  return lap||variableWholeEvent||(!matching.length&&choices.length>0&&choices.some(c=>/\(na krog\)/iu.test(c.rawName)));
}

export const ageRestrictedCourse=(c:ReturnType<typeof raceDayChoices>[number])=>c.kind==='kids'||/\b(?:mladinsk\p{L}*|junior\p{L}*|otrošk\p{L}*|pionirsk\p{L}*)\b/iu.test(c.rawName);
export function automaticDisciplineChoice(event:PublicRaceEvent,km:number,choices=raceDayChoices(event,'sl')):string|undefined {
 const matching=choices.filter(c=>c.distance===km), eligible=matching.filter(c=>!ageRestrictedCourse(c));
 return matching.length>eligible.length&&eligible.length===1?eligible[0].key:undefined;
}
/** An automatic proposal is for a known fixed-distance course open to a
 * general runner. Retain all published choices for explicit manual selection. */
export function automaticCourseDistance(event:PublicRaceEvent,km:number,choices=raceDayChoices(event,'sl')):boolean {
  const matching=choices.filter(c=>c.distance===km);
  const restricted=matching.length>0&&matching.every(ageRestrictedCourse);
  return (!choices.length||matching.length>0)&&!restricted&&!variableCourseDistance(event,km,choices);
}
export function automaticCourseDistances(event:PublicRaceEvent):number[] {
  const choices=raceDayChoices(event,'sl');
  return parseRaceDistancesKm(event.distances).filter(km=>automaticCourseDistance(event,km,choices));
}
