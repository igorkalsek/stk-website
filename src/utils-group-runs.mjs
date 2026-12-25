/** Additive subtype in the existing public group-runs feed, not a calendar race. */
export const DATED_GROUP_RUN_TYPE = 'enkratni skupinski tek';
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const nonempty = value => String(value ?? '').trim();
const arrayKeys = ['data','events','items','rows','results'];
export function groupRunRecords(payload) {
  if (Array.isArray(payload)) return payload.filter(record);
  if (!record(payload) || payload.ok === false) return null;
  for (const key of arrayKeys) if (Array.isArray(payload[key])) return payload[key].filter(record);
  return null;
}
export function isDatedGroupRun(run) { return nonempty(run?.tip).toLocaleLowerCase('sl-SI') === DATED_GROUP_RUN_TYPE; }
export function regularGroupCount(payload) {
  const rows = groupRunRecords(payload);
  return rows === null ? null : rows.filter(row => nonempty(row.naziv) && !isDatedGroupRun(row)).length;
}
/** Strict date/time, independent of the visitor timezone or a server build date. */
export function parseGroupRunSchedule(value) {
  const match = /^(\d{4}-\d{2}-\d{2})(?: ([01]\d|2[0-3]):([0-5]\d))?$/.exec(nonempty(value));
  if (!match) return null;
  const timeMs = Date.parse(match[1] + 'T00:00:00Z');
  if (!Number.isFinite(timeMs) || new Date(timeMs).toISOString().slice(0,10) !== match[1]) return null;
  return { date: match[1], time: match[2] ? match[2]+':'+match[3] : '' };
}
/** Invalid or expired dated entries never fall through into the recurring directory. */
export function splitGroupRuns(rows, today) {
  const groups = [], upcoming = [], seen = new Set();
  for (const row of rows) {
    if (!nonempty(row.naziv)) continue;
    if (!isDatedGroupRun(row)) { groups.push(row); continue; }
    const schedule = parseGroupRunSchedule(row.termin);
    if (!schedule || schedule.date < today || !nonempty(row.kraj)) continue;
    try { if (!['https:','http:'].includes(new URL(row.povezava).protocol)) continue; } catch { continue; }
    const key = [schedule.date,nonempty(row.naziv),nonempty(row.kraj)].join('|').toLocaleLowerCase('sl-SI').normalize('NFKC');
    if (seen.has(key)) continue;
    seen.add(key);
    upcoming.push({...row, ...schedule});
  }
  upcoming.sort((a,b) => a.date.localeCompare(b.date) || (a.time||'99:99').localeCompare(b.time||'99:99') || String(a.naziv).localeCompare(String(b.naziv),'sl'));
  return {groups,upcoming};
}
export function localizedGroupNotes(value, language) {
  const text = nonempty(value);
  // Only an explicit bilingual delimiter is recognised. Keep the original unchanged if no translation was provided.
  const parts = text.split(' || EN: ');
  return language === 'en' && parts.length === 2 ? parts[1] : parts[0];
}

/** Only destinations actually represented in the group directory. */
export function normalizeGroupDestination(value) { return ['ljubljana','vipava','kranj'].includes(value) ? value : ''; }
