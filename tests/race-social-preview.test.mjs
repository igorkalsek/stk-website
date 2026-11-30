import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { describe, it } from 'node:test';
import { PILOT_SOCIAL_PREVIEWS, selectRaceSocialPreview } from '../src/race-social-preview.mjs';

const layout = readFileSync(new URL('../src/layouts/BaseLayout.astro', import.meta.url), 'utf8');
const detailPages = [
  readFileSync(new URL('../src/pages/tek/[year]/[slug].astro', import.meta.url), 'utf8'),
  readFileSync(new URL('../src/pages/en/races/[year]/[slug].astro', import.meta.url), 'utf8')
];

function jpegDimensions(bytes) {
  assert.equal(bytes.readUInt16BE(0), 0xffd8, 'JPEG starts with SOI');
  for (let offset = 2; offset < bytes.length;) {
    assert.equal(bytes[offset], 0xff, 'valid JPEG segment marker');
    const marker = bytes[offset + 1];
    if (marker === 0xda) break;
    const length = bytes.readUInt16BE(offset + 2);
    if ([0xc0, 0xc1, 0xc2, 0xc3].includes(marker)) {
      return { width: bytes.readUInt16BE(offset + 7), height: bytes.readUInt16BE(offset + 5) };
    }
    offset += 2 + length;
  }
  throw new Error('JPEG has no supported start-of-frame segment');
}

describe('bounded race-specific social preview pilot', () => {
  it('only selects the four current, fully matching edition snapshots', () => {
    assert.equal(PILOT_SOCIAL_PREVIEWS.length, 4);
    assert.equal(new Set(PILOT_SOCIAL_PREVIEWS.map((item) => item.imagePath)).size, 4);

    for (const item of PILOT_SOCIAL_PREVIEWS) {
      const event = {
        year: item.year, row: item.row, date: item.date,
        naziv_prireditve: item.rawTitle, place: item.place, region: item.region
      };
      assert.equal(selectRaceSocialPreview(event), item.imagePath);
      assert.equal(selectRaceSocialPreview({ ...event, row: Number(event.row) }), item.imagePath);
      for (const [field, altered] of [
        ['year', '2030'], ['row', '9999'], ['date', '2030-01-01'],
        ['naziv_prireditve', 'Spremenjeno ime'], ['place', 'Drug kraj'],
        ['region', 'Druga regija']
      ]) assert.equal(selectRaceSocialPreview({ ...event, [field]: altered }), null, `${field} mismatch`);
    }

    assert.equal(selectRaceSocialPreview(null), null);
    assert.equal(selectRaceSocialPreview(undefined), null);
    assert.equal(selectRaceSocialPreview({ year: '2027', row: '263' }), null);
  });

  it('ships actual lightweight 1200 × 630 JPEG assets for the exact four editions', () => {
    for (const item of PILOT_SOCIAL_PREVIEWS) {
      assert.match(item.imagePath, /^\/images\/social-previews\/(2026|2027)-r\d{6}-v1\.jpg$/);
      const file = new URL(`../public${item.imagePath}`, import.meta.url);
      assert.deepEqual(jpegDimensions(readFileSync(file)), { width: 1200, height: 630 });
      assert.ok(statSync(file).size < 100_000, `${item.imagePath} stays under 100 kB`);
    }
  });

  it('uses the selected preview only on the two race-detail templates', () => {
    for (const detail of detailPages) {
      assert.match(detail, /selectRaceSocialPreview\(event\)/);
      assert.match(detail, /openGraphImagePath=\{openGraphImagePath\}/);
      assert.match(detail, /openGraphImageAlt=\{openGraphImagePath && event \?/);
    }
    assert.match(layout, /openGraphImagePath\s*\?\s*new URL\(openGraphImagePath, Astro\.site\)\.href/);
    assert.match(layout, /: 'https:\/\/tekaski-koledar\.si\/stk-logo\.jpeg'/);
    assert.match(layout, /\{openGraphImagePath && <meta property="og:image:width" content="1200" \/>\}/);
    assert.match(layout, /\{openGraphImagePath && <meta property="og:image:height" content="630" \/>\}/);
    assert.match(layout, /openGraphImagePath \? 'summary_large_image' : 'summary'/);
    assert.match(layout, /\{openGraphImagePath && <meta name="twitter:image" content=\{openGraphImageUrl\} \/>\}/);
  });
});
