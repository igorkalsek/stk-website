import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compactSearchTitle } from '../src/utils-seo-title.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const titles = [
  'Tekaški koledar Slovenije – teki 2026 in 2027 | Slovenski Tekaški Koledar',
  '28. Gorski tek v spomin na Fabjana Furlana na Nanos | Run Slovenia Race Calendar',
  '28. Gorski tek v spomin na Fabjana Furlana na Nanos | Slovenski Tekaški Koledar',
  'Vinotek 2026 – prvi čezmejni vinski tek v Sloveniji | Slovenski Tekaški Koledar',
  'AC Frimobil 16. Velikonočni tek okrog Šmartinskega jezera | Slovenski Tekaški Koledar',
  'KZTL 2026/27 – Sv. Jošt nad Kranjem (3. krog) | Slovenski Tekaški Koledar',
];

test('Bing title candidates preserve the primary names and meet the 69-character guide', () => {
  for (const title of titles) {
    const compact = compactSearchTitle(title);
    assert.ok([...compact].length <= 69, compact);
    assert.equal(compact.replace(/ \| (STK|Run Slovenia|STK EN|EN)$/, ''), title.replace(/ \| (Slovenski Tekaški Koledar|Run Slovenia Race Calendar)$/, ''));
  }
});
test('short titles and other deliberately authored titles are not rewritten; no event name is cut', () => {
  const short = 'Knap Trail 2027 | Slovenski Tekaški Koledar';
  assert.equal(compactSearchTitle(short), short);
  assert.equal(compactSearchTitle('A'.repeat(65) + ' | Slovenski Tekaški Koledar'), 'A'.repeat(65));
  assert.equal(compactSearchTitle('A'.repeat(75) + ' | Run Slovenia Race Calendar'), 'A'.repeat(75));
  assert.equal(compactSearchTitle('A'.repeat(75) + ' | Other title'), 'A'.repeat(75) + ' | Other title');
  assert.equal(compactSearchTitle('A'.repeat(55) + ' | Run Slovenia Race Calendar'), 'A'.repeat(55) + ' | STK EN');
  assert.equal(compactSearchTitle('A'.repeat(55) + ' | Slovenski Tekaški Koledar'), 'A'.repeat(55) + ' | STK');
  assert.equal(compactSearchTitle('A'.repeat(52) + ' | Run Slovenia Race Calendar'), 'A'.repeat(52) + ' | Run Slovenia');
});
test('only the HTML search title is compacted; social metadata remains unchanged', () => {
  const layout = read('src/layouts/BaseLayout.astro');
  assert.match(layout, /<title>\{compactSearchTitle\(pageTitle\)\}<\/title>/);
  assert.match(layout, /<meta property="og:title" content=\{pageTitle\}/);
  assert.match(layout, /<meta name="twitter:title" content=\{pageTitle\}/);
});
test('intentional decorative photos and adjacent-text footer logo retain explicit empty alt; meaningful images retain labels', () => {
  const footer = read('src/components/Footer.astro');
  assert.match(footer, /<img class="footer-logo" src="\/stk-logo\.jpeg" alt=""\s*\/>\s*<p class="footer-title">Slovenski Tekaški Koledar \(STK\)<\/p>/);
  const horizon = read('src/components/HomeHorizon.astro');
  assert.match(horizon, /<div class="horizon" aria-hidden="true">/);
  assert.equal((horizon.match(/<img[^>]*\balt=""[^>]*>/g) ?? []).length, 3);
  assert.match(read('src/components/Header.astro'), /<img[^>]*alt="Slovenski Tekaški Koledar"/);
  assert.match(read('src/components/PlaceAi.astro'), /alt=\{image.alt\}/);
  assert.match(read('src/components/PlacePhoto.astro'), /alt=\{photo.alt\}/);
});
