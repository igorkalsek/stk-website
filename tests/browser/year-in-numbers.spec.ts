import {expect,test} from '@playwright/test';
const languages=[
 {path:'/teki/2026-v-stevilkah/',calendar:'/teki/koledar-2027/',home:'/',alt:'/en/running-races/2026-in-numbers/'},
 {path:'/en/running-races/2026-in-numbers/',calendar:'/en/running-races/calendar-2027/',home:'/en/',alt:'/teki/2026-v-stevilkah/'}
];
for(const l of languages)for(const width of [320,390,1440]){
 test(`year in numbers ${l.path} ${width}`,async({page})=>{
  await page.setViewportSize({width,height:844});
  await page.route('**/api/analytics*',r=>r.fulfill({status:200,body:'{}'}));
  await page.goto(l.path);
  const root=page.locator('[data-year-numbers]');
  await expect(root.locator('.year-stat-strip strong')).toHaveText(['307','106','53']);
  await expect(root.locator('[data-year-region]')).toHaveCount(12);
  await expect(root.locator('.year-optional')).not.toHaveAttribute('open','');
  for(const key of await root.locator('[data-year-select] option').evaluateAll(o=>o.map(x=>(x as HTMLOptionElement).value).filter(Boolean))){
   await root.locator('[data-year-select]').selectOption(key);
   await expect(root.locator('[data-year-region][aria-pressed=true]')).toHaveAttribute('data-year-region',key);
   await expect(root.locator('[data-year-scope]:visible')).toHaveCount(2);
  }
  await root.locator('[data-year-select]').selectOption('');
  const map=root.locator('[data-year-region="Gorenjska"]'); await map.focus();await page.keyboard.press('Enter');
  await expect(root.locator('[data-year-select]')).toHaveValue('Gorenjska');
  await expect(root.locator('.year-region-count:visible strong')).toHaveText('63');
  await map.focus();await page.keyboard.press('Space');await expect(root.locator('[data-year-select]')).toHaveValue('');
  await root.locator('.year-optional summary').click();await expect(root.locator('.year-results:visible')).toContainText('180');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await expect(page.locator('head link[rel=alternate][href$="'+l.alt+'"]')).toHaveCount(1);
  await page.goto(l.calendar);await expect(page.locator('main a[href="'+l.path+'"]')).toBeVisible();
  await page.goto(l.home);await expect(page.locator('.news-theme-link')).toHaveCount(1);
  const card=page.locator('[data-year-review-until]');
  if(await card.count()) {await page.clock.setFixedTime(new Date('2027-01-15T12:00:00Z'));await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));await expect(card).toBeHidden();}
 });
}
