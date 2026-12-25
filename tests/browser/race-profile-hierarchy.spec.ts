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
      const limit = width === 390 ? 1250 : 1250; // personal tools now precede detailed prices
      expect(feeBox.y).toBeLessThanOrEqual(limit);
      expect(deadlineBox.y).toBeLessThanOrEqual(limit);
    }
    const registration = page.locator('.event-detail-info-card-grid article').first();
    const save = page.locator('.event-detail-my-race-panel [data-saved-race-button]');
    expect((await save.boundingBox())!.y + (await save.boundingBox())!.height).toBeLessThan((await registration.boundingBox())!.y);
    expect(await registration.locator('.registration-deadline-detail dt').allTextContents()).toEqual(language === 'sl' ? ['Rok prijave', 'Cenejša prijava'] : ['Registration deadline', 'Cheaper registration']);
    expect(await page.locator('.event-detail-highlight-text strong').allTextContents()).not.toContain(language === 'sl' ? 'Razdalje' : 'Distances');
    await expect(page.locator('.event-detail-info-card-grid')).toContainText(language === 'sl' ? 'Višinski vzpon (razdalja ni navedena)' : 'Elevation gain (distance unspecified)');
    await expect(page.locator('.event-detail-hero-badges')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: language === 'sl' ? 'Družine in otroci' : 'Families and children' })).toBeVisible();
    await expect(page.locator('.event-detail-highlights')).toContainText(language === 'sl' ? 'Brezplačna možnost' : 'Free option');

    // Keyboard order follows the official CTAs and image credits, then personal tools.
    const lastOfficial = page.locator('.event-detail-official-actions a:visible').last();
    await lastOfficial.focus();
    for (const imageCredit of await page.locator('.event-detail-place-image a:visible').all()) {
      await page.keyboard.press('Tab');
      await expect(imageCredit).toBeFocused();
    }
    await page.keyboard.press('Tab');
    await expect(save).toBeFocused();
    expect(await save.evaluate(el => getComputedStyle(el).outlineStyle)).toBe('solid');
    await page.keyboard.press('Enter');
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Tab');
    const status = page.locator('[data-race-status-control]');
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
    await expect(status).toHaveValue('planning');
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    // A past free option must not leave an empty highlights heading behind.
    await page.clock.setFixedTime(new Date('2026-12-06T12:00:00Z'));
    await page.reload();
    await expect(page.locator('.event-detail-highlights')).toBeHidden();
    await expect(fee).toHaveText('0–60 €');
    await expect(page.locator('.event-detail-official-actions > a[data-race-archive-only]')).toBeVisible();
    const result = page.locator('[data-official-results]').getByRole('link');
    await expect(result).toBeVisible();
    await expect(result).toHaveAttribute('href', 'https://protime.si/dogodek/velenje-trail-2026/');
    await page.clock.setFixedTime(new Date('2026-11-14T12:00:00Z'));
    await page.reload();
    await page.locator('.event-detail-language-switch a').click();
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
      const copyBox = (await page.locator('.event-detail-hero-copy').boundingBox())!;
      expect(listBox.width).toBeCloseTo(copyBox.width, 0);
      if (width === 390) {
        await expect(region).toBeInViewport({ ratio: 1 });
      }
      for (const [i, row] of (await rows.all()).entries()) {
        const time = row.locator('time');
        await expect(time).toHaveAttribute('datetime', race.times[i]);
        const timeBox = (await time.boundingBox())!;
        const nameBox = (await row.locator('strong').boundingBox())!;
        if (width === 390) {
          expect(timeBox.x).toBeGreaterThanOrEqual(nameBox.x + nameBox.width);
        } else {
          expect(timeBox.y).toBeGreaterThanOrEqual(nameBox.y + nameBox.height);
        }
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
    await expect(page.getByText('21–95 €', { exact: true })).toBeVisible();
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
    await expect(page.getByText('26–52 €', { exact: true })).toBeVisible();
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
    await expect(page.getByText('35–70 €', { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

