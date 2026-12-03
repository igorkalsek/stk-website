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
  assert.match(component, /Značka potrditve se prikaže, ko STK preveri to izvedbo/);
  assert.match(component, /The confirmation badge appears after STK verifies that edition/);
  assert.doesNotMatch(component, /sam e-naslov ne zadošča|Verifying your email address alone/);
  for (const value of ['120,000+', '20,000+', '6,000+', '120.000+', '20.000+', '6.000+']) {
    assert.ok(component.includes(value), `Changed a verified reach figure: ${value}`);
  }
  for (const action of ['find_race', 'add_race']) {
    assert.ok(component.includes(`data-organizer-action="${action}"`));
  }
  assert.doesNotMatch(component, /data-organizer-action="check_2027_dates"/);
});

test('English calendar keeps individual add choices and full-calendar subscription distinct', () => {
  const page = read('src/pages/en/personal-calendar.astro');
  assert.match(page, /id="individual-races-title">Add individual races/);
  assert.match(page, /Google, Apple \/ iCal \(\.ics\) or Outlook/);
  assert.match(page, /This adds one race, without subscribing to the full calendar/);
  assert.equal((page.match(/class="card-grid card-grid-three[^"]*"/g) ?? []).length, 1);
  for (const url of ['GOOGLE_CALENDAR_SUBSCRIPTION_URL', 'WEBCAL_SUBSCRIPTION_URL', 'ICAL_SUBSCRIPTION_URL']) {
    assert.ok(page.includes(url));
  }
  assert.match(page, /Before registering, always check the official race announcement/);
});
