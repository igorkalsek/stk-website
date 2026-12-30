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
    assert.match(source, /selectRacePlaceAi\(/);
    assert.match(source, /<PlaceAi image=\{placeAi\} hero \/>/);
    assert.ok(source.indexOf('<PlaceAi image') < source.indexOf('<PlaceAiNotice'), 'visible AI notice must follow the illustration as a caption');
    assert.match(source, new RegExp(`<PlacePhoto photo=\\{placePhoto\\} lang="${lang}"`));
    const imagePosition = source.indexOf('class="event-detail-hero-visual event-detail-place-image"');
    assert.ok(imagePosition >= 0, 'place image must have the hero visual class');
    assert.ok(imagePosition < source.indexOf('event-detail-primary-actions'), 'editorial cover and credits must precede the programme and CTAs');
    assert.ok(imagePosition < source.indexOf('class="event-detail-page-grid"'), 'place image must live inside the profile hero');
    assert.ok(imagePosition < source.indexOf('event-detail-summary-grid'), 'place image must precede optional quick facts');
    assert.ok(imagePosition < source.indexOf('event-detail-info-card-grid'), 'place image must precede registration and route details');
    assert.ok(imagePosition < source.indexOf('event-detail-my-race-panel'), 'place image must precede personal tools');
  }
});

test('AI card is normally 16:9/lazy, with explicit eager editorial cover and localized alt text', () => {
  const source = read('../src/components/PlaceAi.astro');
  assert.match(source, /\{image && \(/);
  assert.match(source, /loading=\{hero \? "eager" : "lazy"\}/);
  assert.match(source, /aspect-ratio: 16 \/ 9/);
  assert.match(source, /sizes=\{image\.responsive && /);
  assert.match(source, /alt=\{image\.alt\}/);
  assert.doesNotMatch(source, /figcaption|position: absolute/);
});

test('photo component is normally lazy, with explicit eager editorial cover and attribution', () => {
  const source = read('../src/components/PlacePhoto.astro');
  assert.match(source, /\{photo && \(/);
  assert.match(source, /loading=\{hero \? "eager" : "lazy"\}/);
  assert.match(source, /object-fit: cover/);
  assert.match(source, /max-width: 640px/);
  assert.match(source, /photo\.source/);
  assert.match(source, /photo\.licenseUrl/);
  assert.match(source, /photo\.alt/);
  assert.match(source, /Izrez za prikaz/);
  assert.match(source, /Cropped for display/);
  assert.match(source, /\{cropLabel\}/);
  assert.match(source, /text-decoration:\s*underline;/);
});
