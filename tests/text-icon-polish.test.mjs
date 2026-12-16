import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(path, 'utf8');

test('homepage feature links have one consistent decorative icon and readable text in both languages', () => {
  const component = read('src/components/FeatureDiscovery.astro');
  assert.equal((component.match(/class="feature-discovery-icon" aria-hidden="true"/g) ?? []).length, 3);
  assert.equal((component.match(/<svg viewBox="0 0 24 24"/g) ?? []).length, 3);
  assert.doesNotMatch(component, /aria-hidden="true">[⌖◈✓]/);
  for (const label of ['Races near you', 'Your race preferences', 'Your running season', 'Teki v bližini', 'Moje tekaške želje', 'Moja tekaška sezona']) {
    assert.ok(component.includes(label), `Missing visible text: ${label}`);
  }
  assert.equal((component.match(/<a class="feature-discovery-link"/g) ?? []).length, 3);
});

test('organiser workflow avoids duplicate headings and keeps verification and stats contracts', () => {
  const component = read('src/components/OrganizerPage.astro');
  assert.match(component, /id="steps-title">\{en \? 'Get started' : 'Kako začeti'/);
  assert.doesNotMatch(component, /Plan, present, monitor|Načrtujte, predstavite, spremljajte/);
  assert.match(component, /značko organizatorske potrditve po preverjanju STK/);
  assert.match(component, /organiser confirmation badge once STK verifies them/);
  assert.doesNotMatch(component, /sam e-naslov ne zadošča|Verifying your email address alone/);
  for (const value of ['120,000+', '20,000+', '6,000+', '120.000+', '20.000+', '6.000+']) {
    assert.ok(component.includes(value), `Changed a verified reach figure: ${value}`);
  }
  for (const action of ['find_race', 'add_race']) {
    assert.ok(component.includes(`data-organizer-action="${action}"`));
  }
  assert.doesNotMatch(component, /data-organizer-action="check_2027_dates"/);
});

test('both calendar pages keep the three calendar actions distinct and preserve the subscription URLs', () => {
  const page = read('src/components/PersonalCalendarContent.astro');
  assert.match(read('src/pages/osebni-koledar.astro'), /<PersonalCalendarContent lang="sl"/);
  assert.match(read('src/pages/en/personal-calendar.astro'), /<PersonalCalendarContent lang="en"/);
  for (const id of ['choose-calendar', 'izberite-koledar', 'individual-races-title', 'calendar-other-options']) assert.ok(page.includes(id));
  assert.match(page, /Single-race imports and \.ics exports are one-off copies/);
  assert.match(page, /Dodajanje posameznega teka in izvoz \.ics sta enkratna/);
  assert.equal((page.match(/class="calendar-options"/g) ?? []).length, 1);
  assert.match(page, /href=\{GOOGLE_CALENDAR_SUBSCRIPTION_URL\}/);
  assert.match(page, /href=\{WEBCAL_SUBSCRIPTION_URL\}/);
  assert.match(page, /data-copy-ical=\{ICAL_SUBSCRIPTION_URL\}/);
  assert.match(page, /<details data-calendar-manual>/);
  assert.match(page, /if \(manual\) manual\.open = true/);
  assert.match(page, /Before registering, always check the official race announcement/);
});
