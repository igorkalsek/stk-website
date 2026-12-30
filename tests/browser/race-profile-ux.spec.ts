import { openProfileGroups,openProfileGroup } from './profile-disclosure-helpers';
import { test, expect } from '@playwright/test';
import { getTodayIsoInLjubljana } from '../../src/utils-date';

const profiles = [
  { year: '2026', slug: 'r000256-go4trail', registration: true, past: false, today: '2026-11-07' },
  { year: '2026', slug: 'r000254-4-lahinja-trail', registration: true, past: true, today: '2026-11-09', combined: true },
  { year: '2027', slug: 'r000017-kocevsko-outdoor-festival-2027', registration: true, past: false },
  { year: '2026', slug: 'r000053-25-ormoski-polmaraton', registration: true, past: true },
  { year: '2026', slug: 'r000064-23-bistriski-tek', registration: false, past: true },
  { year: '2027', slug: 'r000018-hrastnik-trail-2027', registration: true, past: false },
  { year: '2027', slug: 'r000002-knap-trail-2027-slovenski-zimski-trail', registration: false, past: false }
];

for (const language of ['sl', 'en']) {
  for (const width of [390, 430, 768, 1440]) {
    test(`profile content, actions and metadata: ${language} ${width}px`, async ({ page }) => {
      test.setTimeout(60_000);
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 });
      await page.addInitScript(() => {
        localStorage.setItem('stkAnalyticsOptOut', 'true');
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} }, configurable: true });
      });
      await page.route('**/*', route => {
        const request = route.request();
        const url = new URL(request.url());
        // Local UI checks must not submit production analytics or change remote data.
        if (!['GET', 'HEAD'].includes(request.method())) return route.abort();
        if (url.hostname === '127.0.0.1') return route.continue();
        if (url.pathname === '/organizer-confirmations') return route.fulfill({ json: {
          ok: true, type: 'organizer_confirmations', year: url.searchParams.get('year'), events: []
        } });
        return route.abort();
      });

      for (const profile of profiles) {
        await page.clock.setFixedTime(new Date(`${profile.today ?? '2026-10-17'}T12:00:00Z`));
        const path = `${language === 'sl' ? '/tek' : '/en/races'}/${profile.year}/${profile.slug}/`;
        await page.goto(path);
        await openProfileGroups(page);
        const hero = page.locator('.event-detail-profile-hero');
        await expect(hero.locator('time.event-detail-date-card')).toHaveCount(1);
        await expect(hero.locator('time.event-detail-date-card')).toHaveAttribute('datetime', new RegExp(`^${profile.year}-`));
        await expect(hero.locator('.event-detail-date-line')).toHaveCount(0);
        expect(await hero.locator('.event-detail-hero-chip strong').allTextContents()).not.toContain(language === 'sl' ? 'Regija' : 'Region');
        const facts = hero.locator('.event-detail-hero-fact dd');
        expect(await facts.evaluateAll(elements => elements.some(e => !e.textContent?.trim()))).toBe(false);
        const location = page.locator('#race-course-arrival [data-race-location]');
        await expect(location).toHaveCount(1);
        await expect(page.locator('.event-detail-action-panel [data-race-location]')).toHaveCount(0);
        await expect(location.locator('[data-analytics-link-type="map_click"]')).toHaveCount(1);
        const order = await page.evaluate(() => {
          const card = document.querySelector('[data-race-location]')!;
          const course = document.querySelector('.race-course');
          const stories = document.querySelector('[data-race-stories]');
          const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
          return (!course || before(course, card)) && (!stories || before(card, stories));
        });
        expect(order).toBe(true);
        const content = await page.locator('.event-detail-main-column').boundingBox();
        const tools = await page.locator('.event-detail-action-panel').boundingBox();
        expect(content).not.toBeNull(); expect(tools).not.toBeNull();
        expect(content!.y + content!.height).toBeLessThanOrEqual(tools!.y + 1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

        // Results are a distinct post-race action; keep every legacy registration/notice assertion.
        const actions = page.locator('.event-detail-official-actions');
        const results = actions.locator('[data-official-results]');
        const resultUrls: Record<string, string> = {
          'r000254-4-lahinja-trail': 'https://protime.si/dogodek/lahinja-trail-2026/',
          'r000053-25-ormoski-polmaraton': 'https://protime.si/dogodek/25-ormoski-polmaraton-2026/',
          'r000064-23-bistriski-tek': 'https://protime.si/dogodek/23-bistriski-tek/'
        };
        if (resultUrls[profile.slug]) {
          await expect(results).toBeVisible();
          const result = results.getByRole('link');
          await expect(result).toHaveAttribute('href', resultUrls[profile.slug]);
          await expect(result).toHaveAttribute('data-analytics-link-type', 'official_results_click');
          await expect(result).toHaveAttribute('target', '_blank');
          await expect(result).toHaveAccessibleName(language === 'sl' ? 'Uradni rezultati' : 'Official results');
          await expect(actions.getByRole('link').first()).toHaveAttribute('href', resultUrls[profile.slug]);
        } else {
          await expect(results).toBeHidden();
        }
        const official = actions.locator(':scope > a').and(actions.getByRole('link'));
        await expect(official).toHaveCount(profile.registration && !profile.combined ? 2 : 1);
        for (const link of await official.all()) {
          await expect(link).toHaveAttribute('href', /^https:\/\//);
          await expect(link).toHaveAttribute('target', '_blank');
          if (await link.getAttribute('data-race-archive-only') === null) {
            await expect(link).toHaveAttribute('data-stk-event-id', /^R\d{6}$/);
            await expect(link).toHaveAttribute('data-stk-event-name', /\S/);
            await expect(link).toHaveAttribute('data-stk-event-date', new RegExp(`^${profile.year}-`));
            await expect(link).toHaveAttribute('data-stk-event-year', profile.year);
            await expect(link).toHaveAttribute('data-analytics-placement', 'race_detail');
          }
          const rect = await link.boundingBox();
          // Chromium can report 43.999969px for a 44px CSS box.
          expect(rect!.height).toBeGreaterThanOrEqual(44 - 0.001);
        }
        if (profile.slug.includes('hrastnik')) {
          await expect(official.first()).toHaveAttribute('href', 'https://prijavim.se/calendar/checkings/6498/hrastnik-trail-2027');
          await expect(official.last()).toHaveAttribute('href', 'https://hrastnik-trail.si/wp-content/uploads/2026/12/RAZPIS_HRASTNIK-TRAIL-2027.pdf');
          await expect(official.last()).toHaveAttribute('data-analytics-link-type', 'razpis');
        }
        // Keep the pointer off the action when checking its normal color across profiles.
        await page.mouse.move(0, 0);
        const activeOfficial = page.locator('.event-detail-official-actions > a:visible');
        const primary = activeOfficial.first();
        const archive = page.locator('.event-detail-official-actions > a[data-race-archive-only]');
        const registrationCta = page.locator('.event-detail-official-actions [data-race-upcoming-only]');
        const registrationAccent = 'rgb(255, 210, 139)'; // Obzorje C premium registration action.
        const officialInfoAccent = 'rgb(18, 63, 72)'; // An official notice is not an invitation to register.
        if (profile.past && profile.registration) {
          await expect(registrationCta).toBeHidden();
          await expect(archive).toBeVisible();
          await expect(archive).toHaveText(language === 'sl' ? /prijava \(arhiv\)$/i : /registration \(archive\)$/i);
          await expect(archive).toHaveAttribute('href', (await registrationCta.getAttribute('href'))!);
          const archiveColor = await archive.evaluate(e => getComputedStyle(e).backgroundColor);
          expect(archiveColor).not.toBe(registrationAccent);
          expect(archiveColor).not.toBe('rgb(240, 160, 48)');
        } else {
          await expect(archive).toBeHidden();
          await expect(primary).toHaveAttribute('data-analytics-link-type', profile.registration ? 'prijava' : 'razpis');
          await expect(primary).toHaveCSS('background-color', profile.registration ? registrationAccent : profile.past ? 'rgb(255, 255, 255)' : officialInfoAccent);
          if (profile.registration && !profile.combined) {
            await expect(official.last()).toHaveCSS('background-color', officialInfoAccent);
          }
        }
        await page.keyboard.press('Tab');
        await primary.focus();
        expect(await primary.evaluate(e => getComputedStyle(e).outlineStyle)).not.toBe('none');

        const canonical = `https://tekaski-koledar.si${path}`;
        await expect(page.locator('html')).toHaveAttribute('lang', language);
        await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical);
        await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonical);
        await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', await page.title());
        const eventDate = await hero.locator('time.event-detail-date-card').getAttribute('datetime');
        const socialImage = profile.year === '2027' && eventDate && eventDate >= getTodayIsoInLjubljana()
          ? /^https:\/\/tekaski-koledar\.si\/images\/social-previews\/[a-f0-9]{24}\.jpg$/
          : 'https://tekaski-koledar.si/stk-logo.jpeg';
        await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', socialImage);
        await expect(page.locator('link[rel="alternate"][hreflang="sl"]')).toHaveCount(1);
        await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveCount(1);
        const schema = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
        expect(schema).toMatchObject({ '@type': 'Event', url: canonical });
        expect(schema.startDate).toMatch(new RegExp(`^${profile.year}-`));
        const status = page.locator('.event-detail-status-pill');
        if (profile.past) await expect(status).toHaveText(language === 'sl' ? 'Pretekli tek' : 'Past race');
        else if (profile.today) await expect(status).toHaveText(language === 'sl' ? 'Danes' : 'Today');
        else await expect(status).toHaveText(language === 'sl' ? /^Prihaja čez/ : /^Coming in/);

        const disclaimer = page.locator('.event-detail-disclaimer');
        const registrationPrompt = disclaimer.getByText(language === 'sl' ? /Pred prijavo/ : /Before registering/);
        if (profile.past) await expect(registrationPrompt).toBeHidden();
        else await expect(registrationPrompt).toBeVisible();

        if (profile.combined) {
          await expect(page.locator('#race-notes summary')).toBeVisible();
          await expect(page.locator('#race-notes summary')).toContainText(language === 'sl' ? 'Arhivske opombe' : 'Archive notes');
          const archiveHeading = page.getByRole('heading', { name: language === 'sl' ? 'Arhiv prijav' : 'Registration archive' });
          await expect(archiveHeading).toBeVisible();
          const registration = archiveHeading.locator('..');
          await expect(registration.getByText('35–70 €', { exact: true })).toBeVisible();
          await expect(registration.locator('.registration-deadline-absolute').first()).toBeVisible();
          await expect(registration.locator('[data-registration-deadline]').first()).toBeHidden();
          await expect(registration.getByRole('link')).toHaveCount(0);
        }

        if (profile.slug.includes('hrastnik')) {
          await expect(page.locator('.event-detail-hero-fact dt')).toHaveText(language === 'sl' ? ['Kraj / regija'] : ['Location / region']);
          await expect(page.locator('.event-detail-surface-chip')).toBeVisible();
          await expect(page.locator('.event-detail-highlights')).toHaveCount(0);
          await expect(page.locator('[data-registration-deadline]')).toHaveCount(0);
        }
        const save = page.locator('[data-smart-group="smart-my"] [data-saved-race-button]');
        for (const control of [save, page.locator('[data-race-status-control]')]) {
          const rect = (await control.boundingBox())!;
          expect(rect.width).toBeGreaterThanOrEqual(44);
          expect(rect.height).toBeGreaterThanOrEqual(44);
          await page.keyboard.press('Tab');
          await control.focus();
          await expect(control).toBeFocused();
          expect(await control.evaluate(e => getComputedStyle(e).outlineStyle)).not.toBe('none');
        }
        await expect(page.locator('[data-race-status-control]')).toHaveAccessibleName(language === 'sl' ? 'Moj status' : 'My status');
        await save.click(); await expect(save).toHaveAttribute('aria-pressed', 'true');
        await page.locator('[data-race-status-control]').selectOption('planning');
        await expect(page.locator('[data-race-status-control]')).toHaveValue('planning');
        await page.reload(); await openProfileGroups(page); await expect(save).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('[data-race-status-control]')).toHaveValue('planning');
        await save.click(); await expect(save).toHaveAttribute('aria-pressed', 'false');
        await expect(page.locator('[data-analytics-calendar-type="google"]')).toHaveAttribute('href', /calendar\.google\.com/);
        await expect(page.locator('[data-analytics-calendar-type="ics"]')).toHaveAttribute('download', /\.ics$/);
        await openProfileGroup(page,'smart-my');
        await page.locator('[data-copy-share-url]').click();
        await expect(page.locator('[data-share-feedback]')).toContainText(language === 'sl' ? 'kopirana' : 'copied');
      }
      expect(errors).toEqual([]);
    });
  }
}

for (const language of ['sl', 'en']) {
  for (const width of [390, 768, 1440]) {
    test(`personal calendar links keep the published start: ${language} ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.clock.setFixedTime(new Date('2026-11-21T12:00:00Z'));
      await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1'
        ? route.continue() : route.abort());
      const base = language === 'sl' ? '/tek' : '/en/races';
      for (const [path, start, googleDates, outlookStart, icsStart] of [
        ['2026/r000274-silvestrski-tek', /14:00.*14:30.*15:00|14:30.*15:00.*14:00/, '20261231/20270101', '2026-12-31', 'DTSTART;VALUE=DATE:20261231'],
        ['2027/r000009-wings-for-life-world-run-slovenia-2027', '13:00', '20270509T110000Z/20270509T120000Z', '2027-05-09T11:00:00Z', 'DTSTART:20270509T110000Z'],
        ['2027/r000002-knap-trail-2027-slovenski-zimski-trail', /07:00.*09:00.*10:30/, '20270109/20270110', '2027-01-09', 'DTSTART;VALUE=DATE:20270109']
      ] as const) {
        await page.goto(`${base}/${path}/`);
        await openProfileGroups(page);
        if (typeof start === 'string') {
          await expect(page.locator('.event-detail-hero-fact dd').getByText(start, { exact: true })).toBeVisible();
        } else if (path.includes('knap-trail')) {
          // Knap now publishes the same programme in structured start cards, not the notes.
          const programme = page.locator('.event-detail-start-times');
          await expect(programme).toBeVisible();
          await expect(programme.locator('time')).toHaveText([
            '07:00', '09:00', '10:30', '10:30'
          ]);
          await expect(programme).toContainText(start);
        } else {
          const programme = page.locator('.event-detail-start-times');
          await expect(programme).toBeVisible();
          await expect(programme.locator('time')).toHaveText(['14:00','14:30','15:00']);
          await expect(programme).toContainText(start);
        }
        const google = page.locator('[data-analytics-calendar-type="google"]');
        const ics = page.locator('[data-analytics-calendar-type="ics"]');
        const outlook = page.locator('[data-analytics-calendar-type="outlook"]');
        const readParams = async (link: typeof google) => new URL((await link.getAttribute('href'))!).searchParams;
        expect((await readParams(google)).get('dates')).toBe(googleDates);
        expect((await readParams(outlook)).get('startdt')).toBe(outlookStart);
        expect((await readParams(outlook)).get('allday')).toBe(icsStart.includes('VALUE=DATE') ? 'true' : 'false');
        expect(decodeURIComponent((await ics.getAttribute('href'))!)).toContain(icsStart);
        const toolsSummary = page.locator('#smart-my > summary');
        await toolsSummary.focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('#smart-my')).not.toHaveAttribute('open');
        await page.keyboard.press('Enter');
        await expect(page.locator('#smart-my')).toHaveAttribute('open','');
        for (const link of [google, ics, outlook]) await expect(link).toHaveAccessibleName(/\S/);
        await google.focus();
        await expect(google).toBeFocused();
        expect(await google.evaluate(link => getComputedStyle(link).outlineStyle)).not.toBe('none');
        await page.keyboard.press('Tab');
        await expect(ics).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(outlook).toBeFocused();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
    });
  }
}

for (const language of ['sl', 'en']) for (const width of [320, 390, 1440]) {
  test(`Istrski 2027: published starts show places and tentative times (${language}, ${width}px)`, async ({ page }) => {
    const sl = language === 'sl';
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date('2026-12-18T10:00:00Z'));
    await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' && route.request().method() === 'GET' ? route.continue() : route.abort());
    await page.goto(`${sl ? '/tek' : '/en/races'}/2027/r000007-luka-koper-13-istrski-maraton/`);
        await openProfileGroups(page);
    const starts = page.locator('.event-detail-start-times li');
    await expect(starts).toHaveCount(4);
    await expect(starts.nth(0)).toContainText('Ankaran');
    await expect(starts.nth(0).locator('time')).toHaveAttribute('datetime', '2027-04-11T08:00');
    await expect(starts.nth(0).locator('.start-qualifier')).toHaveCount(0);
    await expect(page.locator('.event-detail-start-times .start-group-place')).toHaveText(sl ? 'Štart: Izola' : 'Start: Izola');
    await expect(starts.locator('.start-place')).toHaveText(['Ankaran']);
    for (const [row, time] of [[1, '10:30'], [2, '10:00'], [3, '10:00']] as const) {
      await expect(starts.nth(row).locator('time')).toHaveAttribute('datetime', `2027-04-11T${time}`);
      await expect(starts.nth(row).locator('.start-qualifier')).toHaveText(sl ? 'Predvidoma' : 'Provisional');
    }
    await expect(starts.nth(1).locator('strong')).toHaveText(sl ? 'Polmaraton' : 'Half marathon');
    await expect(starts.nth(3).locator('strong')).toHaveText(sl ? 'Nordijska hoja' : 'Nordic walking');
    await expect(starts.nth(3).locator('.start-details')).toHaveCount(0);
    await expect(page.locator('.event-detail-notes-link')).toHaveCount(0);
    const googleCalendar = new URL((await page.locator('a[data-analytics-calendar-type="google"]').getAttribute('href'))!);
    expect(googleCalendar.searchParams.get('dates')).toBe('20270411/20270412');
    const familyCallout = page.locator('.event-detail-family-callout');
    const translatedFamily = language === 'en' && await familyCallout.locator('p[lang=sl]').count() === 0;
    await expect(familyCallout).toContainText(translatedFamily ? 'Saturday, 10 April' : '10. 4.');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
  });
}

for (const [prefix, width, link, message] of [
  ['/tek', 390, '/moji-teki/', 'Žig je dodan'],
  ['/en/races', 1440, '/en/my-races/', 'Stamp added']
] as const) {
  test(`one in-page passport action after the race, with an edition-year link (${prefix})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => { localStorage.setItem('stkAnalyticsOptOut', 'true'); });
    await page.route('**/*', route => {
      const request = route.request();
      return new URL(request.url()).hostname === '127.0.0.1' ? route.continue() : route.abort();
    });
    const path = `${prefix}/2026/r000221-13-vojniski-krog-tek-za-vse-generacije/`;
    await page.clock.setFixedTime(new Date('2026-09-12T12:00:00Z'));
    await page.goto(path);
        await openProfileGroups(page);
    await expect(page.locator('[data-race-passport-prompt]')).toBeHidden();
    await page.clock.setFixedTime(new Date('2026-09-14T12:00:00Z'));
    await page.reload();
        await openProfileGroups(page);
    const button = page.locator('[data-race-passport-complete]');
    await expect(button).toBeVisible();
    await expect(page.locator('[data-race-passport-feedback]')).toBeHidden();
    await button.click();
    await expect(page.locator('#race-detail-status-select')).toHaveValue('completed');
    await expect(button).toBeHidden();
    await expect(page.locator('[data-race-passport-message]')).toHaveText(`${message} · 5 km.`);
    const season = page.locator('[data-race-passport-season]');
    await expect(season).toHaveAttribute('href', `${link}?view=season&year=2026`);
    await expect(season).toBeFocused();
    await expect(page.locator('[data-feature-action-hint]')).toBeHidden();
    await page.reload();
        await openProfileGroups(page);
    await expect(button).toBeHidden();
    await expect(page.locator('[data-race-passport-feedback]')).toBeHidden();
  });
}


const pages = [
  ['/dodaj-ali-popravi-tek/', 'Dodajte ali popravite tek'],
  ['/en/add-or-correct-race/', 'Add or correct a race'],
  ['/za-organizatorje/termini-2027/', 'Termini tekov 2027'],
  ['/en/for-organizers/2027-race-dates/', 'Plan 2027 race dates'],
  ['/stk-tekobot/', 'STK Tekobot'],
  ['/en/stk-tekobot/', 'STK Tekobot'],
  ['/o-projektu-in-zasebnost/', 'O projektu in zasebnosti'],
  ['/pogoji-uporabe/', 'Pogoji uporabe podatkov'],
  ['/en/terms-of-use/', 'Terms of data use']
] as const;

for (const width of [320, 390, 1440]) {
  for (const [path, title] of pages) {
    test(`Obzorje heading: ${path} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.route('**/*', route => {
        const request = route.request();
        return new URL(request.url()).hostname === '127.0.0.1' && ['GET', 'HEAD'].includes(request.method())
          ? route.continue() : route.abort();
      });
      const response = await page.goto(path);
      expect(response?.ok()).toBe(true);
      const h1 = page.getByRole('heading', { level: 1 });
      await expect(h1).toHaveCount(1);
      await expect(h1).toHaveText(title);
      const layout = await h1.evaluate(element => {
        const style = getComputedStyle(element);
        return { font: parseFloat(style.fontSize), overflow: document.documentElement.scrollWidth > innerWidth };
      });
      expect(layout.font).toBeLessThanOrEqual(width <= 390 ? 38 : 56);
      expect(layout.overflow).toBe(false);
    });
  }
}

for (const language of ['sl', 'en'] as const) {
  test(`race profile persists and measures save and removal exactly once (${language})`, async ({ page }) => {
    const events: Record<string, unknown>[] = [];
    await page.route('**/*', route => {
      const request = route.request();
      const host = new URL(request.url()).hostname;
      if (host === '127.0.0.1') return route.continue();
      if (host === 'script.google.com' && request.method() === 'POST') {
        events.push(request.postDataJSON());
        return route.fulfill({ json: { ok: true } });
      }
      return route.abort();
    });
    const path = `${language === 'sl' ? '/tek' : '/en/races'}/2027/r000087-tek-z-burjo-2027/`;
    await page.goto(path);
        await openProfileGroups(page);
    const button = page.locator('[data-smart-group="smart-my"] [data-saved-race-button]');
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    const saves = () => events.filter(e => e.event_type === 'race_saved');
    const removals = () => events.filter(e => e.event_type === 'race_unsaved');
    await expect.poll(saves).toHaveLength(1);
    expect(saves()[0]).toMatchObject({ event_id: 'r000087', event_year: '2027', event_date: '2027-01-09', page_path: path, placement: 'race_detail', language });
    await page.reload();
        await openProfileGroups(page);
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(saves()).toHaveLength(1);
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(removals).toHaveLength(1);
    expect(saves()).toHaveLength(1);
    expect(removals()[0]).toMatchObject({ event_id: 'r000087', event_year: '2027', placement: 'race_detail', language });
  });
}


for (const language of ['sl', 'en']) for (const width of [320, 390, 1440]) {
  test(`UTVV 2027: one common start and one header per day (${language}, ${width}px)`, async ({ page }) => {
    const sl = language === 'sl';
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date('2026-12-23T10:00:00Z'));
    await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' && route.request().method() === 'GET' ? route.continue() : route.abort());
    await page.goto(`${sl ? '/tek' : '/en/races'}/2027/r000008-utvv-i-feel-slovenia-2027/`);
        await openProfileGroups(page);
    const programme = page.locator('.event-detail-start-times');
    await expect(programme.locator('.start-shared-place')).toHaveText(sl ? 'Skupni štart: Lavričev trg, Ajdovščina' : 'Shared start: Lavričev trg, Ajdovščina');
    await expect(programme.locator('.start-place')).toHaveCount(0);
    await expect(programme.locator('.start-day-heading')).toHaveCount(3);
    await expect(programme.locator('li')).toHaveCount(9);
    await expect(programme.locator('time')).toHaveCount(9);
    const midnight = programme.locator('time[datetime="2027-04-24T00:00"]');
    const midnightDay = programme.locator('details.start-day-group').filter({ has: page.locator('time[datetime="2027-04-24T00:00"]') });
    if (await midnightDay.getAttribute('open') === null) await midnightDay.locator('summary').click();
    await expect(midnight).toBeVisible();
    const centurion = programme.locator('li').filter({ hasText: 'Centurion' });
    await expect(centurion.locator('.start-distance')).toHaveText('100 km');
    await expect(centurion.locator('.start-elevation')).toHaveText(sl ? '· 4.195 m+' : '· 4,195 m+');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const language of ['sl', 'en']) for (const width of [320, 390, 1440]) {
  test(`Discipline calendar choices preserve confirmed dates and safe defaults (${language}, ${width}px)`, async ({ page }) => {
    const prefix = language === 'sl' ? '/tek' : '/en/races';
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' && route.request().method() === 'GET' ? route.continue() : route.abort());
    await page.goto(`${prefix}/2027/r000008-utvv-i-feel-slovenia-2027/`);
        await openProfileGroups(page);
    await openProfileGroup(page,'smart-my');
    const panel = page.locator('[data-race-calendar-panel]');
    const picker = panel.locator('[data-discipline-calendar-select]');
    const google = panel.locator('[data-analytics-calendar-type="google"]');
    const ics = panel.locator('[data-analytics-calendar-type="ics"]');
    const outlook = panel.locator('[data-analytics-calendar-type="outlook"]');
    const query = async (link: typeof google, key: string) => new URL((await link.getAttribute('href'))!).searchParams.get(key);
    const icsBody = async () => decodeURIComponent((await ics.getAttribute('href'))!.split(',')[1]).replace(/\r?\n[ \t]/g, '');
    await expect(picker).toBeVisible();
    await expect(picker.locator('option')).toHaveCount(10);
    expect(await query(google, 'dates')).toBe('20270423/20270424');
    const choose = async (name: string) => picker.selectOption({ label: (await picker.locator('option').filter({ hasText: name }).first().textContent())! });
    await choose('Legionar – drugi val');
    expect(await query(google, 'dates')).toBe('20270425T053000Z/20270425T063000Z');
    expect(await query(google, 'location')).toBe('Lavričev trg, Ajdovščina');
    expect(await query(outlook, 'startdt')).toBe('2027-04-25T05:30:00Z');
    expect(await query(outlook, 'allday')).toBe('false');
    expect(await icsBody()).toContain('DTSTART:20270425T053000Z');
    expect(await icsBody()).toContain('Legionar – drugi val');
    const uid = (await icsBody()).match(/UID:([^\r\n]+)/)![1];
    await choose('Legionar – prvi val');
    expect(await query(google, 'dates')).toBe('20270425T050000Z/20270425T060000Z');
    expect((await icsBody()).match(/UID:([^\r\n]+)/)![1]).not.toBe(uid);
    await choose('Centurion');
    expect(await query(google, 'dates')).toBe('20270423T220000Z/20270423T230000Z');
    await picker.selectOption('');
    expect(await query(google, 'dates')).toBe('20270423/20270424');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.goto(`${prefix}/2027/r000069-julian-alps-trail-run-by-utmb-2027/`);
        await openProfileGroups(page);
    await openProfileGroup(page,'smart-my');
    await choose('Karavanke 50K');
    expect(await query(google, 'dates')).toBe('20270917/20270918');
    expect(await query(outlook, 'allday')).toBe('true');
    expect(await icsBody()).toContain('DTSTART;VALUE=DATE:20270917');
    await choose('Vitranc 10K');
    expect(await query(google, 'dates')).toBe('20270919T094000Z/20270919T104000Z');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.goto(`${prefix}/2027/r000007-luka-koper-13-istrski-maraton/`);
        await openProfileGroups(page);
    // Legacy prose is not the edition-bound programme contract.
    await expect(picker).toHaveCount(0);
    expect(await query(google, 'dates')).toBe('20270411/20270412');
  });
}

test('single confirmed race keeps a direct calendar action and no redundant selector', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' && route.request().method() === 'GET' ? route.continue() : route.abort());
  await page.goto('/tek/2027/r000074-zimska-tekaska-runda-trboje/');
        await openProfileGroups(page);
  const panel = page.locator('[data-race-calendar-panel]');
  await expect(panel.locator('[data-discipline-calendar-select]')).toHaveCount(0);
  const url = new URL((await panel.locator('[data-analytics-calendar-type="google"]').getAttribute('href'))!);
  expect(url.searchParams.get('dates')).toBe('20270103T070000Z/20270103T080000Z');
});

test('actual Track profile uses one translated display label and preserves its raw surface', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
  await page.route('**/*', route => {
    const req = route.request();
    if (new URL(req.url()).hostname === '127.0.0.1' && ['GET', 'HEAD'].includes(req.method())) return route.continue();
    return route.abort();
  });
  for (const [prefix, label] of [['/en/races', 'Track'], ['/tek', 'Stadion']] as const) {
    await page.goto(prefix + '/2027/r000057-slo-24/');
        await openProfileGroups(page);
    await expect(page.locator('.event-detail-surface-chip')).toHaveText(label);
    await expect(page.locator('[data-event-surface]').first()).toHaveAttribute('data-event-surface', 'stadion');
  }
});


for(const language of ['sl','en'] as const)for(const width of [320,390,1440]) {
  test(`reviewed previous/next edition navigation ${language}/${width}`,async({page})=>{
    await page.setViewportSize({width,height:844});
    await page.addInitScript(()=>localStorage.setItem('stkAnalyticsOptOut','true'));
    await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
    const prefix=language==='sl'?'/tek':'/en/races';
    const current=`${prefix}/2027/r000002-knap-trail-2027-slovenski-zimski-trail/`;
    await page.goto(current);
        await openProfileGroups(page);
    const link=page.locator('[data-race-edition-link]');
    await expect(link).toHaveCount(1);
    await expect(link).toContainText(language==='sl'?'Izvedba 2026':'Edition 2026');
    await expect(link).toHaveAttribute('data-edition-direction','previous');
    await expect(link).toHaveAccessibleName(language==='sl'?/Prejšnja izvedba 2026.*uradni rezultati/:/Previous edition 2026.*official results/);
    await expect(link.locator('[data-edition-results]')).toHaveCount(1);
    const href=await link.getAttribute('href');
    expect(href).toMatch(new RegExp(`^${prefix}/2026/r000007-`));
    const geometry=await link.boundingBox();
    expect(geometry!.height).toBeGreaterThanOrEqual(43.99);
    const ordered=await page.evaluate(()=>{
      const actions=document.querySelector('.event-detail-official-actions')!,link=document.querySelector('[data-race-edition-link]')!;
      const a=actions.getBoundingClientRect(), l=link.getBoundingClientRect();
      const follows=Boolean(actions.compareDocumentPosition(link)&Node.DOCUMENT_POSITION_FOLLOWING);
      // Compact desktop row or stacked mobile row: never overlap primary actions.
      return follows && (a.bottom<=l.top+1 || a.right<=l.left+1);
    });
    expect(ordered).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await link.focus();
    await expect(link).toBeFocused();
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${prefix}/2026/r000007-`));
    await expect(page.locator('[data-official-results]')).toBeVisible();
    await expect(link).toHaveAttribute('data-edition-direction','next');
    await expect(link).toContainText(language==='sl'?'Izvedba 2027':'Edition 2027');
    await expect(link).toHaveAttribute('href',current);
    await expect(link.locator('[data-edition-results]')).toHaveCount(0);
    await link.click();
    await expect(page).toHaveURL(new RegExp('r000002-knap-trail-2027-slovenski-zimski-trail/'));
    await page.goto(`${prefix}/2027/r000060-kztl-2026-27-krvavec-2-krog/`);
        await openProfileGroups(page);
    await expect(page.locator('[data-race-edition-link],.race-edition-link-row')).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

// Registration arrival is an explicitly verified venue, not a surveyed start.
for (const language of ['sl', 'en'] as const) for (const width of [390,1440]) {
  test(`Silvestrski tek school registration map ${language} ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:900});
    await page.goto(`${language === 'sl' ? '/tek' : '/en/races'}/2026/r000274-silvestrski-tek/`);
        await openProfileGroups(page);
    const card = page.locator('[data-race-location]');
    await expect(card).toHaveAttribute('data-map-kind','verified-arrival');
    await expect(card).toContainText('Javornik 35');
    await expect(card).toContainText(language === 'sl' ? 'Prijave' : 'Registration');
    await expect(card.locator('a')).toHaveAttribute('href','https://www.google.com/maps/search/?api=1&query=46.5435779%2C14.9706729');
  });
}
