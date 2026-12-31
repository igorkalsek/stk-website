import { test, expect } from '@playwright/test';
const cases=[['r000022-mali-kraski-maraton-2027',true,true],['r000069-julian-alps-trail-run-by-utmb-2027',true,true],['r000049-smarjeski-tek-2027',true,true]] as const;
for(const lang of ['sl','en'] as const)for(const width of [320,390,768,1440])test(`Smart profiles ${lang} ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});await page.clock.setFixedTime(new Date('2026-12-30T12:00:00+01:00'));
 await page.addInitScript(()=>localStorage.setItem('stkAnalyticsOptOut','true'));await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'&&r.request().method()==='GET'?r.continue():r.abort()); const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const prefix=lang==='sl'?'/tek':'/en/races';
 for(const [slug,transfer,arrival] of cases){await page.goto(`${prefix}/2027/${slug}/`);const groups=page.locator('details.smart-profile-disclosure');await expect(groups).toHaveCount(4);await expect(groups.filter({has:page.locator(':scope > summary')})).toHaveCount(4);await expect(page.locator('.smart-profile-disclosure[open]')).toHaveCount(0);await expect(page.locator('.smart-profile-details-heading')).toHaveText(lang==='sl'?'Podrobnosti teka':'Race details');await expect(page.locator('.event-detail-official-actions a:visible').first()).toBeVisible();const save=page.locator('[data-smart-group="smart-my"] [data-saved-race-button]');await expect(save).toBeVisible();await expect(page.locator('[data-race-status-control]')).toBeHidden();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 if(process.env.STK_SMART_PREVIEW_DIR&&(width===390||width===1440))await page.screenshot({path:`${process.env.STK_SMART_PREVIEW_DIR}/${lang}-${width}-${slug}-closed.png`,fullPage:true});
 for(const group of await groups.all()){await group.locator(':scope > summary').click();await expect(group).toHaveAttribute('open','');expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);await group.locator(':scope > summary').click();await expect(group).not.toHaveAttribute('open');}
 if(transfer){await page.locator('#smart-register > summary').click();await expect(page.locator('[data-smart-transfer]')).toBeVisible();await expect(page.locator('[data-smart-transfer] a')).toHaveAttribute('href',/^https?:\/\//);await page.locator('#smart-register > summary').click();}
 if(arrival){await page.locator('#smart-plan > summary').click();await expect(page.locator('.smart-arrival')).toBeVisible();for(const link of await page.locator('.smart-arrival a').all())await expect(link).toHaveAttribute('href',/^https?:\/\//);if(process.env.STK_SMART_PREVIEW_DIR&&(width===390||width===1440))await page.screenshot({path:`${process.env.STK_SMART_PREVIEW_DIR}/${lang}-${width}-${slug}-open.png`,fullPage:true});await page.locator('#smart-plan > summary').click();}
 await save.click();await expect(save).toHaveAttribute('aria-pressed','true');await page.locator('#smart-my > summary').click();await page.locator('[data-race-status-control]').selectOption('registered');await expect(page.locator('[data-smart-group="smart-plan"]')).toHaveClass(/smart-profile-recommended/);await expect(page.locator('#smart-plan')).not.toHaveAttribute('open');await page.reload();await expect(page.locator('#smart-plan')).not.toHaveAttribute('open');await expect(page.locator('[data-smart-group="smart-plan"]')).toHaveClass(/smart-profile-recommended/);await save.click();await expect(save).toHaveAttribute('aria-pressed','false');
 }
 await page.goto(`${prefix}/2026/r000267-velenje-trail-2026/`);await expect(page.locator('[data-official-results] a')).toBeVisible();await expect(page.locator('.smart-profile-disclosure[open]')).toHaveCount(0);await expect(page.locator('[data-smart-transfer]')).toHaveCount(0);expect(errors).toEqual([]);
});

for (const lang of ['sl', 'en'] as const) test(`Bing SEO: long race title and real image labels ${lang}`, async ({page}) => {
 await page.route('**/*', r=>new URL(r.request().url()).hostname==='127.0.0.1'&&r.request().method()==='GET'?r.continue():r.abort());
 const prefix=lang==='sl'?'/tek':'/en/races';
 await page.goto(`${prefix}/2026/r000244-28-gorski-tek-v-spomin-na-fabjana-furlana-na-nanos/`);
 const full=await page.locator('#event-detail-title').innerText();
 expect(await page.title()).toBe(`${full} | ${lang==='sl'?'STK':'Run Slovenia'}`);
 expect((await page.title()).length).toBeLessThan(70);
 await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content',`${full} | ${lang==='sl'?'Slovenski Tekaški Koledar':'Run Slovenia Race Calendar'}`);
 await expect(page.locator('img:not([alt])')).toHaveCount(0);
 await expect(page.locator('.footer-logo')).toHaveAttribute('alt','');
 await expect(page.locator('[data-stk-place-ai] img')).toHaveAttribute('alt',/.+/);
});
