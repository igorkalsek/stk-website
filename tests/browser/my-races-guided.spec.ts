import { test, expect, type Page } from '@playwright/test';
const API='https://stk-master-api.igor-kalsek.workers.dev';
const V2='stkSavedRacesV2';
const event=(row:number,date:string,title:string,km:string,surface='cesta')=>({row:String(row),datum:date,naziv_prireditve:title,kraj:'Test',regija:'Savinjska',tip_podlage:surface,razdalje_km:km,status_dogodka:'potrjeno',vidno_v_javnem_koledarju:'DA'});
const older={...event(111,'2026-09-10','Past Test Run','5;10'),kraj:'Celje'};
const entries=[event(401,'2027-03-20','March Trail','6;10','trail'),event(402,'2027-04-17','April Race','5;10'),event(403,'2027-05-15','May Goal','10;21.1;42.2'),event(404,'2027-06-12','June Run','10')];
async function setup(page:Page){
 await page.clock.setFixedTime(new Date('2027-01-02T10:00:00+01:00'));
 await page.route(API+'/**',r=>r.fulfill({json:{data:new URL(r.request().url()).pathname==='/'?(new URL(r.request().url()).searchParams.get('year')==='2027'?entries:[older]):[]}}));
 await page.route('https://script.google.com/**',r=>r.fulfill({status:204,body:''}));
 await page.addInitScript(()=>localStorage.setItem('stkAnalyticsOptOut','true'));
}
for(const [width,language] of [[320,'sl'],[390,'sl'],[768,'sl'],[1440,'sl'],[320,'en'],[390,'en'],[768,'en'],[1440,'en']] as const)test('guided flow, compact filters, explicit save and protected bulk selection '+language+' '+width,async({page})=>{
 await setup(page);await page.setViewportSize({width,height:900});const en=language==='en',path=en?'/en/my-races/':'/moji-teki/';
 const errors:string[]=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(path+'?year=2027&guided=1');
 await expect(page.locator('[data-guided-actions] .mg-action')).toHaveCount(2);
 await page.locator('[data-guided-plan]').click();
 await expect(page.locator('.mg-steps [aria-current=step]')).toContainText('1');
 await page.locator('[data-planner-action=guided-mode][data-key=short]').click();
 await expect(page.locator('.mg-steps [aria-current=step]')).toContainText('2');
 await page.locator('[data-sp-goal-search]').fill('May Goal');
 await expect(page.locator('[name=goalKm]')).toBeVisible();
 await page.locator('[name=goalKm]').selectOption('10');
 await page.locator('[data-sp-goal-form] button[type=submit]').click();
 await expect(page.locator('.mg-steps [aria-current=step]')).toContainText('3');
 await expect(page.locator('.sp-anchor')).toContainText('May Goal');
 await expect(page.locator('.sp-anchor [data-sp-distance]')).toHaveValue('10');
 await expect(page.locator('.sp-quick-goal')).toBeHidden();
 await page.locator('[data-planner-action=guided-step][data-key="2"]').click();
 await expect(page.locator('[name=goalKm]')).toHaveValue('10');
 await page.locator('[data-planner-action=guided-step][data-key="3"]').click();
 await expect(page.locator('.sp-anchor')).toContainText('May Goal');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')||'{"races":[]}').races.length)).toBe(0);
 await page.locator('.sp-choices > summary').click();await expect(page.locator('.mg-filter')).toHaveCount(3);
 const check=await page.locator('.mg-filter input[type=checkbox]').first().boundingBox();expect(check?.width).toBeLessThanOrEqual(22);expect(check?.height).toBeLessThanOrEqual(22);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 await page.locator('[data-sp-form] button[type=submit]').click();
 await page.locator('[data-planner-action=save]').click();
 await expect(page.locator('[data-my-races-tab=plan]')).toHaveAttribute('aria-selected','true');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races.length)).toBeGreaterThan(0);
 await page.locator('[data-my-races-tab=season]').click();
 await page.locator('[data-toggle-past-races]').click();
 await expect(page.locator('dialog[data-past-race-picker]')).toBeVisible();
 await page.locator('dialog[data-past-race-picker]>select').selectOption('2026');
 await expect(page.locator('dialog[data-past-race-picker]')).toBeVisible();
 expect(new URL(page.url()).searchParams.get('year')).toBe('2027');
 await page.locator('[data-past-race-search]').fill('Celje');
 await page.locator('[data-add-past-race]').click();
 await expect(page.locator('[data-mg-completed]')).toBeVisible();
 await page.locator('[data-mg-completed] select[name=km]').selectOption('5');
 await page.locator('[data-mg-completed] input[name=time]').fill('00:25:00');
 await page.waitForTimeout(100);
 await expect(page.locator('[data-mg-completed] input[name=time]')).toHaveValue('00:25:00');
 await page.locator('[data-mg-completed] button[type=submit]').click();
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races.find((r:any)=>r.status==='completed')?.completedTimeSeconds)).toBe(1500);
 await page.locator('[data-my-races-tab=plan]').click();await page.locator('[data-guided-manage]').click();
 await expect(page.locator('.mg-manage-list')).not.toContainText('Past Test Run');
 await page.locator('[data-mg-all]').click();page.once('dialog',d=>d.accept());await page.locator('[data-mg-remove]').click();
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races.length)).toBe(1);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races[0].completedTimeSeconds)).toBe(1500);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 expect(errors).toEqual([]);
});
test('monthly guided flow generates only after period confirmation and default stays unchanged',async({page})=>{
 await setup(page);await page.goto('/moji-teki/?view=planner');
 await expect(page.locator('.sp-mode-button')).toHaveCount(2);await expect(page.locator('.mg-steps')).toHaveCount(0);
 await page.goto('/moji-teki/?view=planner&guided=1');
 await page.locator('[data-planner-action=guided-mode][data-key=calendar]').click();await expect(page.locator('.mg-steps [aria-current=step]')).toContainText('2');
 await page.locator('[data-sp-form] select[name=from]').selectOption('3');await page.locator('[data-sp-form] select[name=to]').selectOption('5');
 await page.locator('[data-sp-form] button[type=submit]').click();await expect(page.locator('.sp-race')).toHaveCount(3);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')||'{"races":[]}').races.length)).toBe(0);
});

test('guest preferences stay inside guided flow and save explicitly',async({page})=>{
 await setup(page);await page.goto('/moji-teki/?year=2027&guided=1&view=planner');
 await page.locator('[data-planner-action=guided-mode][data-key=short]').click();
 await page.locator('[data-sp-goal-search]').fill('May Goal');
 await page.locator('[name=goalKm]').selectOption('10');
 await page.locator('[data-planner-action=preferences]').click();
 const d=page.locator('dialog.mg-dialog');await expect(d).toBeVisible();
 await d.locator('input[name=surface][value=trail]').check();
 expect(await page.evaluate(()=>localStorage.getItem('stkRacePreferencesV1'))).toBeNull();
 await d.locator('button[type=submit]').click();
 await expect(d).toHaveCount(0);await expect(page.locator('[name=goalKm]')).toHaveValue('10');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('stkRacePreferencesV1')!).surfaceCategories)).toEqual(['trail']);
 await expect(page.locator('[data-language-switch]').first()).toHaveAttribute('href',/guided=1/);
 await page.locator('[data-sp-goal-form] button[type=submit]').click();await expect(page.locator('.sp-anchor')).toContainText('May Goal');
});

for(const [width,language] of [[320,'sl'],[1440,'en']] as const)test('smart guest onboarding shows immediate personal recommendations and preserves temporary all-races switch '+language,async({page})=>{
 await setup(page);await page.setViewportSize({width,height:900});const en=language==='en';
 await page.goto((en?'/en/my-races/':'/moji-teki/')+'?year=2027&guided=1');
 await expect(page.locator('.mg-pref-nudge')).toBeVisible();
 await page.locator('.mg-pref-nudge [data-smart-edit]').click();
 const d=page.locator('dialog[data-smart-preferences]');await expect(d).toBeVisible();
 await d.locator('input[name=surface][value=trail]').check();
 await d.locator('input[name=distance][value=over-5-to-10]').check();
 expect(await page.evaluate(()=>localStorage.getItem('stkRacePreferencesV1'))).toBeNull();
 await d.locator('button[type=submit]').click();
 await expect(page.locator('[data-guided-smart] .mr-recommendations')).toBeVisible();
 await expect(page.locator('[data-guided-smart] .mr-recommendations li')).toHaveCount(3);
 await expect(page.locator('[data-guided-smart] .mg-recommendation-match').first()).toBeVisible();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')||'{"races":[]}').races.length)).toBe(0);
 await page.locator('[data-guided-actions] a').click();
 await expect(page.locator('[data-race-preferences-panel]')).toHaveAttribute('data-preferences-state','active');
 await expect(page.locator('[data-result-count]')).toContainText(en?'full':'ustreznih');
 await page.locator('[data-smart-finder-mode=date]').click();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('stkRacePreferencesV1')!).active)).toBe(true);
});
test('skip smart guest onboarding is respected; no preferences are written',async({page})=>{
 await setup(page);await page.goto('/moji-teki/?year=2027&guided=1');
 await page.locator('.mg-pref-nudge [data-mg-skip]').click();
 await expect(page.locator('.mg-pref-nudge')).toHaveCount(0);await page.reload();
 await expect(page.locator('[data-guided-smart] [data-smart-edit]')).toBeVisible();
 await expect(page.locator('.mg-pref-nudge')).toHaveCount(0);
 expect(await page.evaluate(()=>localStorage.getItem('stkRacePreferencesV1'))).toBeNull();
});
test('smart habit adds a newly observed preference only after one explicit click and keeps existing choices',async({page})=>{
 await setup(page);
 await page.addInitScript(()=>{localStorage.setItem('stkRacePreferencesV1',JSON.stringify({version:1,distanceBuckets:[],surfaceCategories:['trail'],regions:[],familyFriendly:false,active:true}));localStorage.setItem('stkSavedRacesV2',JSON.stringify({version:2,races:[{version:2,year:'2027',eventId:'r000402',title:'April Race',date:'2027-04-17',status:'planning',plannedKm:10},{version:2,year:'2027',eventId:'r000403',title:'May Goal',date:'2027-05-15',status:'planning',plannedKm:10},{version:2,year:'2027',eventId:'r000404',title:'June Run',date:'2027-06-12',status:'registered',plannedKm:10}]}));});
 await page.goto('/moji-teki/?year=2027&guided=1');
 await expect(page.locator('[data-smart-habit]')).toBeVisible();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('stkRacePreferencesV1')!).surfaceCategories)).toEqual(['trail']);
 const before=await page.evaluate(()=>localStorage.getItem('stkSavedRacesV2'));
 await page.locator('[data-smart-habit]').click();
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('stkRacePreferencesV1')!).surfaceCategories)).toEqual(['trail','road']);
 expect(await page.evaluate(()=>localStorage.getItem('stkSavedRacesV2'))).toBe(before);
});
test('guided Finder does not claim another discipline matches an explicit distance filter',async({page})=>{
 await setup(page);await page.setViewportSize({width:1440,height:900});
 await page.addInitScript(()=>localStorage.setItem('stkRacePreferencesV1',JSON.stringify({version:1,distanceBuckets:['over-5-to-10'],surfaceCategories:['road'],regions:[],familyFriendly:false,active:true})));
 await page.goto('/iskalnik-tekov/?year=2027&guided=1&distance=over-10-to-half');
 await expect(page.locator('[data-smart-finder-mode=my-races]')).toBeVisible();
 const card=page.locator('[data-search-results] article').filter({hasText:'May Goal'});
 await expect(card).toBeVisible();await expect(card).toContainText('Alternativa');await expect(card).not.toContainText('Ustrezna razdalja: 10');
});

for(const [width,language] of [[320,'sl'],[1440,'en']] as const)test('guided Find a race keeps context and offers direct return after verified save '+language,async({page})=>{
 await setup(page);await page.setViewportSize({width,height:900});const en=language==='en',path=en?'/en/my-races/':'/moji-teki/';
 await page.goto(path+'?year=2027&guided=1');
 await page.locator('[data-guided-actions] a.mg-action').click();
 const bar=page.locator('[data-plan-finder-context]');
 await expect(bar).toBeVisible();
 await expect.poll(async()=>{const u=new URL((await bar.locator('a').getAttribute('href'))!,page.url());return u.pathname+u.search;}).toBe(path+'?year=2027&guided=1');
 await page.locator('[data-filter=search]').fill('March Trail');
 await expect(page.locator('[data-event-row="401"]')).toBeVisible();
 expect(new URL(page.url()).searchParams.get('from_plan')).toBe('2027');
 await expect(page.locator('[data-language-switch]').first()).toHaveAttribute('href',/from_plan=2027/);
 const card=page.locator('[data-event-row="401"]');
 await expect(card.locator('.search-event-title-link')).toHaveAttribute('href',/from_plan=2027/);
 await card.locator('[data-saved-race-button]').click();
 const hint=page.locator('[data-feature-action-hint]');
 await expect(hint).toBeVisible();
 await expect(hint.locator('[data-feature-hint-link]')).toHaveAttribute('href',path+'?year=2027&guided=1');
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races.length)).toBe(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 await hint.locator('[data-feature-hint-link]').click();
 await expect(page.locator('[data-my-races-tab=plan]')).toHaveAttribute('aria-selected','true');
 await expect(page.locator('[data-my-races-app]')).toContainText('March Trail');
 expect(new URL(page.url()).searchParams.get('guided')).toBe('1');
 await page.goto((en?'/en/find-races/':'/iskalnik-tekov/')+'?year=2027');
 await expect(page.locator('[data-plan-finder-context]')).toHaveCount(0);
});

for(const [width,language] of [[320,'sl'],[1440,'en']] as const)test('premium guided portal retains photo and offers the single relevant action '+language,async({page})=>{
 await setup(page);await page.setViewportSize({width,height:900});const en=language==='en',path=en?'/en/my-races/':'/moji-teki/';
 await page.goto(path+'?year=2027&guided=1');
 const hero=page.locator('.mr-premium-challenge');await expect(hero).toBeVisible();
 await expect(hero.locator('[data-guided-actions] .mg-action')).toHaveCount(2);
 expect(await hero.evaluate(e=>getComputedStyle(e).backgroundImage)).toContain('bovec-aerial-thumb.webp');
 expect(await page.locator('.mr-obzorje-personal').evaluate(e=>getComputedStyle(e,'::before').backgroundImage)).toMatch(/C(?:900|1650)\.webp/);
 await page.locator('[data-guided-actions] a').click();
 await page.locator('[data-filter=search]').fill('March Trail');
 await page.locator('[data-event-row="401"] [data-saved-race-button]').click();
 await page.locator('[data-feature-hint-link]').click();
 const saved=page.locator('article.mg-race-card');await expect(saved).toHaveCount(1);
 await expect(page.locator('.mg-header-facts')).toContainText('1');
 await expect(page.locator('[data-my-plan-summary]')).toHaveCount(0);
 await expect(page.locator('.my-races-status-filters')).toBeHidden();
 await expect(saved.locator('[data-race-day-panel]')).toHaveCount(0);
 await saved.locator('[data-guided-plan-race]').click();
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races[0].status)).toBe('planning');
 await expect(saved.locator('[data-guided-plan-race]')).toHaveCount(0);
 await expect(saved.locator('[data-my-race-status-select]')).toHaveValue('planning');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 const backup=page.locator('[data-my-races-backup] details').first();
 await expect(backup.locator('summary').first()).toContainText(en?'Export and manage data':'Izvoz in upravljanje podatkov');
 await backup.locator('summary').first().click();
 await expect(page.locator('[data-backup-export]')).toBeVisible();
 // Export event listener remains attached after moving controls into existing disclosure.
 const downloadPromise=page.waitForEvent('download');await page.locator('[data-download-upcoming-races-ics]').click();
 const dl=await downloadPromise;expect(dl.suggestedFilename()).toMatch(/\.ics$/);
});

test('season map Finder link remains in guided view and returns to selected season',async({page})=>{
 await setup(page);await page.addInitScript(()=>{if(!localStorage.getItem('stkSavedRacesV2'))localStorage.setItem('stkSavedRacesV2',JSON.stringify({version:2,races:[{version:2,eventId:'r000111',year:'2026',date:'2026-09-10',title:'Past Test Run',status:'completed',completedKm:5}]}));});await page.goto('/moji-teki/?year=2026&view=season&guided=1');
 const link=page.getByRole('link',{name:'Poišči prihodnje teke'});
 await expect(link).toBeVisible();
 await link.click();
 expect(new URL(page.url()).searchParams.get('guided')).toBe('1');
 expect(new URL(page.url()).searchParams.get('from_season')).toBe('2026');
 await page.locator('[data-finder-return-season]').click();
 expect(new URL(page.url()).searchParams.get('guided')).toBe('1');
 expect(new URL(page.url()).searchParams.get('year')).toBe('2026');
 await expect(page.locator('[data-my-races-tab=season]')).toHaveAttribute('aria-selected','true');
});

test('direct recommendation save keeps following status and compact empty season for guests',async({page})=>{
 await setup(page);await page.goto('/moji-teki/?year=2027&guided=1');
 await page.locator('.mg-pref-nudge [data-smart-edit]').click();const d=page.locator('dialog[data-smart-preferences]');
 await d.locator('input[name=surface][value=trail]').check();await d.locator('button[type=submit]').click();
 const save=page.locator('[data-smart-save-race]').first();await expect(save).toBeVisible();await save.click();
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')||'{"races":[]}').races.map((r:any)=>r.status))).toEqual(['following']);
 await page.locator('[data-my-races-tab=season]').click();await expect(page.locator('.ms-first-season')).toBeVisible();await expect(page.locator('.ms-plus .ms-map,.ms-plus .ms-achievements,.ms-plus .ms-history')).toHaveCount(0);
 await expect(page.locator('[data-toggle-past-races]')).toBeVisible();
});

for(const [width,language] of [[390,'sl'],[1440,'en']] as const)test('release: discipline date, full-year goal choice and archive language continuity '+language,async({page})=>{
 await setup(page);await page.setViewportSize({width,height:900});const en=language==='en',path=en?'/en/my-races/':'/moji-teki/';
 const burja={...event(87,'2027-01-09','Tek z Burjo 2027','14.8;23.3;115.1','trail'),opombe_javne:'Program disciplin: Bora Ultra | 115.1 km | 2027-01-09 19:00; Family | 14.8 km | 2027-01-10 10:00; Half | 23.3 km | 2027-01-10 09:30; Half – rekreativno | 23.3 km | 2027-01-11 10:00'};
 const radenci={...event(999,'2027-05-15','Maraton treh src','42.2'),kraj:'Radenci'};
 await page.route(API+'/**',r=>r.fulfill({json:{data:new URL(r.request().url()).pathname==='/'?(new URL(r.request().url()).searchParams.get('year')==='2027'?[burja,radenci,...entries]:[older]):[]}}));
 await page.goto(path+'?year=2027&guided=1');await page.locator('[data-guided-plan]').click();await page.locator('[data-planner-action=guided-mode][data-key=short]').click();
 await page.locator('[data-sp-goal-search]').fill('Burjo');await page.locator('[name=goalKm]').selectOption('14.8');await page.locator('[data-sp-goal-form] button[type=submit]').click();
 await expect(page.locator('.sp-anchor time')).toHaveAttribute('datetime','2027-01-10');
 await page.locator('[data-planner-action=guided-step][data-key="2"]').click();await page.locator('[name=goalKm]').selectOption('23.3');await expect(page.locator('[name=goalCourse]')).toBeVisible();await page.locator('[name=goalCourse]').selectOption('2027-01-11|half – rekreativno');await page.locator('[data-sp-goal-form] button[type=submit]').click();await expect(page.locator('.sp-anchor time')).toHaveAttribute('datetime','2027-01-11');
 await page.locator('[data-planner-action=guided-step][data-key="2"]').click();await page.locator('[data-sp-goal-search]').fill('Radenci');await expect(page.locator('[name=quickGoal] option:not([hidden]):not([disabled])')).toHaveCount(1);
 await page.locator('[data-sp-goal-form] button[type=submit]').click();await expect(page.locator('.sp-anchor')).toContainText('Maraton treh src');
 await page.locator('[data-my-races-tab=season]').click();await page.locator('[data-my-season-year]').selectOption('2026');await expect(page.locator('[data-language-switch]').first()).toHaveAttribute('href',/year=2026/);
 if(width===390)await page.getByRole('button',{name:'Meni'}).click();await page.locator('[data-language-switch]:visible').first().click();await expect(page.locator('[data-my-season-year]')).toHaveValue('2026');
});

for(const [width,language] of [[390,'sl'],[1440,'sl'],[390,'en'],[1440,'en']] as const)test('single race-profile return, archive and language context '+language+' '+width,async({page})=>{
 await setup(page);await page.setViewportSize({width,height:900});const en=language==='en';
 const race={...event(257,'2026-11-08','Celjski mali maraton','6.2;11.1;14;21'),kraj:'Celje'};
 await page.route(API+'/**',r=>r.fulfill({json:{data:new URL(r.request().url()).pathname==='/'?(new URL(r.request().url()).searchParams.get('year')==='2027'?entries:[older,race]):[]}}));
 await page.addInitScript(()=>{if(!localStorage.getItem('stkSavedRacesV2'))localStorage.setItem('stkSavedRacesV2',JSON.stringify({version:2,races:[{version:2,eventId:'r000257',year:'2026',date:'2026-11-08',title:'Celjski mali maraton',status:'completed',completedKm:6.2}]}));});
 const profilePath=(en?'/en/races/':'/tek/')+'2026/r000257-celjski-mali-maraton/';
 const nextProfilePath=(en?'/tek/':'/en/races/')+'2026/r000257-celjski-mali-maraton/';
 const seasonPath=(en?'/en/my-races/':'/moji-teki/')+'?year=2026&view=season&guided=1';
 // Reproduce the actual user path, not only a direct URL.
 await page.goto(seasonPath);
 const title=page.locator('[data-ms-race][data-ms-key="2026:r000257"] h4 a');
 await expect(title).toBeVisible();await title.click();
 await expect(page).toHaveURL(new RegExp(profilePath));
 const back=page.locator('.event-detail-breadcrumb a');await expect(back).toHaveCount(1);
 await expect(back).toContainText(en?'Back to My season':/Nazaj (?:na|v) mojo sezono/i);
 await expect.poll(async()=>{const u=new URL((await back.getAttribute('href'))!,page.url());return [u.searchParams.get('year'),u.searchParams.get('view')];}).toEqual(['2026','season']);
 await back.click();await expect(page.locator('[data-my-season-year]')).toHaveValue('2026');
 // Direct explicit source and language switches must also keep the exact year.
 await page.goto(profilePath+'?guided=1&from_season=2026');
 await expect(back).toHaveCount(1);await expect(back).toHaveAttribute('href',/year=2026.*view=season/);
 await expect(page.locator('.event-detail-language-switch a')).toHaveCount(0);
 const menuLanguage=page.locator('#site-navigation [data-language-switch]');
 if(!(await menuLanguage.isVisible()))await page.locator('.nav-toggle').click();
 const expectedLanguageHref=nextProfilePath+'?guided=1&from_season=2026';
 await expect(menuLanguage).toHaveAttribute('href',expectedLanguageHref);
 await expect(page.locator('.footer-meta-links a[lang]')).toHaveAttribute('href',expectedLanguageHref);
 await menuLanguage.click();
 await expect(page).toHaveURL(new RegExp(nextProfilePath+'\\?guided=1&from_season=2026'));
 await expect(back).toHaveCount(1);await expect(back).toContainText(en?'Nazaj v Mojo sezono':'Back to My season');await back.click();await expect(page.locator('[data-my-season-year]')).toHaveValue('2026');
 // Direct plan links get a single correct fallback. Finder-derived links retain
 // their validated filter context rather than offering a competing return.
 await page.goto(profilePath+'?guided=1&from_plan=2026');
 await expect(back).toHaveCount(1);await expect(back).toContainText(en?'Back to My plan':'Nazaj v Moj načrt');
 await expect(back).toHaveAttribute('href',/year=2026&guided=1$/);
 const finder=(en?'/en/find-races/':'/iskalnik-tekov/')+'?year=2026&q=Celje&results=1&from_plan=2027&guided=1';
 await page.goto(profilePath+'?from='+encodeURIComponent(finder)+'&from_plan=2027&guided=1');
 await expect(back).toHaveCount(1);await expect(back).toHaveAttribute('href',/year=2026.*q=Celje.*results=1.*from_plan=2027/);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});


for(const [width,language] of [[390,'sl'],[1440,'en']] as const)test('post-release: matched course date, valid goal navigation and save direction '+language,async({page})=>{
 await setup(page);await page.setViewportSize({width,height:844});const en=language==='en',path=en?'/en/my-races/':'/moji-teki/';
 const burja={...event(87,'2027-01-09','Tek z Burjo 2027','5.5;115.1','trail'),opombe_javne:'Program disciplin: Bora Ultra | 115.1 km | 2027-01-09 19:00; Borin | 5.5 km | 2027-01-10 predvidoma 10:00'};
 const closed={...event(43,'2027-03-19','Markoton Backyard Ultra','6.7','trail'),opombe_javne:'Backyard ultra: 6,7 km na krog. Splošne prijave so zaprte. Udeležba je možna le na povabilo organizatorja.\nProgram disciplin: Krog na uro | 6.7 km | 2027-03-19 18:00'};
 await page.route(API+'/**',r=>r.fulfill({json:{data:new URL(r.request().url()).pathname==='/'?(new URL(r.request().url()).searchParams.get('year')==='2027'?[burja,closed,...entries]:[older]):[]}}));
 await page.goto(path+'?year=2027&guided=1');
 await page.locator('[data-smart-edit]').first().click();const d=page.locator('dialog[data-smart-preferences]');await d.locator('input[name=surface][value=trail]').check();await d.locator('input[name=distance][value=over-5-to-10]').check();await d.locator('button[type=submit]').click();
 const recommended=page.locator('[data-guided-smart] .mr-recommendations li').filter({hasText:'Tek z Burjo'});
 await expect(recommended).toContainText(en?'10 January':'10. 1.');await expect(recommended).not.toContainText(en?'9 January':'9. 1.');
 await expect(page.locator('[data-guided-smart] .mr-recommendations')).not.toContainText('Markoton Backyard Ultra');
 await page.locator('[data-guided-plan]').click();await page.locator('[data-planner-action=guided-mode][data-key=short]').click();await page.locator('[data-sp-goal-search]').fill('zzzzxyz');
 await expect(page.locator('[data-sp-goal-empty]')).toBeVisible();await expect(page.locator('[data-sp-goal-form] button[type=submit]')).toBeDisabled();
 await page.locator('[data-sp-goal-search]').fill('May Goal');await expect(page.locator('[data-sp-goal-form] button[type=submit]')).toBeDisabled();await page.locator('[name=goalKm]').selectOption('10');await page.locator('[data-sp-goal-form] button[type=submit]').click();
 const back=await page.locator('.sp-save > button').first().boundingBox(),next=await page.locator('.sp-save > button').nth(1).boundingBox();
 expect(back!.x).toBeLessThan(next!.x);expect(back!.y).toBeCloseTo(next!.y,0);
 await expect(page.locator('.sp-race').filter({hasText:'Markoton Backyard Ultra'})).toHaveCount(0);
});

for(const [width,language] of [[390,'sl'],[1440,'en']] as const)test('registered multi-distance race exposes one direct discipline choice '+language,async({page})=>{
 await setup(page);await page.setViewportSize({width,height:900});
 const multiday={...entries[2],opombe_javne:'Program disciplin: Short | 10 km | 2027-05-15 09:00; Half | 21.1 km | 2027-05-16 09:00; Full | 42.2 km | 2027-05-16 08:00'};
 await page.route(API+'/**',r=>r.fulfill({json:{data:new URL(r.request().url()).pathname==='/'?(new URL(r.request().url()).searchParams.get('year')==='2027'?[multiday]:[older]):[]}}));
 await page.addInitScript(()=>localStorage.setItem('stkSavedRacesV2',JSON.stringify({version:2,races:[{version:2,eventId:'r000403',year:'2027',date:'2027-05-15',title:'May Goal',status:'registered'}]})));
 await page.goto((language==='en'?'/en/my-races/':'/moji-teki/')+'?year=2027&guided=1');
 const card=page.locator('article[data-key="2027:r000403"]'),select=card.locator('[data-guided-course]');
 await expect(select).toBeVisible();
 await expect(card.locator('[data-race-day-choice],[data-mr-calendar-choice]')).toHaveCount(0);
 const option=select.locator('option').filter({hasText:'21'}).first();
 const value=await option.getAttribute('value')||'';
 await select.selectOption(value);
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races[0].plannedKm)).toBe(21.1);
 await expect(card.locator('[data-guided-course]')).toHaveValue(value);
});

for(const [language,width] of [['sl',390],['en',1440]] as const)test('existing goal is shown, can be removed without deleting saved race, and header filters navigate '+language,async({page})=>{
 await setup(page);await page.setViewportSize({width,height:900});
 const en=language==='en',path=en?'/en/my-races/':'/moji-teki/';
 await page.addInitScript(()=>localStorage.setItem('stkSavedRacesV2',JSON.stringify({version:2,races:[{version:2,eventId:'r000403',year:'2027',date:'2027-05-15',title:'May Goal',status:'planning',plannedKm:10,seasonGoal:true},{version:2,eventId:'r000402',year:'2027',date:'2027-04-17',title:'April Race',status:'following'},{version:2,eventId:'r000111',year:'2026',date:'2026-09-10',title:'Past Test Run',status:'completed',completedKm:5,completedTimeSeconds:1500}]})));
 await page.goto(path+'?year=2027&guided=1');
 await expect(page.locator('.mg-race-goal')).toHaveCount(1);
 await page.locator('[data-mg-header-filter=planning]').click();
 await expect(page.locator('[data-my-races-status-filter=planning]')).toHaveAttribute('aria-pressed','true');
 await page.locator('[data-my-races-tab=season]').click();
 await expect(page.locator('.ms-main-race')).toContainText('May Goal');
 await expect(page.locator('.ms-main-race')).toContainText('10');
 await page.locator('[data-my-races-tab=planner]').click();
 await expect(page.locator('[data-planner-saved-goal]')).toContainText('May Goal');
 await page.locator('[data-planner-action=continue-goal]').click();
 await expect(page.locator('[name=goalKm]')).toHaveValue('10');
 page.once('dialog',d=>d.accept());await page.locator('[data-planner-action=clear-goal]').click();
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races.find((r:any)=>r.eventId==='r000403')?.seasonGoal??false)).toBe(false);
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races);
 expect(saved.length).toBe(3);expect(saved.find((r:any)=>r.eventId==='r000111').completedTimeSeconds).toBe(1500);
 expect(saved.find((r:any)=>r.eventId==='r000403').plannedKm).toBe(10);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});
