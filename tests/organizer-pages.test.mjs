import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const component = readFileSync('src/components/OrganizerPage.astro', 'utf8');
const navigation = readFileSync('src/navigation.ts', 'utf8');
const header = readFileSync('src/components/Header.astro', 'utf8');
const footer = readFileSync('src/components/Footer.astro', 'utf8');
const slPage = readFileSync('src/pages/za-organizatorje.astro', 'utf8');
const enPage = readFileSync('src/pages/en/for-organizers.astro', 'utf8');
const datesComponent = readFileSync('src/components/RaceDates2027Page.astro', 'utf8');
const slDatesPage = readFileSync('src/pages/za-organizatorje/termini-2027.astro', 'utf8');
const enDatesPage = readFileSync('src/pages/en/for-organizers/2027-race-dates.astro', 'utf8');
const styles = readFileSync('src/styles/global.css', 'utf8');
const overviewStyles = readFileSync('src/styles/organizer-overview.css', 'utf8');
const workflow = readFileSync('src/components/OrganizerWorkflow.astro', 'utf8');
const proposalForm = readFileSync('src/components/RaceProposalForm.astro', 'utf8');
const slFormPage = readFileSync('src/pages/dodaj-ali-popravi-tek.astro', 'utf8');
const enFormPage = readFileSync('src/pages/en/add-or-correct-race.astro', 'utf8');

test('publishes equivalent organiser routes with SEO and language alternates', () => {
  assert.match(slPage, /canonicalPath="\/za-organizatorje\/"/);
  assert.match(enPage, /canonicalPath="\/en\/for-organizers\/"/);
  for (const page of [slPage, enPage]) {
    assert.match(page, /alternateLinks=/);
    assert.match(page, /OrganizerPage/);
  }
  assert.match(header, /\['\/za-organizatorje\/', '\/en\/for-organizers\/'\]/);
});

test('navigation and footer lead to organiser pages while legacy forms remain linked', () => {
  assert.match(navigation, /href: '\/za-organizatorje\/', label: 'Za organizatorje'/);
  assert.match(navigation, /href: '\/en\/for-organizers\/', label: 'For organisers'/);
  for (const source of [footer, component]) {
    assert.match(source, /\/dodaj-ali-popravi-tek\//);
    assert.match(source, /\/en\/add-or-correct-race\//);
  }
});

test('CTAs use stable semantic action and placement values without misusing analytics events', () => {
  for (const action of ['find_race', 'add_race']) assert.match(component, new RegExp(`data-organizer-action="${action}"`));
  for (const action of ['check_2027_dates', 'confirm_race', 'view_organizer_stats_info']) assert.match(workflow, new RegExp(action));
  assert.match(component, /data-organizer-action="check_2027_dates"/);
  for (const placement of ['hero', 'confirmation']) assert.match(component, new RegExp(`data-organizer-placement="${placement}"`));
  assert.match(workflow, /data-organizer-placement=.*'workflow'/);
  assert.doesNotMatch(component, /external_link_clicked|correction_clicked/);
});

test('publishes paired production date routes with canonical, hreflang, x-default and language switch', () => {
  assert.match(slDatesPage, /canonicalPath="\/za-organizatorje\/termini-2027\/"/);
  assert.match(enDatesPage, /canonicalPath="\/en\/for-organizers\/2027-race-dates\/"/);
  for (const page of [slDatesPage, enDatesPage]) {
    assert.match(page, /lang: 'sl'/);
    assert.match(page, /lang: 'en'/);
    assert.match(page, /lang: 'x-default'/);
    assert.match(page, /languageSwitchHref=/);
    assert.match(page, /RaceDates2027Page/);
  }
  assert.match(header, /termini-2027/);
  assert.match(header, /2027-race-dates/);
});

test('date overview uses production data and distinguishes event certainty', () => {
  assert.match(datesComponent, /fetchPlanning2027/);
  assert.doesNotMatch(datesComponent, /demonstracijski podatki|DEMO 0/);
  assert.match(datesComponent, /Potrjeno/);
  assert.match(datesComponent, /Pričakovano/);
  assert.match(datesComponent, /Pričakovano · ocena STK/);
  assert.match(datesComponent, /planning-status-guide/);
});

test('planner uses one responsive month and week information architecture', () => {
  assert.match(datesComponent, /class="year-overview"/);
  assert.match(datesComponent, /class="planning-week"/);
  assert.doesNotMatch(datesComponent, /dates-table|dates-mobile-list/);
  assert.match(styles, /\.planning-week/);
});

test('organizer journey keeps existing routes and honestly dated promotional metrics', () => {
  assert.match(component, /\/dodaj-ali-popravi-tek\//);
  assert.match(component, /\/en\/add-or-correct-race\//);
  assert.doesNotMatch(component, /PRIMER PRIKAZA · PROTOTIP/);
  for (const metric of ['120.000+', '20.000+', '6.000+', '120,000+', '20,000+', '6,000+']) assert.ok(component.includes(metric));
  assert.match(component, /Google Search Console, Buffer/);
  assert.match(component, /90 dni/);
  assert.match(component, /28 dni/);
  assert.match(component, /Google: 5\. 8\.–2\. 11\. 2026/);
  assert.match(component, /Facebook: 6\. 10\.–2\. 11\. 2026/);
  assert.match(component, /<details class="organizer-promo-details">/);
  assert.match(component, /Reach across STK.*Doseg celotnega STK[\s\S]*Aug–Nov 2026.*avgust–november 2026/);
  assert.match(component, /Podatki veljajo za celoten STK/);
  assert.match(component, /The figures cover STK as a whole/);
  assert.ok(component.indexOf('class="organizer-promo-metrics"') < component.indexOf('<details class="organizer-promo-details"'));
  assert.ok(component.indexOf('<details class="organizer-promo-details"') < component.indexOf('class="organizer-promo-options"'));
});

test('promotion offers separate mailto CTAs and retains the future paid label', () => {
  for (const copy of ['Skupaj za več teka', 'Let’s get more people running', 'Pošljite povezavo', 'Send your link', 'Poglejte primer', 'See an example',
    'Sponzorirana izpostavitev', 'Sponsored feature', 'V PRIPRAVI', 'IN THE WORKS',
    'Izrazite zanimanje', 'Express interest', 'Do 7 dni v razdelku V ospredju', 'Up to 7 days in the homepage spotlight', 'subject to availability', 'če je na voljo termin', 'Nezavezujoče povpraševanje', 'Non-binding enquiry']) {
    assert.ok(component.includes(copy), copy);
  }
  assert.match(component, /const collaborationSubject = 'STK – Skupaj za več teka'/);
  assert.match(component, /href=\{collaborationHref\}/);
  assert.match(component, /href=\{promoPaidHref\}/);
  assert.match(component, /tekaski\.koledar@gmail\.com/);
  assert.doesNotMatch(component, /<form|claim_race|data-organizer-placement="promotion"/);
});

test('promotion keeps metrics readable and stacks options on small screens', () => {
  assert.match(component, /organizer-promo-options/);
  assert.match(component, /organizer-promo-metrics/);
  assert.match(styles, /\.organizer-promo-options\s*\{\s*display:\s*grid;/);
  assert.match(styles, /@media \(max-width: 700px\)\s*\{\s*\.organizer-promo-options\s*\{\s*grid-template-columns:\s*1fr;/);
  assert.match(overviewStyles, /\.obzorje-organizer \.organizer-promo-metrics strong\s*\{[^}]*font-size:\s*clamp\(1\.02rem,3\.4vw,1\.9rem\)/);
  assert.match(styles, /\.organizer-promo-option \.button\s*\{[^}]*min-height:\s*44px;/);
  assert.match(overviewStyles, /\.obzorje-organizer \.organizer-hero-benefits\s*\{[^}]*display:flex;/);
});

test('organizer confirmation remains an active bilingual finder CTA with truthful reporting', () => {
  assert.match(component, /BREZPLAČNO/);
  assert.match(component, /ORGANISERS · FREE/);
  assert.match(component, /Obstoječi tek/);
  assert.match(component, /Poiščite svoj tek/);
  assert.match(component, /Existing race/);
  assert.match(component, /značko organizatorske potrditve po preverjanju STK/);
  assert.match(component, /organiser confirmation badge once STK verifies them/);
  assert.match(component, /Find your race/);
  assert.match(component, /30-dnevni pregled za potrjene organizatorje ob zadostnih podatkih/);
  assert.match(component, /A 30-day overview for verified organisers, when enough data is available/);
  assert.match(component, /const finderHref = en \? '\/en\/find-races\/' : '\/iskalnik-tekov\/'/);
  assert.match(component, /data-organizer-placement="confirmation"/);
});

test('all pages share the workflow; only navigable steps carry links and analytics', () => {
  assert.match(datesComponent, /<OrganizerWorkflow \{lang\} active=\{1\} \/>/);
  assert.match(proposalForm, /<OrganizerWorkflow \{lang\} active=\{2\} \/>/);
  assert.match(component, /organizer-action-grid/);
  assert.match(component, /data-organizer-action="view_organizer_stats_info"/);
  assert.match(workflow, /if \(overview\)/);
  assert.match(workflow, /<nav[^>]+aria-label=/);
  assert.match(workflow, /aria-current=\{current \? 'step' : undefined\}/);
  assert.match(workflow, /href=\{current \? undefined : routes\[index\]\}/);
  assert.match(workflow, /data-organizer-action=\{current \? undefined : actions\[index\]\}/);
  assert.match(workflow, /data-organizer-placement=\{current \? undefined : 'workflow'\}/);
  assert.doesNotMatch(workflow, /compact|tablist|role="tab"|<script/);
});

test('proposal routes render the bilingual step-two workflow and retain language pairing', () => {
  for (const page of [slFormPage, enFormPage]) assert.match(page, /<RaceProposalForm lang=/);
  assert.match(slFormPage, /languageSwitchHref="\/en\/add-or-correct-race\/"/);
  assert.match(enFormPage, /languageSwitchHref="\/dodaj-ali-popravi-tek\/"/);
  for (const route of ['/za-organizatorje/termini-2027/', '/en/for-organizers/2027-race-dates/', '/dodaj-ali-popravi-tek/', '/en/add-or-correct-race/', '/za-organizatorje/#promotion', '/en/for-organizers/#promotion']) {
    assert.match(workflow, new RegExp(route.replaceAll('/', '\\/')));
  }
});

test('promotion follows confirmation without a public verified-race list', () => {
  const introIndex = component.indexOf('id="steps-title"');
  const profileIndex = component.indexOf('class="organizer-hero-benefits"');
  const confirmationIndex = component.indexOf('id="organizer-confirmation-title"');
  const promotionIndex = component.indexOf('id="promotion"');
  assert.ok(profileIndex < introIndex && introIndex < confirmationIndex);
  assert.ok(confirmationIndex < promotionIndex);
  assert.doesNotMatch(component, /OrganizerConfirmedRaces|data-confirmed-races/);
  assert.match(component, /href=\{finderHref\} data-organizer-action="find_race" data-organizer-placement="confirmation"/);
  assert.match(component, /href=\{formHref\} data-organizer-action="add_race" data-organizer-placement="hero"/);
  assert.match(component, /href=\{datesHref\}/);
  assert.match(component, /Dodajte nov tek/);
  assert.match(component, /Add a new race/);
  assert.ok(component.indexOf('href={formHref} data-organizer-action="add_race"') < component.indexOf('href={finderHref} data-organizer-action="find_race"'));
  for (const copy of ['BREZPLAČNO', 'ORGANISERS · FREE', 'SL / EN', 'Brez provizije STK', 'Deljiv profil', 'No STK commission', 'Shareable profile']) assert.ok(component.includes(copy), copy);
  assert.doesNotMatch(component, /Nimate spletne strani za svoj tek|No website for your race/);
  assert.equal((component.match(/class="organizer-task"/g) ?? []).length, 3);
  assert.match(workflow, /Promovirajte svoj tek/);
  assert.match(workflow, /Promote your race/);
  assert.match(workflow, /data-organizer-placement=.*'workflow'/);
  for (const action of ['check_2027_dates', 'confirm_race', 'view_organizer_stats_info']) assert.match(workflow, new RegExp(action));
});

test('promotion anchor clears the sticky header without affecting normal section spacing', () => {
  assert.match(styles, /\.site-header\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;/s);
  assert.match(styles, /\.header-inner\s*\{[^}]*padding:\s*14px 0;/s);
  assert.match(styles, /\.brand-logo\s*\{[^}]*height:\s*38px;/s);
  assert.match(styles, /\.promotion-section\s*\{[^}]*scroll-margin-top:\s*84px;/s);
});

test('workflow additions do not introduce duplicate literal ids', () => {
  for (const source of [workflow, component, datesComponent]) {
    const ids = [...source.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(new Set(ids).size, ids.length);
  }
});

test('compact planner legend retains all three status meanings', () => {
  for (const copy of ['official date', 'officially known period', 'not organiser-confirmed', 'uradni termin', 'uradno znano obdobje', 'ni potrditev organizatorja']) assert.match(datesComponent, new RegExp(copy));
});

test('planner overview heading avoids repeating the year from the page title', () => {
  assert.match(datesComponent, /en\?'Race date overview':'Pregled terminov'/);
  assert.doesNotMatch(datesComponent, /2027 year overview|Pregled leta 2027/);
});


test('premium hierarchy contains a single finder CTA and report only within existing-race card', () => {
  const confirmation = component.indexOf('aria-labelledby="organizer-confirmation-title"');
  const report = component.indexOf('<details id="organizer-interest"');
  const promotion = component.indexOf('id="promotion"');
  const data = component.indexOf('id="data-partnership"');
  assert.ok(confirmation < report && report < promotion && promotion < data);
  assert.equal((component.match(/data-organizer-action="find_race"/g) ?? []).length, 1);
  assert.match(component, /href=\{reportEmail\}/);
  assert.match(component, /Napotitve so kliki, ne zaključene prijave/);
  assert.match(component, /AI-upodobitev · Viri podob/);
  assert.match(overviewStyles, /C1650\.webp/);
  assert.match(overviewStyles, /C900\.webp/);
});
