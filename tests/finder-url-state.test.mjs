import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it, mock } from 'node:test';
import { buildDetailUrlWithFinderReturn, buildFinderUrl, buildFinderUrlForLanguage, buildFinderUrlForYear, clearFinderUrlState, parseFinderUrlState, resolveFinderReturnUrl, serializeFinderUrlState, stateForYear } from '../.cache/dist-test/utils-finder-url-state.js';

before(() => mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-31T22:59:00Z') }));
after(() => mock.timers.reset());

const qs = (state) => serializeFinderUrlState(state).toString();

describe('finder URL state utility', () => {
  it('serializes empty state to an empty query', () => assert.equal(qs({}), ''));
  it('keeps explicit 2026', () => assert.equal(qs({ year: '2026' }), 'year=2026'));
  it('keeps 2027', () => assert.equal(qs({ year: '2027' }), 'year=2027'));
  it('round-trips all public filters', () => {
    const input = new URLSearchParams('year=2027&q=Trail&month=08&region=Gorenjska&surface=trail&distance=over-10-to-half&fee=20&deadline=within-14&sort=registration-deadline&family=1&raceDay=1&route=1&elevation=max-800&quick=trail,kids');
    const parsed = parseFinderUrlState(input);
    assert.equal(qs(parsed), 'year=2027&q=Trail&month=08&region=Gorenjska&surface=trail&distance=over-10-to-half&fee=20&deadline=within-14&sort=registration-deadline&family=1&raceDay=1&route=1&elevation=max-800&quick=trail%2Ckids');
  });
  it('URL-encodes region and query text', () => assert.equal(qs({ q: 'Nočna 10ka', region: 'Zasavje & Posavje' }), 'q=No%C4%8Dna+10ka&region=Zasavje+%26+Posavje'));
  it('removes defaults', () => assert.equal(qs({ year: '2026', q: ' ', distance: 'all', sort: 'date', family: false, quick: [] }), 'year=2026'));
  it('ignores unknown values', () => assert.deepEqual(parseFinderUrlState(new URLSearchParams('year=2028&month=13&distance=x&fee=99&deadline=x&sort=my-races&elevation=x&quick=x')).quick, []));
  it('accepts boolean parameters only as 1', () => {
    assert.equal(parseFinderUrlState(new URLSearchParams('family=true&raceDay=0&route=1')).family, false);
    assert.equal(parseFinderUrlState(new URLSearchParams('family=true&raceDay=0&route=1')).route, true);
  });
  it('preserves an explicit past-races opt-in through sharing, year, language and profile return', () => {
    const state = parseFinderUrlState(new URLSearchParams('q=So%C4%8Da&past=1'));
    assert.equal(state.past, true);
    assert.equal(buildFinderUrlForYear('/iskalnik-tekov/', state, '2027'), '/iskalnik-tekov/?year=2027&q=So%C4%8Da&past=1');
    const finder = buildFinderUrlForLanguage(state, 'en');
    assert.equal(finder, '/en/find-races/?year=2026&q=So%C4%8Da&past=1');
    const detail = buildDetailUrlWithFinderReturn('/en/races/2026/soca/', '/en/find-races/', state);
    assert.equal(resolveFinderReturnUrl(new URL(detail, 'https://tekaski-koledar.si').searchParams, 'en', '2026').href, finder);
    assert.equal(parseFinderUrlState(new URLSearchParams('past=true')).past, false);
    assert.equal(clearFinderUrlState('2026').past, false);
  });
  it('round-trips the verified results scope independently of legacy past links', () => {
    const state = parseFinderUrlState(new URLSearchParams('year=2026&q=Knap&results=1'));
    assert.equal(state.results, true);
    assert.equal(state.past, true);
    assert.equal(qs(state), 'year=2026&q=Knap&results=1');
    assert.equal(buildFinderUrlForLanguage(state, 'en'), '/en/find-races/?year=2026&q=Knap&results=1');
    assert.equal(buildFinderUrlForYear('/iskalnik-tekov/', state, '2027'), '/iskalnik-tekov/?year=2027&q=Knap&results=1');
    assert.equal(parseFinderUrlState(new URLSearchParams('past=1')).results, false);
    assert.equal(clearFinderUrlState('2026').results, false);
  });
  it('deduplicates and stably orders quick picks', () => assert.equal(qs({ quick: ['kids', 'trail', 'kids', 'budget'] }), 'quick=budget%2Ctrail%2Ckids'));
  it('does not serialize sort=my-races', () => assert.equal(qs({ sort: 'my-races' }), ''));
  it('preserves additional-data filters and quick picks for 2027', () => {
    const input = parseFinderUrlState(new URLSearchParams('year=2027&fee=20&deadline=within-14&raceDay=1&route=1&elevation=max-800&quick=deadlines-soon,budget,route'));
    assert.equal(qs(stateForYear(input, '2027')), 'year=2027&fee=20&deadline=within-14&raceDay=1&route=1&elevation=max-800&quick=deadlines-soon%2Cbudget%2Croute');
  });
  it('preserves the upcoming-deadlines view across both languages and years', () => {
    const sl = parseFinderUrlState(new URLSearchParams('year=2027&deadline=upcoming&sort=registration-deadline'));
    assert.equal(buildFinderUrlForLanguage(sl, 'sl'), '/iskalnik-tekov/?year=2027&deadline=upcoming&sort=registration-deadline');
    assert.equal(buildFinderUrlForLanguage(stateForYear(sl, '2026'), 'en'), '/en/find-races/?year=2026&deadline=upcoming&sort=registration-deadline');
  });
  it('preserves parameters during language switching', () => assert.equal(buildFinderUrlForLanguage({ month: '08', surface: 'trail', family: true }, 'en'), '/en/find-races/?month=08&surface=trail&family=1'));
  it('clear keeps only active 2027', () => assert.equal(buildFinderUrl('/iskalnik-tekov/', clearFinderUrlState('2027')), '/iskalnik-tekov/?year=2027'));
  it('year URL builder keeps additional filters for 2027', () => assert.equal(buildFinderUrlForYear('/iskalnik-tekov/', { q: 'tek', fee: '20', quick: ['budget', 'trail'] }, '2027'), '/iskalnik-tekov/?year=2027&q=tek&fee=20&quick=budget%2Ctrail'));

  it('resets public sort back to date and switches between public non-default sorts', () => {
    assert.equal(parseFinderUrlState(new URLSearchParams('sort=registration-min')).sort, 'registration-min');
    assert.equal(parseFinderUrlState(new URLSearchParams('')).sort, 'date');
    assert.equal(parseFinderUrlState(new URLSearchParams('sort=registration-max')).sort, 'registration-max');
  });
  it('keeps local my-races private during serialization', () => assert.equal(qs({ sort: 'my-races' }), ''));
});

describe('finder return context', () => {
  const complete2027State = parseFinderUrlState(new URLSearchParams('year=2027&q=Nočna 10ka&month=08&region=Gorenjska&surface=trail&distance=over-10-to-half&fee=20&deadline=within-14&sort=registration-deadline&family=1&raceDay=1&route=1&elevation=max-800&quick=trail,kids'));

  const returnParamsFromDetail = (detailUrl) => new URL(detailUrl, 'https://tekaski-koledar.si').searchParams;

  it('builds a Slovenian detail navigation URL with every supported 2027 finder parameter', () => {
    const detailUrl = buildDetailUrlWithFinderReturn('/tek/2027/nocna-10ka/', '/iskalnik-tekov/', complete2027State);
    const resolved = resolveFinderReturnUrl(returnParamsFromDetail(detailUrl), 'sl', '2027');
    assert.equal(resolved.hasContext, true);
    assert.equal(resolved.href, '/iskalnik-tekov/?year=2027&q=No%C4%8Dna+10ka&month=08&region=Gorenjska&surface=trail&distance=over-10-to-half&fee=20&deadline=within-14&sort=registration-deadline&family=1&raceDay=1&route=1&elevation=max-800&quick=trail%2Ckids');
  });

  it('builds and resolves the equivalent English return context for 2026', () => {
    const state = parseFinderUrlState(new URLSearchParams({ q: 'Ljubljana & trail', region: 'Osrednjeslovenska', surface: 'trail', quick: 'budget,route' }));
    const detailUrl = buildDetailUrlWithFinderReturn('/en/races/2026/ljubljana-trail/', '/en/find-races/', state);
    const resolved = resolveFinderReturnUrl(returnParamsFromDetail(detailUrl), 'en', '2026');
    assert.equal(resolved.hasContext, true);
    assert.equal(resolved.href, '/en/find-races/?year=2026&q=Ljubljana+%26+trail&region=Osrednjeslovenska&surface=trail&quick=budget%2Croute');
  });

  it('uses the year-aware localized fallback when no context exists', () => {
    assert.deepEqual(resolveFinderReturnUrl(new URLSearchParams(), 'sl', '2026'), {
      href: '/iskalnik-tekov/?year=2026', hasContext: false, state: parseFinderUrlState(new URLSearchParams())
    });
    assert.equal(resolveFinderReturnUrl(new URLSearchParams(), 'en', '2027').href, '/en/find-races/?year=2027');
  });

  it('rejects external, protocol-relative, malformed, cross-language and wrong-year returns', () => {
    const invalidReturns = [
      'https://evil.example/iskalnik-tekov/?q=x',
      '//evil.example/iskalnik-tekov/?q=x',
      'not-a-path',
      '/en/find-races/?q=x',
      '/iskalnik-tekov/?year=2026&q=x'
    ];
    for (const value of invalidReturns) {
      const resolved = resolveFinderReturnUrl(new URLSearchParams({ from: value }), 'sl', '2027');
      assert.equal(resolved.hasContext, false);
      assert.equal(resolved.href, '/iskalnik-tekov/?year=2027');
    }
  });

  it('sanitizes unknown and invalid finder parameters through the existing validator', () => {
    const resolved = resolveFinderReturnUrl(new URLSearchParams({
      from: '/en/find-races/?q=Trail&unknown=secret&sort=my-races&quick=trail,invalid&family=true&route=1'
    }), 'en', '2026');
    assert.equal(resolved.hasContext, true);
    assert.equal(resolved.href, '/en/find-races/?year=2026&q=Trail&route=1&quick=trail');
  });
});

describe('finder pages share URL state wiring', () => {
  const sl = readFileSync(new URL('../src/finder/race-finder-controller.ts', import.meta.url), 'utf8');
  const en = sl;
  const slPage = readFileSync(new URL('../src/pages/iskalnik-tekov.astro', import.meta.url), 'utf8');
  const enPage = readFileSync(new URL('../src/pages/en/find-races.astro', import.meta.url), 'utf8');
  const slDetail = readFileSync(new URL('../src/pages/tek/[year]/[slug].astro', import.meta.url), 'utf8');
  const enDetail = readFileSync(new URL('../src/pages/en/races/[year]/[slug].astro', import.meta.url), 'utf8');
  it('applies URL state after populateFilters', () => { for (const page of [sl,en]) assert.match(page, /populateFilters\(\);\s*applyFinderUrlStateToControls/); });
  it('initial hydration does not mark userInteracted', () => { for (const page of [sl,en]) assert.match(page, /userInteracted: false/); });
  it('input and change use replaceState', () => { for (const page of [sl,en]) assert.match(page, /history\.replaceState/); });
  it('clear removes params', () => { for (const page of [sl,en]) assert.match(page, /clearFinderUrlState\(activeYear\)/); });
  it('quick picks are restored', () => { for (const page of [sl,en]) assert.match(page, /normalizedState\.quick\.forEach\(\(quickPick\) => selectedQuickPicks\.add\(quickPick\)\)/); });
  it('popstate reapplies state', () => { for (const page of [sl,en]) assert.match(page, /addEventListener\('popstate', \(\) => restoreFromCurrentUrl\(\)\)/); });
  it('Slovenian and English use the same controller and URL utility', () => {
    assert.match(slPage, /initializeRaceFinder\(sloveneRaceFinderLocale\)/);
    assert.match(enPage, /initializeRaceFinder\(englishRaceFinderLocale\)/);
    assert.match(sl, /utils-finder-url-state/);
  });
  it('adds the same explicit return context to title and detail links', () => {
    assert.match(sl, /const detailPath = buildDetailUrlWithFinderReturn\([\s\S]*getFinderUrlStateForUrl\(\)/);
    assert.match(sl, /search-detail-cta" href="\$\{escapeHtml\(detailPath\)\}"/);
    assert.match(sl, /search-event-title-link" href="\$\{escapeHtml\(detailPath\)\}"/);
  });
  it('hydrates localized detail return links without changing canonical or share URLs', () => {
    assert.match(slDetail, /data-finder-return-language="sl"/);
    assert.match(enDetail, /data-finder-return-language="en"/);
    assert.match(slDetail, /data-finder-return-context-label="Nazaj na rezultate"/);
    assert.match(enDetail, /data-finder-return-context-label="Back to results"/);
    for (const detail of [slDetail, enDetail]) {
      assert.match(detail, /initializeFinderReturnLinks/);
      assert.match(detail, /canonicalPath=\{canonicalPath\}/);
      assert.match(detail, /canonicalUrl=\{event \? shareUrl : undefined\}/);
    }
  });
  it('Copy link has no manual analytics call nearby', () => { for (const page of [sl,en]) { const start = page.indexOf("copyLinkButton?.addEventListener"); assert.doesNotMatch(page.slice(start, start + 700), /trackStkEvent/); } });
  it('preferences are not written to URL', () => { for (const page of [sl,en]) assert.doesNotMatch(page, /preferenceDistanceInputs[\s\S]{0,300}syncUrlFromControls/); });

  it('public sort is always applied while preserving local my-races for default URL sort', () => {
    for (const page of [sl,en]) {
      assert.match(page, /const applyPublicSortState = \(finderState: FinderUrlState, preservePersonalSort = true\)/);
      assert.match(page, /sortSelect\.value === 'my-races' &&[\s\S]*finderState\.sort === 'date'/);
      assert.match(page, /sortSelect\.value = finderState\.sort/);
      assert.match(page, /applyPublicSortState\(finderState,!finderState\.feedback\)/);
      assert.doesNotMatch(page, /finderState\.sort !== 'date'\) sortSelect\.value/);
    }
  });
  it('search input uses debounce and other filters remain immediate', () => {
    for (const page of [sl,en]) {
      assert.match(page, /let searchUrlTimer: number \| undefined/);
      assert.match(page, /searchInput\?\.addEventListener\('input'/);
      assert.match(page, /window\.setTimeout\(\(\) => \{[\s\S]*renderResults\(\);[\s\S]*syncUrlFromControls\(\);[\s\S]*\}, 250\)/);
      assert.match(page, /formElement\?\.addEventListener\('change', \(event\) => \{[\s\S]*if \(event\.target === searchInput\) return;[\s\S]*resetVisibleResults\(\);[\s\S]*\}\)/);
      assert.match(page, /quickPickButtons\.forEach/);
    }
  });
  it('search input is not handled twice by the generic form input listener', () => {
    for (const page of [sl,en]) assert.match(page, /if \(event\.target === searchInput\) return;/);
  });
  it('Clipboard API rejection shows fallback text without execCommand', () => {
    assert.match(sl, /catch \{[\s\S]*copyFallback/);
    assert.match(en, /catch \{[\s\S]*copyFallback/);
    for (const page of [sl,en]) assert.doesNotMatch(page, /document\.execCommand/);
  });

  it('restoreFromCurrentUrl suppresses analytics state before rendering and clears pending search debounce', () => {
    for (const page of [sl,en]) {
      assert.match(page, /const restoreFromCurrentUrl = \(preserveCount = false\) => \{[\s\S]*state\.userInteracted = false;[\s\S]*state\.lastLoggedSearchSignature = '';[\s\S]*if \(searchUrlTimer\) window\.clearTimeout\(searchUrlTimer\);[\s\S]*renderResults\(\);[\s\S]*syncUrlFromControls\(\);[\s\S]*\};/);
    }
  });
  it('popstate and pageshow reuse analytics-suppressed URL restoration', () => {
    for (const page of [sl,en]) {
      assert.match(page, /window\.addEventListener\('popstate', \(\) => restoreFromCurrentUrl\(\)\)/);
      assert.match(page, /window\.addEventListener\('pageshow', \(event\) => \{ if \(event\.persisted\) \{ restoreFromCurrentUrl\(true\); restoreContextBackPosition\(\); \} \}\)/);
    }
  });
  it('generic change listener also ignores searchInput', () => {
    for (const page of [sl,en]) assert.match(page, /formElement\?\.addEventListener\('change', \(event\) => \{[\s\S]*if \(event\.target === searchInput\) return;[\s\S]*resetVisibleResults\(\);[\s\S]*\}\)/);
  });
  it('submit cancels pending debounce before immediate render', () => {
    for (const page of [sl,en]) assert.match(page, /formElement\?\.addEventListener\('submit', \(event\) => \{[\s\S]*event\.preventDefault\(\);[\s\S]*if \(searchUrlTimer\) window\.clearTimeout\(searchUrlTimer\);[\s\S]*resetVisibleResults\(\);[\s\S]*\}\)/);
  });

  it('Slovenian and English finder keep identical sort, debounce and clipboard behavior', () => {
    for (const token of ['applyPublicSortState', 'searchUrlTimer', 'event.target === searchInput', 'navigator.clipboard.writeText']) {
      assert.equal(sl.includes(token), true);
      assert.equal(en.includes(token), true);
    }
  });
});
describe('theme-aware finder state',()=>{
  it('preserves exact theme in a valid 2027 context, language and profile return',()=>{
    const state=parseFinderUrlState(new URLSearchParams('year=2027&theme=half&month=04'));
    assert.equal(state.theme,'half');
    assert.equal(qs(state),'year=2027&theme=half&month=04');
    assert.equal(buildFinderUrlForLanguage(state,'en'),'/en/find-races/?year=2027&theme=half&month=04');
    const detail=buildDetailUrlWithFinderReturn('/en/races/2027/example/','/en/find-races/',state);
    assert.equal(resolveFinderReturnUrl(new URL(detail,'https://tekaski-koledar.si').searchParams,'en','2027').href,'/en/find-races/?year=2027&theme=half&month=04');
    assert.equal(stateForYear(state,'2026').theme,undefined);
    assert.equal(parseFinderUrlState(new URLSearchParams('year=2027&theme=invalid')).theme,undefined);
  });
  it('returns to an exact allowlisted same-language theme page only for 2027',()=>{
    const ok=resolveFinderReturnUrl(new URLSearchParams({from:'/teki/polmaratoni/'}),'sl','2027');
    assert.equal(ok.href,'/teki/polmaratoni/');
    assert.equal(ok.themePage,'half');
    for(const from of ['/en/running-races/half-marathons/','/teki/unknown/','/teki/polmaratoni/?foo=1','https://evil.example/teki/polmaratoni/']){
      assert.equal(resolveFinderReturnUrl(new URLSearchParams({from}),'sl','2027').hasContext,false);
    }
    assert.equal(resolveFinderReturnUrl(new URLSearchParams({from:'/teki/polmaratoni/'}),'sl','2026').hasContext,false);
  });
});
