import { expect, test, type Page } from '@playwright/test';
import { interestContract } from '../fixtures/interest-contract.mjs';

const api = 'https://stk-master-api.igor-kalsek.workers.dev';
const beforeMidnight = new Date('2026-12-31T22:59:50Z');
const afterMidnight = new Date('2026-12-31T23:00:01Z');
const race = (row: number, date: string, title: string) => ({
  row, datum: date, naziv_prireditve: title, kraj: 'Zagorje ob Savi', regija: 'Zasavska',
  status_dogodka: 'potrjeno', vidno_v_javnem_koledarju: 'DA'
});
const lastRace = race(2, '2026-12-31', 'Silvestrski tek');
const firstRace = race(2, '2027-01-05', 'Novoletni testni tek');
const laterRace = race(3, '2027-01-08', 'Januarski testni tek');
const archiveRace = race(123, '2026-08-15', 'Rožnik trail');
const deadline = (event: ReturnType<typeof race>, date: string) => ({
  master_row: event.row, datum: event.datum, rok_prijave: date, zanesljivost: 'visoka'
});

async function mockCalendar(page: Page, races2026 = [lastRace]) {
  await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
  const interestYears: string[] = [];
  await page.route('**/api/interest-preview*', route => {
    const year = new URL(route.request().url()).searchParams.get('year') ?? '';
    interestYears.push(year);
    const event = year === '2027' ? firstRace : lastRace;
    const now = year === '2027' ? afterMidnight : beforeMidnight;
    return route.fulfill({ json: interestContract([{
      event_id: 'R000002', event_name: event.naziv_prireditve, event_date: event.datum
    }], { year, now }) });
  });
  await page.route(`${api}/**`, route => {
    const url = new URL(route.request().url());
    const is2027 = url.searchParams.get('year') === '2027';
    if (url.pathname === '/stats') return route.fulfill({ json: { stats: { confirmed_public_events_total: 281, family_friendly_total: 138 } } });
    if (url.pathname === '/group-runs') return route.fulfill({ json: { row_count: 22 } });
    if (url.pathname === '/additional') return route.fulfill({ json: { data: is2027
      ? [deadline(laterRace, '2027-01-04'), deadline(firstRace, '2027-01-02')]
      : [deadline(lastRace, '2026-12-31')] } });
    if (url.pathname === '/') return route.fulfill({ json: { data: is2027 ? [laterRace, firstRace] : races2026 } });
    return route.fulfill({ json: { data: [] } });
  });
  return interestYears;
}

test.use({ timezoneId: 'Europe/Ljubljana' });

for (const [lang, home, finder, profile] of [
  ['sl', '/', '/iskalnik-tekov/', '/tek'],
  ['en', '/en/', '/en/find-races/', '/en/races']
] as const) {
  for (const width of [390, 1280]) {
    test(`${lang} keeps the selected finder season across midnight at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await mockCalendar(page, [archiveRace]);
      await page.clock.setFixedTime(beforeMidnight);
      const cards = page.locator('.search-event-card');
      const search = page.locator('[data-filter="search"]');
      const past = page.locator('[data-filter="past"]');

      await page.goto(`${finder}?year=2026&q=Trail&past=1`);
      await expect(cards.locator('h3')).toHaveText('Rožnik trail');
      await expect(page).toHaveURL(`${finder}?year=2026&q=Trail&past=1`);
      await search.fill('Rožnik trail');
      const filtered = `${finder}?year=2026&q=Ro%C5%BEnik+trail&past=1`;
      await expect(page).toHaveURL(filtered);

      await page.clock.setFixedTime(afterMidnight);
      await page.reload();
      await expect(cards.locator('h3')).toHaveText('Rožnik trail');
      await expect(page).toHaveURL(filtered);
      await expect(search).toHaveValue('Rožnik trail');
      await expect(past).toBeChecked();

      await page.goto(`${finder}?q=Novoletni`);
      await expect(cards.locator('h3')).toHaveText('Novoletni testni tek');
      await expect(page.locator('[data-year-link="2027"]')).toHaveAttribute('aria-current', 'page');
      await expect(page).toHaveURL(`${finder}?q=Novoletni`);

      await page.goto(`${finder}?q=Novoletni&year=2027`);
      await expect(cards.locator('h3')).toHaveText('Novoletni testni tek');
      await expect(page).toHaveURL(`${finder}?year=2027&q=Novoletni`);
    });

    test(`${lang} returns from an open 2026 profile across midnight at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await mockCalendar(page, [archiveRace]);
      await page.clock.setFixedTime(beforeMidnight);
      const filtered = `${finder}?year=2026&q=Trail&past=1`;
      const detail = `${profile}/2026/r000123-roznik-trail/`;
      const back = page.locator('.event-detail-breadcrumb').getByRole('link', { name: lang === 'sl' ? 'Nazaj na rezultate' : 'Back to results' });

      await page.goto(filtered);
      await page.locator('.search-event-title-link').click();
      await expect(page).toHaveURL(`${detail}?${new URLSearchParams({ from: filtered })}`);
      await expect(back).toHaveAttribute('href', filtered);

      await page.clock.setFixedTime(afterMidnight);
      await back.click();
      await expect(page).toHaveURL(filtered);
      await expect(page.locator('.search-event-card h3')).toHaveText('Rožnik trail');
      await expect(page.locator('[data-filter="search"]')).toHaveValue('Trail');
      await expect(page.locator('[data-filter="past"]')).toBeChecked();

      const legacy = new URLSearchParams({ from: `${finder}?past=1&q=Trail` });
      await page.goto(`${detail}?${legacy}`);
      await expect(back).toHaveAttribute('href', filtered);
      await back.click();
      await expect(page).toHaveURL(filtered);
      await expect(page.locator('.search-event-card h3')).toHaveText('Rožnik trail');
    });

    test(`${lang} rolls an open homepage over at Ljubljana midnight at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.clock.install({ time: new Date('2026-12-31T22:59:00Z') });
      await page.clock.pauseAt(beforeMidnight);
      const interestYears = await mockCalendar(page);
      await page.goto(home);

      const primaryStats = page.locator('[data-home-stat-panel]:visible');
      const cards = page.locator('[data-nearest-events] [data-analytics-event-year]');
      const deadlines = page.locator('[data-registration-deadlines] li');
      const deadlineLinks = page.locator('[data-registration-deadline-links] a');
      const deadlineHref = (year: number) => `${finder}?year=${year}&deadline=upcoming&sort=registration-deadline`;

      await expect(page.locator('[data-interest-year]')).toHaveCount(0);
      await expect(primaryStats).toHaveAttribute('data-home-stat-panel', '2027');
      await page.getByRole('button', { name: '2026', exact: true }).click();
      await expect(primaryStats).toHaveAttribute('data-home-stat-panel', '2026');
      await expect(cards.locator('h3')).toHaveText(['Silvestrski tek', 'Novoletni testni tek', 'Januarski testni tek']);
      await expect(deadlines.locator('a')).toHaveText(['Silvestrski tek', 'Novoletni testni tek', 'Januarski testni tek']);
      await expect(deadlines.first().locator('a')).toHaveAttribute('href', `${profile}/2026/r000002-silvestrski-tek/`);
      await expect(deadlines.first().locator('time')).toHaveAttribute('datetime', '2026-12-31');
      await expect(deadlineLinks).toHaveText(lang === 'sl'
        ? ['Vsi prijavni roki · 2026', 'Vsi prijavni roki · 2027'] : ['All registration deadlines · 2026', 'All registration deadlines · 2027']);
      for (const [index, year] of [2026, 2027].entries()) {
        await expect(deadlineLinks.nth(index)).toHaveAttribute('href', deadlineHref(year));
        expect((await deadlineLinks.nth(index).boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }

      await expect(page.locator('[data-top-events]')).toHaveCount(0);
      expect(interestYears).toEqual([]);

      const upcoming = cards.nth(1);
      const firstPath = `${profile}/2027/r000002-novoletni-testni-tek/`;
      await expect(upcoming.locator('h3 a')).toHaveAttribute('href', firstPath);
      await expect(upcoming.locator('.race-card-details')).toHaveAttribute('href', firstPath);
      await expect(upcoming).toHaveAttribute('data-analytics-event-year', '2027');
      await expect(upcoming).toHaveAttribute('data-analytics-event-id', 'r000002');
      await expect(upcoming).toHaveAttribute('data-analytics-event-date', firstRace.datum);
      const saved = upcoming.locator('[data-saved-race-button]');
      await saved.click();
      await expect(saved).toHaveAttribute('aria-pressed', 'true');
      await expect(cards.first().locator('[data-saved-race-button]')).toHaveAttribute('aria-pressed', 'false');
      await expect(upcoming.locator('.calendar-menu')).toHaveCount(0);

      if (width === 390) {
        await page.clock.runFor(11_000);
      } else {
        await page.clock.setSystemTime(afterMidnight);
        await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
      }
      // A deliberate archive selection survives automatic calendar refresh.
      await expect(primaryStats).toHaveAttribute('data-home-stat-panel', '2026');
      await page.getByRole('button', { name: '2027', exact: true }).click();
      await expect(primaryStats).toHaveAttribute('data-home-year-stats', '2027');
      await expect(cards.locator('h3')).toHaveText(['Novoletni testni tek', 'Januarski testni tek']);
      await expect(cards.first().locator('[data-saved-race-button]')).toHaveAttribute('aria-pressed', 'true');
      await expect(deadlines.locator('a')).toHaveText(['Novoletni testni tek', 'Januarski testni tek']);
      await expect(deadlines.first().locator('a')).toHaveAttribute('href', firstPath);
      await expect(deadlines.first().locator('time')).toHaveAttribute('datetime', '2027-01-02');
      await expect(deadlineLinks).toHaveCount(1);
      await expect(deadlineLinks).toHaveAttribute('href', deadlineHref(2027));

      expect(interestYears).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

      await page.goto(finder);
      await expect(page.locator('[data-year-link="2027"]')).toHaveClass(/is-active/);
      const january = page.locator('.search-event-card').filter({ hasText: firstRace.naziv_prireditve });
      await expect(january.locator('.race-card-bookmark')).toHaveAttribute('aria-pressed', 'true');
      await january.locator('.search-event-more-menu summary').click();
      const calendar = january.locator('[data-analytics-calendar-type="ics"]');
      await expect(calendar).toBeVisible();
      const ics = await calendar.getAttribute('href');
      expect(decodeURIComponent(ics!)).toContain('DTSTART;VALUE=DATE:20270105');
      await page.goto(`${finder}?year=2026`);
      await expect(page.locator('[data-year-link="2026"]')).toHaveClass(/is-active/);
      await expect(page).toHaveURL(/year=2026/);
    });
  }

  test(`${lang} old profile links restore archive filters after midnight`, async ({ page }) => {
    await mockCalendar(page);
    await page.clock.setFixedTime(afterMidnight);
    const detail = `${profile}/2026/r000123-roznik-trail/`;
    const params = new URLSearchParams({ from: `${finder}?q=Trail&past=1` });
    await page.goto(`${detail}?${params}`);
    const back = page.locator('[data-finder-return-link]').first();
    await expect(back).toHaveAttribute('href', `${finder}?year=2026&q=Trail&past=1`);
    params.set('from', `${finder}?year=2027&q=Trail&past=1`);
    await page.goto(`${detail}?${params}`);
    await expect(back).toHaveAttribute('href', `${finder}?year=2026`);
  });

  test(`${lang} renders the current calendar when the other Master never answers`, async ({ page }) => {
    await mockCalendar(page);
    const active = lang === 'sl' ? '2027' : '2026';
    await page.clock.setFixedTime(active === '2027' ? afterMidnight : beforeMidnight);
    const stalled = active === '2027' ? `${api}/` : `${api}/?year=2027`;
    await page.route(url => url.href === stalled, () => {});
    await page.goto(home);
    await expect(page.locator('[data-nearest-events] h3')).toHaveText(
      active === '2027' ? ['Novoletni testni tek', 'Januarski testni tek'] : ['Silvestrski tek'],
      { timeout: 15_000 }
    );
    await expect(page.locator('[data-registration-deadlines] a').first()).toHaveText(
      active === '2027' ? 'Novoletni testni tek' : 'Silvestrski tek'
    );
  });

  test(`${lang} retains only upcoming cards from the static build during an outage`, async ({ page, request }) => {
    const response = await request.get(home);
    const html = await response.text();
    expect(response.ok()).toBe(true);
    const staticCard = /<article class="event-card[^"]*" data-analytics-placement="home_this_week"[\s\S]*?<\/article>/g;
    const expected = [...html.matchAll(staticCard)].map(([card]) => {
      const date = card.match(/data-analytics-event-date="([^"]+)"/)?.[1];
      const href = card.match(/class="[^"]*race-card-details" href="([^"]+)"/)?.[1];
      return { date, href };
    }).filter(({ date }) => date && date >= '2027-01-01');

    await mockCalendar(page);
    await page.clock.setFixedTime(afterMidnight);
    await page.route(url => url.origin === api && url.pathname === '/', route => route.fulfill({ status: 503 }));
    await page.goto(home);

    await expect(page.locator('[data-interest-year]')).toHaveCount(0);
    const fallback = page.locator('[data-status="nearest"]');
    await expect(fallback).toHaveText(/trenutno ni dosegljiv|currently unavailable/);
    const cards = page.locator('[data-nearest-events] [data-analytics-event-date]');
    expect(await cards.evaluateAll(elements => elements.map(card => ({
      date: card.getAttribute('data-analytics-event-date'),
      href: card.querySelector('.race-card-details')?.getAttribute('href')
    })))).toEqual(expected);
    if (expected.length) await expect(cards.first().locator('[data-saved-race-button]')).toBeVisible();
    else await expect(fallback).toBeVisible();
    await expect(page.locator('[data-registration-deadlines-section]')).toBeHidden();
  });
}
