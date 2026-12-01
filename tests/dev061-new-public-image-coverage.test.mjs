import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';

const script = new URL('../scripts/dev061-place-photo-coverage.mjs', import.meta.url).pathname;
const run = (...args) => JSON.parse(execFileSync(process.execPath, [script, ...args], { encoding: 'utf8' }));
const krsko = { year: '2026', row: '323', date: '2026-12-19', rawTitle: 'Krško teče 2026', place: 'Krško', region: 'Posavska' };

test('new public event image check reuses Krško only in its exact region', () => {
  const found = run('--new-event', JSON.stringify(krsko));
  assert.equal(found.PODOBA, 'OBSTAJA');
  assert.equal(found.asset, '/images/places/ai/krsko-aerial.webp');
  assert.equal(run('--new-event', JSON.stringify({ ...krsko, region: 'Zasavska' })).PODOBA, 'REVIEW');
  assert.equal(run('--new-event', JSON.stringify({ ...krsko, place: 'Nov kraj brez podobe' })).PODOBA, 'MANJKA');
  assert.equal(run('--new-event', JSON.stringify({ ...krsko, date: '' })).PODOBA, 'REVIEW');
  assert.equal(run('--new-event', JSON.stringify({ ...krsko, date: '2027-12-19' })).PODOBA, 'REVIEW');
});

test('missing-place overview deduplicates editions by locality and region', () => {
  const directory = mkdtempSync(join(tmpdir(), 'stk-dev061-'));
  try {
    const race = (row, year, place) => ({ row, datum: `${year}-12-19`, naziv_prireditve: `Tek ${row}`,
      kraj: place, regija: 'Posavska', status_dogodka: 'Potrjeno', vidno_v_javnem_koledarju: 'DA' });
    const a = join(directory, '2026.json');
    const b = join(directory, '2027.json');
    const write = (file, data) => writeFileSync(file, JSON.stringify({ ok: true, row_count: data.length, data }));
    write(a, [race('323', '2026', 'Krško'), race('324', '2026', 'Nov kraj brez podobe')]);
    write(b, [race('4', '2027', 'Nov kraj brez podobe')]);
    const report = run('--missing-places', a, b);
    assert.equal(report.uniquePlaces, 2);
    assert.deepEqual(report.counts, { OBSTAJA: 1, MANJKA: 1, REVIEW: 0 });
    assert.deepEqual(report.missingOrReview[0].editions, ['2026!324', '2027!4']);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
