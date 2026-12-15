import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('both homepage heroes retain spotlight and load Obzorje C with a single disclosure', () => {
  for (const page of ['../src/pages/index.astro', '../src/pages/en/index.astro']) {
    const markup = source(page);
    assert.match(markup, /<HomeSpotlightRace /);
    assert.match(markup, /class="home-hero-lockup"/);
    assert.match(markup, /<HomeHorizon \/>/);
    assert.equal((markup.match(/<PlaceAiNotice /g) ?? []).length, 1);
    assert.match(markup, /<PlaceAiNotice [^>]*home class="home-place-ai-note"/);
  }
  const visual = source('../src/components/HomeHorizon.astro');
  assert.match(visual, /C900\.webp/);
  assert.match(visual, /C1650\.webp[^>]*fetchpriority="high"/);
});

test('spotlight remains keyboard-accessible with a compact icon action', () => {
  const component = source('../src/components/HomeSpotlightRace.astro');
  assert.match(component, /class="home-spotlight-foot"/);
  assert.match(component, /class="home-spotlight-cta premium-icon-action" data-spotlight-cta/);
  assert.match(component, /class="sr-only">\{en \? 'Explore this race' : 'Oglejte si tek'\}/);
});

test('both years use icon chips and keep the original live-data hooks', () => {
  const component = source('../src/components/HomeYearStats.astro');
  assert.doesNotMatch(component, /Koledar se dopolnjuje|Calendar in progress/);
  assert.equal((component.match(/class="home-stat-chip(?: home-stat-chip-confirmed)?"/g) ?? []).length, 5);
  for (const hook of ['confirmed_public_events_total', 'family_friendly_total', 'group_runs_total', 'data-year-stat="confirmed"', 'data-year-stat="family"']) {
    assert.ok(component.includes(hook), hook);
  }
  assert.match(component, /data-home-year-stats="2027"/);
  assert.doesNotMatch(component, /home-stats-year-link/);
  for (const path of ['?year=2026', '?year=2027']) assert.ok(component.includes(path), path);
  assert.match(component, /href=\{groups\}/);
  assert.match(component, /href=\{`\$\{family\}\?year=2027`\}/);
  assert.match(component, /'Confirmed races in 2026: '/);
});
