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
    await expect(relative).toHaveText(language === 'sl' ? 'Danes' : 'Today');
    await expect(menu).toBeVisible();

    await page.clock.setFixedTime(new Date('2027-03-16T12:00:00Z'));
    await page.reload();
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
    await page.goto(`${language === 'sl' ? '/tek' : '/en/races'}/2027/r000044-najnaj21-2027/`);
    const deadline = page.locator('.registration-deadline-detail').filter({
      has: page.locator('[data-deadline-kind="early"][data-deadline-date="2026-12-31"]')
    });
    const relative = deadline.locator('[data-registration-deadline]');
    const menu = deadline.locator('[data-registration-deadline-calendar]');
    await expect(relative).toHaveText(language === 'sl' ? 'Danes' : 'Today');
    await menu.locator('summary').click();
    await expect(menu).toHaveJSProperty('open', true);
    await page.clock.fastForward(31_000);
    await expect(relative).toHaveText(language === 'sl' ? 'Rok je potekel' : 'Deadline passed');
    await expect(deadline).toHaveClass(/deadline-past/);
    await expect(menu).toBeHidden();
    await expect(menu).toHaveJSProperty('open', false);
    await expect(deadline.locator('.registration-deadline-absolute')).toBeVisible();
  });
}
