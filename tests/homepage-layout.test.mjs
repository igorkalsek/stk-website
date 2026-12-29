import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const pages = {
  sl: readFileSync(new URL('../src/pages/index.astro', import.meta.url), 'utf8'),
  en: readFileSync(new URL('../src/pages/en/index.astro', import.meta.url), 'utf8')
};

const yearStats = readFileSync(new URL('../src/components/HomeYearStats.astro', import.meta.url), 'utf8');

const requiredSelectors = [
  'data-stat',
  'data-registration-deadlines-section',
  'data-registration-deadlines',
  'data-nearest-events',
  'data-top-events',
  'data-recent-updates',
  'data-status'
];

test('homepages preserve required dynamic selectors and a single recent-updates container', () => {
  for (const [lang, source] of Object.entries(pages)) {
    for (const selector of requiredSelectors) assert.match(source, new RegExp(selector), `${lang} missing ${selector}`);
    assert.equal(source.match(/data-recent-updates/g)?.length, 2, `${lang} should have one markup container and one script selector`);
  }
});

test('homepages remove duplicate standalone lower sections', () => {
  assert.doesNotMatch(pages.sl, /Več kot samo datumi tekov|Zakaj Slovenski Tekaški Koledar\?|Vprašajte STK Tekobota/);
  assert.doesNotMatch(pages.en, /More than race dates|Why use the Slovenian Race Calendar\?/);
});

test('homepages preserve the calendar and social utility, with one higher organiser callout', () => {
  assert.match(pages.sl, /Še več možnosti[\s\S]*Osebni koledar[\s\S]*href="\/osebni-koledar\/"[\s\S]*Spremljajte STK[\s\S]*<SocialLinks lang="sl"/);
  assert.match(pages.en, /More from STK[\s\S]*Personal calendar[\s\S]*href="\/en\/personal-calendar\/"[\s\S]*Follow STK[\s\S]*<SocialLinks lang="en"/);
  assert.doesNotMatch(pages.sl, /Načrtujete tek za 2027\?|class="home-utility-link" href="\/za-organizatorje\/"/);
  assert.doesNotMatch(pages.en, /Planning a race for 2027\?|class="home-utility-link" href="\/en\/for-organizers\/"/);
  for (const [lang, src] of Object.entries(pages)) {
    assert.match(src, new RegExp('<FeatureDiscovery lang="' + lang + '"[\\s\\S]*home-utility-section'));
  }
  const news = readFileSync(new URL('../src/components/HomeNews.astro', import.meta.url), 'utf8');
  assert.equal(news.match(/<aside class="news-organizer-callout"/g)?.length, 1);
  assert.match(news, /<aside class="news-organizer-callout"[\s\S]*href=\{en \? '\/en\/for-organizers\/' : '\/za-organizatorje\/'\}/);
});



test('hero keeps the primary paths and removes the duplicate promotional trio', () => {
  assert.match(pages.sl, /href="\/iskalnik-tekov\/">Najdi tek<\/a>[\s\S]*href="\/moji-teki\/">Moji teki<\/a>/);
  assert.match(pages.en, /href="\/en\/find-races\/">Find a race<\/a>[\s\S]*href="\/en\/my-races\/">My races<\/a>/);
  for (const [lang, source] of Object.entries(pages)) {
    assert.doesNotMatch(source, /home-entry-grid|home-entry-card|hero-preview/, `${lang} should not render repeated promotional or race-preview blocks`);
  }
  assert.doesNotMatch(pages.sl, /Najdite pravi tek|Načrtujte svoje teke/);
  assert.doesNotMatch(pages.en, /Find the right race|Plan your races/);
});

test('homepages preserve race sections and follow the compact editorial order', () => {
  assert.match(pages.sl, /<h2 id="nearest-title">Naslednji teki<\/h2>/);
  assert.match(pages.en, /<h2 id="nearest-title">Upcoming races<\/h2>/);
  for (const [lang, source] of Object.entries(pages)) {
    const orderedSections = [
      '<HomeYearStats ',
      'home-current-sections',
      'home-secondary-section',
      'home-update-section',
      'home-calendar-stats',
      'home-trust-section',
      'home-utility-section'
    ];
    for (let index = 1; index < orderedSections.length; index += 1) {
      assert.ok(
        source.indexOf(orderedSections[index - 1]) < source.indexOf(orderedSections[index]),
        `${lang} should place ${orderedSections[index - 1]} before ${orderedSections[index]}`
      );
    }
  }
});

test('homepages keep stats and one chronological calendar before independent interest', () => {
  assert.match(pages.sl, /<HomeYearStats lang="sl"/);
  assert.match(pages.en, /<HomeYearStats lang="en"/);
  assert.match(yearStats, /confirmed_public_events_total[\s\S]*family_friendly_total/);
  assert.doesNotMatch(yearStats, /group_runs_total/);
  for (const source of Object.values(pages)) {
    assert.doesNotMatch(source, /home-featured-upcoming|renderFeaturedUpcoming|home-hero-text-link/);
  }
});

test('homepages explain recorded interest without overwriting the subtitle', () => {
  // The DEV-047 frontend remains available for a reviewed reactivation, but neither homepage mounts it.
  assert.match(pages.sl, /data-top-description>Aktivno zanimanje pomenijo kliki na razpise in prijavne povezave, shranitve ter koledarske akcije\. Ogledi profilov niso merilo aktivnega zanimanja\.<\/p>/);
  assert.match(pages.en, /data-top-description>Active interest includes official information and registration link clicks, saves and calendar actions\. Profile views do not count as active interest\.<\/p>/);
  for (const source of Object.values(pages)) {
    assert.match(source, /const showInterestOnHomepage = false;/);
    assert.match(source, /\{showInterestOnHomepage && \(/);
    assert.match(source, /if \(interestYear\) \{[\s\S]*?void loadTopEvents\(\);[\s\S]*?\}/);
    const loader = source.slice(source.indexOf('  async function loadTopEvents()'), source.indexOf('  async function loadRecentUpdates()'));
    assert.doesNotMatch(loader, /description\.textContent|getTopUpcomingRaces|formatVoteCount/);
  }
});

test('Slovene home declares the same language alternates as English home', () => {
  for (const source of Object.values(pages)) {
    assert.match(source, /alternateLinks=\{\[\s*\{ lang: 'sl', href: '\/' \},\s*\{ lang: 'en', href: '\/en\/' \},\s*\{ lang: 'x-default', href: '\/' \}\s*\]\}/s);
  }
});

test('home updates tabs enhance the existing snapshot, do not duplicate updates and have a default fallback',()=>{
  for(const [lang,source] of Object.entries(pages)){
    const tabs=source.indexOf(`<HomeUpdatesTabs lang="${lang}"`);
    const updates=source.indexOf('id="recent-updates"');
    const end=source.indexOf('</HomeUpdatesTabs>');
    assert.ok(tabs>=0&&tabs<updates&&updates<end);
    assert.match(source.slice(tabs,end),/data-updates-toggle/);
  }
  const component=readFileSync(new URL('../src/components/HomeUpdatesTabs.astro',import.meta.url),'utf8');
  assert.match(component,/data-home-updates-tablist hidden/);
  assert.match(component,/id="home-results-panel"[^\n]*hidden/);
  assert.match(component,/getRecentlyAddedOfficialResults/);
  assert.match(component,/Results added to STK|Rezultati dodani v STK/);
  assert.match(component,/archivePath/);
  assert.doesNotMatch(component,/fetch\(|data-analytics-placement/);
});
