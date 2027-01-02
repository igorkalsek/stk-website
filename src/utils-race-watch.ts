import { asRecord, getStableEventId, mapPublicRaceEvent, toApiRecords, type PublicRaceEvent } from './utils-event-detail.js';
import { getProfileDeadlineEdition, getVerifiedProfileDeadline } from './profile-deadline-v2.js';
import { buildRegistrationDeadlineViews, getDaysBetweenIsoDates, parseRegistrationDeadlineDate, type RegistrationDeadlineView } from './utils-registration-deadlines.js';
import { getSavedRaceKey, type SavedRace } from './utils-saved-races.js';

// Reviewed DEV-031 anchors, not an identity registry. No inference from rNNNNNN to RNNNNNN.
const reviewedAnchors: Record<string, string> = {
  '2026:254': 'R000217|2026-11-07',
  '2026:256': 'R000211|2026-11-07',
  '2026:265': 'R000218|2026-12-05'
};
const rowNumber = (value: unknown): string | null => {
  if (!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value))) return null;
  return String(value);
};
const has = (record: Record<string, unknown>, key: string) => record[key] !== undefined;
const consistentLocator = (record: Record<string, unknown>, year: string, row: string, eventId: string) =>
  ['year', 'leto', 'master_sheet'].every(key => !has(record, key) || record[key] === year) &&
  ['row', 'master_row'].every(key => !has(record, key) || rowNumber(record[key]) === row) &&
  ['eventId', 'event_id'].every(key => !has(record, key) || record[key] === eventId);
const validFamily = (value: unknown) => typeof value === 'string' && /^R\d{6}$/.test(value);

export type WatchIdentity = { key: string; year: string; row: string; event: PublicRaceEvent; raceId?: string; deadlineEdition?: string };

const hasWatchMaster = (payload: unknown, year: string) => {
  const envelope = asRecord(payload);
  return envelope?.ok === true && envelope.sheet === year && Array.isArray(envelope.data) &&
    envelope.data.every(asRecord) && envelope.row_count === envelope.data.length;
};

/** A bounded locator for this visit. It cannot follow a moved/reused Master row. */
export const resolveRaceWatchIdentity = (saved: SavedRace, payload: unknown): WatchIdentity | null => {
  if (!['2026', '2027'].includes(saved.year) || !/^r\d{6,}$/.test(saved.eventId)) return null;
  if (!hasWatchMaster(payload, saved.year)) return null;
  const rows = toApiRecords(payload).filter(record => `r${String(record.row).padStart(6, '0')}` === saved.eventId);
  if (rows.length !== 1) return null;
  const record = rows[0];
  const row = rowNumber(record.row);
  const event = mapPublicRaceEvent(record, saved.year);
  if (!row || !event || getStableEventId(event) !== saved.eventId || saved.date !== event.date ||
    !consistentLocator(record, saved.year, row, saved.eventId)) return null;
  const anchor = reviewedAnchors[`${saved.year}:${row}`];
  // The reviewed exact profile is an additional guard, never fuzzy matching.
  const deadlineEdition = anchor && getProfileDeadlineEdition(event) === anchor ? anchor : undefined;
  const expectedFamily = deadlineEdition?.split('|')[0];
  if (has(record, 'race_id') && (!validFamily(record.race_id) || (expectedFamily && record.race_id !== expectedFamily))) return null;
  return { key: getSavedRaceKey(saved), year: saved.year, row, event, raceId: record.race_id as string | undefined, deadlineEdition };
};

export type RaceWatchUpdate = { key: string; signalId: string; event: PublicRaceEvent; type: 'NEW' | 'CONFIRMED' | 'UPDATED'; date: string; publicSummary?: string };
export type VerifiedWatchDeadline = { key: string; event: PublicRaceEvent; deadline: RegistrationDeadlineView; label: string; relative: string; source: string; deadlineId: string };
export type Calendar2027Deadline = { key: string; event: PublicRaceEvent; deadline: RegistrationDeadlineView; label: string; deadlineId: string };
export type RaceWatchResult = { updates: RaceWatchUpdate[]; deadlines: VerifiedWatchDeadline[]; calendar2027Deadlines: Calendar2027Deadline[]; recentAvailable: boolean; recentComplete: boolean; period: { from: string; to: string } | null; unresolved: boolean; masterUnavailable: boolean; deadlineStatus: 'available' | 'unavailable' | 'not-applicable'; calendar2027Available: boolean };

const WATCH_DEADLINE_YEAR = '2026';
export const RACE_WATCH_RECENT_LIMIT = 100;
export const getRaceWatchWindowEnd = (todayIso: string) =>
  new Date(Date.parse(`${todayIso}T00:00:00Z`) + 30 * 86400000).toISOString().slice(0, 10);

export const getRaceWatchDeadlineWindow = (todayIso: string) => {
  if (!parseRegistrationDeadlineDate(todayIso)) return null;
  const start = `${WATCH_DEADLINE_YEAR}-01-01`;
  const end = `${WATCH_DEADLINE_YEAR}-12-31`;
  const windowEnd = getRaceWatchWindowEnd(todayIso);
  if (todayIso > end || windowEnd < start) return null;
  return { year: WATCH_DEADLINE_YEAR, from: todayIso < start ? start : todayIso, to: windowEnd > end ? end : windowEnd };
};

/** Legacy v1 has no immutable edition ID. Only accept a fresh, complete, exact
 *  year/row/date/title/place match for a saved 2027 edition, never a family guess.
 *  The result is deliberately separate from the stronger v2 verified contract. */
export const getCalendar2027Deadlines = (saved: SavedRace[], identities: Array<WatchIdentity | null>, payload: unknown, todayIso: string, language: 'sl' | 'en') => {
  const empty = { available: false, unresolved: false, items: [] as Calendar2027Deadline[] };
  const root = asRecord(payload);
  const period = asRecord(root?.period);
  const stats = asRecord(root?.stats);
  const filters = asRecord(root?.filters);
  const rawItems = root?.items;
  if (!parseRegistrationDeadlineDate(todayIso)) return empty;
  const expectedTo = getRaceWatchWindowEnd(todayIso);
  if (root?.ok !== true || root.type !== 'deadlines' ||
    (root.contract_version !== undefined && root.contract_version !== 1) ||
    period?.from !== todayIso || period?.to !== expectedTo || filters?.kind !== 'next' ||
    !Number.isInteger(filters.limit) || Number(filters.limit) < 1 ||
    !Array.isArray(rawItems) || !rawItems.every(asRecord) ||
    !Number.isInteger(stats?.eligible_total) || stats?.eligible_total !== rawItems.length ||
    stats?.returned_total !== rawItems.length || rawItems.length > Number(filters.limit)) return empty;

  const records = rawItems.map(asRecord) as Array<Record<string, unknown>>;
  const items: Calendar2027Deadline[] = [];
  let unresolved = false;
  for (const [index, identity] of identities.entries()) {
    if (!identity || identity.year !== '2027' || !['following', 'planning'].includes(saved[index].status)) continue;
    const matches = records.filter(item => item.master_sheet === '2027' && rowNumber(item.master_row) === identity.row);
    if (!matches.length) continue;
    // A reused row, conflicting edition, or duplicate deadline invalidates this whole group.
    const ids = new Set<string>();
    if (saved[index].title !== identity.event.title || matches.some(item => {
      const date = parseRegistrationDeadlineDate(item.deadline_date);
      const id = `2027|${identity.row}|${date}|${item.deadline_type}`;
      if (!date || item.deadline_id !== id || ids.has(id) || item.datum !== identity.event.date ||
        item.naziv_prireditve !== identity.event.naziv_prireditve || item.kraj !== identity.event.place ||
        !consistentLocator(item, '2027', identity.row, getStableEventId(identity.event))) return true;
      ids.add(id);
      return false;
    })) {
      unresolved = true;
      continue;
    }
    for (const item of matches) {
      // The v1 'final/combined/online' vocabulary cannot prove that all registration closes.
      // Only the separately named cheaper deadline has unambiguous legacy semantics.
      if (item.deadline_type !== 'cheaper' || item.deadline_label !== 'Rok cenejše prijave' || item.zanesljivost !== 'visoka') continue;
      const date = parseRegistrationDeadlineDate(item.deadline_date);
      const checked = parseRegistrationDeadlineDate(item.zadnja_preveritev);
      const days = getDaysBetweenIsoDates(todayIso, date);
      const age = getDaysBetweenIsoDates(checked, todayIso);
      const maxAge = days <= 7 ? 7 : days <= 21 ? 14 : 45;
      const sources = typeof item.vir_dodatno === 'string' ? item.vir_dodatno.split(';').map(source => source.trim()).filter(Boolean) : [];
      if (!date || !checked || days < 0 || days > 30 || date > identity.event.date || age < 0 || age > maxAge ||
        !sources.length || !sources.every(source => { try { return ['http:', 'https:'].includes(new URL(source).protocol); } catch { return false; } })) continue;
      const deadline = buildRegistrationDeadlineViews({ todayIso, eventDate: identity.event.date, earlyRegistrationDeadline: date })[0];
      if (!deadline) continue;
      items.push({ key: identity.key, event: identity.event, deadline, label: language === 'en' ? 'Cheaper registration deadline' : 'Rok cenejše prijave', deadlineId: item.deadline_id as string });
    }
  }
  return { available: true, unresolved, items: items.sort((a, b) => a.deadline.date.localeCompare(b.deadline.date) || a.key.localeCompare(b.key)) };
};

export const buildRaceWatch = ({ saved, masters, recent, deadlines, deadlines2027, todayIso, language }: {
  saved: SavedRace[]; masters: Record<string, unknown>; recent: unknown; deadlines: unknown; deadlines2027?: unknown; todayIso: string; language: 'sl' | 'en';
}): RaceWatchResult => {
  const identities = saved.map(race => resolveRaceWatchIdentity(race, masters[race.year]));
  const missingMasters = new Set([...new Set(saved.map(race => race.year))]
    .filter(year => ['2026', '2027'].includes(year) && !hasWatchMaster(masters[year], year)));
  const deadlineWindow = getRaceWatchDeadlineWindow(todayIso);
  const needs2027 = saved.some(race => race.year === '2027' && ['following', 'planning'].includes(race.status));
  const calendar2027 = needs2027 ? getCalendar2027Deadlines(saved, identities, deadlines2027, todayIso, language) : { available: true, unresolved: false, items: [] };
  const result: RaceWatchResult = {
    updates: [], deadlines: [], calendar2027Deadlines: calendar2027.items, calendar2027Available: calendar2027.available,
    recentAvailable: false, recentComplete: false, period: null, masterUnavailable: missingMasters.size > 0,
    unresolved: calendar2027.unresolved || identities.some((identity, index) => !identity && !missingMasters.has(saved[index].year)),
    deadlineStatus: deadlineWindow || !parseRegistrationDeadlineDate(todayIso) ? 'unavailable' : 'not-applicable'
  };
  if (!parseRegistrationDeadlineDate(todayIso)) return result;
  const root = asRecord(recent);
  const block = asRecord(root?.recent_updates_last_days);
  const period = asRecord(block?.period);
  const from = parseRegistrationDeadlineDate(period?.from);
  const to = parseRegistrationDeadlineDate(period?.to);
  const years = block?.years;
  if (root?.ok === true && root.type === 'recent_updates' && Array.isArray(years) && years.length === 2 && years[0] === '2026' && years[1] === '2027' &&
    from && to === todayIso && from <= to && getDaysBetweenIsoDates(from, to) < 60 && Array.isArray(block?.events)) {
    result.period = { from, to };
    const stats = asRecord(block.stats);
    const counts = ['updated_events_total', 'new_events_total', 'confirmed_events_total'].map(key => stats?.[key]);
    const returned = block.events.length;
    const total = counts.every(value => Number.isInteger(value) && Number(value) >= 0)
      ? counts.reduce<number>((sum, value) => sum + Number(value), 0) : -1;
    result.recentAvailable = returned === RACE_WATCH_RECENT_LIMIT ? total >= returned : returned < RACE_WATCH_RECENT_LIMIT && total === returned;
    const byLocator = new Map<string, Array<Record<string, unknown>>>();
    for (const raw of block.events) {
      const update = asRecord(raw);
      if (!update || !rowNumber(update.master_row) || !['2026', '2027'].includes(String(update.year))) { result.recentAvailable = false; continue; }
      const key = `${update.year}:${update.master_row}`;
      byLocator.set(key, [...(byLocator.get(key) ?? []), update]);
    }
    result.recentComplete = result.recentAvailable && returned < RACE_WATCH_RECENT_LIMIT;
    for (const identity of identities) {
      if (!identity) continue;
      const candidates = byLocator.get(`${identity.year}:${identity.row}`) ?? [];
      const accepted: RaceWatchUpdate[] = [];
      for (const update of candidates) {
        const type = typeof update.update_type === 'string' ? update.update_type.toUpperCase() : '';
        const date = parseRegistrationDeadlineDate(update.recent_update_date);
        const expectedFamily = identity.raceId ?? identity.deadlineEdition?.split('|')[0];
        if (!consistentLocator(update, identity.year, identity.row, getStableEventId(identity.event)) || update.datum !== identity.event.date ||
          !date || date < from || date > to || !['NEW', 'CONFIRMED', 'UPDATED'].includes(type) ||
          (has(update, 'race_id') && (!validFamily(update.race_id) || !expectedFamily || update.race_id !== expectedFamily))) break;
        const summary=typeof update.public_summary==='string'?update.public_summary.trim():'';
        const publicSummary=summary.length>0&&summary.length<=240&&!/[\r\n]/.test(summary)&&!/^Podatki (?:dogodka|teka) so bili posodobljeni\.?$/i.test(summary)&&!/^(?:Calendar details for this race were updated|The event was confirmed|New event in the calendar)\.?$/i.test(summary)?summary:undefined;
        accepted.push({ ...(publicSummary?{publicSummary}:{}), key: identity.key, event: identity.event, signalId: `${identity.year}:${identity.row}|${date}|${type}`, type: type as RaceWatchUpdate['type'], date });
      }
      const unique = new Map(accepted.map(item => [item.signalId, item]));
      // Exact repeats collapse; conflicting signals for an edition are suppressed.
      if (accepted.length === candidates.length && unique.size === 1){const first=accepted[0];const descriptions=new Set(accepted.map(a=>a.publicSummary));if(descriptions.size>1)delete first.publicSummary;result.updates.push(first);}
      else if (candidates.length) result.unresolved = true;
    }
  }
  const deadlineRoot = asRecord(deadlines);
  if (deadlineWindow && deadlineRoot?.ok === true && deadlineRoot.type === 'deadlines' && deadlineRoot.contract_version === 2 && Array.isArray(deadlineRoot.items) && deadlineRoot.items.every(asRecord)) {
    const deadlinePeriod = asRecord(deadlineRoot.period);
    const deadlineStats = asRecord(deadlineRoot.stats);
    if (deadlinePeriod?.from === deadlineWindow.from && deadlinePeriod?.to === deadlineWindow.to &&
      deadlineStats?.returned_total === deadlineRoot.items.length && deadlineStats?.eligible_total === deadlineRoot.items.length) {
      result.deadlineStatus = 'available';
    }
    for (const [index, identity] of identities.entries()) {
      if (!identity?.deadlineEdition || saved[index].status === 'completed') continue;
      const items = deadlineRoot.items.map(asRecord).filter(item => item?.edition_id === identity.deadlineEdition || (item?.master_sheet === identity.year && rowNumber(item?.master_row) === identity.row));
      // Validate optional locators as a group; never overlook a conflicting duplicate.
      if (items.some(item => item!.edition_id !== identity.deadlineEdition || item!.race_id !== identity.deadlineEdition!.split('|')[0] || item!.datum !== identity.event.date || item!.master_sheet !== identity.year || rowNumber(item!.master_row) !== identity.row || !consistentLocator(item!, identity.year, identity.row, getStableEventId(identity.event)))) {
        result.unresolved = true;
        continue;
      }
      const dates = items.map(item => item?.deadline_date);
      if (new Set(dates).size !== dates.length) result.unresolved = true;
      for (const item of items) {
        const date = parseRegistrationDeadlineDate(item?.deadline_date);
        if (!date || date < deadlineWindow.from || date > deadlineWindow.to) continue;
        const verified = getVerifiedProfileDeadline(deadlines, identity.deadlineEdition, date, todayIso, language);
        if (!verified) continue;
        const deadline = buildRegistrationDeadlineViews({ todayIso, eventDate: identity.event.date, ...(item?.deadline_type === 'cheaper' ? { earlyRegistrationDeadline: date } : { registrationDeadline: date }) })[0];
        if (deadline) result.deadlines.push({ ...verified, key: identity.key, event: identity.event, deadline });
      }
    }
  }
  result.updates.sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key));
  result.deadlines.sort((a, b) => a.deadline.date.localeCompare(b.deadline.date) || a.key.localeCompare(b.key));
  return result;
};

/** Replace the same legacy date once; keep existing neutral calendar exports. */
export const mergeMyRaceDeadlines = (event: { date: string; additionalData?: { registrationDeadline?: string; earlyRegistrationDeadline?: string } | null; verifiedDeadlines?: VerifiedWatchDeadline[] }, todayIso: string) => {
  const legacy = buildRegistrationDeadlineViews({ todayIso, eventDate: event.date, registrationDeadline: event.additionalData?.registrationDeadline, earlyRegistrationDeadline: event.additionalData?.earlyRegistrationDeadline });
  const verified = event.verifiedDeadlines ?? [];
  return [...legacy.filter(deadline => !verified.some(item => item.deadline.date === deadline.date)), ...verified.map(item => item.deadline)]
    .sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
};
