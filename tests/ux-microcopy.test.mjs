import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { proposalFormLocales } from '../.cache/dist-test/proposal-form/proposal-form-locales.js';
import { englishRaceFinderLocale, sloveneRaceFinderLocale } from '../.cache/dist-test/finder/race-finder-locales.js';

const source = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

test('EN form privacy link uses the existing SL destination with an honest language label', () => {
  const form = source('components/RaceProposalForm.astro');
  assert.match(form, /id="proposal-email-helper"[^\n]*<a href="\/o-projektu-in-zasebnost\/">/);
  assert.doesNotMatch(form, /\/en\/about\//);
  assert.match(proposalFormLocales.en.helpers.privacy, /in Slovenian/);
  assert.doesNotMatch(proposalFormLocales.sl.helpers.privacy, /in Slovenian/);
});

test('finder start label is natural Slovene; EN and deadline filter semantics stay unchanged', () => {
  assert.equal(sloveneRaceFinderLocale.startLabel, 'Štart ob');
  assert.equal(englishRaceFinderLocale.startLabel, 'start');
  assert.match(source('pages/iskalnik-tekov.astro'), /data-quick-pick="deadlines-soon">Roki v 14 dneh<\/button>/);
  assert.match(source('finder/race-finder-controller.ts'), /quickPick === 'deadlines-soon'\)\s*\{\s*resolved\.deadline = 'within-14'/);
});

test('SL about/privacy wording agrees in footer, heading and title without changing the route', () => {
  assert.match(source('components/Footer.astro'), /href: '\/o-projektu-in-zasebnost\/', label: 'O projektu in zasebnosti'/);
  assert.match(source('components/AboutPrivacyContent.astro'), /<h1 id="about-privacy-title">O projektu in zasebnosti<\/h1>/);
  const page = source('pages/o-projektu-in-zasebnost.astro');
  assert.match(page, /title="O projektu in zasebnosti \| Slovenski Tekaški Koledar"/);
  assert.match(page, /canonicalPath="\/o-projektu-in-zasebnost\/"/);
});
