import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, describe, it } from 'node:test';
import { initializeFeaturedRaceImpressionTracking, initializeRaceCardImpressionTracking, initializeStkAnalyticsClickTracking, trackStkEvent, trackStkPageLoadEventOnce } from '../.cache/dist-test/lib/stkAnalytics.js';
import { rankRacesForPreferences } from '../.cache/dist-test/utils-race-preferences.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const analytics = read('src/lib/stkAnalytics.ts');
const savedClient = read('src/saved-races-client.ts');
const myRacesClient = read('src/my-races-client.ts');
const slFinder = read('src/finder/race-finder-controller.ts');
const enFinder = slFinder;
const related = read('src/components/RelatedRaceCards.astro');
const slDetail = read('src/pages/tek/[year]/[slug].astro');
const enDetail = read('src/pages/en/races/[year]/[slug].astro');
const slFamily = read('src/pages/druzinam-prijazni-teki.astro');
const enFamily = read('src/pages/en/family-friendly-races.astro');
const slGroupRuns = read('src/pages/skupinski-teki.astro');
const enGroupRuns = read('src/pages/en/group-runs.astro');
const slHome = read('src/pages/index.astro');
const enHome = read('src/pages/en/index.astro');
const eventDetailUtils = read('src/utils-event-detail.ts');

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const originalElement = globalThis.Element;
const originalHTMLElement = globalThis.HTMLElement;
const originalHTMLAnchorElement = globalThis.HTMLAnchorElement;
const originalIntersectionObserver = globalThis.IntersectionObserver;

const installAnalyticsBrowser = ({ optedOut = false } = {}) => {
  const payloads = [];
  globalThis.window = {
    location: { pathname: '/test/', search: '', href: 'https://tekaski-koledar.si/test/' },
    localStorage: { getItem: (key) => optedOut && key === 'stkAnalyticsOptOut' ? 'true' : null },
    setTimeout: (callback) => { callback(); return 0; }
  };
  globalThis.document = { referrer: '', body: {} };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    userAgent: 'node-test',
    maxTouchPoints: 0,
    sendBeacon: (_url, blob) => { payloads.push(blob.text().then((text) => JSON.parse(text))); return true; }
  } });
  return payloads;
};

afterEach(() => {
  globalThis.window = originalWindow;
  globalThis.document = originalDocument;
  if (originalNavigatorDescriptor) Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
  else delete globalThis.navigator;
  if (originalElement) globalThis.Element = originalElement;
  else delete globalThis.Element;
  if (originalHTMLElement) globalThis.HTMLElement = originalHTMLElement;
  else delete globalThis.HTMLElement;
  if (originalHTMLAnchorElement) globalThis.HTMLAnchorElement = originalHTMLAnchorElement;
  else delete globalThis.HTMLAnchorElement;
  if (originalIntersectionObserver) globalThis.IntersectionObserver = originalIntersectionObserver;
  else delete globalThis.IntersectionObserver;
});
describe('frontend analytics v3 contract', () => {
  it('keeps existing events and allows all new frontend event types', () => {
    for (const eventType of ['search_performed', 'no_results_search', 'external_link_clicked', 'calendar_add_clicked', 'vote_clicked', 'tekobot_clicked', 'share_clicked', 'correction_clicked', 'copy_clicked', 'race_saved', 'race_unsaved', 'event_detail_viewed', 'event_card_clicked', 'related_race_clicked', 'my_races_viewed', 'my_races_bulk_ics_exported', 'preference_mode_activated', 'personalized_results_used', 'featured_race_impression', 'race_card_impression']) {
      assert.match(analytics, new RegExp(`'${eventType}'`));
    }
  });

  it('serializes placement with the writer-approved allowlist', () => {
    for (const placement of ['home_featured', 'home_updates', 'home_this_week', 'home_interest', 'finder_results', 'family_results', 'most_voted_results', 'race_detail', 'related_races', 'my_races', 'personalized_results', 'personal_calendar', 'unknown']) {
      assert.match(analytics, new RegExp(`'${placement}'`));
    }
    assert.match(analytics, /placement: normalizePlacement\(payload\.placement\)/);
  });

  it('preserves home update clicks, existing placements, race identity, and the serialized body format', async () => {
    const payloads = installAnalyticsBrowser();
    const placements = ['home_updates', 'home_featured', 'home_this_week', 'home_interest', 'finder_results', 'family_results', 'most_voted_results', 'race_detail', 'related_races', 'my_races', 'home_my_stk', 'personalized_results', 'personal_calendar', 'organizer_home', 'organizer_workflow', 'unknown', 'not_allowed'];
    for (const placement of placements) {
      trackStkEvent({ event_type: 'event_card_clicked', page_path: '/', language: 'sl', event_id: 'R000301', event_name: 'Testni tek', event_date: '2026-09-26', event_year: '2026', placement });
    }

    const serialized = await Promise.all(payloads);
    assert.equal(serialized.length, placements.length);
    for (const [index, placement] of placements.entries()) {
      assert.deepEqual(serialized[index], {
        event_type: 'event_card_clicked',
        page_path: '/',
        language: 'sl',
        event_id: 'R000301',
        event_name: 'Testni tek',
        event_date: '2026-09-26',
        event_year: '2026',
        event_key: '2026:R000301',
        target_url: '',
        action_type: '',
        search_query: '',
        filters_json: '',
        results_count: '',
        target_domain: '',
        calendar_type: '',
        referrer: '',
        user_agent_group: 'desktop',
        notes: '',
        placement: placement === 'not_allowed' ? '' : placement
      });
    }
  });

  it('emits a privacy-minimal site-level preference activation body', async () => {
    const payloads = installAnalyticsBrowser();
    trackStkEvent({
      event_type: 'preference_mode_activated',
      page_path: '/en/find-races/?q=private-query&region=Gorenjska',
      language: 'en',
      placement: 'finder_results',
      event_id: 'private-race',
      event_name: 'Private race',
      event_date: '2026-09-13',
      event_year: '2026',
      event_key: '2026:private-race',
      target_url: 'https://example.com/private',
      action_type: 'private-action',
      search_query: 'private-query',
      filters_json: '{"region":"Gorenjska"}',
      results_count: 42,
      target_domain: 'example.com',
      calendar_type: 'google',
      referrer: 'https://example.com/private-referrer',
      notes: 'private note'
    });

    assert.deepEqual(await Promise.all(payloads), [{
      event_type: 'preference_mode_activated',
      page_path: '/en/find-races/',
      language: 'en',
      user_agent_group: 'desktop',
      placement: 'personalized_results'
    }]);
  });

  it('emits a strict privacy-minimal featured impression payload', async () => {
    const payloads = installAnalyticsBrowser();

    trackStkEvent({
      event_type: 'featured_race_impression',
      event_id: 'R000301',
      event_year: '2026',
      placement: 'home_featured',
      event_name: 'Must not be sent',
      event_date: '2026-09-26',
      target_url: 'https://example.com/private',
      action_type: 'private-action',
      search_query: 'private-query',
      filters_json: '{"private":true}',
      notes: 'private note'
    });

    trackStkEvent({
      event_type: 'featured_race_impression',
      event_id: 'not-canonical',
      event_year: '2026',
      placement: 'home_featured'
    });

    trackStkEvent({
      event_type: 'featured_race_impression',
      event_id: 'R000301',
      event_year: '2025',
      placement: 'home_featured'
    });

    trackStkEvent({
      event_type: 'featured_race_impression',
      event_id: 'R000301',
      event_year: '2026',
      placement: 'home_interest'
    });

    assert.deepEqual(await Promise.all(payloads), [{
      event_type: 'featured_race_impression',
      page_path: '/test/',
      language: 'sl',
      event_id: 'R000301',
      event_year: '2026',
      user_agent_group: 'desktop',
      placement: 'home_featured'
    }]);
  });

  it('tracks a featured impression only after actual visibility and only once per page lifecycle', async () => {
    const payloads = installAnalyticsBrowser();

    class FakeElement {
      constructor(dataset) { this.dataset = dataset; }
      closest() { return this; }
      querySelector() { return null; }
    }

    globalThis.Element = FakeElement;
    globalThis.HTMLElement = FakeElement;

    let callback;
    let options;
    const observed = new Set();

    globalThis.IntersectionObserver = class {
      constructor(nextCallback, nextOptions) {
        callback = nextCallback;
        options = nextOptions;
      }
      observe(element) { observed.add(element); }
      unobserve(element) { observed.delete(element); }
      disconnect() { observed.clear(); }
    };

    const element = new FakeElement({
      analyticsFeaturedImpression: 'true',
      analyticsPlacement: 'home_featured',
      analyticsEventId: 'R000301',
      analyticsEventName: 'Tek okoli jezera',
      analyticsEventDate: '2026-09-26',
      analyticsEventYear: '2026'
    });

    const root = { querySelectorAll: () => [element] };

    initializeFeaturedRaceImpressionTracking(root);

    assert.equal(payloads.length, 0);
    assert.equal(observed.has(element), true);
    assert.equal(options.threshold, 0.5);

    callback([{ target: element, isIntersecting: true, intersectionRatio: 0.49 }]);
    assert.equal(payloads.length, 0);

    callback([{ target: element, isIntersecting: true, intersectionRatio: 0.5 }]);
    assert.equal(payloads.length, 1);

    callback([{ target: element, isIntersecting: true, intersectionRatio: 1 }]);
    assert.equal(payloads.length, 1);

    const [payload] = await Promise.all(payloads);

    assert.deepEqual(payload, {
      event_type: 'featured_race_impression',
      page_path: '/test/',
      language: 'sl',
      event_id: 'R000301',
      event_year: '2026',
      user_agent_group: 'desktop',
      placement: 'home_featured'
    });
  });

  it('tracks only allowlisted visible race cards once per page lifecycle', async () => {
    const payloads = installAnalyticsBrowser();

    class FakeElement {
      constructor(dataset) { this.dataset = dataset; }
      closest() { return this; }
      querySelector() { return null; }
    }

    globalThis.Element = FakeElement;
    globalThis.HTMLElement = FakeElement;

    let callback;
    const observed = new Set();
    globalThis.IntersectionObserver = class {
      constructor(nextCallback) { callback = nextCallback; }
      observe(element) { observed.add(element); }
      unobserve(element) { observed.delete(element); }
      disconnect() { observed.clear(); }
    };

    const update = new FakeElement({ analyticsRaceCardImpression: 'true', analyticsPlacement: 'home_updates', analyticsEventId: 'r12', analyticsEventYear: '2026' });
    const related = new FakeElement({ analyticsRaceCardImpression: 'true', analyticsPlacement: 'related_races', analyticsEventId: 'R000013', analyticsEventYear: '2027' });
    const finder = new FakeElement({ analyticsRaceCardImpression: 'true', analyticsPlacement: 'finder_results', analyticsEventId: 'R000014', analyticsEventYear: '2026' });
    initializeRaceCardImpressionTracking({ querySelectorAll: () => [update, related, finder] });

    assert.equal(observed.has(update), true);
    assert.equal(observed.has(related), true);
    assert.equal(observed.has(finder), false);

    callback([
      { target: update, isIntersecting: true, intersectionRatio: 0.49 },
      { target: related, isIntersecting: true, intersectionRatio: 0.5 }
    ]);
    callback([
      { target: update, isIntersecting: true, intersectionRatio: 0.5 },
      { target: related, isIntersecting: true, intersectionRatio: 1 }
    ]);
    callback([{ target: update, isIntersecting: true, intersectionRatio: 1 }]);

    assert.deepEqual(await Promise.all(payloads), [
      { event_type: 'race_card_impression', page_path: '/test/', language: 'sl', event_id: 'R000013', event_year: '2027', user_agent_group: 'desktop', placement: 'related_races' },
      { event_type: 'race_card_impression', page_path: '/test/', language: 'sl', event_id: 'R000012', event_year: '2026', user_agent_group: 'desktop', placement: 'home_updates' }
    ]);
  });

  it('wires race-card visibility only to stable home updates and related races', () => {
    for (const source of [slHome, enHome]) {
      assert.match(source, /data-analytics-race-card-impression="true"/);
      assert.match(source, /initializeRaceCardImpressionTracking\(container\)/);
    }
    assert.match(related, /data-analytics-race-card-impression=/);
    assert.doesNotMatch(slFinder, /data-analytics-race-card-impression/);
  });

  it('honors analytics opt-out for preference activation', () => {
    const payloads = installAnalyticsBrowser({ optedOut: true });
    trackStkEvent({ event_type: 'preference_mode_activated', language: 'sl', placement: 'personalized_results' });
    assert.equal(payloads.length, 0);
  });

  it('honors analytics opt-out for race-card impressions', () => {
    const payloads = installAnalyticsBrowser({ optedOut: true });
    trackStkEvent({ event_type: 'race_card_impression', event_id: 'R000012', event_year: '2026', placement: 'home_updates' });
    assert.equal(payloads.length, 0);
  });

  it('tracks save and unsave only after an actual local state change', () => {
    assert.match(savedClient, /before === result\.saved\) return/);
    assert.match(savedClient, /event_type: result\.saved \? 'race_saved' : 'race_unsaved'/);
  });

  it('deduplicates page-load detail and my-races views without localStorage', () => {
    assert.match(analytics, /pageLoadTrackedEventsByScope = new WeakMap<object, Set<string>>/);
    assert.match(slDetail, /event_detail_viewed/);
    assert.match(enDetail, /event_detail_viewed/);
    assert.match(myRacesClient, /my_races_viewed/);
  });

  it('assigns placements for finder cards, related races, my races, and personalized results', () => {
    assert.match(slFinder, /const personalizedRankingUsed = !filters\.feedback && filters\.sort === 'my-races' && hasPreferences\(\)/);
    assert.match(slFinder, /const analyticsPlacement = personalizedRankingUsed \? 'personalized_results' : 'finder_results'/);
    assert.match(slFinder, /renderEvent\(event, analyticsPlacement\)/);
    assert.match(slFinder, /data-analytics-placement="\$\{analyticsPlacement\}"/);
    assert.match(slFamily, /data-analytics-placement="family_results"[\s\S]{0,260}data-analytics-event-year="\$\{escapeHtml\(event\.year\)\}"/);
    assert.match(enFamily, /data-analytics-placement="family_results"[\s\S]{0,260}data-analytics-event-year="\$\{escapeHtml\(event\.year\)\}"/);
    assert.match(related, /data-analytics-placement="related_races"/);
    assert.match(myRacesClient, /data-analytics-placement="my_races"/);
    assert.match(slFinder, /placement: 'personalized_results'/);
    assert.match(enFinder, /placement: 'personalized_results'/);
  });

  it('keeps calendar interactions on their card placement and supports target-url redaction', () => {
    assert.match(analytics, /calendar_add_clicked[^\n]+placement/);
    assert.match(analytics, /getAnalyticsTargetUrl\(link, link\.href\)/);
    assert.match(analytics, /shouldRedactAnalyticsTargetUrl\(link\) \? '' : getStkTargetDomain\(link\.href\)/);
  });

  it('centralizes activation tracking after the persisted false to true transition', () => {
    assert.equal((slFinder.match(/writeRacePreferences\(/g) ?? []).length, 1);
    assert.match(slFinder, /const persistRacePreferences = \(nextPreferences: RacePreferencesV1\)/);
    assert.match(slFinder, /const previousPreferences = racePreferences;[\s\S]{0,320}isRacePreferenceActivation\(previousPreferences, racePreferences\)/);
    assert.match(slFinder, /isRacePreferenceActivation\(previousPreferences, racePreferences\)[\s\S]{0,220}event_type: 'preference_mode_activated'/);
    assert.match(slFinder, /savePreferencesButton[\s\S]{0,420}persistRacePreferences\(next\)/);
    assert.match(slFinder, /persistPreferenceActiveState\(true\)/);
    assert.match(slFinder, /persistPreferenceActiveState\(sortSelect\.value === 'my-races'\)/);
    assert.doesNotMatch(slFinder, /loadEvents[\s\S]{0,500}preference_mode_activated/);
  });

  it('tracks related clicks with target card identity and suppresses duplicate listener registration', () => {
    assert.match(analytics, /placement === 'related_races' \? 'related_race_clicked' : 'event_card_clicked'/);
    assert.match(analytics, /getEventContext\(link\)/);
    assert.match(analytics, /hasInitializedStkAnalyticsClickTracking/);
  });

  it('allows the same page-load event again for a new page-load scope', async () => {
    const payloads = installAnalyticsBrowser();
    const eventPayload = { event_type: 'my_races_viewed', language: 'sl', placement: 'my_races' };
    const firstScope = {};
    const secondScope = {};
    trackStkPageLoadEventOnce('my-races', eventPayload, firstScope);
    trackStkPageLoadEventOnce('my-races', eventPayload, firstScope);
    trackStkPageLoadEventOnce('my-races', eventPayload, secondScope);
    assert.deepEqual((await Promise.all(payloads)).map((payload) => payload.event_type), ['my_races_viewed', 'my_races_viewed']);
  });

  it('suppresses invalid event-scoped payloads without blocking valid fallbacks', async () => {
    const payloads = installAnalyticsBrowser();
    trackStkEvent({ event_type: 'event_card_clicked', event_id: 'r000001', event_name: 'Missing year', event_date: '2026-05-10', placement: 'finder_results' });
    trackStkEvent({ event_type: 'event_card_clicked', event_name: 'Fallback race', event_date: '2026-05-10', event_year: '2026', placement: 'finder_results' });
    assert.deepEqual((await Promise.all(payloads)).map((payload) => payload.event_name), ['Fallback race']);
  });

  it('tracks bulk ICS export count and omits free search text from personalized-results payloads', () => {
    assert.match(myRacesClient, /results_count: events.length/);
    assert.match(myRacesClient, /calendar_type: 'ics'/);
    assert.match(slFinder, /const \{ search, past, \.\.\.safePersonalizedFilters \} = filters/);
    assert.doesNotMatch(slFinder, /personalized_results_used[\s\S]{0,240}search_query/);
    assert.doesNotMatch(enFinder, /personalized_results_used[\s\S]{0,240}search_query/);
  });


  it('links English finder card titles and Race details CTA to the same delegated detail URL', () => {
    assert.match(enFinder, /import \{ getStableEventId, mapPublicRaceEvent/);
    assert.match(enFinder, /const detailPath = buildDetailUrlWithFinderReturn\([\s\S]*locale\.buildDetailPath\(event\)/);
    assert.match(enFinder, /<h3 class="search-event-title"><a class="search-event-title-link" href="\$\{escapeHtml\(detailPath\)\}">\$\{escapeHtml\(event\.title\)\}<\/a><\/h3>/);
    assert.match(enFinder, /<a class="button button-small button-secondary-light search-detail-cta" href="\$\{escapeHtml\(detailPath\)\}">\$\{locale.detailLabel\}<\/a>/);
    assert.doesNotMatch(enFinder, /search-detail-cta[\s\S]{0,140}target="_blank"/);
    assert.doesNotMatch(enFinder, /search-event-title-link[\s\S]{0,140}target="_blank"/);
  });

  it('links collection card titles only when detail identity is reliable', () => {
    assert.match(slFamily, /import \{ buildEventDetailPath, getStableEventId \} from '\.\.\/utils-event-detail'/);
    assert.match(enFamily, /import \{ buildEnglishEventDetailPath, getStableEventId \} from '\.\.\/\.\.\/utils-event-detail'/);
    assert.match(slFamily, /const detailPath = event\.row \? buildEventDetailPath\(/);
    assert.match(enFamily, /const detailPath = event\.row \? buildEnglishEventDetailPath\(/);
    for (const source of [slFamily, enFamily]) {
      assert.match(source, /<h3 class="search-event-title">\$\{titleHtml\}<\/h3>/);
      assert.match(source, /const titleHtml = detailPath[\s\S]{0,160}search-event-title-link[\s\S]{0,160}: escapeHtml/);
      assert.match(source, /class="search-event-title-link" href="\$\{escapeHtml\(detailPath\)\}"/);
      assert.doesNotMatch(source, /href=""|href="#"/);
      assert.doesNotMatch(source, /search-event-title-link[\s\S]{0,140}target="_blank"/);
    }
  });

  it('keeps localized collection paths and group-runs source unchanged', () => {
    assert.match(slFamily, /buildEventDetailPath/);
    assert.match(enFamily, /buildEnglishEventDetailPath/);
    assert.match(eventDetailUtils, /`\/tek\/\$\{event\.year\}\//);
    assert.match(eventDetailUtils, /`\/en\/races\/\$\{event\.year\}\//);
    assert.doesNotMatch(slGroupRuns, /buildEventDetailPath|search-event-title-link/);
    assert.doesNotMatch(enGroupRuns, /buildEnglishEventDetailPath|search-event-title-link/);
  });

  it('keeps English finder detail links on delegated analytics without inline tracking', () => {
    assert.match(analytics, /rawHref\) && !link\.target/);
    assert.match(analytics, /eventType = placement === 'related_races' \? 'related_race_clicked' : 'event_card_clicked'/);
    assert.doesNotMatch(enFinder, /trackStkEvent\([\s\S]{0,220}(detailPath|search-detail-cta|search-event-title-link)/);
  });


  it('tracks related and featured card actions with their inherited placement', async () => {
    const payloads = [];
    let clickHandler;
    class FakeElement {
      constructor({ dataset = {}, parent = null, href = '', tag = 'div', className = '', target = '' } = {}) {
        this.dataset = dataset;
        this.parent = parent;
        this.href = href ? (/^https?:/.test(href) ? href : `https://tekaski-koledar.si${href}`) : '';
        this.rawHref = href;
        this.tag = tag;
        this.className = className;
        this.target = target;
      }
      getAttribute(name) { return name === 'href' ? this.rawHref : null; }
      hasAttribute() { return false; }
      querySelector(selector) {
        if (selector === 'h3') return { textContent: this.dataset.stkEventName || '' };
        if (selector === 'time') return { getAttribute: (name) => name === 'datetime' ? this.dataset.stkEventDate || '' : null };
        return null;
      }
      closest(selector) {
        if (selector === 'a[href], button[data-analytics-event-type], button[data-analytics-action-type]') return this.tag === 'a' ? this : null;
        let node = this;
        while (node) {
          if (selector.includes('[data-stk-event-id]') && node.dataset.stkEventId) return node;
          if (selector.includes('[data-analytics-event-name]') && node.dataset.analyticsEventName) return node;
          if (selector.includes('.related-race-card') && node.className.split(' ').includes('related-race-card')) return node;
          node = node.parent;
        }
        return null;
      }
      get textContent() { return ''; }
    }
    globalThis.Element = FakeElement;
    globalThis.HTMLElement = FakeElement;
    globalThis.HTMLAnchorElement = FakeElement;
    globalThis.window = {
      location: { pathname: '/tek/2026/source/', search: '', href: 'https://tekaski-koledar.si/tek/2026/source/' },
      localStorage: { getItem: () => null },
      setTimeout: (callback) => { callback(); return 0; }
    };
    globalThis.document = { referrer: '', body: {}, addEventListener: (type, handler) => { if (type === 'click') clickHandler = handler; } };
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
      userAgent: 'node-test',
      maxTouchPoints: 0,
      sendBeacon: (_url, blob) => { payloads.push(blob.text().then((text) => JSON.parse(text))); return true; }
    } });

    const card = new FakeElement({
      className: 'related-race-card',
      dataset: { stkEventId: 'rel-123', stkEventName: 'Sorodni tek', stkEventDate: '2026-09-12', stkEventYear: '2026', analyticsPlacement: 'related_races' }
    });
    const link = new FakeElement({ tag: 'a', href: '/tek/2026/sorodni-tek/', parent: card });
    initializeStkAnalyticsClickTracking();
    clickHandler({ target: link });

    const featuredCard = new FakeElement({
      className: 'home-featured-race',
      dataset: { analyticsEventId: 'r000226', analyticsEventName: 'Featured race', analyticsEventDate: '2026-09-26', analyticsEventYear: '2026', analyticsPlacement: 'home_featured' }
    });
    clickHandler({ target: new FakeElement({ tag: 'a', href: '/tek/2026/r000226-featured-race/', parent: featuredCard }) });
    clickHandler({ target: new FakeElement({ tag: 'a', href: 'https://example.com/register?token=private', parent: featuredCard, dataset: { analyticsLinkType: 'prijava', analyticsRedactTargetUrl: 'true' }, target: '_blank' }) });
    clickHandler({ target: new FakeElement({ tag: 'a', href: 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=private', parent: featuredCard, dataset: { analyticsCalendarType: 'google', analyticsRedactTargetUrl: 'true' }, target: '_blank' }) });

    const sent = await Promise.all(payloads);
    if (originalElement) globalThis.Element = originalElement;
    else delete globalThis.Element;
    if (originalHTMLElement) globalThis.HTMLElement = originalHTMLElement;
    else delete globalThis.HTMLElement;
    if (originalHTMLAnchorElement) globalThis.HTMLAnchorElement = originalHTMLAnchorElement;
    else delete globalThis.HTMLAnchorElement;
    assert.equal(sent.length, 4);
    assert.equal(sent[0].event_type, 'related_race_clicked');
    assert.equal(sent[0].event_id, 'rel-123');
    assert.equal(sent[0].event_year, '2026');
    assert.equal(sent[0].placement, 'related_races');
    assert.deepEqual(sent.slice(1).map(({ event_type, placement }) => ({ event_type, placement })), [
      { event_type: 'event_card_clicked', placement: 'home_featured' },
      { event_type: 'external_link_clicked', placement: 'home_featured' },
      { event_type: 'calendar_add_clicked', placement: 'home_featured' }
    ]);
    assert.equal(sent[2].target_url, 'https://example.com/register');
    assert.equal(sent[3].target_url, 'https://calendar.google.com/calendar/render');
  });


  it('emits one safe personalized-results payload for a valid my-races ranking signature', () => {
    const events = [
      { id: 'fast-10k', title: 'Fast 10K', date: '2026-09-12', place: 'Ljubljana', distances: '10', surface: 'cesta/asfalt', region: 'osrednjeslovenska', familyFriendly: false },
      { id: 'trail-5k', title: 'Trail 5K', date: '2026-09-13', place: 'Maribor', distances: '5', surface: 'trail', region: 'podravska', familyFriendly: true }
    ];
    const preferences = { version: 1, active: true, distanceBuckets: ['10k'], surfaceCategories: ['road'], regions: [], familyFriendly: false };
    const filters = { search: 'private free text', month: '', region: '', surface: '', distance: '', registrationFee: '', deadlineFilter: '', elevation: '', family: false, dayOfRegistration: false, route: false, quickPick: '', sort: 'my-races' };
    const sent = [];
    const renderPersonalized = (scope = { lastSignature: '' }, nextFilters = filters) => {
      const matches = rankRacesForPreferences({ events, preferences });
      const signature = JSON.stringify({ filters: { ...nextFilters, search: '' }, results: matches.map((match) => match.event.id) });
      if (nextFilters.sort === 'my-races' && signature !== scope.lastSignature) {
        scope.lastSignature = signature;
        const { search, sort, ...safeFilters } = nextFilters;
        sent.push({ event_type: 'personalized_results_used', results_count: matches.length, filters_json: JSON.stringify({ ...safeFilters, sortBy: 'my-races' }), language: 'sl', placement: 'personalized_results' });
      }
      return scope;
    };

    const firstScope = renderPersonalized();
    renderPersonalized(firstScope);
    renderPersonalized(firstScope, { ...filters, distance: '10k' });
    renderPersonalized();

    assert.equal(sent.length, 3);
    assert.equal(sent[0].event_type, 'personalized_results_used');
    assert.equal(sent[0].results_count, 1);
    assert.equal(sent[0].language, 'sl');
    assert.equal(sent[0].placement, 'personalized_results');
    assert.equal(JSON.parse(sent[0].filters_json).sortBy, 'my-races');
    assert.doesNotMatch(sent[0].filters_json, /private free text/);
    assert.doesNotMatch(sent[0].filters_json, /fast-10k|trail-5k/);
  });

  it('documents personalized ranking analytics dedupe and safe payload contract', () => {
    for (const finder of [slFinder, enFinder]) {
      assert.match(finder, /let personalizedResultsLastSignature = ''/);
      assert.match(finder, /let personalizedResultsSignature = ''/);
      assert.match(finder, /filters\.sort === 'my-races' && hasPreferences\(\)[\s\S]{0,140}rankRacesForPreferences/);
      assert.match(finder, /personalizedResultsSignature = JSON\.stringify\(\{ filters: \{ \.\.\.filters, search: '' \}, results: matches\.map\(\(match\) => match\.event\.id\) \}\)/);
      assert.match(finder, /personalizedResultsSignature && personalizedResultsSignature !== personalizedResultsLastSignature/);
      assert.match(finder, /filtersToAnalyticsJson\(\{ \.\.\.safePersonalizedFilters, sortBy: 'my-races' \}\)/);
      assert.doesNotMatch(finder, /personalized_results_used[\s\S]{0,360}localStorage/);
      assert.doesNotMatch(finder, /personalized_results_used[\s\S]{0,360}search_query/);
    }
  });

});

describe('Run Slovenia analytics context', () => {
  it('counts allowlisted home card and strips path, identity, referrer and arbitrary fields', async () => {
    const payloads = installAnalyticsBrowser();
    window.location = {pathname:'/en/', search:'?q=private', href:'https://tekaski-koledar.si/en/?q=private'};
    document.referrer = 'https://other.example/private?q=private';
    trackStkEvent({event_type:'run_slovenia_region_clicked',placement:'run_slovenia_alps_soca',event_id:'private',search_query:'private'});
    trackStkEvent({event_type:'run_slovenia_region_clicked',placement:'unknown'});
    assert.deepEqual(await Promise.all(payloads),[{event_type:'run_slovenia_region_clicked',page_path:'/en/',language:'en',user_agent_group:'desktop',placement:'run_slovenia_alps_soca'}]);
  });
  it('attributes only actual matching same-origin guide referrer and keeps standard action once', async () => {
    const payloads = installAnalyticsBrowser();
    window.location = {pathname:'/en/races/2027/r000301-pilot/',search:'?from=private',href:'https://tekaski-koledar.si/en/races/2027/r000301-pilot/?from=private'};
    document.querySelector = () => ({href:'https://tekaski-koledar.si/en/run-slovenia/city-road/'});
    const event = {event_id:'R000301',event_year:'2027',event_name:'Pilot',event_date:'2027-01-01',placement:'race_detail'};
    document.referrer = 'https://tekaski-koledar.si/en/run-slovenia/city-road/?q=private';
    trackStkEvent({event_type:'event_detail_viewed',...event});
    trackStkEvent({event_type:'external_link_clicked',action_type:'prijava',target_url:'https://example.test/entries?secret=private',target_domain:'example.test',...event});
    trackStkEvent({event_type:'external_link_clicked',action_type:'prijava',target_url:'/en/find-races/',...event});
    document.referrer = 'https://not-our-site.example/en/run-slovenia/city-road/';
    trackStkEvent({event_type:'event_detail_viewed',...event});
    document.referrer = 'https://tekaski-koledar.si/en/run-slovenia/alps-soca/';
    trackStkEvent({event_type:'event_detail_viewed',...event});
    const rows = await Promise.all(payloads);
    assert.deepEqual(rows.map(r=>r.placement),['run_slovenia_city_road','run_slovenia_city_road','race_detail','race_detail']);
    assert.equal(rows[1].action_type,'prijava');
    assert.equal(rows[1].target_domain,'example.test');
    assert.equal(rows[1].target_url,'');
    assert.equal(rows[1].referrer,'');
    assert.equal(rows[1].page_path,'/en/races/2027/r000301-pilot/');
  });
  it('preserves guide race card click as ordinary event with fixed placement', async () => {
    const payloads = installAnalyticsBrowser();
    window.location = {pathname:'/en/run-slovenia/coast-karst-vipava/',search:'',href:'https://tekaski-koledar.si/en/run-slovenia/coast-karst-vipava/'};
    trackStkEvent({event_type:'event_card_clicked',event_id:'R000301',event_year:'2027'});
    assert.equal((await Promise.all(payloads))[0].placement,'run_slovenia_coast_karst_vipava');
  });
});
