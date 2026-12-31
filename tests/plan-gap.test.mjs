import test from 'node:test';
import assert from 'node:assert/strict';
import { planGap, appendStart, exactCourses } from '../.cache/dist-test/plan-gap.js';
import { plannerKey } from '../.cache/dist-test/utils-season-planner.js';
import { getStableEventId } from '../.cache/dist-test/utils-event-detail.js';

const today = '2027-03-08';
const race = (row, date, km, gain) => ({
  row: String(row),
  year: '2027',
  date,
  title: 'Trial ' + row,
  naziv_prireditve: 'Trial ' + row,
  place: 'Kranj',
  surface: 'trail',
  registrationUrl: 'https://example.org/',
  distances: String(km),
  publicNotes: `Program disciplin: Run | ${km} km | ${date} 10:00 | ${gain} m+`,
  additionalData: {
    masterRowNumber: row,
    year: '2027',
    masterSheet: '2027',
    eventTitle: 'Trial ' + row,
    date,
    reliability: 'visoka',
    registrationDeadline: '',
  },
});
const item = (event, goal = false) => ({
  event,
  key: plannerKey(event),
  savedRace: {
    version: 2,
    eventId: getStableEventId(event),
    year: '2027',
    date: event.date,
    title: event.title,
    status: 'planning',
    ...(goal ? { seasonGoal: true } : {}),
  },
  status: 'upcoming',
});
const start = race(101, '2027-03-20', 10, 200),
  goal = race(102, '2027-09-10', 18, 600);
const plan = [item(start), item(goal, true)],
  mid = race(103, '2027-06-12', 14, 400);
const other = race(104, '2027-05-01', 15, 500);
test('same rules for each scenario, no date or gain relaxation', () => {
  const list = [mid, other, race(105, '2027-06-13', 15, 610)];
  assert.equal(planGap(plan, list, today).picks[0][0].event, mid);
  assert.equal(planGap(plan, list, today, 28, mid.date).picks[0][0].event, other);
  assert.equal(planGap(plan, list, today, 28, '', true).picks.length, 0);
  assert.equal(planGap(plan, list, today, 42, mid.date).picks.length, 1);
  assert.equal(planGap(plan, list, today, 28, [mid.date, other.date]).picks.length, 0);
  assert.equal(planGap(plan, list, today, 43), null);
  assert.equal(planGap(plan, list, '2027-06-13').picks.length, 0);
});
test('unknowns, duplicate rows, stale snapshots, withdrawn events and elapsed deadlines block suggestions', () => {
  const variants = [
    { registrationUrl: '' },
    { publicNotes: 'Prijave so zaprte.\n' + mid.publicNotes },
    { additionalData: null },
    { additionalData: { ...mid.additionalData, date: '2027-05-15' } },
    { additionalData: { ...mid.additionalData, registrationDeadline: today } },
    { publicNotes: mid.publicNotes.replace('400', 'okoli 400') },
    { publicNotes: mid.publicNotes.replace('10:00', 'predvidoma 10:00') },
  ];
  for (const v of variants) assert.equal(planGap(plan, [{ ...mid, ...v }], today).picks.length, 0);
  assert.equal(planGap(plan, [mid, mid], today).picks.length, 0);
  assert.equal(planGap([{ ...plan[0], ambiguousMasterIdentity: true }, plan[1]], [mid], today), null);
  assert.equal(planGap([item(start), item(goal)], [mid], today), null);
  assert.equal(planGap([...plan, item(race(108, mid.date, 5, 50))], [mid], today).picks.length, 0);
});
test('numbered waves share one recommendation, different courses remain distinct', () => {
  const p = {
    ...mid,
    publicNotes:
      'Štarti: Blue – 1. val | 14 km | 2027-06-12 08:00 | 400 m+; Blue – 2. val | 14 km | 2027-06-12 08:30 | 400 m+; Red | 14 km | 2027-06-12 09:00 | 400 m+',
  };
  const groups = planGap(plan, [p], today).picks;
  assert.deepEqual(groups.map((g) => g.length).sort(), [1, 2]);
  assert.equal(new Set(groups.flat().map((s) => s.key)).size, 3);
});
test('explicit save is additive and cannot overwrite a concurrent change or a duplicate', () => {
  const expected = plan.map((i) => i.savedRace);
  let raw = JSON.stringify({ version: 2, races: [...expected].reverse() });
  const storage = { getItem: () => raw, setItem: (_, s) => (raw = s) };
  const c = exactCourses(mid)[0];
  assert.ok(appendStart(storage, expected, c));
  const after = JSON.parse(raw).races;
  assert.deepEqual(after.slice(1), [...expected].reverse());
  assert.equal(after[0].raceDayChoice, c.key);
  assert.equal(appendStart(storage, after, c), false);
  assert.equal(appendStart(storage, expected, c), false);
  assert.equal(appendStart(null, expected, c), false);
  assert.deepEqual(JSON.parse(raw).races, after);
});
