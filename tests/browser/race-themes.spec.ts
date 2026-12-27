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
