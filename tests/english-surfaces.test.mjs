import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatEnglishSurface } from '../.cache/dist-test/utils-english.js';
import { formatDetailSurface } from '../.cache/dist-test/utils-race-detail-view.js';
import { formatSeasonSurfaceLabel } from '../.cache/dist-test/utils-my-season.js';
import { formatPlanningSurface } from '../.cache/dist-test/utils-planning-2027.js';
import { englishRaceFinderLocale } from '../.cache/dist-test/finder/race-finder-locales.js';

const surfaces = [
  ['cesta', 'Road'], ['asfalt', 'Asphalt'], ['makadam', 'Gravel road'],
  ['trail', 'Trail'], ['cesta/trail', 'Road/trail'], ['gorski', 'Mountain'],
  ['gorski tek', 'Mountain race'], ['gorski/trail', 'Mountain/trail'],
  ['stadion', 'Track'], ['atletska', 'Track'], ['kros', 'Cross-country'],
  ['oviratlon', 'Obstacle run'], ['stopnice', 'Stairs']
];

test('all supported and legacy surfaces have one English display label across views', () => {
  for (const [source, expected] of surfaces) {
    for (const value of [source, ' ' + source.toUpperCase() + ' ']) {
      assert.equal(formatEnglishSurface(value), expected);
      assert.equal(formatDetailSurface(value, 'en'), expected);
      assert.equal(formatSeasonSurfaceLabel(value, 'en'), expected);
      assert.equal(formatPlanningSurface(value, 'en'), expected);
      assert.equal(englishRaceFinderLocale.formatSurface(value), expected);
    }
    assert.equal(formatDetailSurface(source, 'sl'), source[0].toUpperCase() + source.slice(1));
    assert.equal(formatSeasonSurfaceLabel(source, 'sl'), source);
    assert.equal(formatPlanningSurface(source, 'sl'), source);
  }
});

test('missing and unknown source data remain missing or unclassified', () => {
  assert.equal(formatEnglishSurface('  '), '');
  assert.equal(formatDetailSurface('', 'en'), '');
  assert.equal(formatEnglishSurface('nov tip'), 'Nov tip');
  assert.equal(formatEnglishSurface('constructor'), 'Constructor');
});
