import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('both language profiles keep strict edition identity and select AI before preserved photos', () => {
  const cases = [
    ['../src/pages/tek/[year]/[slug].astro', 'sl'],
    ['../src/pages/en/races/[year]/[slug].astro', 'en']
  ];
  for (const [path, lang] of cases) {
    const source = read(path);
    assert.match(source, /resolveNearbyEditionLocation\(event, NEARBY_EDITION_LOCATIONS\)/);
    assert.match(source, /NEARBY_EDITION_BINDINGS\.find/);
    assert.match(source, /binding\.expectedDate === event\.date/);
    assert.match(source, /binding\.expectedTitle === event\.naziv_prireditve/);
    assert.match(source, /binding\.expectedPlace === event\.place/);
    assert.match(source, /binding\.expectedRegion === event\.region/);
    assert.match(source, new RegExp(`selectPublicPlacePhoto\\(photoBinding\\?\\.placeId, placePhotoCatalogue\\.entries, '${lang}'\\)`));
    assert.match(source, new RegExp(`selectApprovedPlaceAi\\(photoBinding\\?\\.placeId, placeAiPilot\\.entries, '${lang}'\\)`));
    assert.match(source, new RegExp(`<PlaceAi image=\\{placeAi\\} lang="${lang}"`));
    assert.match(source, new RegExp(`<PlacePhoto photo=\\{placeAi \\? null : placePhoto\\} lang="${lang}"`));
    assert.ok(source.indexOf('<PlaceAi') > source.indexOf('event-detail-my-race-panel'), 'AI card must follow registration details and personal tools');
    assert.ok(source.indexOf('<PlacePhoto') > source.indexOf('event-detail-primary-actions'), 'photo must follow event actions');
  }
});

test('AI card is 16:9, small, lazy-loaded, responsive and labelled in both languages', () => {
  const source = read('../src/components/PlaceAi.astro');
  assert.match(source, /\{image && \(/);
  assert.match(source, /loading="lazy"/);
  assert.match(source, /aspect-ratio: 16 \/ 9/);
  assert.match(source, /width: min\(100%, 480px\)/);
  assert.match(source, /@media \(max-width: 640px\)/);
  assert.match(source, /Simbolna slika · AI/);
  assert.match(source, /Illustrative image · AI/);
  assert.match(source, /ne prikazuje dejanskega štarta ali trase teka/);
  assert.match(source, /not the actual race start or route/);
  assert.match(source, /title=\{explanation\}/);
  assert.match(source, /text-align: right/);
  assert.doesNotMatch(source, /position: absolute|background: rgba\(/, 'subtle caption belongs below, not over the image');
});

test('photo component is lazy, responsive, attributed, and has no decorative fallback', () => {
  const source = read('../src/components/PlacePhoto.astro');
  assert.match(source, /\{photo && \(/);
  assert.match(source, /loading="lazy"/);
  assert.match(source, /object-fit: cover/);
  assert.match(source, /max-width: 640px/);
  assert.match(source, /photo\.source/);
  assert.match(source, /photo\.licenseUrl/);
  assert.match(source, /photo\.alt/);
  assert.match(source, /Izrez za prikaz/);
  assert.match(source, /Cropped for display/);
  assert.match(source, /\{cropLabel\}/);
  assert.match(source, /color:\s*#f2f8fa;/);
  assert.match(source, /text-decoration:\s*underline;/);
});
