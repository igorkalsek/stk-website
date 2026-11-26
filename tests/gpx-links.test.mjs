import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { GPX_LINKS } from '../.cache/dist-test/data/gpx-links.js';
import { getGpxLinks, gpxYearLabel, hasOrganizerConfirmedGpxEdition } from '../.cache/dist-test/utils-gpx.js';

const eventFor = ({ edition: e }) => ({ year: e.year, row: e.row, date: e.date, naziv_prireditve: e.name, place: e.place });
const evidence = JSON.parse(readFileSync(new URL('../docs/dev048-gpx/p1/recheck.json', import.meta.url)));
const krasEvidence = JSON.parse(readFileSync(new URL('../docs/dev048-gpx/p2/kras-trail-2027.json', import.meta.url)));
const isKras2027 = group => group.edition.year === '2027' && group.edition.row === '12';
const ptrfEvidence = JSON.parse(readFileSync(new URL('../docs/dev048-gpx/p2/ptrf-2027.json', import.meta.url)));

test('all public links have a separate P1 selection, unchanged validated file and public edition evidence', () => {
  assert.equal(GPX_LINKS.length, 15);
  assert.equal(GPX_LINKS.flatMap(e => e.links).length, 38);
  const p1Groups = GPX_LINKS.filter(group => !isKras2027(group) && !group.organizerConfirmedForEdition);
  assert.equal(p1Groups.length, 13);
  assert.equal(p1Groups.flatMap(e => e.links).length, 31);
  for (const group of p1Groups) {
    assert.ok(evidence.bindings.some(b => JSON.stringify(b.edition) === JSON.stringify(group.edition)));
    assert.deepEqual(getGpxLinks(eventFor(group)), group.links.map(link => ({ ...link, url: new URL(link.url).href, sourceUrl: new URL(link.sourceUrl).href })));
    for (const link of group.links) {
      const proof = evidence.entries.find(e => e.target_url === link.url && e.publication_decision === 'SELECTED_EXTERNAL_ARCHIVE_LINK');
      assert.ok(proof, link.url);
      assert.equal(proof.source.status, 200);
      assert.equal(proof.target.status, 200);
      assert.equal(proof.source_links_target, true);
      assert.equal(proof.hash_matches_p0f, true);
      assert.equal(link.year, proof.research_gpx_file_year);
      assert.ok(proof.members.length && proof.members.every(m => m.valid && m.points > 1));
      assert.equal(link.kind, proof.target_url.endsWith('.zip') ? 'ZIP' : 'GPX');
      assert.doesNotMatch(link.url, /drive\.google|docs\.google|kocevsko-outdoor/i);
    }
  }
});

test('Kras Trail 2027 has precisely two independently verified organizer-linked GPX downloads', () => {
  const groups = GPX_LINKS.filter(isKras2027);
  assert.equal(groups.length, 1);
  const group = groups[0];
  assert.deepEqual(group.edition, krasEvidence.edition);
  assert.equal(krasEvidence.public_event_id, 'R000012');
  assert.equal(krasEvidence.registry_race_id, 'R000072');
  assert.deepEqual(group.links.map(link => link.route), ['Kras Trail 29 km', 'Kras Trail 52 km']);
  assert.deepEqual(group.links.map(link => link.year), [2027, 2027]);
  assert.deepEqual(group.links.map(link => link.kind), ['GPX', 'GPX']);
  assert.deepEqual(getGpxLinks(eventFor(group)), group.links);
  assert.deepEqual(group.links.map(link => ({ route: link.route, target_url: link.url, source_url: link.sourceUrl })),
    krasEvidence.links.map(link => ({ route: link.route, target_url: link.target_url, source_url: link.source_url })));
  for (const proof of krasEvidence.links) {
    assert.equal(proof.anonymous_direct_download.status, 200);
    assert.equal(proof.anonymous_direct_download.content_type, 'application/octet-stream');
    assert.match(proof.anonymous_direct_download.sha256, /^[a-f0-9]{64}$/);
    assert.ok(proof.anonymous_direct_download.bytes > 100_000);
    assert.ok(proof.gpx_validation.trackpoints > 1_000);
    assert.ok(proof.gpx_validation.computed_distance_km > 28);
  }
  assert.deepEqual(krasEvidence.excluded.map(entry => entry.distance_km), [10]);
  assert.ok(!group.links.some(link => link.url.includes(krasEvidence.excluded[0].drive_id)));
  const allowedDriveTargets = new Set(krasEvidence.links.map(link => link.target_url));
  for (const link of GPX_LINKS.flatMap(entry => entry.links)) {
    if (/drive\.google|docs\.google/i.test(link.url)) assert.ok(allowedDriveTargets.has(link.url), link.url);
  }
});

test('PTRF 2027 five historical GPX files have an exact, organizer-confirmed edition and checked provenance', () => {
  const confirmed = GPX_LINKS.filter(e => e.organizerConfirmedForEdition);
  assert.equal(confirmed.length, 1);
  const group = confirmed[0];
  assert.deepEqual(group.edition, ptrfEvidence.edition);
  assert.equal(ptrfEvidence.stableRaceId, 'R000089');
  assert.equal(ptrfEvidence.organizerConfirmation.on, '2026-11-12');
  assert.equal(ptrfEvidence.checkedOn, '2026-11-25');
  assert.equal(group.links.length, 5);
  assert.deepEqual(getGpxLinks(eventFor(group)), group.links);
  assert.equal(hasOrganizerConfirmedGpxEdition(eventFor(group)), true);
  assert.equal(new Set(group.links.map(l => l.url)).size, 5);
  for (const link of group.links) {
    const proof = ptrfEvidence.links.find(p => p.url === link.url);
    assert.ok(proof, link.url);
    assert.equal(link.sourceUrl, proof.sourceUrl);
    assert.equal(link.route, proof.route);
    assert.equal(link.year, proof.fileYear);
    assert.equal(link.kind, 'GPX');
    assert.equal(proof.httpStatus, 200);
    assert.match(proof.sha256, /^[a-f0-9]{64}$/);
    assert.ok(proof.points > 1);
    assert.ok(proof.approxLengthKm > 0);
    assert.ok(Math.abs(proof.approxLengthKm - proof.officialLengthKm) / proof.officialLengthKm < 0.04);
  }
});

test('exact year, row and full fingerprint required; no cross-year, family, renamed or moved row fallback', () => {
  for (const group of GPX_LINKS) {
    const event = eventFor(group);
    for (const [field, value] of Object.entries({ year: '2028', row: '999999', date: '2027-01-01', naziv_prireditve: `${event.naziv_prireditve} II`, place: `${event.place} II` })) {
      assert.deepEqual(getGpxLinks({ ...event, [field]: value }), [], `${group.edition.name}: ${field}`);
    }
    assert.deepEqual(getGpxLinks({ ...event, year: event.year === '2026' ? '2027' : '2026' }), []);
    for (const [field, value] of Object.entries({ year: '2028', row: '999999', date: '2027-01-01', naziv_prireditve: `${event.naziv_prireditve} II`, place: `${event.place} II` })) {
      assert.equal(hasOrganizerConfirmedGpxEdition({ ...event, [field]: value }), false);
    }
  }
  assert.deepEqual(getGpxLinks({ year: '2027', row: '17', date: '2027-05-28', naziv_prireditve: 'Kočevsko Outdoor Festival 2027', place: 'Kočevje' }), []);
});

test('year labels distinguish older, same, newer and unknown tracks in both languages', () => {
  const cases = [
    [2025, 'Arhivska GPX-sled 2025', 'Archived GPX track 2025'],
    [2027, 'GPX-sled z oznako 2027', 'GPX track labelled 2027'],
    [2028, 'GPX-sled z oznako 2028', 'GPX track labelled 2028'],
    [null, 'GPX-sled · letnica ni potrjena', 'GPX track · year unconfirmed']
  ];
  for (const [year, sl, en] of cases) {
    assert.equal(gpxYearLabel(year, '2027', 'sl'), sl);
    assert.equal(gpxYearLabel(year, '2027', 'en'), en);
  }
});

test('shared ZIP and repeated versions yield one button with distinct course names and conservative year', () => {
  const group = GPX_LINKS[0];
  const base = { ...group.links[0], kind: 'ZIP', url: 'https://example.org/tracks.zip' };
  const manifest = [{ ...group, links: [base, { ...base, route: 'Other course', year: null }, base] }];
  const links = getGpxLinks(eventFor(group), manifest);
  assert.equal(links.length, 1);
  assert.equal(links[0].route, `${base.route} / Other course`);
  assert.equal(links[0].year, null);
});

test('invalid target and provenance URLs fail closed', () => {
  const group = GPX_LINKS[0];
  for (const bad of ['javascript:alert(1)', 'data:text/html,hi', '//example.org/file.gpx', '/local.gpx', 'https://%', 'file:///tmp/course.gpx']) {
    for (const field of ['url', 'sourceUrl']) {
      assert.deepEqual(getGpxLinks(eventFor(group), [{ ...group, links: [{ ...group.links[0], [field]: bad }] }]), []);
    }
  }
});
