import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { GPX_LINKS } from '../.cache/dist-test/data/gpx-links.js';
import { getGpxLinks, gpxYearLabel, hasOrganizerConfirmedGpxEdition } from '../.cache/dist-test/utils-gpx.js';

const eventFor = ({ edition: e }) => ({ year: e.year, row: e.row, date: e.date, naziv_prireditve: e.name, place: e.place });
const evidence = JSON.parse(readFileSync(new URL('../docs/dev048-gpx/p1/recheck.json', import.meta.url)));
const krasEvidence = JSON.parse(readFileSync(new URL('../docs/dev048-gpx/p2/kras-trail-2027.json', import.meta.url)));
const isKras2027 = group => group.edition.year === '2027' && group.edition.row === '12';
const kocevskoEvidence = JSON.parse(readFileSync(new URL('../docs/dev048-gpx/p2/kocevsko-2027.json', import.meta.url)));
const isKocevsko2027 = group => group.edition.year === '2027' && group.edition.row === '17';
const ptrfEvidence = JSON.parse(readFileSync(new URL('../docs/dev048-gpx/p2/ptrf-2027.json', import.meta.url)));
const isKnap2027 = group => group.edition.year === '2027' && group.edition.row === '2';
const decemberEvidence = JSON.parse(readFileSync(new URL('../docs/dev048-gpx/p2/december-2027-links.json', import.meta.url)));
const decemberTargets = new Set(decemberEvidence.links.map(link => link.url));
const utvvFollowup = JSON.parse(readFileSync(new URL('../docs/dev048-gpx/p2/utvv-december-2027-followup.json', import.meta.url)));
const reviewedDecemberTargets = new Set([...decemberTargets, ...utvvFollowup.links.map(link => link.url)]);

test('Knap Trail 2027 only links the organiser’s undated 16 km GPX without edition confirmation', () => {
  const proof = JSON.parse(readFileSync(new URL('../docs/dev048-gpx/p2/knap-trail-2027.json', import.meta.url)));
  const groups = GPX_LINKS.filter(isKnap2027);
  assert.equal(groups.length, 1);
  const group = groups[0];
  assert.deepEqual(group.edition, proof.edition);
  assert.deepEqual(getGpxLinks(eventFor(group)), [{
    route: "T'Kratka 16 km", year: null, kind: 'GPX', url: proof.target_url, sourceUrl: proof.source_url
  }]);
  assert.equal(hasOrganizerConfirmedGpxEdition(eventFor(group)), false);
  assert.equal(proof.source_links_target, true);
  assert.equal(proof.anonymous_direct_download.status, 200);
  assert.equal(proof.gpx_validation.file_year, null);
  assert.equal(proof.gpx_validation.trackpoints, 523);
  assert.equal(proof.gpx_validation.computed_distance_km, 16.11);
});

test('public GPX selection retains the original P1 links and edition evidence', () => {
  assert.equal(GPX_LINKS.length, 18);
  assert.equal(GPX_LINKS.flatMap(e => e.links).length, 49);
  const p1Groups = GPX_LINKS.filter(group => !isKnap2027(group) && !isKras2027(group) && !isKocevsko2027(group) && !group.organizerConfirmedForEdition)
    .map(group => ({ ...group, links: group.links.filter(link => !reviewedDecemberTargets.has(link.url)) }))
    .filter(group => group.links.length);
  assert.equal(p1Groups.length, 13);
  assert.equal(p1Groups.flatMap(e => e.links).length, 29);
  for (const group of p1Groups) {
    assert.ok(evidence.bindings.some(b => JSON.stringify(b.edition) === JSON.stringify(group.edition)));
    assert.deepEqual(getGpxLinks(eventFor(group)).filter(link => !reviewedDecemberTargets.has(link.url)), group.links.map(link => ({ ...link, url: new URL(link.url).href, sourceUrl: new URL(link.sourceUrl).href })));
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

test('Kočevsko Outdoor Festival 2027 has exactly five checked organizer-linked ZIP/GPX files, not the old 30 km track', () => {
  const groups = GPX_LINKS.filter(isKocevsko2027);
  assert.equal(groups.length, 1);
  const group = groups[0];
  // The 26 Nov GPX proof records the historical 28 May festival-date binding; preserve
  // its provenance while moving only the public competition-day edition key to 29 May.
  assert.equal(kocevskoEvidence.edition.date, '2027-05-28');
  assert.deepEqual({ ...group.edition, date: kocevskoEvidence.edition.date }, kocevskoEvidence.edition);
  assert.equal(group.edition.date, '2027-05-29');
  assert.deepEqual(getGpxLinks({ ...eventFor(group), date: '2027-05-28' }), []);
  assert.equal(kocevskoEvidence.public_event_id, 'R000017');
  assert.equal(kocevskoEvidence.checked_at, '2026-11-26');
  assert.deepEqual(kocevskoEvidence.organizer_distances_km, [5, 10, 15, 25, 35, 50]);
  assert.deepEqual(group.links.map(l => l.route), ['5 km', '10 km', '15 km', '50 km', '25 km Deer Trail']);
  assert.deepEqual(group.links.map(l => l.year), [null, null, null, 2027, null]);
  assert.ok(group.links.every(l => l.kind === 'ZIP'));
  assert.equal(new Set(group.links.map(l => l.url)).size, 5);
  assert.equal(hasOrganizerConfirmedGpxEdition(eventFor(group)), false);
  assert.deepEqual(getGpxLinks(eventFor(group)), group.links);
  const declaredKm = [5, 10, 15, 50, 25];
  for (const [i, link] of group.links.entries()) {
    const proof = kocevskoEvidence.links[i];
    assert.equal(link.route, proof.route);
    assert.equal(link.year, proof.gpx_year_label);
    assert.equal(link.url, proof.target_url);
    assert.equal(link.sourceUrl, proof.source_url);
    assert.equal(proof.source_links_target, true);
    assert.equal(proof.anonymous_direct_download.status, 200);
    assert.equal(proof.anonymous_direct_download.content_type, 'application/zip');
    assert.ok(proof.anonymous_direct_download.bytes > 1000);
    assert.match(proof.anonymous_direct_download.sha256, /^[a-f0-9]{64}$/);
    assert.match(proof.gpx_validation.member_sha256, /^[a-f0-9]{64}$/);
    assert.match(proof.gpx_validation.archive_member, /\.gpx$/);
    assert.ok(proof.gpx_validation.trackpoints > 100);
    assert.ok(Math.abs(proof.gpx_validation.computed_distance_km - declaredKm[i]) < Math.max(1.1, declaredKm[i] * 0.1));
  }
  assert.deepEqual(kocevskoEvidence.excluded.map(item => item.route), ['35 km']);
  assert.match(kocevskoEvidence.excluded[0].source_link_target, /KOF_30_km\.zip$/);
  assert.ok(!group.links.some(l => l.url.includes('KOF_30_km.zip')));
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
  assert.deepEqual(getGpxLinks({ year: '2026', row: '17', date: '2027-05-28', naziv_prireditve: 'Kočevsko Outdoor Festival 2027', place: 'Kočevje' }), []);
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

test('December 2027 links use reviewed edition, organizer source and correct GPX type', () => {
  const review = decemberEvidence;
  assert.equal(review.links.length, 4);
  for (const proof of review.links) {
    const group = GPX_LINKS.find(group => group.edition.row === proof.edition.row && group.edition.year === '2027');
    assert.deepEqual(group.edition, proof.edition);
    const event = eventFor(group);
    const links = getGpxLinks(event);
    assert.deepEqual(links.find(link => link.url === proof.url), {
      route: proof.route, year: proof.year, kind: proof.kind, url: proof.url, sourceUrl: proof.sourceUrl
    });
    assert.equal(proof.http_status, 200);
    assert.ok(proof.trackpoints > 1);
    assert.match(proof.gpx_sha256, /^[a-f0-9]{64}$/);
    assert.deepEqual(getGpxLinks({...event, date: '2027-01-01'}), []);
    assert.equal(hasOrganizerConfirmedGpxEdition(event), false);
  }
  assert.ok(!GPX_LINKS.flatMap(group => group.links).some(link => link.url === "https://drive.google.com/uc?export=download&id=1lef0GZRVGf3DKZgm4c-sRBPIc62XodZI"));
});


test('UTVV 2027 follow-up replaces only two stale ZIPs and adds verified Castra', () => {
  const review = utvvFollowup;
  assert.equal(review.reviewed_at, '2026-12-22');
  assert.equal(review.links.length, 3);
  const groups = GPX_LINKS.filter(group => group.edition.row === '8' && group.edition.year === '2027');
  assert.equal(groups.length, 1);
  const group = groups[0];
  assert.deepEqual(group.links.map(link => link.route), ['Emperor', 'Gladiator', 'Centurion', 'Legionar', 'Asterix', 'Castra']);
  assert.ok(group.links.every(link => link.year === 2027));
  const event = eventFor(group);
  assert.deepEqual(getGpxLinks(event), group.links);
  for (const proof of review.links) {
    assert.deepEqual(group.edition, proof.edition);
    assert.deepEqual(getGpxLinks(event).find(link => link.route === proof.route), {
      route: proof.route, year: proof.year, kind: proof.kind, url: proof.url, sourceUrl: proof.sourceUrl
    });
    assert.equal(proof.source_http_status, 200);
    assert.equal(proof.http_status, 200);
    assert.match(proof.archive_sha256, /^[a-f0-9]{64}$/);
    assert.match(proof.gpx_sha256, /^[a-f0-9]{64}$/);
    assert.equal(proof.gpx_version, '1.1');
    assert.match(proof.gpx_member, /2027.*\.gpx$/);
    assert.ok(proof.archive_bytes > 0);
    assert.ok(proof.trackpoints > 1);
    assert.ok(Math.abs(proof.approx_length_2d_km - proof.official_detailed_length_km) / proof.official_detailed_length_km < 0.02);
    if (proof.supersedes) assert.ok(!group.links.some(link => link.url === proof.supersedes));
  }
  assert.deepEqual(getGpxLinks({...event, row: '9'}), []);
  assert.deepEqual(getGpxLinks({...event, date: '2027-04-24'}), []);
  assert.deepEqual(getGpxLinks({...event, place: 'Ajdovščina'}), []);
  assert.equal(hasOrganizerConfirmedGpxEdition(event), false);
});
