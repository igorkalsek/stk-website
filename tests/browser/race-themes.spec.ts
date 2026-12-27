import { test, expect } from '@playwright/test';
import { RACE_THEMES, themePath } from '../../src/utils-race-themes';
for(const lang of ['sl','en'] as const){
  for(const width of [320,390,1440]) test(`theme navigation, visuals, sources and content ${lang} ${width}`,async({page})=>{
    await page.setViewportSize({width,height:900});
    await page.route('**/api/**',route=>route.request().method()==='GET'?route.continue():route.abort());
    await page.route('**/stk-master-api.igor-kalsek.workers.dev/**',route=>route.request().method()==='GET'?route.continue():route.abort());
    for(const theme of RACE_THEMES){
      await page.goto(themePath(theme,lang));
      await expect(page.locator('[data-race-theme]')).toHaveAttribute('data-race-theme',theme.key);
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('.theme-hero img')).toBeVisible();
      expect(await page.locator('.theme-hero img').evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBeTruthy();
      const total=await page.locator('[data-theme-event]').count();
      await expect(page.locator('[data-theme-count]')).toHaveText(String(total));
      if (total===0) await expect(page.locator('.theme-empty')).toBeVisible();
      const schema=JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent())!);
      expect(schema['@graph'][0].mainEntity.numberOfItems).toBe(total);
      expect(schema['@graph'][1]['@type']).toBe('BreadcrumbList');
      await expect(page.locator('.theme-sources')).toContainText(lang==='en'?'AI-generated':'AI-upodobitve');
      await expect(page.locator('.theme-hero')).not.toContainText('AI');
      await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href',`https://tekaski-koledar.si${themePath(theme,lang)}`);
      await expect(page.locator('link[hreflang=en]')).toHaveAttribute('href',`https://tekaski-koledar.si${themePath(theme,'en')}`);
      await expect(page.locator('link[hreflang=sl]')).toHaveAttribute('href',`https://tekaski-koledar.si${themePath(theme,'sl')}`);
      await expect(page.locator('header .language-link[data-language-switch]')).toHaveAttribute('href',themePath(theme,lang==='en'?'sl':'en'));
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
      if(total>0){const href=await page.locator('.theme-card-actions a').first().getAttribute('href');
      expect(href).toMatch(lang==='en'?/^\/en\/races\/2027\//:/^\/tek\/2027\//);
      expect((await page.request.get(href!)).ok()).toBeTruthy();}
      const allUrls=await page.locator('.theme-card-actions a:not([target])').evaluateAll(elements=>elements.map(e=>e.getAttribute('href')));expect(new Set(allUrls).size).toBe(total);
    }
    await page.goto(lang==='en'?'/en/find-races/':'/iskalnik-tekov/');
    await expect(page.locator('.theme-explore-finder a')).toHaveCount(6);
    await page.locator(`.theme-explore-finder a[href="${themePath(RACE_THEMES[1],lang)}"]`).click();
    await expect(page.locator('[data-race-theme=trail]')).toBeVisible();
  });
}
for(const lang of ['sl','en'] as const) test(`theme refinement retains exact results and context ${lang}`,async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.route('**/api/**',route=>route.request().method()==='GET'?route.continue():route.abort());
  await page.route('**/stk-master-api.igor-kalsek.workers.dev/**',route=>route.request().method()==='GET'?route.continue():route.abort());
  for(const theme of RACE_THEMES){
    await page.goto(themePath(theme,lang));
    const cards=page.locator('[data-theme-event]');
    const count=await cards.count();
    if(count){
      expect((await cards.first().boundingBox())!.y).toBeLessThanOrEqual(650);
      const urls=await page.locator('.theme-card-actions a:not([target])').evaluateAll(elements=>elements.map(e=>new URL((e as HTMLAnchorElement).href).pathname).sort());
      if(theme.key==='10k'||theme.key==='half') await expect(cards.first().locator('[data-theme-matching-distance]')).toBeVisible();
      await page.locator('.theme-section-head>a').click();
      await expect(page).toHaveURL(new RegExp(`year=2027&theme=${theme.key}`));
      await expect(page.locator('[data-finder-return-theme]')).toBeVisible();
      await expect(page.locator('.search-detail-cta').first()).toBeVisible({timeout:20000});
      while(await page.locator('[data-show-more]').isVisible()) await page.locator('[data-show-more]').click();
      const finderUrls=await page.locator('.search-detail-cta').evaluateAll(elements=>elements.map(e=>new URL((e as HTMLAnchorElement).href).pathname).sort());
      expect(finderUrls).toEqual(urls);
      await page.locator('[data-finder-return-theme]').click();
      await expect(page.locator('[data-race-theme]')).toHaveAttribute('data-race-theme',theme.key);
      await page.locator('.theme-card-actions a:not([target])').first().click();
      await expect(page.locator('[data-finder-return-link]').first()).toHaveAttribute('href',themePath(theme,lang));
      await page.locator('[data-finder-return-link]').first().click();
      await expect(page.locator('[data-race-theme]')).toHaveAttribute('data-race-theme',theme.key);
    }
  }
});

for(const lang of ['sl','en'] as const) for(const width of [320,390,1440]) test(`theme discovery is prominent without new primary nav or news cards ${lang} ${width}`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.route('**/api/**',route=>route.request().method()==='GET'?route.continue():route.abort());
  await page.route('**/script.google.com/**',route=>route.abort());
  await page.clock.setFixedTime(new Date('2026-12-27T12:00:00Z'));
  const home=lang==='en'?'/en/':'/', calendar=themePath(RACE_THEMES[0],lang), trail=themePath(RACE_THEMES[1],lang);
  await page.goto(home);
  const card=page.locator('.news-theme-link');
  await expect(card).toHaveCount(1);
  await expect(card).toHaveAttribute('href',calendar);
  await expect(card).toContainText(lang==='en'?'Races by theme':'Teki po temah');
  expect((await card.boundingBox())!.height).toBeGreaterThanOrEqual(72);
  await expect(card.locator('[data-race-themes-new]')).toBeVisible();
  await expect(page.locator('.news-grid > li').first()).toHaveAttribute('data-news-entry','data-partnership');
  await expect(page.locator('.news-grid [data-news-entry="race-themes"]')).toHaveCount(0);
  const nav=page.locator('.site-nav');
  await expect(nav.locator(':scope > a')).toHaveCount(3);
  if(width<920) await page.locator('.nav-toggle').click();
  await nav.locator('.nav-more summary').click();
  const menuLink=nav.locator(`.nav-more-menu a[href="${calendar}"]`);
  await expect(menuLink).toBeVisible();
  await expect(menuLink.locator('[data-race-themes-new]')).toBeVisible();
  await menuLink.click();
  await expect(page).toHaveURL(new RegExp(calendar+'$'));
  await expect(page.locator('[data-race-theme="calendar"]')).toBeVisible();
  await expect(nav.locator('.nav-more')).toHaveClass(/is-active/);
  await expect(nav.locator(`.nav-more-menu a[href="${calendar}"]`)).toHaveAttribute('aria-current','page');
  await page.goto(trail);
  await expect(nav.locator('.nav-more')).toHaveClass(/is-active/);
  await expect(nav.locator(`.nav-more-menu a[href="${calendar}"]`)).toHaveAttribute('aria-current','location');
  await page.clock.setFixedTime(new Date('2027-01-11T12:00:00Z'));
  await page.goto(home);
  await expect(card).toBeVisible();
  await expect(card.locator('[data-race-themes-new]')).toBeHidden();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  await card.click();
  await expect(page).toHaveURL(new RegExp(calendar+'$'));
  await expect(page.locator('[data-race-theme=calendar]')).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
