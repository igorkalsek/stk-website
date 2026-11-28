import { getStableEventId, mapPublicRaceEvent, pickString, toApiRecords, type PublicRaceEvent } from './utils-event-detail.js';
import { isSupportedPublicYear } from './utils-public-year.js';
import { getTodayIsoInLjubljana } from './utils-date.js';

export const MIN_SHARED_RACES = 2;
export const MAX_SHARED_RACES = 10;
export type SharedRaceSelectionEntry = { year: '2026' | '2027'; eventId: string; date: string; fingerprint: string };
export type SharedRaceSelectionResolution = { events: PublicRaceEvent[]; unavailable: number };

const normalize = (value: string) => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('sl-SI');

// Compact identity guard, not an authentication signature. The receiving page
// still checks the current, confirmed public Master record before linking it.
export const fingerprintSharedRace = (event: Pick<PublicRaceEvent, 'date' | 'naziv_prireditve' | 'place' | 'region'>): string => {
  const value = [event.date, event.naziv_prireditve, event.place, event.region].map(normalize).join('|');
  let hash = 0x811c9dc5;
  for (const character of value) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
};

const validDate = (date: unknown, year: string): date is string => {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !date.startsWith(`${year}-`)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
};

const validEntry = (value: unknown): value is SharedRaceSelectionEntry => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return isSupportedPublicYear(record.year as string) &&
    typeof record.eventId === 'string' && /^r\d{6}$/.test(record.eventId) &&
    validDate(record.date, record.year as string) &&
    typeof record.fingerprint === 'string' && /^[0-9a-f]{8}$/.test(record.fingerprint);
};

export const toSharedRaceSelectionEntry = (event: PublicRaceEvent): SharedRaceSelectionEntry | null => {
  const eventId = getStableEventId(event);
  if (!isSupportedPublicYear(event.year) || !/^r\d{6}$/.test(eventId) || !validDate(event.date, event.year)) return null;
  return { year: event.year, eventId, date: event.date, fingerprint: fingerprintSharedRace(event) };
};

export const encodeSharedRaceSelection = (entries: SharedRaceSelectionEntry[]): string | null => {
  if (!Array.isArray(entries) || entries.length < MIN_SHARED_RACES || entries.length > MAX_SHARED_RACES || !entries.every(validEntry)) return null;
  const keys = entries.map((entry) => `${entry.year}:${entry.eventId}`);
  if (new Set(keys).size !== keys.length) return null;
  const payload = JSON.stringify({ v: 1, r: entries.map((entry) => [entry.year, entry.eventId, entry.date, entry.fingerprint]) });
  return btoa(payload).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
};

export const decodeSharedRaceSelection = (token: unknown): SharedRaceSelectionEntry[] | null => {
  if (typeof token !== 'string' || !token || token.length > 2048 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  try {
    const json = atob(token.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - token.length % 4) % 4));
    const payload: unknown = JSON.parse(json);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    const record = payload as Record<string, unknown>;
    if (record.v !== 1 || !Array.isArray(record.r) || record.r.length < MIN_SHARED_RACES || record.r.length > MAX_SHARED_RACES) return null;
    const entries = record.r.map((entry: unknown) => Array.isArray(entry) && entry.length === 4
      ? { year: entry[0], eventId: entry[1], date: entry[2], fingerprint: entry[3] } : null);
    if (!entries.every(validEntry)) return null;
    const keys = entries.map((entry) => `${entry.year}:${entry.eventId}`);
    return new Set(keys).size === keys.length ? entries as SharedRaceSelectionEntry[] : null;
  } catch { return null; }
};

export const resolveSharedRaceSelection = (entries: SharedRaceSelectionEntry[], payloadsByYear: Record<string, unknown>, todayIso = getTodayIsoInLjubljana()): SharedRaceSelectionResolution => {
  const current = new Map<string, PublicRaceEvent | null>();
  for (const year of new Set(entries.map((entry) => entry.year))) {
    const seenRows = new Set<string>();
    const duplicateRows = new Set<string>();
    for (const record of toApiRecords(payloadsByYear[year])) {
      const row = pickString(record, 'row');
      if (/^\d{1,6}$/.test(row)) {
        const key = `${year}:r${row.padStart(6, '0')}`;
        if (seenRows.has(key)) duplicateRows.add(key);
        seenRows.add(key);
      }
      const event = mapPublicRaceEvent(record, year, 0);
      if (!event) continue;
      const key = `${year}:${getStableEventId(event)}`;
      current.set(key, current.has(key) ? null : event); // ambiguous row: fail closed
    }
    for (const key of duplicateRows) current.set(key, null);
  }
  const events: PublicRaceEvent[] = [];
  let unavailable = 0;
  for (const entry of entries) {
    const event = current.get(`${entry.year}:${entry.eventId}`);
    if (!event || event.date < todayIso || event.date !== entry.date || fingerprintSharedRace(event) !== entry.fingerprint) {
      unavailable++;
    } else events.push(event);
  }
  return { events, unavailable };
};
