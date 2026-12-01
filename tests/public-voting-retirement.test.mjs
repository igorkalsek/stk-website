import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const routes = [
  ['src/pages/najbolj-glasovani-teki.astro', '/najbolj-glasovani-teki/', '/iskalnik-tekov/'],
  ['src/pages/en/most-voted-races.astro', '/en/most-voted-races/', '/en/find-races/']
];
const activeSurfaces = [
  'src/finder/race-finder-controller.ts',
  'src/pages/druzinam-prijazni-teki.astro',
  'src/pages/en/family-friendly-races.astro',
  'src/pages/tek/[year]/[slug].astro',
  'src/pages/en/races/[year]/[slug].astro'
];

describe('public voting retirement', () => {
  it('redirects both legacy routes to the localized finder without retaining a competing page', () => {
    const expectedRules = routes.flatMap(([sourceFile, path, destination]) => {
      assert.equal(existsSync(new URL(`../${sourceFile}`, import.meta.url)), false);
      assert.equal(routes.some(([, retiredPath]) => retiredPath === destination), false);
      return [`${path} ${destination} 301`, `${path.slice(0, -1)} ${destination} 301`];
    });
    const rules = read('public/_redirects').trim().split(/\r?\n/);
    const votingSources = new Set(expectedRules.map((rule) => rule.split(' ')[0]));
    const votingRules = rules.filter((rule) => votingSources.has(rule.trim().split(/\s+/)[0]));
    assert.deepEqual(votingRules, expectedRules);
  });

  it('removes voting from public navigation and the sitemap', () => {
    for (const file of ['src/navigation.ts', 'src/components/Footer.astro', 'src/components/Header.astro', 'src/utils-sitemap.ts']) {
      const source = read(file);
      assert.doesNotMatch(source, /najbolj-glasovani-teki|most-voted-races/);
    }
  });

  it('does not render vote CTAs or call the voting ranking API on active race surfaces', () => {
    for (const file of activeSurfaces) {
      const source = read(file);
      assert.doesNotMatch(source, /data-analytics-action=["']vote["']|vote enrichment|TOP_API_URL|\/top\?scope=upcoming/);
    }
  });

  it('preserves the dormant interest contract without exposing historical vote totals', () => {
    for (const file of ['src/pages/index.astro', 'src/pages/en/index.astro']) {
      const source = read(file);
      assert.match(source, /const showInterestOnHomepage = false;/);
      assert.match(source, /['"]\/api\/interest-preview['"]/);
      assert.doesNotMatch(source, /votes_total|vote_count|data-analytics-action=["']vote["']/);
    }
  });

  it('keeps historical vote identity, aggregation helpers, and analytics contracts intact', () => {
    assert.match(read('src/utils-vote.ts'), /enrichEventsWithVoteUrls/);
    assert.match(read('src/utils-build-data.ts'), /getTopVoteRowsCached/);
    assert.match(read('src/lib/stkAnalytics.ts'), /'vote_clicked'/);
    assert.match(read('src/lib/stkAnalytics.ts'), /'most_voted_results'/);
  });
});
