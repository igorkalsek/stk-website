import { openProfileGroup } from './profile-disclosure-helpers';
import { syntheticNewYearEarlyDeadline } from './profile-deadline-fixture';
import { expect, test } from '@playwright/test';

const profilePath = (language: 'sl' | 'en') =>
  `${language === 'sl' ? '/tek' : '/en/races'}/2027/r000022-mali-kraski-maraton-2027/`;

for (const language of ['sl', 'en'] as const) for (const width of [390, 1440]) {
  test(`2027 registration deadline calendar uses today's Ljubljana date (${language}, ${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/*', route => {
      const request = route.request();
      if (!['GET', 'HEAD'].includes(request.method())) return route.abort();
      return new URL(request.url()).hostname === '127.0.0.1' ? route.continue() : route.abort();
    });

    const deadline = page.locator('.registration-deadline-detail').filter({ has: page.locator('[data-deadline-kind="registration"]') });
    const relative = deadline.locator('[data-registration-deadline]');
    const menu = deadline.locator('[data-registration-deadline-calendar]');

    await page.clock.setFixedTime(new Date('2026-12-01T12:00:00Z'));
    await page.goto(profilePath(language));
    await openProfileGroup(page, 'smart-register');
    await expect(relative).toHaveAttribute('data-registration-deadline-initialized', 'true');
    await expect(relative).toHaveText(language === 'sl' ? 'Čez 104 dni' : 'In 104 days');
    await expect(deadline).toHaveClass(/deadline-future/);
    await expect(menu).toBeVisible();
    await menu.locator('summary').click();
    await expect(menu.locator('a')).toHaveCount(3);
    const google = new URL((await menu.locator('a').first().getAttribute('href'))!);
    expect(google.hostname).toBe('calendar.google.com');
    expect(google.searchParams.get('dates')).toBe('20270315/20270316');
    await expect(menu.locator('a[download]')).toHaveAttribute('download', /\.ics$/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await page.clock.setFixedTime(new Date('2027-03-15T12:00:00Z'));
    await page.reload();
    await openProfileGroup(page, 'smart-register');
    await expect(relative).toHaveText(language === 'sl' ? 'Danes' : 'Today');
    await expect(menu).toBeVisible();

    await page.clock.setFixedTime(new Date('2027-03-16T12:00:00Z'));
    await page.reload();
    await openProfileGroup(page, 'smart-register');
    await expect(relative).toHaveText(language === 'sl' ? 'Rok je potekel' : 'Deadline passed');
    await expect(deadline).toHaveClass(/deadline-past/);
    await expect(menu).toBeHidden();
    await expect(deadline.locator('.registration-deadline-absolute')).toBeVisible();
  });
}

for (const language of ['sl', 'en'] as const) {
  test(`no JavaScript: deadline remains factual and calendar actions hidden (${language})`, async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    try {
      await page.goto(profilePath(language));
    await openProfileGroup(page, 'smart-register');
      const deadline = page.locator('.registration-deadline-detail').filter({ has: page.locator('[data-deadline-kind="registration"]') });
      await expect(deadline.locator('.registration-deadline-absolute')).toBeVisible();
      await expect(deadline.locator('[data-registration-deadline]')).toBeEmpty();
      await expect(deadline.locator('[data-registration-deadline-calendar]')).toBeHidden();
    } finally {
      await context.close();
    }
  });
}

for (const language of ['sl', 'en'] as const) for (const width of [390, 1440]) {
  test(`open profile expires the early deadline at Ljubljana New Year (${language}, ${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.install({ time: new Date('2026-12-31T22:59:30Z') });
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1'
      ? route.continue() : route.abort());
    await syntheticNewYearEarlyDeadline(page, language);
    await page.goto(`${language === 'sl' ? '/tek' : '/en/races'}/2027/r000044-najnaj21-2027/`);
    await openProfileGroup(page, 'smart-register');
    const deadline = page.locator('.registration-deadline-detail').filter({
      has: page.locator('[data-deadline-kind="early"][data-deadline-date="2026-12-31"]')
    });
    const relative = deadline.locator('[data-registration-deadline]');
    const menu = deadline.locator('[data-registration-deadline-calendar]');
    await expect(relative).toHaveText(language === 'sl' ? 'Danes' : 'Today');
    await menu.locator('summary').click();
    await expect(menu).toHaveJSProperty('open', true);
    const calendarUrl = new URL((await menu.locator('a').first().getAttribute('href'))!);
    expect(calendarUrl.searchParams.get('dates')).toBe('20261231/20270101');
    await page.clock.fastForward(31_000);
    await expect(relative).toHaveText(language === 'sl' ? 'Rok je potekel' : 'Deadline passed');
    await expect(deadline).toHaveClass(/deadline-past/);
    await expect(menu).toBeHidden();
    await expect(menu).toHaveJSProperty('open', false);
    await expect(deadline.locator('.registration-deadline-absolute')).toBeVisible();
  });
}


for (const language of ['sl', 'en'] as const) for (const width of [320, 390, 430, 768, 1440]) {
  test(`Premium deadline and personal tools on Silvestrski tek (${language}, ${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date('2026-12-29T19:00:00Z'));
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' && route.request().method() === 'GET' ? route.continue() : route.abort());
    await page.goto(`${language === 'sl' ? '/tek' : '/en/races'}/2026/r000274-silvestrski-tek/`);
    await openProfileGroup(page, 'smart-register');
    const deadline = page.locator('.registration-deadline-detail').filter({ has: page.locator('[data-deadline-kind="registration"]') });
    const relative = deadline.locator('[data-registration-deadline]');
    const menu = deadline.locator('[data-registration-deadline-calendar]');
    const terms = deadline.locator('.registration-deadline-terms');
    const date = deadline.locator('.registration-deadline-absolute');
    await expect(relative).toHaveText(language === 'sl' ? 'Danes' : 'Today');
    await expect(relative).toHaveCSS('border-radius', '999px');
    await expect(deadline).toHaveClass(/deadline-today/);
    await expect(deadline).toHaveCSS('border-bottom-width', '1px');
    await expect(deadline.locator('dt svg')).toBeVisible();
    await expect(terms).toBeVisible();
    await expect(menu).toBeVisible();
    const cardBox = (await deadline.boundingBox())!;
    const dateBox = (await date.boundingBox())!;
    const badgeBox = (await relative.boundingBox())!;
    const termsBox = (await terms.boundingBox())!;
    const summaryBox = (await menu.locator('summary').boundingBox())!;
    expect(termsBox.y).toBeGreaterThanOrEqual(Math.max(dateBox.y+dateBox.height, badgeBox.y+badgeBox.height));
    expect(summaryBox.y).toBeGreaterThanOrEqual(termsBox.y+termsBox.height);
    expect(summaryBox.y+summaryBox.height).toBeLessThan(cardBox.y+cardBox.height);
    expect(termsBox.height).toBeGreaterThanOrEqual(44);
    expect(summaryBox.height).toBeGreaterThanOrEqual(44);
    await menu.locator('summary').click();
    await expect(menu.locator('a')).toHaveCount(3);
    await expect(menu.locator('a').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const heroFacts = page.locator('.event-detail-hero-facts .hero-fact-icon svg');
    await expect(heroFacts).toHaveCount(2);
    expect(await heroFacts.nth(0).innerHTML()).not.toEqual(await heroFacts.nth(1).innerHTML());
    const panel = page.locator('.event-detail-my-race-panel');
    const heading = panel.locator('.event-detail-my-race-heading h2');
    const titleBox = (await heading.boundingBox())!;
    const titleLine = await heading.evaluate(el => parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize)*1.5);
    expect(titleBox.height).toBeLessThanOrEqual(titleLine+2);
    await expect(page.locator('[data-smart-group="smart-my"] [data-saved-race-button]')).toBeVisible();
    await openProfileGroup(page,'smart-my');
    await expect(panel.locator('[data-race-status-control]')).toBeVisible();
  });
}
