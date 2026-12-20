import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const component = readFileSync(new URL('../src/components/HomeUpcomingRaces.astro', import.meta.url), 'utf8');
const pages = {
  sl: readFileSync(new URL('../src/pages/index.astro', import.meta.url), 'utf8'),
  en: readFileSync(new URL('../src/pages/en/index.astro', import.meta.url), 'utf8')
};

test('both homepages render cached upcoming race cards in their initial HTML', () => {
  for (const [lang, source] of Object.entries(pages)) {
    assert.match(source, /getPublicYearData\(DEFAULT_PUBLIC_YEAR\)/, `${lang} should reuse cached Master build data`);
    assert.match(source, new RegExp(`<HomeUpcomingRaces events=\\{initialUpcomingEvents\\} lang="${lang}" \\/>`));
  }
  assert.doesNotMatch(pages.sl, /Najbližji teki bodo prikazani tukaj/);
  assert.doesNotMatch(pages.en, /Nearest races will appear here/);
});

test('static cards preserve localized detail paths and the client analytics contract', () => {
  assert.match(component, /buildEnglishEventDetailPath/);
  assert.match(component, /buildEventDetailPath/);
  assert.match(component, /data-analytics-placement="home_this_week"/);
  for (const attribute of ['event-id', 'event-name', 'event-date', 'event-year']) {
    assert.match(component, new RegExp(`data-analytics-${attribute}=`));
  }
  assert.match(component, /getStableEventId\(event\)/);
  assert.match(component, /data-analytics-link-type/);
});

test('only upcoming cards add fail-closed AI thumbnails, with the same renderer after API refresh', () => {
  assert.match(component, /selectHomePlaceAiThumbnail\(/);
  assert.match(component, /renderHomePlaceAiThumbnail\(thumbnail, lang\)/);
  assert.match(component, /home-race-card-info/);
  assert.match(component, /const headingHtml = `<div class="event-card-heading">\$\{imageHtml \+ dateHtml\}/, 'static image must occupy the left card column');
  for (const [lang, source] of Object.entries(pages)) {
    assert.match(source, /<HomeHorizon [^>]*>[\s\S]*<PlaceAiNotice[^>]*class="home-place-ai-note"[\s\S]*<HomeUpcomingRaces /, `${lang} must disclose AI imagery before upcoming cards`);
    assert.match(source, /<div class="event-card-heading">\s*\$\{imageHtml\}\s*<time/, `${lang} refreshed image must occupy the left card column`);
    assert.doesNotMatch(source, /home-race-card-info[^`]*\$\{imageHtml\}/, `${lang} image must not crowd the place line`);
    const nearestLoader = source.slice(source.indexOf('async function loadNearestEvents()'), source.indexOf('async function loadStats()'));
    assert.match(nearestLoader, /selectHomePlaceAiThumbnail\(/, `${lang} dynamic cards must check edition identity`);
    assert.match(nearestLoader, new RegExp(`renderHomePlaceAiThumbnail\\(thumbnail, '${lang}'\\)`));
    const topLoader = source.slice(source.indexOf('async function loadTopEvents()'), source.indexOf('async function loadRecentUpdates()'));
    assert.doesNotMatch(topLoader, /renderHomePlaceAiThumbnail/);
  }
});

test('DEV-061 selected 4:3 crop is the only homepage thumbnail aspect ratio', () => {
  const css = readFileSync(new URL('../src/styles/global.css', import.meta.url), 'utf8');
  assert.match(css, /home-race-place-image\s*\{[\s\S]*?aspect-ratio:\s*4\s*\/\s*3/);
  assert.doesNotMatch(css, /dev061-thumb-ratio/);
  for (const [lang, source] of Object.entries(pages)) {
    assert.doesNotMatch(source, /dev061_ratio|dev061ThumbRatio|dev061Ratio/, `${lang} should no longer toggle crop ratios`);
  }
});

test('cached and refreshed upcoming cards put the bookmark by the title and details before registration', () => {
  for (const source of [component, ...Object.values(pages)]) {
    const card = source === component ? source : source.slice(source.indexOf('async function loadNearestEvents()'), source.indexOf('async function loadStats()'));
    assert.match(card, /race-card-title-row.*renderCardBookmark/);
    const linksAt = card.indexOf('const links = [');
    const actions = card.slice(linksAt, card.indexOf("].filter(Boolean).join('');", linksAt));
    assert.ok(actions.indexOf('race-card-details') < actions.indexOf("action.kind === 'registration'"));
    assert.doesNotMatch(card, /renderCalendarOptions|action.kind !== 'registration'/);
  }
});

test('failed refreshes retain static cards and successful refreshes replace rather than append', () => {
  for (const [lang, source] of Object.entries(pages)) {
    const nearestLoader = source.slice(source.indexOf('async function loadNearestEvents()'), source.indexOf('async function loadStats()'));
    const catchBlock = nearestLoader.slice(nearestLoader.indexOf('} catch (error)'));
    assert.doesNotMatch(catchBlock, /container\.innerHTML\s*=/, `${lang} failure must retain server-rendered cards`);
    const startup = source.slice(source.indexOf('if (enableApiDebug) createDebugPanel();'));
    assert.ok(startup.indexOf('initSavedRaceButtons(initialNearestEvents)') < startup.indexOf('loadNearestEvents()'), `${lang} should initialize static save buttons before starting the API refresh`);
    assert.match(nearestLoader, /container\.innerHTML = eventCards/, `${lang} success should replace changed cards`);
    assert.doesNotMatch(nearestLoader, /insertAdjacentHTML|container\.append/, `${lang} refresh must not append duplicate cards`);
    assert.match(nearestLoader, /normalizeRenderedCards\(container\.innerHTML\) !== normalizeRenderedCards\(eventCards\)/, `${lang} should avoid replacing identical initial markup`);
    assert.match(nearestLoader, /container\.innerHTML = eventCards;\s*initSavedRaceButtons\(container\);/, `${lang} should initialize newly replaced buttons`);
    assert.doesNotMatch(nearestLoader, /}\s*initSavedRaceButtons\(container\);\s*setStatus\('nearest'/, `${lang} should not reinitialize unchanged static buttons`);
  }
});
