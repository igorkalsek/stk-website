import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildRegistrationDeadlineViews, extractCheckedRegistrationClosure, formatRegistrationDeadlineRelative, formatRegistrationDeadlineRelativeCompact, getDaysBetweenIsoDates, parseRegistrationDeadlineDate } from '../.cache/dist-test/utils-registration-deadlines.js';

describe('registration deadline utilities', () => {
  it('accepts only strict valid ISO dates', () => {
    assert.equal(parseRegistrationDeadlineDate('2026-07-16'), '2026-07-16');
    assert.equal(parseRegistrationDeadlineDate('2026-7-16'), '');
    assert.equal(parseRegistrationDeadlineDate('2026-02-30'), '');
    assert.equal(parseRegistrationDeadlineDate(null), '');
  });
  it('calculates date-only differences deterministically', () => assert.equal(getDaysBetweenIsoDates('2026-07-15', '2026-07-20'), 5));
  it('builds future, tomorrow, today and past states', () => {
    const views = ['2026-07-20','2026-07-16','2026-07-15','2026-07-14'].map((date) => buildRegistrationDeadlineViews({ todayIso: '2026-07-15', eventDate: '2026-08-01', registrationDeadline: date })[0]);
    assert.deepEqual(views.map((v) => v.state), ['future','tomorrow','today','past']);
  });
  it('formats Slovenian singular/plural and dedicated labels', () => {
    assert.equal(formatRegistrationDeadlineRelative({ kind: 'registration', date: '2026-07-17', daysRemaining: 2, state: 'future' }, 'sl'), 'Rok prijave je čez 2 dni');
    assert.equal(formatRegistrationDeadlineRelative({ kind: 'registration', date: '2026-07-16', daysRemaining: 1, state: 'tomorrow' }, 'sl'), 'Rok prijave je jutri');
    assert.equal(formatRegistrationDeadlineRelative({ kind: 'early', date: '2026-07-15', daysRemaining: 0, state: 'today' }, 'sl'), 'Cenejša prijava se konča danes');
    assert.equal(formatRegistrationDeadlineRelative({ kind: 'early', date: '2026-07-14', daysRemaining: -1, state: 'past' }, 'sl'), 'Rok cenejše prijave je potekel');
  });
  it('formats English labels', () => {
    assert.equal(formatRegistrationDeadlineRelative({ kind: 'early', date: '2026-07-20', daysRemaining: 5, state: 'future' }, 'en'), 'Cheaper registration ends in 5 days');
    assert.equal(formatRegistrationDeadlineRelative({ kind: 'registration', date: '2026-07-14', daysRemaining: -1, state: 'past' }, 'en'), 'The registration deadline has passed');
  });
  it('uses compact relative text only beside an explicit profile deadline label', () => {
    const view = (kind, state, daysRemaining) => ({ kind, state, daysRemaining, date: '2027-03-12' });
    assert.equal(formatRegistrationDeadlineRelativeCompact(view('registration', 'future', 104), 'sl'), 'Čez 104 dni');
    assert.equal(formatRegistrationDeadlineRelativeCompact(view('early', 'past', -4), 'sl'), 'Rok je potekel');
    assert.equal(formatRegistrationDeadlineRelativeCompact(view('registration', 'today', 0), 'sl'), 'Danes');
    assert.equal(formatRegistrationDeadlineRelativeCompact(view('registration', 'tomorrow', 1), 'en'), 'Tomorrow');
    assert.equal(formatRegistrationDeadlineRelativeCompact(view('early', 'future', 3), 'en'), 'In 3 days');
    assert.equal(formatRegistrationDeadlineRelativeCompact(view('registration', 'past', -1), 'en'), 'Deadline passed');
  });
  it('orders early before final and deduplicates identical dates as registration', () => {
    assert.deepEqual(buildRegistrationDeadlineViews({ todayIso: '2026-07-01', eventDate: '2026-08-01', earlyRegistrationDeadline: '2026-07-10', registrationDeadline: '2026-07-20' }).map((d) => d.kind), ['early','registration']);
    assert.deepEqual(buildRegistrationDeadlineViews({ todayIso: '2026-07-01', eventDate: '2026-08-01', earlyRegistrationDeadline: '2026-07-20', registrationDeadline: '2026-07-20' }).map((d) => d.kind), ['registration']);
  });
  it('ignores deadlines after event date and handles missing inputs safely', () => {
    assert.deepEqual(buildRegistrationDeadlineViews({ todayIso: '2026-07-01', eventDate: '2026-07-10', registrationDeadline: '2026-07-11' }), []);
    assert.equal(buildRegistrationDeadlineViews({ todayIso: '2026-07-01', registrationDeadline: '2026-07-11' })[0].date, '2026-07-11');
    assert.deepEqual(buildRegistrationDeadlineViews({ todayIso: '2026-07-01' }), []);
  });
});

describe('checked registration-closure note on profiles', () => {
  const notice = 'Prijave za 2027 so trenutno zaprte (preverjeno 30. 11. 2026 v prijavnem sistemu RaceResult).';
  const notes = `Uradni razpis 2027: štarti po trasah.\n${notice}`;

  it('presents the explicitly verified snapshot once and translates the short status', () => {
    assert.deepEqual(extractCheckedRegistrationClosure('2027', notes, 'sl'), {
      notice: 'Prijave zaprte ob preverjanju 30. 11. 2026 (RaceResult)',
      remainingNotes: 'Uradni razpis 2027: štarti po trasah.'
    });
    assert.deepEqual(extractCheckedRegistrationClosure('2027', notes, 'en'), {
      notice: 'Registration closed when checked on 30 Nov 2026 (RaceResult)',
      remainingNotes: 'Uradni razpis 2027: štarti po trasah.'
    });
  });

  it('does not infer closure from an absent link, a deadline or an unverified claim', () => {
    assert.equal(extractCheckedRegistrationClosure('2027', 'Prijave so zaprte.', 'sl'), null);
    assert.equal(extractCheckedRegistrationClosure('2027', 'Rok cenejše prijave: 15. 12. 2026.', 'sl'), null);
    assert.equal(extractCheckedRegistrationClosure('2026', notes, 'sl'), null);
    assert.equal(extractCheckedRegistrationClosure('2027', notice.replace('30. 11.', '31. 11.'), 'sl'), null);
    assert.equal(extractCheckedRegistrationClosure('2027', `${notice}\n${notice}`, 'sl'), null);
  });
});

// Public /additional currently supplies dates, not verified final/online semantics.
// These cases deliberately retain dates without inventing a closure claim.
describe('Website P2: registration channels remain distinct', () => {
  for (const scenario of [
    { name: 'Lahinja Trail: online cutoff with race-day entry', regular: '2026-11-04', early: '2026-06-01', event: '2026-11-07' },
    { name: 'actual final cutoff remains visible', regular: '2026-10-15', early: '', event: '2026-11-06' },
    { name: 'online cutoff', regular: '2026-10-15', early: '', event: '2026-10-17' },
    { name: 'advance and cheaper on the same date', regular: '2026-11-04', early: '2026-11-04', event: '2026-11-07' },
    { name: 'separate regular and cheaper dates', regular: '2026-11-04', early: '2026-11-01', event: '2026-11-07' }
  ]) {
    it(scenario.name + ': day before, day of and day after in SL/EN', () => {
      for (const offset of [-1, 0, 1]) {
        const today = new Date(Date.parse(scenario.regular) + offset * 86400000).toISOString().slice(0, 10);
        const views = buildRegistrationDeadlineViews({ todayIso: today, eventDate: scenario.event, registrationDeadline: scenario.regular, earlyRegistrationDeadline: scenario.early });
        const regular = views.find(v => v.kind === 'registration');
        assert.equal(regular.date, scenario.regular);
        assert.equal(regular.daysRemaining, offset === 0 ? 0 : -offset);
        for (const lang of ['sl', 'en']) {
          for (const view of views) assert.doesNotMatch(formatRegistrationDeadlineRelative(view, lang), /zapre|closes/i);
        }
        if (offset === 0) {
          assert.equal(formatRegistrationDeadlineRelative(regular, 'sl'), 'Rok prijave je danes');
          assert.equal(formatRegistrationDeadlineRelative(regular, 'en'), 'Registration deadline today');
        }
      }
    });
  }
});
