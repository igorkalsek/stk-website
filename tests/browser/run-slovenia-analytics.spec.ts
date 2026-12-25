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

for(const lang of ['sl','en'] as const) test(`new features count distinct intent once (${lang})`,async({page,baseURL})=>{
  const events:Array<Record<string,unknown>>=[];
  const capture=async(route:Route)=>{if(route.request().method()==='POST')events.push(route.request().postDataJSON());await route.fulfill({json:{ok:true},headers:{'Access-Control-Allow-Origin':'*'}});};
  await page.route('https://tekaski-koledar.si/**',async route=>{
    const incoming=new URL(route.request().url()),local=new URL(incoming.pathname+incoming.search,baseURL).href;
    await route.fulfill({response:await route.fetch({url:local})});
  });
  await page.route('https://script.google.com/**',capture);
  await page.route('**/api/site-event',capture);
  await page.route('https://stk-master-api.igor-kalsek.workers.dev/group-runs',route=>route.fulfill({json:{ok:true,data:[
    {row:2,naziv:'Group fixture',kraj:'Ljubljana',regija:'Osrednjeslovenska',tip:'skupinski tek',udelezba:'Brezplačno',povezava:'https://example.test/group'},
    {row:3,naziv:'Gathering fixture',kraj:'Ljubljana',regija:'Osrednjeslovenska',tip:'enkratni skupinski tek',termin:'2027-01-03 09:00',povezava:'https://example.test/gathering'}
  ]}}));
  await page.clock.setFixedTime(new Date('2026-12-25T10:00:00Z'));
  const check=async(action:string,n:number)=>{await expect.poll(()=>events.filter(e=>e.action_type===action).length).toBe(n);};
  const prevent=async(locator:ReturnType<typeof page.locator>)=>locator.evaluate(el=>el.addEventListener('click',event=>event.preventDefault(),{once:true}));
  await page.goto('https://tekaski-koledar.si'+(lang==='en'?'/en/group-runs/':'/skupinski-teki/'));
  const group=page.locator('.group-run-card a[data-analytics-link-type="group_run_info"]').first(),gathering=page.locator('.group-event-link').first();
  await expect(group).toBeVisible();await prevent(group);await group.click();await check('group_community_info',1);
  await expect(gathering).toBeVisible();await prevent(gathering);await gathering.click();await check('group_gathering_info',1);
  await page.locator('[data-group-destination="ljubljana"]').click();
  await expect.poll(()=>events.filter(e=>e.event_type==='search_performed'&&String(e.filters_json).includes('destination')&&String(e.filters_json).includes('ljubljana')).length).toBe(1);
  if(lang==='en'){
    await page.goto('https://tekaski-koledar.si/en/');
    await page.locator('[data-run-with-locals],a[href="/en/group-runs/#group-destinations"]').first().click();await check('run_with_locals',1);
  }
  await page.goto('https://tekaski-koledar.si'+(lang==='en'?'/en/for-organizers/':'/za-organizatorje/'));
  const offer=page.locator('#data-partnership .data-partnership-copy');
  await offer.scrollIntoViewIfNeeded();await check('data_offer',1);
  const enquiry=page.locator('#data-partnership .data-enquiry');
  await prevent(enquiry);await enquiry.click();await check('enquiry',1);
  const scope=page.locator('[data-partner-scope]');
  if(await scope.isEnabled()){
    await scope.selectOption('region');await check('demo_region',1);
    const race=page.locator('[data-stk-partner-demo] .data-race-link:visible').first();
    if(await race.count()){await prevent(race);await race.click();await check('demo_race',1);}
  }
  await check('data_offer',1);
  expect(events.filter(e=>String(e.event_type).startsWith('feature_')).every(e=>e.language===lang&&!e.target_url&&!e.referrer&&!e.event_id&&!e.search_query)).toBe(true);
  await page.goto('https://tekaski-koledar.si'+(lang==='en'?'/en/for-organizers/':'/za-organizatorje/')+'?stk_analytics=off');
  const before=events.filter(e=>e.action_type==='enquiry').length;
  await prevent(page.locator('#data-partnership .data-enquiry'));await page.locator('#data-partnership .data-enquiry').click();
  expect(events.filter(e=>e.action_type==='enquiry').length).toBe(before);
});

test('preview and localhost do not emit new privacy-minimal feature analytics',async({page})=>{
  const events:Array<Record<string,unknown>>=[];
  const capture=async(route:Route)=>{if(route.request().method()==='POST')events.push(route.request().postDataJSON());await route.fulfill({json:{ok:true},headers:{'Access-Control-Allow-Origin':'*'}});};
  await page.route('https://script.google.com/**',capture);await page.route('**/api/site-event',capture);
  await page.goto('/za-organizatorje/');
  const offer=page.locator('#data-partnership .data-partnership-copy');
  await offer.scrollIntoViewIfNeeded();
  const enquiry=page.locator('#data-partnership .data-enquiry');
  await enquiry.evaluate(el=>el.addEventListener('click',event=>event.preventDefault(),{once:true}));await enquiry.click();
  expect(events.filter(e=>String(e.event_type).startsWith('feature_'))).toHaveLength(0);
});
