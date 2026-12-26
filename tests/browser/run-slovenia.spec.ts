import { test, expect } from '@playwright/test';

const targets = ['alps-soca', 'coast-karst-vipava', 'city-road'];
for (const width of [320, 390, 1440]) test(`Run Slovenia works at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.route('**/api/site-event', route => route.fulfill({ json: { ok: true } }));
  await page.route('https://script.google.com/**', route => route.abort());
  await page.goto('/');
  await expect(page.locator('.run-guide')).toHaveCount(0);
  await page.goto('/en/');
  const guide = page.locator('.run-guide');
  await expect(guide.locator('[data-run-with-locals]')).toHaveAttribute('href','/en/group-runs/#group-destinations');
  const groupLinks = await guide.locator('.rg-region').evaluateAll(elements => elements.map(el => el.getAttribute('href')));
  expect(new Set(groupLinks).size).toBe(groupLinks.length);
  await expect(page.getByRole('heading', { name: 'Upcoming races' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  for (const target of targets) {
    const path = `/en/run-slovenia/${target}/`;
    await page.goto(path);
    expect(await page.locator('link[rel=canonical]').getAttribute('href')).toBe(`https://tekaski-koledar.si${path}`);
    await expect(page.locator('main[data-run-slovenia-region] h1')).toBeVisible();
    const localsHref = target === 'city-road' ? '/en/group-runs/?destination=ljubljana#group-directory' : target === 'coast-karst-vipava' ? '/en/group-runs/?destination=vipava#group-directory' : '/en/group-runs/#group-destinations';
    await expect(page.locator('[data-run-with-locals]')).toHaveAttribute('href',localsHref);
    const races = page.locator('article[data-analytics-event-id]');
    const ids = await races.evaluateAll(elements => elements.map(el => el.getAttribute('data-analytics-event-id')));
    expect(new Set(ids).size).toBe(ids.length);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (ids.length) {
      const firstLink = races.first().getByRole('link').first();
      await expect(firstLink).toHaveAttribute('href', /^\/en\/races\/2027\//);
      await firstLink.click();
      await expect(page.locator('[data-run-slovenia-profile-guide] a')).toHaveAttribute('href', path);
      await expect(page.locator('[data-race-profile]')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});

for (const width of [390, 1440]) test(`returns to the original Run Slovenia card and scroll at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  await page.route('**/api/site-event', route => route.fulfill({ json: { ok: true } }));
  await page.route('https://script.google.com/**', route => route.abort());
  await page.goto('/en/');
  await expect(page.locator('.context-back-nav:visible')).toHaveCount(0);
  const region = page.locator('.rg-region').filter({ hasText: 'Alps & Soča Valley' });
  await region.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const homeTop = await region.evaluate(el => el.getBoundingClientRect().top);
  await region.click();
  await expect(page.locator('.context-back-nav').getByRole('link', { name: 'Back to Run Slovenia' })).toBeVisible();
  const guideBack = page.locator('.context-back-nav .context-back-link');
  const guideStyle = await guideBack.evaluate(el => { const s = getComputedStyle(el); return [s.fontFamily, s.fontSize, s.fontWeight, s.color]; });
  const detail = page.locator('.rg-race h3 a').last();
  await detail.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const cardTop = await detail.evaluate(el => el.getBoundingClientRect().top);
  await detail.click();
  const back = page.locator('.context-back-nav .context-back-link');
  await expect(back).toHaveText(/Back to Alps & Soča Valley/);
  await expect(back).toHaveAttribute('data-context-back-active', 'true');
  expect(await back.evaluate(el => { const s = getComputedStyle(el); return [s.fontFamily, s.fontSize, s.fontWeight, s.color]; })).toEqual(guideStyle);
  expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await back.click();
  await expect(page).toHaveURL(/\/en\/run-slovenia\/alps-soca\/$/);
  await expect.poll(async () => Math.abs((await detail.evaluate(el => el.getBoundingClientRect().top)) - cardTop)).toBeLessThan(30);
  await guideBack.click();
  await expect(page).toHaveURL(/\/en\/$/);
  await expect.poll(async () => Math.abs((await region.evaluate(el => el.getBoundingClientRect().top)) - homeTop)).toBeLessThan(30);
});

test('new-tab guide referrer returns to the matching race anchor; direct arrival has safe fallback', async ({ page }) => {
  await page.route('**/api/site-event', route => route.fulfill({ json: { ok: true } }));
  await page.route('https://script.google.com/**', route => route.abort());
  await page.goto('/en/run-slovenia/alps-soca/');
  const detail = page.locator('.rg-race h3 a').last();
  const href = (await detail.getAttribute('href'))!;
  const card = (await detail.locator('xpath=ancestor::article').getAttribute('id'))!;
  const newTab = await page.context().newPage();
  await newTab.route('**/api/site-event', route => route.fulfill({ json: { ok: true } }));
  await newTab.goto(href, { referer: page.url() });
  await expect(newTab.locator('.context-back-nav .context-back-link')).toHaveAttribute('href', `/en/run-slovenia/alps-soca/#${card}`);
  await expect(newTab.locator('.context-back-nav')).toContainText('Back to Alps & Soča Valley');
  await newTab.locator('.context-back-nav .context-back-link').click();
  await expect(newTab.locator(`#${card}`)).toBeInViewport();
  await newTab.goto(href, { referer: 'https://example.com/' });
  await expect(newTab.locator('.context-back-nav .context-back-link')).toHaveAttribute('href', '/en/find-races/?year=2027');
});

for (const language of ['sl', 'en'] as const) test(`shared Back presentation on ${language} content, not primary views or Moj STK tabs`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('https://stk-master-api.igor-kalsek.workers.dev/**', route => route.fulfill({ json: { data: [] } }));
  await page.route('https://script.google.com/**', route => route.abort());
  await page.route('**/api/site-event', route => route.fulfill({ json: { ok: true } }));
  const home = language === 'en' ? '/en/' : '/';
  const finder = language === 'en' ? '/en/find-races/' : '/iskalnik-tekov/';
  const myRaces = language === 'en' ? '/en/my-races/' : '/moji-teki/';
  const terms = language === 'en' ? '/en/terms-of-use/' : '/pogoji-uporabe/';
  const organizerDates = language === 'en' ? '/en/for-organizers/2027-race-dates/' : '/za-organizatorje/termini-2027/';
  await page.goto(home);
  await expect(page.locator('.context-back-nav:visible')).toHaveCount(0);
  await page.goto(finder);
  await expect(page.locator('.context-back-nav:visible')).toHaveCount(0);
  await page.goto(terms);
  const back = page.locator('.context-back-nav .context-back-link');
  await expect(back).toBeVisible();
  const style = await back.evaluate(el => {const s=getComputedStyle(el);return [s.fontFamily,s.fontSize,s.fontWeight,s.color];});
  await page.goto(organizerDates);
  await expect(back).toBeVisible();
  expect(await back.evaluate(el => {const s=getComputedStyle(el);return [s.fontFamily,s.fontSize,s.fontWeight,s.color];})).toEqual(style);
  await page.goto(myRaces);
  await expect(page.locator('.context-back-nav:visible')).toHaveCount(0);
  // Moj STK has persistent peer tabs; the owner explicitly removed the redundant self-return link.
  for (const view of ['planner','season','plan']) {
    await page.locator(`[data-my-races-tab="${view}"]`).click();
    await expect(page.locator(`[data-my-races-tab="${view}"]`)).toHaveAttribute('aria-selected','true');
    await expect(page.locator('.context-back-nav:visible')).toHaveCount(0);
  }
  await page.goto(`${myRaces}?view=planner`);
  await expect(page.locator('[data-my-races-tab="planner"]')).toHaveAttribute('aria-selected','true');
  await expect(page.locator('.context-back-nav:visible')).toHaveCount(0);
  // Explicit Finder return preserves a fixed season context; ordinary Finder has none.
  await page.goto(`${finder}?year=2027&from_season=2026`);
  await expect(page.locator('[data-finder-return-season]')).toBeVisible();
  await expect(page.locator('[data-finder-return-season]')).toHaveAttribute('href',`${myRaces}?view=season&year=2026`);
  await page.locator('[data-finder-return-season]').click();
  await expect(page.locator('[data-my-races-tab="season"]')).toHaveAttribute('aria-selected','true');
  await expect(page.locator('.context-back-nav:visible')).toHaveCount(0);
});
