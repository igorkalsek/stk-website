import { expect, test, type Page } from '@playwright/test';

const API_HOST = 'https://stk-master-api.igor-kalsek.workers.dev';
const ANALYTICS_HOST = 'https://script.google.com';

const homes = [
  {
    path: '/',
    finder: 'Najdi tek',
    finderHref: '/iskalnik-tekov/',
    myRaces: 'Moji teki',
    myRacesHref: '/moji-teki/',
    tekobotHref: '/stk-tekobot/',
    upcoming: 'Naslednji teki',
    updates: 'Sveže spremembe v koledarju',
    calendar: 'Navodila za osebni koledar',
    organisers: 'Poglejte možnosti za organizatorje'
  },
  {
    path: '/en/',
    finder: 'Find a race',
    finderHref: '/en/find-races/',
    myRaces: 'My races',
    myRacesHref: '/en/my-races/',
    tekobotHref: '/en/stk-tekobot/',
    upcoming: 'Upcoming races',
    updates: 'Fresh calendar changes',
    calendar: 'Personal calendar instructions',
    organisers: 'See options for organisers'
  }
];

for (const home of homes) for (const width of [390, 1440]) {
  test(`${home.path} hides optional interest and links every statistic at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockHomepageApis(page);
    const interestRequests: string[] = [];
    page.on('request', request => {
      if (request.url().includes('/api/interest-preview')) interestRequests.push(request.url());
    });
    await page.goto(home.path);
    await expect(page.locator('#voted-title, [data-interest-year], [data-top-events], [data-status="top"]')).toHaveCount(0);
    const stats = page.locator('.home-stats-strip');
    const prefixes = home.path === '/' ? {
      finder: '/iskalnik-tekov/', family: '/druzinam-prijazni-teki/', groups: '/skupinski-teki/'
    } : {
      finder: '/en/find-races/', family: '/en/family-friendly-races/', groups: '/en/group-runs/'
    };
    await expect(stats.locator('.home-hero-metric')).toHaveCount(4);
    const links = await stats.locator('.home-hero-metric').evaluateAll(elements => elements.map(element => element.getAttribute('href')));
    expect(links).toEqual([
      `${prefixes.finder}?year=2026`, `${prefixes.family}?year=2026`,
      `${prefixes.finder}?year=2027`, `${prefixes.family}?year=2027`
    ]);
    const confirmedLabel = home.path === '/' ? 'Potrjeni teki' : 'Confirmed races in';
    const current = stats.locator('[data-home-stat-panel="2026"]');
    const future = stats.locator('[data-home-stat-panel="2027"]');
    await expect(future).toBeVisible();
    await expect(current).toBeHidden();
    await expect(future.locator('.home-hero-metric').first()).toHaveAccessibleName(new RegExp(`${confirmedLabel} 2027:`));
    await stats.getByRole('button', { name: '2026' }).click();
    await expect(current.locator('.home-hero-metric').first()).toHaveAccessibleName(new RegExp(`${confirmedLabel} 2026: 0`));
    await expect(future).toBeHidden();
    await expect(stats.locator('.home-stats-year-link')).toHaveCount(0);
    await expect(current.locator('.home-hero-metric strong').first()).toHaveText('0');
    await expect(page.locator(`.feature-discovery a[href="${prefixes.groups}"]`)).toBeVisible();
    await stats.getByRole('button', { name: '2027' }).focus();
    for (const chip of await current.locator('.home-hero-metric').all()) {
      const rect = (await chip.boundingBox())!;
      expect(rect.height).toBeGreaterThanOrEqual(44);
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.width).toBeLessThanOrEqual(width + 1);
      await page.keyboard.press('Tab');
      await expect(chip).toBeFocused();
      expect(await chip.evaluate(element => getComputedStyle(element).outlineStyle)).not.toBe('none');
    }
    expect(interestRequests).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

async function mockHomepageApis(page: Page, withRecentUpdate = false, longTitle = false, advanceClock = false) {
  if (advanceClock) await page.clock.install({ time: new Date('2026-09-13T12:00:00Z') });
  else await page.clock.setFixedTime(new Date('2026-09-13T12:00:00Z'));
  const events = [
    ['1', '2026-09-13', 'Fallback race', 'Kranj'],
    ['2', '2026-09-26', 'Ranked race two', 'Velenje'],
    ['3', '2026-09-27', 'Ranked race three', 'Slovenske Konjice'],
    ['4', '2026-09-14', 'Second fallback race', 'Celje']
  ].map(([row, datum, naziv_prireditve, kraj]) => ({
    row, datum, naziv_prireditve: longTitle && row === '2' ? 'Mednarodni družinski gorski ultramaraton – International family mountain race along the Slovenian trails' : naziv_prireditve,
    kraj: longTitle && row === '3' ? '' : kraj, regija: longTitle && row === '3' ? '' : 'Savinjska', status_dogodka: 'potrjeno',
    votes_total: row === '2' ? 999 : 1,
    vidno_v_javnem_koledarju: 'DA', povezava_prijava: `https://example.com/register/${row}?private=drop`
  }));
  await page.route(`${API_HOST}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/recent_updates' && withRecentUpdate) {
      const update = { ...events[1], update_type: 'updated', recent_update_date: '2026-09-20', public_summary: 'Dodan otroški Tek Štrkcev 0.5 km, popravljena družinska opomba in dodana prijavna/informacijska povezava.' };
      return route.fulfill({ json: { ok: true, recent_updates_last_days: { years: ['2026', '2027'], updated_events: [update], events: [update] } } });
    }
    if (url.pathname === '/stats') {
      return route.fulfill({ json: { confirmed_public_events_total: 0, family_friendly_total: 0, group_runs_total: 0 } });
    }
    if (url.pathname === '/group-runs') return route.fulfill({ json: { row_count: 0 } });
    if (url.pathname === '/') return route.fulfill({ json: { data: url.searchParams.get('year') === '2027' ? [] : events } });
    return route.fulfill({ json: { data: [] } });
  });
  await page.route(`${ANALYTICS_HOST}/**`, (route) => route.fulfill({ status: 204, body: '' }));
  return events;
}

for (const home of homes) {
  test(`${home.path} keeps the recent-update card placement in the intercepted click request`, async ({ page }) => {
    await mockHomepageApis(page, true);
    await page.goto(home.path);
    const card = page.locator('[data-recent-updates] .update-card[data-analytics-placement="home_updates"]');
    await expect(card.locator('h3 a')).toBeVisible();
    const requestPromise = page.waitForRequest((request) => request.url().startsWith(`${ANALYTICS_HOST}/`) && request.method() === 'POST' && JSON.parse(request.postData() ?? '{}').event_type === 'event_card_clicked');
    await card.locator('h3 a').click();
    const body = JSON.parse((await requestPromise).postData() ?? '{}');
    expect(body).toMatchObject({ event_type: 'event_card_clicked', placement: 'home_updates', event_id: 'r000002', event_year: '2026', event_key: '2026:r000002' });
  });

  test(`${home.path} renders classified metadata in global recency order and leaves unknown types unlabelled`, async ({ page }) => {
    await mockHomepageApis(page);
    const summaries: Record<string, string> = { new: 'Nov dogodek v koledarju.', confirmed: 'Dogodek je bil potrjen.', updated: 'Podatki dogodka so bili posodobljeni.' };
    const race = (row: string, type: string, recent: string) => ({
      row, datum: '2026-12-17', naziv_prireditve: `DEV-017 ${type}`, kraj: 'Ljubljana',
      update_type: type, recent_update_date: recent, public_summary: summaries[type] ?? 'Neznana sprememba.'
    });
    await page.route(`${API_HOST}/recent_updates?**`, (route) => route.fulfill({ json: {
      ok: true, recent_updates_last_days: { years: ['2026', '2027'],
        events: [race('11', 'unknown', '2026-10-07'), race('12', 'new', '2026-10-06'), race('13', 'confirmed', '2026-10-05'), race('14', 'updated', '2026-10-04')],
        updated_events: [race('14', 'updated', '2026-10-04'), race('11', 'unknown', '2026-10-07')],
        new_events: [race('12', 'new', '2026-10-06')],
        confirmed_events: [race('13', 'confirmed', '2026-10-05')]
      }
    } }));
    await page.goto(home.path);
    const cards = page.locator('[data-recent-updates] .update-card');
    await expect(cards).toHaveCount(4);
    await expect(cards.locator('h3')).toHaveText(['DEV-017 unknown', 'DEV-017 new', 'DEV-017 confirmed', 'DEV-017 updated']);
    const labels = home.path === '/' ? ['Dodano', 'Potrjeno', 'Posodobljeno'] : ['Added', 'Confirmed', 'Updated'];
    await expect(cards.nth(0).locator('.update-meta')).not.toContainText(/Updated|Posodobljeno/);
    if (home.path === '/en/') await expect(cards.nth(0)).not.toContainText('Calendar details for this race were updated.');
    for (const [index, label] of labels.entries()) {
      await expect(cards.nth(index + 1).locator('.update-meta')).toContainText(label);
      await expect(cards.nth(index + 1).locator('.update-description')).toHaveCount(0);
      await expect(cards.nth(index + 1).locator('.update-meta svg')).toHaveCount(1);
      await expect(cards.nth(index + 1).locator('.update-meta')).not.toContainText(home.path === '/' ? 'dogodek' : 'event');
      await expect(cards.nth(index + 1).locator('.update-event-meta time')).toHaveAttribute('datetime', '2026-12-17');
    }
    await expect(cards.nth(0).locator('.update-meta svg')).toHaveCount(0);
  });

  test(`${home.path} keeps key paths and the compact section hierarchy`, async ({ page }) => {
    await mockHomepageApis(page);
    await page.goto(home.path);

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const heroActions = page.locator('.home-hero-actions');
    await expect(heroActions.getByRole('link', { name: home.finder, exact: true })).toHaveAttribute('href', home.finderHref);
    await expect(heroActions.getByRole('link', { name: home.myRaces, exact: true })).toHaveAttribute('href', home.myRacesHref);
    await expect(heroActions.locator(`a[href="${home.tekobotHref}"]`)).toHaveCount(0);
    await expect(page.locator(`.site-nav a[href="${home.tekobotHref}"]`)).toHaveCount(0);
    await expect(page.locator(`footer a[href="${home.tekobotHref}"]`)).toBeVisible();
    await expect(page.locator('.home-entry-grid')).toHaveCount(0);
    await expect(page.locator('.hero-preview')).toHaveCount(0);

    for (const heading of [home.upcoming, home.updates]) {
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    }
    await expect(page.locator('.home-stats-strip [data-stat="confirmed_public_events_total"]')).toHaveText('0');
    await expect(page.locator('[data-featured-upcoming]')).toHaveCount(0);
    await expect(page.getByRole('link', { name: home.calendar, exact: true })).toBeVisible();
    await expect(page.locator('.news-organizer-callout').getByRole('link', { name: home.organisers, exact: true })).toBeVisible();

    const sectionIds = ['nearest-title', 'feature-discovery-title', 'updates-title', 'home-news-title', 'my-stk-title', 'trust-title', 'utility-title'];
    const sectionHeadings = page.locator(sectionIds.map((id) => `#${id}`).join(','));
    // Keep visual and keyboard/reading order in sync without CSS reordering.
    expect(await sectionHeadings.evaluateAll((elements) => elements.map((element) => element.id))).toEqual(sectionIds);
    const tops = await sectionHeadings.evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().top + window.scrollY)));
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
  });

  for (const width of [390, 430]) {
    test(`${home.path} has no horizontal overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await mockHomepageApis(page);
      await page.goto(home.path);
      const dimensions = await page.evaluate(() => ({
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth
      }));
      expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
    });
  }
}

for (const home of homes) {
  for (const width of [390, 1440]) {
    for (const state of ['success', 'master2027-down', 'recent-down', 'old-api', 'missing-events'] as const) {
      test(`${home.path} DEV-033 ${state} at ${width}px keeps year-safe links and analytics`, async ({ page }, testInfo) => {
        await page.setViewportSize({ width, height: 1000 });
        const events = await mockHomepageApis(page);
        await page.clock.setFixedTime(new Date('2026-10-17T10:00:00Z'));
        const race = (year: string, row: string, title: string, date: string) => ({
          year, row, datum: date, naziv_prireditve: title, kraj: 'Ljubljana',
          status_dogodka: 'potrjeno', vidno_v_javnem_koledarju: 'DA'
        });
        const oldRace = race('2026', '37', 'Same row 2026', '2026-12-20');
        const backyard = race('2027', '37', 'Backyard Ultra Ljubljana 2027', '2027-10-08');
        const maribor = race('2027', '38', 'Trail Maribor 2027', '2027-06-12');
        await page.route(`${API_HOST}/**`, async (route) => {
          const url = new URL(route.request().url());
          if (url.pathname === '/') {
            if (url.searchParams.get('year') === '2027' && state === 'master2027-down') return route.abort('failed');
            return route.fulfill({ json: { data: url.searchParams.get('year') === '2027' ? [backyard, maribor] : [oldRace] } });
          }
          if (url.pathname !== '/recent_updates') return route.fallback();
          expect(url.searchParams.get('years')).toBe('2026,2027');
          if (state === 'recent-down') return route.abort('failed');
          return route.fulfill({ json: { ok: true, recent_updates_last_days: {
            ...(state === 'old-api' ? {} : { years: ['2026', '2027'] }),
            events: state === 'missing-events' ? undefined : [...[maribor, maribor, backyard].map(e => ({ ...e, update_type: 'new', recent_update_date: '2026-10-16', public_summary: 'Nov dogodek v koledarju.' })),
              { ...oldRace, update_type: 'updated', recent_update_date: '2026-10-15' },
              { row: '37', naziv_prireditve: 'Missing year', update_type: 'confirmed', recent_update_date: '2026-10-14' },
              { row: '39', naziv_prireditve: 'Fifth card must be omitted', update_type: 'updated', recent_update_date: '2026-10-13' }
            ],
            new_events: [backyard, maribor].map(e => ({ ...e, update_type: 'new', recent_update_date: '2026-10-16', public_summary: 'Nov dogodek v koledarju.' })),
            updated_events: [{ ...oldRace, update_type: 'updated', recent_update_date: '2026-10-15' }],
            confirmed_events: [{ row: '37', naziv_prireditve: 'Missing year', update_type: 'confirmed', recent_update_date: '2026-10-14' }]
          } } });
        });
        await page.goto(home.path);
        const cards = page.locator('[data-recent-updates] .update-card');
        if (state === 'recent-down' || state === 'old-api' || state === 'missing-events') {
          if (await page.locator('[data-static-recent-updates="true"]').count()) {
            await expect(page.locator('[data-updates-status]')).toContainText(home.path === '/' ? 'zadnji objavi' : 'last publication');
            const snapshotDay = await page.locator('[data-snapshot-day]').getAttribute('data-snapshot-day');
            expect(snapshotDay).toMatch(/^\d{4}-\d{2}-\d{2}$/);
            await expect(page.locator('[data-updates-status]')).toContainText(snapshotDay!.slice(0, 4));
            await expect(cards.first()).not.toBeEmpty();
          } else {
            await expect(cards).toContainText(home.path === '/' ? 'trenutno niso dosegljive' : 'currently unavailable');
            await expect(cards.locator('a')).toHaveCount(0);
            await expect(page.locator('[data-recent-updates] [data-analytics-event-year]')).toHaveCount(0);
            await expect(cards).not.toContainText('Dodano');
            await expect(cards).not.toContainText('Added');
          }
          return;
        }
        await expect(cards).toHaveCount(4);
        await expect(cards.locator('h3')).toHaveText(['Trail Maribor 2027', 'Backyard Ultra Ljubljana 2027', 'Same row 2026', 'Missing year']);
        const prefix = home.path === '/' ? '/tek/' : '/en/races/';
        const first = cards.nth(0), second = cards.nth(1), third = cards.nth(2);
        await expect(first).toContainText(home.path === '/' ? 'Dodano' : 'Added');
        await expect(third.locator('a')).toHaveAttribute('href', new RegExp(`^${prefix}2026/r000037-`));
        await expect(third).toHaveAttribute('data-analytics-event-year', '2026');
        await expect(cards.nth(3).locator('a')).toHaveCount(0);
        await expect(cards.nth(3)).not.toHaveAttribute('data-analytics-event-year');
        if (state === 'master2027-down') {
          await expect(first.locator('a')).toHaveCount(0);
          await expect(second.locator('a')).toHaveCount(0);
          await expect(first).not.toHaveAttribute('data-analytics-event-year');
        } else {
          await expect(first.locator('a')).toHaveAttribute('href', new RegExp(`^${prefix}2027/r000038-`));
          await expect(second.locator('a')).toHaveAttribute('href', new RegExp(`^${prefix}2027/r000037-`));
          await expect(first).toHaveAttribute('data-analytics-event-year', '2027');
          const click = page.waitForRequest(request => request.url().includes('script.google.com') && request.postData()?.includes('event_card_clicked') === true);
          await second.locator('a').click({ modifiers: ['ControlOrMeta'] });
          const body = JSON.parse((await click).postData() ?? '{}');
          expect(body).toMatchObject({ event_id: 'r000037', event_year: '2027', event_key: '2027:r000037', placement: 'home_updates' });
          await page.locator('.home-update-section').screenshot({ path: testInfo.outputPath(`dev033-${home.path === '/' ? 'sl' : 'en'}-${width}.png`) });
        }
        expect(await page.locator('body').evaluate(el => el.scrollWidth <= window.innerWidth)).toBe(true);
      });
    }
  }
}

// Geometry is checked against rendered updates, including lengthy localized descriptions.
for (const home of homes) for (const width of [390, 430, 768, 1440]) {
  test(`${home.path} compact updates keep descriptions readable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await mockHomepageApis(page, true, true);
    await page.goto(home.path);
    const update = page.locator('.update-card').first();
    await expect(update.locator('.update-meta')).toContainText(home.path === '/' ? 'Posodobljeno ·' : 'Updated ·');
    await expect(update.locator('.update-meta')).not.toContainText(home.path === '/' ? '26. sep.' : '26 Sept');
    await expect(update.locator('.update-event-meta time')).toHaveAttribute('datetime', '2026-09-26');
    const description = update.locator('.update-description');
    await expect(description).toBeVisible();
    // Stress the same text container with a long localized description as well.
    await description.evaluate((e, english) => {
      e.textContent = (english ? 'The published race information and official links have been updated. ' : 'Objavljeni podatki teka in uradne povezave so bili posodobljeni. ').repeat(12);
    }, home.path === '/en/');
    expect(await description.evaluate(e => e.scrollWidth > e.clientWidth + 1)).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

// DEV-044 F3: the visual order and compact actions must remain usable with real-sized text.
for (const home of homes) for (const width of [390, 1440]) {
  for (const scenario of ['full', 'missing', 'empty'] as const) {
    test(`${home.path} current races ${scenario} at ${width}px preserve actions and reading order`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
      await page.route('**/*', route => ['GET', 'HEAD'].includes(route.request().method()) ? route.continue() : route.abort());
      await mockHomepageApis(page);
      const title = 'Mednarodni družinski gorski ultramaraton – International family mountain race along the Slovenian trails';
      const events = scenario === 'empty' ? [] : [
        { row: '37', datum: '2026-09-26', naziv_prireditve: title, kraj: scenario === 'missing' ? '' : 'Ljubljana', regija: scenario === 'missing' ? '' : 'Osrednjeslovenska', povezava_prijava: scenario === 'missing' ? '' : 'https://example.com/registration', povezava_razpis: 'https://example.com/notice', status_dogodka: 'potrjeno', vidno_v_javnem_koledarju: 'DA' },
        { row: '38', datum: '2026-09-27', naziv_prireditve: 'Second race', kraj: 'Celje', regija: 'Savinjska', status_dogodka: 'potrjeno', vidno_v_javnem_koledarju: 'DA' }
      ];
      await page.route(`${API_HOST}/**`, route => {
        const url = new URL(route.request().url());
        if (url.pathname === '/') return route.fulfill({ json: { data: url.searchParams.get('year') === '2027' ? [] : events } });
        if (url.pathname === '/additional') return route.fulfill({ json: { data: scenario === 'full' ? [{ master_row: '37', zanesljivost: 'visoka', rok_prijave: '2026-09-25' }] : [] } });
        return route.fulfill({ json: { data: [] } });
      });
      await page.goto(home.path);
      const current = page.locator('.home-current-sections');
      const next = current.locator('.home-primary-section');
      const deadlines = current.locator('[data-registration-deadlines-section]');
      const cards = next.locator('[data-analytics-placement="home_this_week"]');
      await expect(cards).toHaveCount(events.length);
      if (scenario === 'empty') {
        await expect(next.locator('.event-card h3')).toHaveText(home.path === '/' ? 'Trenutno ni prikazanih najbližjih tekov' : 'No upcoming races are shown right now');
      } else {
        await expect(cards.locator('h3')).toHaveText([title.replace('–', '-'), 'Second race']);
        await expect(cards.first().locator('time')).toHaveAttribute('datetime', '2026-09-26');
        await expect(cards.first().locator('h3 a')).toHaveAttribute('href', new RegExp(`${home.path === '/' ? '/tek/' : '/en/races/'}2026/r000037-`));
        await expect(cards.first().locator('a[data-analytics-link-type="prijava"]')).toHaveCount(scenario === 'full' ? 1 : 0);
        if (scenario === 'missing') await expect(cards.first().locator(':scope > p')).toHaveCount(0);
        for (const card of await cards.all()) {
          const heading = card.locator('h3');
          expect(await heading.evaluate(e => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1)).toBe(true);
          const controls = card.locator('.event-actions > a, .race-card-title-row > button');
          for (const control of await controls.all()) {
            const rect = (await control.boundingBox())!;
            expect(rect.width).toBeGreaterThanOrEqual(43.999);
            expect(rect.height).toBeGreaterThanOrEqual(43.999);
            await page.keyboard.press('Tab');
            await control.focus();
            expect(await control.evaluate(e => getComputedStyle(e).outlineStyle)).not.toBe('none');
          }
          await expect(card.locator('.calendar-menu, [data-analytics-link-type="razpis"]')).toHaveCount(0);
          const save = card.locator('[data-saved-race-button]');
          await expect(save.locator('svg')).toHaveCount(1);
          await expect(save).toHaveAccessibleName(home.path === '/' ? 'Shrani tek' : 'Save race');
          await save.click(); await expect(save).toHaveAttribute('aria-pressed', 'true');
          await save.click(); await expect(save).toHaveAttribute('aria-pressed', 'false');
        }
      }
      if (scenario === 'full') {
        await expect(deadlines).toBeVisible();
        await expect(deadlines.locator('.registration-deadlines-cta')).toHaveAttribute('href', `${home.finderHref}?year=2026&deadline=upcoming&sort=registration-deadline`);
        expect(await next.evaluate(e => e.nextElementSibling?.hasAttribute('data-registration-deadlines-section'))).toBe(true);
        // Read both viewport-relative rectangles in one frame: focus/clicks above
        // may still be smoothly scrolling the page between separate protocol calls.
        const [nextRect, deadlineRect] = await current.evaluate(section =>
          ['.home-primary-section', '[data-registration-deadlines-section]'].map(selector =>
            section.querySelector(selector)!.getBoundingClientRect().toJSON()));
        expect(nextRect.y + nextRect.height).toBeLessThanOrEqual(deadlineRect.y);
      } else {
        await expect(deadlines).toBeHidden();
        const nextRect = (await next.boundingBox())!, layoutRect = (await current.locator('.home-current-layout').boundingBox())!;
        expect(Math.abs(nextRect.width - layoutRect.width)).toBeLessThan(1);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }
}

for (const home of homes) {
  test(`${home.path} late deadlines keep upcoming races stable at 960px`, async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 900 });
    await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
    await mockHomepageApis(page);
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const requested = page.waitForRequest(request => new URL(request.url()).origin === API_HOST &&
      new URL(request.url()).pathname === '/additional');
    await page.route(`${API_HOST}/additional**`, async route => {
      await pending;
      const is2027 = new URL(route.request().url()).searchParams.get('year') === '2027';
      return route.fulfill({ json: { data: is2027 ? [] :
        [{ master_row: '2', zanesljivost: 'visoka', rok_prijave: '2026-09-25' }] } });
    });
    try {
      await page.goto(home.path);
      await requested;
      const upcoming = page.locator('.home-primary-section');
      const deadlines = page.locator('[data-registration-deadlines-section]');
      const geometry = () => upcoming.evaluate(el => {
        const { x, width } = el.getBoundingClientRect();
        return [x, width];
      });
      await expect(deadlines).toBeHidden();
      const before = await geometry();
      release();
      await expect(deadlines).toBeVisible();
      expect(await geometry()).toEqual(before);
      const [nextRect, deadlineRect] = await page.locator('.home-current-layout').evaluate(el =>
        ['.home-primary-section', '[data-registration-deadlines-section]'].map(selector =>
          el.querySelector(selector)!.getBoundingClientRect().toJSON()));
      expect(nextRect.bottom).toBeLessThanOrEqual(deadlineRect.top);
      await expect(deadlines.locator('.registration-deadlines-cta')).toHaveAttribute(
        'href', `${home.finderHref}?year=2026&deadline=upcoming&sort=registration-deadline`);
    } finally {
      release();
    }
  });
}

for (const home of homes) {
  test(`${home.path} confirmed empty races respect reduced motion`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      localStorage.setItem('stkAnalyticsOptOut', 'true');
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        if (this.matches('.home-current-sections')) this.setAttribute('data-test-list-motion', 'true');
        return animate.apply(this, args);
      };
    });
    await mockHomepageApis(page);
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route(url => url.origin === API_HOST && url.pathname === '/', async route => {
      await pending;
      return route.fulfill({ json: { ok: true, data: [] } });
    });
    try {
      await page.goto(home.path);
      const upcoming = page.locator('[data-nearest-events]');
      await expect(upcoming.locator('[data-analytics-event-date]').first()).toBeVisible();
      release();
      await expect(upcoming.locator('[data-analytics-event-date]')).toHaveCount(0);
      await expect(upcoming.locator('h3')).toHaveText(home.path === '/'
        ? 'Trenutno ni prikazanih najbližjih tekov' : 'No upcoming races are shown right now');
      await expect(page.locator('.home-current-sections')).not.toHaveAttribute('data-test-list-motion', 'true');
    } finally {
      release();
    }
  });
}

// The retired optional ranking must not issue requests or delay the live calendar.
for (const home of homes) for (const width of [390, 1440]) {
  test(`${home.path} F4 renders upcoming races without interest API at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockHomepageApis(page, true);
    let requests = 0;
    await page.route('**/api/interest-preview*', route => {
      requests++;
      return route.fulfill({ status: 503, json: { ok: false, items: [] } });
    });
    await page.goto(home.path);
    // Names are absent from the static build: these are freshly rendered Master rows.
    await expect(page.locator('[data-nearest-events] h3')).toHaveText([
      'Fallback race', 'Second fallback race', 'Ranked race two', 'Ranked race three'
    ]);
    await expect(page.locator('[data-recent-updates] h3')).toHaveText('Ranked race two');
    await expect(page.locator('[data-nearest-events] [data-saved-race-button]').first()).toBeVisible();
    await expect(page.locator('[data-top-events], [data-status="top"]')).toHaveCount(0);
    expect(requests).toBe(0);
    await expect(page.locator('[data-nearest-events] h3')).toHaveCount(4);
  });
}

for (const home of homes) for (const width of [390, 768, 1440]) {
  test(`${home.path} DEV-061 verified place thumbnail survives API refresh at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockHomepageApis(page);
    await page.clock.setFixedTime(new Date('2026-11-22T12:00:00Z'));
    const original = {
      row: '261', datum: '2026-11-22', naziv_prireditve: 'KZTL 2026/27 – Sv. Jošt nad Kranjem (1. krog)',
      kraj: 'Kranj', regija: 'Gorenjska', status_dogodka: 'potrjeno', vidno_v_javnem_koledarju: 'DA'
    };
    const changed = { ...original, row: '999', datum: '2026-11-23', naziv_prireditve: 'Drug tek v Kranju' };
    await page.route(`${API_HOST}/**`, (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/' && !url.searchParams.has('year')) return route.fulfill({ json: { data: [original, changed] } });
      return route.fallback();
    });
    await page.goto(home.path);
    const cards = page.locator('[data-nearest-events] .event-card');
    await expect(cards.locator('h3')).toHaveText([
      'KZTL 2026/27 - Sv. Jošt nad Kranjem (1. krog)', 'Drug tek v Kranju'
    ]);
    const first = cards.first();
    const image = first.locator('[data-home-place-ai] img');
    await expect(image).toHaveAttribute('src', '/images/places/ai/kranj-aerial-thumb.webp');
    await expect(image).toHaveAttribute('alt', /AI-upodobitev|AI depiction/);
    await expect(first.locator('[data-home-place-ai] figcaption')).toHaveCount(0);
    const note = page.locator('.hero > .home-place-ai-note');
    await expect(note).toBeVisible();
    await expect(note).toContainText(home.path === '/' ? 'AI-podobe' : 'AI imagery');
    await expect(note.getByRole('link')).toHaveAccessibleName(home.path === '/' ? 'Viri' : 'Credits');
    const noteBox = (await note.boundingBox())!;
    await expect(cards.nth(1).locator('[data-home-place-ai] img')).toHaveAttribute('src', '/images/places/ai/kranj-aerial-thumb.webp');
    const gridBox = (await page.locator('[data-nearest-events]').boundingBox())!;
    expect(noteBox.y + noteBox.height).toBeLessThanOrEqual(gridBox.y);
    const imageBox = (await image.boundingBox())!;
    const titleBox = (await first.locator('h3').boundingBox())!;
    const dateBox = (await first.locator('time').boundingBox())!;
    const actionsBox = (await first.locator('.event-actions').boundingBox())!;
    expect(imageBox.width).toBeLessThanOrEqual(width <= 520 ? 80 : width <= 1099 ? 88 : 96);
    expect(Math.abs(imageBox.width - imageBox.height)).toBeLessThan(1);
    expect(imageBox.x + imageBox.width).toBeLessThanOrEqual(titleBox.x + 1);
    expect(dateBox.y + dateBox.height).toBeLessThanOrEqual(titleBox.y + 1);
    expect(dateBox.x).toBeGreaterThanOrEqual(titleBox.x - 1);
    expect(titleBox.width).toBeGreaterThan(imageBox.width);
    expect(imageBox.y + imageBox.height).toBeLessThanOrEqual(actionsBox.y + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });

  test(`U14 ${home.path} upcoming card actions at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const events = await mockHomepageApis(page, false, true);
    events[0].povezava_prijava = '';
    events[1].kraj = 'Štore';
    Object.assign(events.find(event => event.row === '4')!, { kraj: 'Vransko', cas_zacetka: '8:15', razdalje_km: '10' });
    await page.goto(home.path);
    const cards = page.locator('[data-nearest-events] .event-card');
    await expect(cards).toHaveCount(4);
    await expect(page.locator('.hero > .home-place-ai-note')).toBeVisible();
    const missing = cards.filter({ hasText: 'Fallback race' }).first();
    await expect(missing.locator('.button-primary')).toHaveCount(0);
    for (const card of await cards.all()) {
      const detail = card.locator('.race-card-details');
      await expect(detail).toHaveText(home.path === '/' ? 'Podrobnosti' : 'Details');
      expect(await detail.getAttribute('href')).toBe(await card.locator('h3 a').getAttribute('href'));
      await expect(detail).not.toHaveClass(/button-primary/);
      for (const control of await card.locator('.event-actions :is(a,button,summary):visible').all()) {
        expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(43.999);
      }
    }
    const registered = cards.filter({ hasText: 'Second fallback race' });
    const controls = registered.locator('.event-actions > a');
    await expect(controls.first()).toHaveClass(/race-card-details/);
    await expect(controls.nth(1)).toHaveAttribute('data-analytics-link-type', 'prijava');
    expect(await missing.locator('.race-card-details').evaluate(e => getComputedStyle(e).borderColor)).toBe(await controls.first().evaluate(e => getComputedStyle(e).borderColor));
    await expect(registered.locator('.button-primary')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await registered.locator('.race-card-details').focus();
    await page.keyboard.press('Tab');
    await expect(controls.nth(1)).toBeFocused();
    await expect(registered.locator('.calendar-menu, [data-analytics-link-type="razpis"]')).toHaveCount(0);
  });
}


for (const home of homes) for (const width of [320, 390, 768, 1363]) {
  test(`${home.path} footer stays usable and preserves its destinations at ${width}px`, async ({ page }) => {
    const sl = home.path === '/';
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/*', route => ['GET', 'HEAD'].includes(route.request().method()) ? route.continue() : route.abort());
    await mockHomepageApis(page);
    await page.goto(home.path);
    const footer = page.locator('footer');
    const origin = 'https://tekaski-koledar.si/';
    const identity = page.locator('head script[type="application/ld+json"]');
    await expect(identity).toHaveCount(1);
    expect(JSON.parse((await identity.textContent())!)).toEqual({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite', '@id': `${origin}#website`, url: origin,
          name: 'Slovenski Tekaški Koledar', alternateName: 'STK',
          publisher: { '@id': `${origin}#organization` }
        },
        {
          '@type': 'Organization', '@id': `${origin}#organization`, url: origin,
          name: 'Slovenski Tekaški Koledar', alternateName: 'STK',
          logo: `${origin}stk-logo.jpeg`,
          sameAs: ['https://www.facebook.com/SlovenskiTekaskiKoledar', 'https://www.instagram.com/slovenskitekaskikoledar/', 'https://x.com/runsloveniastk']
        }
      ]
    });
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', sl ? origin : `${origin}en/`);
    await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute('content', 'Slovenski Tekaški Koledar');
    await expect(footer.locator('.footer-title')).toHaveText('Slovenski Tekaški Koledar (STK)');
    await expect(footer.locator('.footer-logo')).toHaveAttribute('src', '/stk-logo.jpeg');
    const officialAddress = footer.locator('.footer-official-address');
    await expect(officialAddress).toBeVisible();
    await expect(officialAddress).toHaveText(sl
      ? 'Uradni spletni naslov projekta Slovenski Tekaški Koledar (STK) je tekaski-koledar.si.'
      : 'The official website of the Slovenski Tekaški Koledar (STK) project is tekaski-koledar.si.');
    await expect(page.locator('.home-trust-panel p')).toContainText(sl ? 'Pričakovani termini so v pregledu za organizatorje označeni ločeno.' : 'Expected dates are labelled separately');
    const runners = footer.getByRole('navigation', { name: sl ? 'Za tekače' : 'For runners' });
    const organisers = footer.getByRole('navigation', { name: sl ? 'Organizatorji in kontakt' : 'Organisers and contact' });
    await expect(runners.locator('a')).toHaveCount(6);
    await expect(runners.locator(`a[href="${home.finderHref}"]`)).toBeVisible();
    const mail = organisers.getByRole('link', { name: sl ? 'Pišite nam' : 'Email us', exact: true });
    await expect(mail).toHaveAttribute('href', 'mailto:tekaski.koledar@gmail.com');
    await expect(organisers.locator('a[href*="popravi-tek"], a[href*="correct-race"]')).toBeVisible();
    await expect(footer.locator('a[href="/o-projektu-in-zasebnost/"]')).toHaveAccessibleName(sl ? 'O projektu in zasebnosti' : 'About & privacy (Slovenian)');
    await expect(footer.locator('a[href*="pogoji-uporabe"], a[href*="terms-of-use"]')).toBeVisible();
    await expect(footer.locator('a[href*="facebook.com"]')).toBeVisible();
    await expect(footer.locator('a[href*="instagram.com"]')).toBeVisible();
    const socialGroups = [page.locator('.home-utility-card .social-links'), footer.locator('.social-links-footer')];
    for (const socialGroup of socialGroups) {
      await expect(socialGroup.locator('.social-link-button')).toHaveCount(3);
      await expect(socialGroup.locator('a[href="https://www.facebook.com/SlovenskiTekaskiKoledar"]')).toBeVisible();
      await expect(socialGroup.locator('a[href="https://www.instagram.com/slovenskitekaskikoledar/"]')).toBeVisible();
      const x = socialGroup.getByRole('link', { name: sl ? 'Odprite STK na omrežju X' : 'Open STK on X', exact: true });
      await expect(x).toBeVisible();
      await expect(x).toHaveAttribute('href', 'https://x.com/runsloveniastk');
      await expect(x).toHaveAttribute('target', '_blank');
      await expect(x).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(x).toHaveAttribute('data-analytics-link-type', 'x');
      await expect(x).toHaveCSS('background-color', 'rgb(0, 0, 0)');
      await expect(x.locator('svg.x-icon')).toBeVisible();
      await expect(x.locator('svg.x-icon')).toHaveAttribute('aria-hidden', 'true');
      await expect(x.locator('span')).toHaveClass('visually-hidden');
      const isHomepageSocial = await socialGroup.evaluate(group => group.classList.contains('social-links-default'));
      if (isHomepageSocial) {
        await expect(x).toHaveAttribute('title', sl ? 'Odprite STK na omrežju X' : 'Open STK on X');
        expect(await socialGroup.evaluate(group => Array.from(group.querySelectorAll('a')).every(link => {
          const box = link.getBoundingClientRect();
          const contents = Array.from(link.querySelectorAll('svg, span')).filter(child =>
            getComputedStyle(child).display !== 'none' && !child.classList.contains('visually-hidden'));
          return box.height >= 40 && box.width >= 40 && contents.every(child => {
            const item = child.getBoundingClientRect();
            return item.left >= box.left - 1 && item.right <= box.right + 1;
          });
        }))).toBe(true);
      }
      if (width === 1363) {
        expect(await socialGroup.evaluate(group => {
          const top = Array.from(group.querySelectorAll('a')).map(link => link.getBoundingClientRect().top);
          return Math.max(...top) - Math.min(...top) <= 1;
        })).toBe(true);
      }
      await x.focus();
      await expect(x).toBeFocused();
      expect(await x.evaluate(element => getComputedStyle(element).outlineStyle)).not.toBe('none');
      expect(await socialGroup.evaluate(group => {
        const bounds = group.getBoundingClientRect();
        return Array.from(group.querySelectorAll('a')).every(link => {
          const box = link.getBoundingClientRect();
          return box.left >= bounds.left - 1 && box.right <= bounds.right + 1;
        });
      })).toBe(true);
    }
    await mail.focus();
    await expect(mail).toBeFocused();
    expect(await mail.evaluate(element => getComputedStyle(element).outlineStyle)).not.toBe('none');
    expect(await footer.evaluate(element => element.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    expect(await mail.evaluate(element => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getClientRects().length;
    })).toBe(1);
  });
}

for (const home of homes) for (const width of [320, 390, 1440]) {
  test(`${home.path} registration cards distinguish fee, online and final deadlines at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockHomepageApis(page);
    await page.clock.setFixedTime(new Date('2026-12-20T12:00:00Z'));
    const races = ['Dolsko', 'Mengeš–Dobeno', 'Trail'].map((naziv_prireditve, i) => ({
      row: String(701 + i), datum: '2026-12-27', naziv_prireditve, kraj: 'Skorba',
      status_dogodka: 'potrjeno', vidno_v_javnem_koledarju: 'DA'
    }));
    const rows = [
      { master_row: '701', rok_prijave: '2026-12-26', rok_cenejse_prijave: '2026-12-21', prijavnina_min_eur: '18', prijavnina_max_eur: '20' },
      { master_row: '702', rok_prijave: '2026-12-23', rok_cenejse_prijave: '2026-12-23', prijave_na_dan_dogodka: 'DA', prijavnina_min_eur: '20', prijavnina_max_eur: '25' },
      { master_row: '703', rok_prijave: '2026-12-24', prijave_na_dan_dogodka: 'ne' }
    ].map(row => ({ ...row, zanesljivost: 'visoka' }));
    await page.route(`${API_HOST}/**`, route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/') return route.fulfill({ json: { data: url.searchParams.get('year') === '2027' ? [] : races } });
      if (url.pathname === '/additional') return route.fulfill({ json: { data: url.searchParams.get('year') === '2027' ? [] : rows } });
      return route.fallback();
    });
    await page.goto(home.path);
    const list = page.locator('[data-registration-deadlines]');
    const cards = list.locator('li');
    await expect(cards).toHaveCount(3);
    const early = list.locator('[data-deadline-kind="early"]');
    const online = list.locator('[data-deadline-kind="online"]');
    const final = list.locator('[data-deadline-kind="registration"]');
    await expect(early.locator('time')).toHaveAttribute('datetime', '2026-12-21');
    await expect(online.locator('time')).toHaveAttribute('datetime', '2026-12-23');
    await expect(final.locator('time')).toHaveAttribute('datetime', '2026-12-24');
    await expect(early).toContainText(home.path === '/' ? 'Ceneje do' : 'Lower fee until');
    await expect(online).toContainText(home.path === '/' ? 'Spletne prijave do' : 'Online entries until');
    await expect(online).toContainText(home.path === '/' ? 'Prijava na dan teka' : 'Race-day registration');
    await expect(final).toContainText(home.path === '/' ? 'Prijave do' : 'Register by');
    await expect(final.locator('.registration-deadlines-price, .registration-deadlines-race-day')).toHaveCount(0);
    await expect(early).toContainText(home.path === '/' ? '18–20 €' : '€18–20');
    await expect(online).toContainText(home.path === '/' ? '20–25 €' : '€20–25');
    await expect(cards.locator('time')).toHaveCount(3);
    await expect(cards.locator('svg[aria-hidden="true"]')).toHaveCount(3);
    expect(await list.evaluate(e => getComputedStyle(e).gridTemplateColumns.split(' ').length))
      .toBe(width === 1440 ? 3 : 1);
    const race = page.locator('[data-nearest-events] .event-card').first();
    const mark = race.locator('.race-card-mark');
    await expect(mark).toBeVisible();
    await expect(mark.locator('img')).toHaveAttribute('alt', '');
    await expect(race.locator('time')).toHaveAttribute('datetime', '2026-12-27');
    const geometry = (await mark.boundingBox())!;
    expect(Math.abs(geometry.width - geometry.height)).toBeLessThan(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const home of homes) for (const width of [390,1440]) {
  test(`${home.path} integrated landscape homepage keeps three visible motifs and compact hero at ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:900});
    await mockHomepageApis(page);
    await page.goto(home.path);
    const images = page.locator('.home-hero-main .panorama img');
    await expect(images).toHaveCount(3);
    await expect.poll(() => images.evaluateAll(nodes => nodes.every(node => (node as HTMLImageElement).naturalWidth > 0))).toBe(true);
    const boxes = await images.evaluateAll(nodes => nodes.map(n => {const b=n.getBoundingClientRect();return {width:b.width,height:b.height,top:b.top,right:b.right,left:b.left};}));
    expect(new Set(boxes.map(b=>Math.round(b.top))).size).toBe(1);
    expect(boxes.every(b => b.height > 100 && b.height <= 280 && b.width > 70)).toBe(true);
    expect(boxes[0].right).toBeLessThan(boxes[1].left);
    expect(boxes[1].right).toBeLessThan(boxes[2].left);
    if(width===390) expect(boxes[0].width).toBeGreaterThan(boxes[1].width);
    else expect(Math.abs(boxes[0].width-boxes[2].width)).toBeLessThan(2);
    const note = page.locator('.home-place-ai-note');
    await expect(note.getByRole('link')).toHaveCount(1);
    await expect(note).not.toContainText('Janez Kotar');
    await note.getByRole('link').click();
    await expect(page.locator('.image-credits')).toHaveAttribute('open','');
    await expect(page.locator('.image-credits a[href*="Ljubljana_made_by_Janez_Kotar"]')).toBeVisible();
    await expect(page.locator('.image-credits')).toContainText('Janez Kotar');
  });
}


for (const home of homes) for (const width of [390,1440]) {
  test(`${home.path} calendar results tabs preserve the default updates at ${width}px`,async({page})=>{
    await page.setViewportSize({width,height:900});
    await mockHomepageApis(page);
    await page.goto(home.path);
    const tabs=page.locator('[data-home-updates-tabs]');
    const updates=tabs.getByRole('tab',{name:home.path==='/en/'?'Race updates':'Posodobitve tekov'});
    const results=tabs.getByRole('tab',{name:home.path==='/en/'?'Latest results':'Zadnji rezultati'});
    await expect(updates).toHaveAttribute('aria-selected','true');
    await expect(results).toHaveAttribute('aria-selected','false');
    await expect(page.locator('#recent-updates')).toBeVisible();
    await expect(page.locator('#home-results-panel')).toBeHidden();
    await expect(page.locator('[data-recent-updates]')).toHaveCount(1);
    expect((await updates.boundingBox())!.height).toBeGreaterThanOrEqual(43.99);
    await updates.focus();
    await page.keyboard.press('ArrowRight');
    await expect(results).toBeFocused();
    await expect(results).toHaveAttribute('aria-selected','true');
    await expect(page.locator('#home-updates-panel')).toBeHidden();
    await expect(page.locator('#home-results-panel')).toBeVisible();
    const profiles=page.locator('[data-home-result-row]');
    expect(await profiles.count()).toBeLessThanOrEqual(3);
    const order=await profiles.evaluateAll(rows=>rows.map(r=>Array.from(r.querySelectorAll('time')).map(t=>t.getAttribute('datetime'))));
    expect(order.every(d=>d.length===2&&d[0]&&d[1]&&d[0]<=d[1])).toBe(true);
    expect(order.map(x=>x[1])).toEqual(order.map(x=>x[1]).sort().reverse());
    for(const link of await page.locator('[data-home-result-link]').all()) {
      await expect(link).toHaveAttribute('href',home.path==='/en/'?/^\/en\/races\/202[67]\/r\d{6}/:/^\/tek\/202[67]\/r\d{6}/);
    }
    await expect(page.locator('.home-results-archive')).toHaveAttribute('href',/year=202[67]&results=1$/);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.keyboard.press('Home');
    await expect(updates).toBeFocused();
    await expect(updates).toHaveAttribute('aria-selected','true');
    await expect(page.locator('#home-results-panel')).toBeHidden();
    await expect(page.locator('#recent-updates')).toBeVisible();
    await results.click();
    await expect(page.locator('#home-results-panel')).toBeVisible();
    await updates.click();
    await expect(page.locator('#recent-updates')).toBeVisible();
  });
}

test.describe('no-JavaScript calendar updates fallback',()=>{
  test.use({javaScriptEnabled:false,viewport:{width:390,height:900}});
  test('original updates remain accessible',async({page})=>{
    await page.goto('/');
    await expect(page.locator('[data-home-updates-tablist]')).toBeHidden();
    await expect(page.locator('#home-results-panel')).toBeHidden();
    await expect(page.locator('#recent-updates')).toBeVisible();
    await expect(page.locator('[data-recent-updates]')).toHaveCount(1);
  });
});

test('Bing SEO: homepage search title is concise, decorative images remain accessible', async ({page}) => {
 await mockHomepageApis(page);
 await page.goto('/');
 await expect(page).toHaveTitle('Tekaški koledar Slovenije – teki 2026 in 2027 | STK');
 await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content','Tekaški koledar Slovenije – teki 2026 in 2027 | Slovenski Tekaški Koledar');
 await expect(page.locator('img:not([alt])')).toHaveCount(0);
 await expect(page.locator('.horizon[aria-hidden="true"] img[alt=""]')).toHaveCount(3);
 await expect(page.locator('.footer-logo')).toHaveAttribute('alt','');
});
