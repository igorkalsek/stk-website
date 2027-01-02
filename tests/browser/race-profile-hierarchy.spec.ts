import { syntheticNewYearEarlyDeadline } from './profile-deadline-fixture';
import { openProfileGroups,openProfileGroup } from './profile-disclosure-helpers';
import { test, expect } from '@playwright/test';

const slug = 'r000267-velenje-trail-2026';
for (const language of ['sl', 'en']) for (const width of [390, 768, 1440]) {
  test(`DEV-059 hierarchy, deadlines, keyboard and saved state: ${language} ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.clock.setFixedTime(new Date('2026-11-14T12:00:00Z'));
    await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' && route.request().method() === 'GET' ? route.continue() : route.abort());
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${language === 'sl' ? '/tek' : '/en/races'}/2026/${slug}/`);
    await openProfileGroups(page);
    const fee = page.locator('.registration-fee-value');
    const deadline = page.locator('[data-deadline-kind="registration"]').locator('..').locator('.registration-deadline-absolute');
    const feeBox = (await fee.boundingBox())!;
    const deadlineBox = (await deadline.boundingBox())!;
    console.log(JSON.stringify({ language, width, feeY: feeBox.y, deadlineY: deadlineBox.y, deadlineBottom: deadlineBox.y + deadlineBox.height }));
    // The illustration is now part of the header; key race information and
    // registration controls keep their reading order and remain above details.
    const imageBox = (await page.locator('.event-detail-place-image').boundingBox())!;
    const heroBox = (await page.locator('.event-detail-profile-hero').boundingBox())!;
    expect(imageBox.y).toBeGreaterThanOrEqual(heroBox.y);
    expect(imageBox.y + imageBox.height).toBeLessThanOrEqual(heroBox.y + heroBox.height + 1);
    expect(imageBox.y + imageBox.height).toBeLessThanOrEqual(feeBox.y);
    if (width < 900) {
      const limit = width === 390 ? 1500 : 1500; // personal tools now precede detailed prices
      expect(feeBox.y).toBeLessThanOrEqual(limit);
      expect(deadlineBox.y).toBeLessThanOrEqual(limit);
    }
    const registration = page.locator('.event-detail-info-card-grid article').first();
    const save = page.locator('[data-smart-group="smart-my"] [data-saved-race-button]');
    expect((await save.boundingBox())!.y).toBeGreaterThan((await registration.boundingBox())!.y);
    expect(await registration.locator('.registration-deadline-detail dt').allTextContents()).toEqual(language === 'sl' ? ['Rok prijave', 'Cenejša prijava'] : ['Registration deadline', 'Cheaper registration']);
    expect(await page.locator('.event-detail-highlight-text strong').allTextContents()).not.toContain(language === 'sl' ? 'Razdalje' : 'Distances');
    await expect(page.locator('#race-course-arrival')).toContainText(language === 'sl' ? 'Višinski vzpon (razdalja ni navedena)' : 'Elevation gain (distance unspecified)');
    await expect(page.locator('.event-detail-hero-badges')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: language === 'sl' ? 'Družine in otroci' : 'Families and children' })).toBeVisible();
    await expect(page.locator('.event-detail-highlights')).toContainText(language === 'sl' ? 'Brezplačna možnost' : 'Free option');

    // Editorial cover credits and section navigation precede the official CTAs.
    const lastOfficial = page.locator('.event-detail-official-actions a:visible').last();
    for (const imageCredit of await page.locator('.event-detail-place-image a:visible').all()) {
      await imageCredit.focus();
      await expect(imageCredit).toBeFocused();
      const before = await imageCredit.evaluate(e => Boolean(e.compareDocumentPosition(document.querySelector('.event-detail-official-actions')!) & Node.DOCUMENT_POSITION_FOLLOWING));
      expect(before).toBe(true);
    }
    await lastOfficial.focus();
    await page.keyboard.press('Tab');
    const edition = page.locator('[data-race-edition-link]');
    if (await edition.count()) { await expect(edition).toBeFocused(); await page.keyboard.press('Tab'); }
    await expect(page.locator('#smart-register > summary')).toBeFocused();
    await save.focus();
    await expect(save).toBeFocused();
    expect(await save.evaluate(el => getComputedStyle(el).outlineStyle)).toBe('solid');
    await page.keyboard.press('Enter');
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    const status = page.locator('[data-race-status-control]');
    await status.focus();
    await expect(status).toBeFocused();
    await page.keyboard.press('p');
    await page.keyboard.press('Enter');
    await expect(status).toHaveValue('planning');
    const summary = page.locator('.registration-fee-details summary');
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.registration-fee-details')).toHaveAttribute('open', '');
    await page.keyboard.press('Space');
    await expect(page.locator('.registration-fee-details')).not.toHaveAttribute('open');
    await page.reload();
    await openProfileGroups(page);
    await expect(status).toHaveValue('planning');
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    // A past free option must not leave an empty highlights heading behind.
    await page.clock.setFixedTime(new Date('2026-12-06T12:00:00Z'));
    await page.reload();
    await openProfileGroups(page);
    await expect(page.locator('.event-detail-highlights')).toBeHidden();
    await expect(fee).toHaveText('0–60 €');
    await expect(page.locator('.event-detail-official-actions > a[data-race-archive-only]')).toBeVisible();
    const result = page.locator('[data-official-results]').getByRole('link');
    await expect(result).toBeVisible();
    await expect(result).toHaveAttribute('href', 'https://protime.si/dogodek/velenje-trail-2026/');
    await page.clock.setFixedTime(new Date('2026-11-14T12:00:00Z'));
    await page.reload();
    await openProfileGroups(page);
    await expect(page.locator('.event-detail-language-switch a')).toHaveCount(0);
    const switchLanguage = page.locator('#site-navigation [data-language-switch]');
    if (!(await switchLanguage.isVisible())) await page.locator('.nav-toggle').click();
    await switchLanguage.click();
    await openProfileGroups(page);
    await expect(page.locator('html')).toHaveAttribute('lang', language === 'sl' ? 'en' : 'sl');
    await expect(status).toHaveValue('planning');
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.event-detail-breadcrumb a').click();
    await page.locator('[data-year-link="2027"]').click();
    await expect(page).toHaveURL(/year=2027/);
    const year2026 = page.locator('[data-year-link="2026"]');
    // The Finder controller updates the original snapshot anchor to a canonical year URL.
    await expect(year2026).toHaveAttribute('href', /\/(?:iskalnik-tekov|en\/find-races)\/\?year=2026$/);
    await year2026.click();
    await expect(page).toHaveURL(/\/(?:iskalnik-tekov|en\/find-races)\/\?year=2026$/);
    await expect(page.locator('[data-year-link="2026"]')).toHaveAttribute('aria-current', 'page');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(errors).toEqual([]);
  });
}

const pilotStarts = [
  {
    slug: 'r000251-caven-vertikal-trail',
    names: ['Čaven Vrh', 'Čaven Trail', 'Čaven Vertikal'],
    sl: ['23 km · 1.535 m+', '18 km · 1.354 m+', '4,3 km · 1.081 m+'],
    en: ['23 km · 1,535 m+', '18 km · 1,354 m+', '4.3 km · 1,081 m+'],
    times: ['09:00', '09:30', '11:00']
  },
  {
    slug,
    names: ['Mastodont', 'Poskok', 'Družinski trail', 'Pozoj'],
    sl: ['36 km', '18 km', '10 km', '18 km'],
    en: ['36 km', '18 km', '10 km', '18 km'],
    times: ['07:30', '08:00', '09:00', '09:30']
  }
];

for (const language of ['sl', 'en'] as const) for (const width of [390, 768, 1440]) {
  test(`Pilot start rows: ${language} ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 });
    await page.clock.setFixedTime(new Date('2026-11-24T12:00:00+01:00'));
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' && route.request().method() === 'GET' ? route.continue() : route.abort());
    const heading = language === 'sl' ? 'Štarti po disciplinah' : 'Start times';
    for (const race of pilotStarts) {
      await page.goto(`${language === 'sl' ? '/tek' : '/en/races'}/2026/${race.slug}/`);
    await openProfileGroups(page);
      const region = page.getByRole('region', { name: heading, exact: true });
      const list = region.getByRole('list', { name: heading, exact: true });
      const rows = list.getByRole('listitem');
      await expect(region.getByRole('heading', { level: 2 })).toHaveText(heading);
      await expect(rows.locator('strong')).toHaveText(race.names);
      await expect(rows.locator('.start-details')).toHaveText(race[language]);
      const elevation = rows.locator('.start-elevation');
      if (race.slug === 'r000251-caven-vertikal-trail') {
        await expect(elevation).toHaveCount(3);
        await expect(elevation.first()).toHaveCSS('font-weight', '500');
        await expect(rows.locator('.start-distance').first()).toHaveCSS('font-weight', '800');
      } else {
        await expect(elevation).toHaveCount(0);
        await expect(rows.locator('.start-caption .start-kind')).toHaveText(language === 'sl' ? '· pohod' : '· hike');
      }
      await expect(rows.locator('time')).toHaveText(race.times);
      if (language === 'en') await expect(rows.locator('strong[lang="sl"]')).toHaveCount(race.names.length);
      await expect(page.locator('.event-detail-hero-facts dt')).toHaveCount(1);
      await expect(page.locator('.event-detail-surface-chip')).toBeVisible();
      const listBox = (await list.boundingBox())!;
      const programBox = (await page.locator('#race-profile-overview').boundingBox())!;
      expect(listBox.width).toBeCloseTo(programBox.width, 0);
      if (width === 390) {
        await region.scrollIntoViewIfNeeded();
        await expect(region).toBeInViewport();
      }
      for (const [i, row] of (await rows.all()).entries()) {
        const time = row.locator('time');
        await expect(time).toHaveAttribute('datetime', race.times[i]);
        const timeBox = (await time.boundingBox())!;
        const nameBox = (await row.locator('strong').boundingBox())!;
        // Either compact tiles (time below the name) or a row (time to its right).
        expect(timeBox.y + .5 >= nameBox.y + nameBox.height || timeBox.x + .5 >= nameBox.x + nameBox.width).toBe(true);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  });
}

for (const language of ['sl', 'en'] as const) for (const width of [390, 768, 1440]) {
  test(`DEV-059 follow-up, dense and sparse profiles: ${language} ${width}px`, async ({ page, context }) => {
    const sl = language === 'sl';
    const prefix = sl ? '/tek' : '/en/races';
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await page.clock.setFixedTime(new Date('2026-11-26T12:00:00+01:00'));
    await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' && route.request().method() === 'GET' ? route.continue() : route.abort());
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const visit = async (slug: string, year = 2027) => {
      await page.goto(`${prefix}/${year}/${slug}/`);
    await openProfileGroups(page);
      await expect(page.locator('[data-race-profile] h1')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    };
    const fee = page.locator('.registration-fee-details');
    const notes = page.locator('#race-notes');
    const startRows = page.locator('.event-detail-start-times li');
    const course = page.locator('.race-course');
    const family = page.locator('.event-detail-family-callout');

    await visit('r000087-tek-z-burjo-2027');
    await expect(page.locator('.registration-fee-value')).toHaveText(sl ? 'Po pogojih organizatorja' : 'Organizer’s fee terms');
    const summary = fee.locator('summary');
    await expect(summary).toHaveAccessibleName(sl ? 'Podrobnosti prijavnine' : 'Entry fee details');
    await expect(fee.locator('p')).toBeHidden();
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(fee.locator('p')).toBeVisible();
    await expect(fee.locator('p')).toContainText('Objavljene začetne cene (EUR)');
    await expect(fee.locator('p')).toContainText('To niso zamejene cene za vse udeležence');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.keyboard.press('Space');
    await expect(fee.locator('p')).toBeHidden();
    await expect(page.locator('.event-detail-highlights')).toHaveCount(0);
    await expect(startRows).toHaveCount(9);
    // The verified 17 Dec 2026 bulletin is now rendered in the hero, not buried in prose.
    await expect(startRows.locator('strong')).toHaveText(['Bora Ultra', 'Trieste Ultra', 'TransKarst', 'Borderless', 'Karst', 'Half', 'Half – rekreativno', 'Family', 'Borin']);
    await expect(startRows.locator('time[data-start-label]')).toHaveCount(8);
    await expect(startRows.locator('.start-elevation')).toHaveCount(9);
    await expect(page.locator('.event-detail-start-times .start-group-place')).toHaveText(sl ? ['Štart: Piazza della Borsa, Trst', 'Štart: Bora Village, PortoPiccolo'] : ['Start: Piazza della Borsa, Trst', 'Start: Bora Village, PortoPiccolo']);
    await expect(startRows.locator('.start-place')).toHaveCount(0);
    await expect(page.locator('.event-detail-start-times .start-day-heading')).toHaveCount(2);
    await expect(startRows.first().locator('time')).toHaveAttribute('datetime', '2027-01-09T19:00');
    await expect(startRows.last().locator('.start-qualifier')).toHaveText(sl ? 'Predvidoma' : 'Provisional');
    await expect(notes).not.toContainText('Piazza della Borsa');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    await visit('r000005-9-parenzana-marathon');
    await expect(page.locator('.registration-fee-amount')).toHaveText('21–95 €');
    await fee.locator('summary').click();
    // The pilot translates the current exact source, retaining its review caveat.
    // If the source is revised without a reviewed translation, the original is shown.
    const translatedFee = !sl && await fee.locator('p').getAttribute('lang') !== 'sl';
    const translatedNotes = !sl && await notes.locator('p').first().getAttribute('lang') !== 'sl';
    await expect(fee.locator('p')).toContainText(translatedFee ? 'The €31 amount listed for 16 km' : 'ta posamezni znesek je REVIEW');
    await expect(fee.locator('p')).toContainText(translatedFee ? 'remains under review' : 'REVIEW');
    await expect(notes).toContainText(translatedNotes ? 'provisionally scheduled for 11:20, 11:40 and 11:55' : 'predvidoma 11:20/11:40/11:55');
    await expect(startRows).toHaveCount(4);
    await expect(startRows.locator('time[data-start-label]')).toHaveCount(1);
    await expect(startRows.locator('.start-unconfirmed')).toHaveCount(3);
    await expect(startRows.locator('.start-unconfirmed').first()).toContainText(sl ? 'Ura ni potrjena' : 'Time not confirmed');
    await expect(startRows.locator('time')).toHaveAttribute('datetime', '2027-03-14T11:00');
    await expect(page.getByRole('link', { name: sl ? 'Opombe o štartih' : 'Start notes' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    await syntheticNewYearEarlyDeadline(page, language);
    await visit('r000044-najnaj21-2027');
    const distance = sl ? '21,1 km' : '21.1 km';
    await expect(startRows.locator('.start-distance')).toHaveText(distance);
    await expect(startRows.locator('.start-elevation')).toContainText(sl ? '1.300 m+' : '1,300 m+');
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', new RegExp(distance.replace('.', '\\.')));
    const registration = page.locator('.event-detail-info-card-grid article').first();
    await expect(registration.locator('.registration-fee-value')).toHaveText('25–45 €');
    const earlyDeadline = registration.locator('[data-deadline-kind="early"]');
    await expect(earlyDeadline).toBeVisible();
    await expect(earlyDeadline).toHaveAttribute('data-deadline-date', '2026-12-31');
    await expect(course.locator('.race-course-link')).toBeVisible();
    await expect(course.locator('.race-course-elevation dd')).toHaveText('1300 m+');

    const helper = page.locator('#race-detail-status-helper');
    const status = page.locator('[data-race-status-control]');
    const helperText = sl ? 'Podatki se hranijo samo v tem brskalniku.' : 'Data is stored only in this browser.';
    for (const value of ['', 'planning', 'registered', '']) {
      await status.selectOption(value);
      await expect(status).toHaveValue(value);
      await expect(helper).toHaveText(helperText);
    }
    await fee.locator('summary').click();
    await expect(fee.locator('p')).toContainText('25 € ob plačilu do vključno 31. 12. 2026');
    await expect(fee.locator('p')).toContainText('35 € od 1. 1. do vključno 20. 3. 2027');
    await expect(fee.locator('p')).toContainText('45 € od 21. 3. 2027');
    await expect(family.locator('p')).toContainText('3–10 let');
    await expect(startRows.locator('time[data-start-label]')).toHaveCount(2);
    await expect(startRows.last().locator('time')).toHaveAttribute('datetime', '2027-03-27T11:00');
    // Family programme belongs in the family callout; the remaining notes describe the venue.
    await expect(notes).toContainText('Štart in cilj sta pred Gostiščem Rupar, Sv. Andrej nad Zmincem.');

    await visit('r000010-8-trail-celje');
    const routeLink = course.getByRole('link', { name: sl ? 'Odpri traso ali zemljevid' : 'Open route or map' });
    await expect(routeLink).toBeVisible();
    await expect(routeLink).toHaveAttribute('data-analytics-link-type', 'trasa');
    await expect(routeLink).toHaveAttribute('target', '_blank');
    await expect(routeLink).toHaveCSS('text-decoration-line', 'underline');
    const routeBox = (await routeLink.boundingBox())!;
    expect(routeBox.width).toBeGreaterThanOrEqual(44);
    expect(routeBox.height).toBeGreaterThanOrEqual(44);
    await routeLink.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(routeLink).toBeFocused();
    await expect(routeLink).toHaveCSS('outline-style', 'solid');
    await expect(routeLink).toHaveCSS('outline-width', '2px');
    const href = (await routeLink.getAttribute('href'))!;
    expect(new URL(href).protocol).toMatch(/^https?:$/);
    await context.route(href, route => route.fulfill({ body: 'Course map' }));
    const [map] = await Promise.all([page.waitForEvent('popup'), page.keyboard.press('Enter')]);
    await expect(map).toHaveURL(href);
    await map.close();
    await expect(page.locator('[data-gpx-section]')).toHaveCount(0);
    await expect(page.locator('.registration-fee-amount')).toHaveText('26–52 €');
    await expect(startRows).toHaveCount(6);
    await expect(startRows.locator('strong')).toHaveText(['Zelena trasa', 'Rjava trasa', 'Oranžna trasa', 'Modra trasa', 'Rumena trasa', 'Bela trasa']);
    await expect(startRows.locator('.start-distance')).toHaveText(['50 km', '35 km', '21 km', '15 km', '9 km', '4 km']);
    await expect(startRows.locator('.start-elevation')).toHaveCount(6);
    await expect(startRows.first().locator('.start-elevation')).toContainText(sl ? '2.766 m+' : '2,766 m+');
    await expect(notes.getByText(/^Štarti:/)).toHaveCount(0);
    await expect(notes).toContainText('Prijave na prizorišču:');

    await visit('r000020-k24-ultra-trail');
    await expect(startRows.locator('strong')).toHaveText(['Friday shorty', 'K24 Trail', 'Gorski maraton', 'K24 Trail 24 km']);
    await expect(startRows.locator('.start-distance')).toHaveText(['10 km', '100 km', '50 km', '24 km']);
    await expect(startRows.locator('.start-elevation')).toContainText(sl ? '5.420 m+' : '5,420 m+');
    expect(await startRows.locator('time').evaluateAll(times => times.map(time => time.getAttribute('datetime')))).toEqual([
      '2027-08-06T17:00', '2027-08-06T22:00', '2027-08-07T07:00', '2027-08-07T15:00'
    ]);
    await expect(course).toBeVisible();
    await expect(course.locator('[data-analytics-link-type="trasa"]')).toBeVisible();
    await expect(course.locator('[data-analytics-link-type="gpx"]')).toHaveCount(2);
    await expect(course).toContainText(sl ? 'Višinski vzpon (razdalja ni navedena)' : 'Elevation gain (distance unspecified)');
    await expect(course.locator('.gpx-meta')).toContainText(sl ? ['letnica ni potrjena', 'letnica ni potrjena'] : ['year unconfirmed', 'year unconfirmed']);
    await expect(page.locator('.event-detail-highlights')).toHaveCount(0);

    await visit('r000004-punce-v-jami-2027');
    const notesLink = page.getByRole('link', { name: sl ? 'Opombe o štartih' : 'Start notes' });
    await notesLink.focus();
    await page.keyboard.press('Enter');
    await expect(notes).toBeFocused();
    await expect(startRows).toHaveCount(0);

    await visit('r000039-10-nocni-tek-medvode');
    await expect(page.locator('.event-detail-info-card-grid')).toHaveCount(0);
    await expect(family).toHaveCount(0);
    await expect(notes).toHaveCount(0);

    await visit('r000267-velenje-trail-2026', 2026);
    await expect(family).toContainText('otroci tečejo brezplačno');
    await expect(page.getByText(/otroci tečejo brezplačno/)).toHaveCount(1);
    await expect(course.locator('.gpx-meta').first()).toContainText(sl ? 'Arhivska GPX-sled 2024' : 'Archived GPX track 2024');

    await visit('r000254-4-lahinja-trail', 2026);
    await expect(page.getByRole('heading', { name: sl ? 'Arhiv prijav' : 'Registration archive' })).toBeVisible();
    await expect(page.locator('.registration-fee-amount')).toHaveText('35–70 €');
    expect(errors).toEqual([]);
  });
}


// Editorial profiles: use the three owner-approved density cases and one archive.
// No real analytics, remote submissions, or private account state.
for (const language of ['sl', 'en'] as const) for (const width of [320, 390, 768, 1440]) {
  test(`Editorial profile contract ${language} ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date('2026-12-30T01:00:00Z'));
    await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' && route.request().method() === 'GET' ? route.continue() : route.abort());
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    const prefix = language === 'sl' ? '/tek' : '/en/races';
    const cases = [
      { slug: 'r000074-zimska-tekaska-runda-trboje', starts: 1, story: false, dates: 0 },
      { slug: 'r000002-knap-trail-2027-slovenski-zimski-trail', starts: 4, story: true, dates: 0 },
      { slug: 'r000068-i-feel-slovenia-soca-outdoor-festival-2027', starts: 14, story: true, dates: 3 },
    ];
    const coverWidths: number[] = [];
    for (const scenario of cases) {
      await page.goto(`${prefix}/2027/${scenario.slug}/`);
    await openProfileGroups(page);
      const cover = page.locator('.race-editorial-cover');
      await expect(cover.locator('h1')).toBeVisible();
      await expect(cover.locator('[data-organizer-confirmation-badge]')).toHaveCount(0);
      await expect(page.locator('[data-organizer-confirmation-badge]')).toHaveCount(1);
      const coverBox = (await cover.boundingBox())!;
      const titleBox = (await cover.locator('h1').boundingBox())!;
      coverWidths.push(coverBox.width);
      expect(coverBox.height).toBeGreaterThanOrEqual(width <= 700 ? 228 : 240);
      expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(coverBox.x + coverBox.width + 1);
      expect(titleBox.y + titleBox.height).toBeLessThan(coverBox.y + coverBox.height);
      const nav = page.locator('.smart-profile-groups');
      for (const summary of await nav.locator('.smart-profile-summary').all()) expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44 - .01);
      const programme = page.locator('.event-detail-start-times');
      await expect(programme.locator('li')).toHaveCount(scenario.starts);
      await expect(programme.locator('details.start-day-group')).toHaveCount(scenario.dates);
      if (scenario.dates) {
        await expect(programme.locator('details.start-day-group[open]')).toHaveCount(1);
        // Use stable day indices: a :not([open]) locator re-resolves after an expansion.
        for (const day of await programme.locator('details.start-day-group').all()) {
          if (await day.getAttribute('open') === null) await day.locator('summary').click();
          await expect(day).toHaveAttribute('open', '');
        }
        await expect(programme.locator('time:visible')).toHaveCount(14);
      }
      await expect(page.locator('[data-race-stories]')).toHaveCount(scenario.story ? 1 : 0);
      if (scenario.slug.includes("trboje")) {
        await expect(page.locator(".registration-fee-value")).toHaveText("0 €");
        await expect(page.locator(".registration-fee-details")).toHaveCount(0);
        await expect(page.locator(".registration-fee-inline")).toBeVisible();
        await expect(page.locator(".race-editorial-start-note")).toContainText("Borovnička bar");
        await expect(page.locator("[data-race-location]")).toHaveAttribute("data-map-kind", "place-search");
      }
      if (scenario.story) {
        await expect(page.locator('[data-race-story-play]')).toHaveCount(1);
        await expect(page.locator(".race-story-meta")).toHaveCSS("color", "rgb(213, 233, 230)");
        await expect(page.locator(".race-story-credit")).toHaveCSS("color", "rgb(213, 233, 230)");
        const more = page.locator('.race-story-more');
        await more.locator('summary').click();
        await expect(more.locator('a[data-analytics-link-type="podcast_click"]')).toHaveCount(2);
      }
      await expect(page.locator('#race-course-arrival [data-race-location]')).toHaveCount(1);
      await expect(page.locator('[data-smart-group="smart-my"] [data-saved-race-button]')).toHaveCount(1);
      const action = page.locator('.event-detail-primary-actions');
      expect((await action.boundingBox())!.y).toBeLessThan((await page.locator('.event-detail-my-race-panel').boundingBox())!.y);
      const tool = page.locator('#race-profile-tools');
      await expect(page.locator('#smart-my')).toHaveAttribute('open', '');
      await expect(tool.locator('[data-analytics-calendar-type="google"]')).toBeVisible();
      await expect(page.locator('.event-detail-organizer-panel')).not.toHaveCount(0);
      await expect(tool.locator('.event-detail-listed-organizer-panel')).toHaveCount(0);
      if (scenario.slug.includes('knap-trail')) {
        await expect(page.locator('[data-race-edition-link][data-edition-direction="previous"]')).toHaveCount(1);
        const previous = page.locator('[data-race-edition-link][data-edition-direction="previous"]');
        await expect(previous.locator('[data-edition-results]')).toHaveCount(1);
        const fee = page.locator('.registration-fee-details');
        await fee.locator('summary').click();
        await expect(fee.locator('p')).toContainText('90/100/110 €');
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    expect(Math.max(...coverWidths) - Math.min(...coverWidths)).toBeLessThanOrEqual(1);
    // Verified archive results are the first official action, not an active registration.
    await page.goto(`${prefix}/2026/r000267-velenje-trail-2026/`);
    await openProfileGroups(page);
    const official = page.locator('.event-detail-official-actions');
    const result = official.locator('[data-official-results] a');
    await expect(result).toHaveAttribute('href', 'https://protime.si/dogodek/velenje-trail-2026/');
    await expect(result).toBeVisible();
    await expect(official.locator('a[data-race-upcoming-only]')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(errors).toEqual([]);
  });
}
