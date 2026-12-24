import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('both homepage heroes retain spotlight and load integrated Slovenia triptych with a single disclosure', () => {
  for (const page of ['../src/pages/index.astro', '../src/pages/en/index.astro']) {
    const markup = source(page);
    assert.match(markup, /<HomeSpotlightRace /);
    assert.match(markup, /class="home-hero-lockup"/);
    assert.match(markup, /<HomeHorizon \/>/);
    assert.equal((markup.match(/<PlaceAiNotice /g) ?? []).length, 1);
    assert.match(markup, /<PlaceAiNotice [^>]*home class="home-place-ai-note"/);
  }
  const visual = source('../src/components/HomeHorizon.astro');
  assert.match(visual, /mojstrana-aerial\.webp[^>]*fetchpriority="high"/);
  assert.match(visual, /izola-aerial\.webp/);
  assert.match(visual, /ljubljana-panorama\.webp/);
  assert.match(visual, /grid-template-columns: repeat\(3,/);
  assert.match(visual, /grid-template-columns: 1.55fr 1fr 1fr/);
});

test('spotlight remains keyboard-accessible with a compact icon action', () => {
  const component = source('../src/components/HomeSpotlightRace.astro');
  assert.match(component, /class="home-spotlight-foot"/);
  assert.match(component, /class="home-spotlight-cta premium-icon-action" data-spotlight-cta/);
  assert.match(component, /class="sr-only">\{en \? 'Explore this race' : 'Oglejte si tek'\}/);
});

test('hero strip defaults to 2027, keeps two live metrics per year and leaves groups in discovery', () => {
  const component = source('../src/components/HomeYearStats.astro');
  const discovery = source('../src/components/FeatureDiscovery.astro');
  assert.match(component, /const defaultYear: PublicYear = '2027'/);
  assert.match(component, /data-home-stat-year=\{year\} aria-pressed=/);
  assert.match(component, /hidden data-home-stat-panel="2026"/);
  assert.doesNotMatch(component, /Koledar se dopolnjuje|Calendar in progress|home-stats-year-link|group_runs_total/);
  assert.equal((component.match(/class="home-hero-metric /g) ?? []).length, 4);
  for (const hook of ['confirmed_public_events_total', 'family_friendly_total', 'data-year-stat="confirmed"', 'data-year-stat="family"']) {
    assert.ok(component.includes(hook), hook);
  }
  assert.match(component, /data-home-year-stats="2027"/);
  for (const path of ['?year=2026', '?year=2027']) assert.ok(component.includes(path), path);
  assert.match(component, /href=\{`\$\{family\}\?year=2027`\}/);
  assert.match(component, /'Confirmed races in 2026: '/);
  assert.match(discovery, /href=\{groupPath\}/);
});
