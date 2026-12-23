import { test, expect, type Route } from '@playwright/test';

const groups = [
  ['alps-soca', 'run_slovenia_alps_soca'],
  ['coast-karst-vipava', 'run_slovenia_coast_karst_vipava'],
  ['city-road', 'run_slovenia_city_road']
] as const;

for (const width of [390, 1440]) test(`Run Slovenia selected actions are counted once at ${width}px`, async ({page, baseURL}) => {
  await page.setViewportSize({width,height:900});
  const events: Array<Record<string, unknown>> = [];
  const capture = async (route: Route) => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON();
      if (body && typeof body === 'object') events.push(body);
    }
    await route.fulfill({json:{ok:true}, headers:{'Access-Control-Allow-Origin':'*'}});
  };
  // Canonical hostname is required to collect real region measurements. Serve the
  // local build under that hostname entirely through intercepted test requests.
  await page.route('https://tekaski-koledar.si/**', async route=>{
    const incoming = new URL(route.request().url());
    const local = new URL(incoming.pathname+incoming.search,baseURL).href;
    await route.fulfill({response:await route.fetch({url:local})});
  });
  await page.route('https://script.google.com/**',capture);
  await page.route('**/api/site-event',capture);
  for (const [slug, placement] of groups) {
    await page.goto('https://tekaski-koledar.si/en/');
    const home = page.locator(`[data-run-slovenia-home-card][href="/en/run-slovenia/${slug}/"]`);
    await expect(home).toBeVisible();
    await home.click();
    await expect(page.locator(`main[data-run-slovenia-region="${slug}"]`)).toBeVisible();
    const card = page.locator('article[data-analytics-event-id]').first();
    await card.locator('h3 a').click();
    await expect(page.locator('[data-run-slovenia-profile-guide]')).toBeVisible();
    await expect.poll(()=>events.filter(e=>e.placement===placement&&e.event_type==='run_slovenia_region_clicked').length).toBe(1);
    await expect.poll(()=>events.filter(e=>e.placement===placement&&e.event_type==='event_card_clicked').length).toBe(1);
    await expect.poll(()=>events.filter(e=>e.placement===placement&&e.event_type==='event_detail_viewed').length).toBe(1);
    const registration = page.locator('a[data-analytics-link-type="prijava"],a[data-analytics-link-type="registration_click"]').first();
    if (await registration.count()) {
      await registration.evaluate(e=>e.addEventListener('click',event=>event.preventDefault(),{once:true}));
      await registration.click();
      await expect.poll(()=>events.filter(e=>e.placement===placement&&e.event_type==='external_link_clicked').length).toBe(1);
    }
    const scoped = events.filter(e=>e.placement===placement);
    expect(scoped.every(e=>!e.referrer&&!e.target_url&&!e.search_query&&!e.filters_json)).toBe(true);
    expect(scoped.every(e=>typeof e.page_path === 'string' && !e.page_path.includes('?'))).toBe(true);
    const before = scoped.length;
    const profile = page.url();
    await page.goto('https://tekaski-koledar.si/en/find-races/');
    await page.goto(profile);
    await expect.poll(()=>events.filter(e=>e.placement==='race_detail'&&e.event_type==='event_detail_viewed').length).toBeGreaterThan(0);
    expect(events.filter(e=>e.placement===placement).length).toBe(before);
  }
  await page.goto('https://tekaski-koledar.si/en/?stk_analytics=off');
  const before = events.filter(e=>e.event_type==='run_slovenia_region_clicked').length;
  await page.locator('[data-run-slovenia-home-card]').first().click();
  await expect(page.locator('[data-run-slovenia-region]')).toBeVisible();
  expect(events.filter(e=>e.event_type==='run_slovenia_region_clicked').length).toBe(before);
});
