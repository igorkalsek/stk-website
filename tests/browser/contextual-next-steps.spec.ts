import { expect, test, type Page } from '@playwright/test';

const API='https://stk-master-api.igor-kalsek.workers.dev';
const date='2027-04-23';
const row={row:'8',datum:date,naziv_prireditve:'UTVV I Feel Slovenia 2027',kraj:'Ajdovščina',regija:'Goriška',tip_podlage:'trail',razdalje_km:'10;20;100',status_dogodka:'potrjeno',vidno_v_javnem_koledarju:'DA'};
const other={...row,row:'9',datum:'2027-05-22',naziv_prireditve:'Existing Goal',razdalje_km:'10'};
async function setup(page:Page, verified=false) {
  await page.clock.setFixedTime(new Date('2026-12-24T08:00:00+01:00'));
  await page.addInitScript(()=>localStorage.setItem('stkAnalyticsOptOut','true'));
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.hostname==='127.0.0.1'&&route.request().method()==='GET')return route.continue();
    if(url.origin===API&&url.pathname==='/')return route.fulfill({json:{data:[row,other]}});
    if(url.origin===API&&url.pathname==='/organizer-confirmations')return route.fulfill({json:{ok:true,type:'organizer_confirmations',year:'2027',events:verified?[{event_id:'R000008',data_confirmed:true}]:[]}});
    if(url.origin===API)return route.fulfill({json:{data:[]}});
    return route.abort();
  });
}

for(const en of [false,true])for(const width of [390,1440]){
 test(`Saved profile to verified draft without changing existing saved status: ${en} ${width}`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await setup(page,true);
  await page.goto(`${en?'/en/races':'/tek'}/2027/r000008-utvv-i-feel-slovenia-2027/`);
  const control=page.locator('.event-detail-my-race-panel [data-race-status-control]');
  const path=page.locator('[data-plan-around-race]');
  await expect(path).toBeHidden();
  await expect(page.locator('[data-confirmed-organizer-next]')).toBeVisible();
  await control.selectOption('following');
  await expect(path).toBeVisible();
  await expect(page.locator('[data-feature-action-hint]')).toBeVisible();
  await expect(path).toHaveAttribute('href',/plannerFrom=saved-race/);
  const saved=await page.evaluate(()=>localStorage.getItem('stkSavedRacesV2'));
  const identity=JSON.parse(saved!).races[0];
  expect(identity.eventId).toBe('r000008');
  expect(identity.date).toBe(date);
  await path.click();
  await expect(page.locator('[data-sp-heading]')).toBeVisible();
  await expect(page.locator('.sp-quick-goal summary')).toContainText('UTVV');
  expect(await page.evaluate(()=>localStorage.getItem('stkSavedRacesV2'))).toBe(saved);
  expect(await page.evaluate(()=>localStorage.getItem('stkSeasonPlannerV1'))).toBeNull();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 });
 test(`Registration return remains non-blocking and does not save: ${en} ${width}`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await setup(page);
  await page.goto(`${en?'/en/races':'/tek'}/2027/r000008-utvv-i-feel-slovenia-2027/`);
  await expect(page.locator('[data-confirmed-organizer-next]')).toBeHidden();
  const link=page.locator('a[data-analytics-link-type="prijava"][data-analytics-placement="race_detail"]').first();
  await expect(link).toBeVisible();
  // Isolate actual outbound navigation; simulate distinct browser departure and return.
  await link.evaluate(node=>node.addEventListener('click',event=>event.preventDefault()));
  await link.click();
  await expect(page.locator('[data-feature-action-hint]')).toBeHidden();
  await page.evaluate(()=>{window.dispatchEvent(new Event('blur'));window.dispatchEvent(new Event('focus'));});
  await expect(page.locator('[data-feature-action-hint]')).toBeVisible();
  await expect(page.locator('[data-feature-hint-link]')).toHaveAttribute('href','#race-my-tools-title');
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')||'{"races":[]}').races)).toHaveLength(0);
 });
}
test('Finder preferences appear only after explicit filter and remain unsaved until confirmed',async({page})=>{
 await setup(page);
 await page.goto('/iskalnik-tekov/?year=2027');
 const region=page.locator('[data-filter="region"]');
 await expect(region).toBeEnabled();
 await region.selectOption('Goriška');
 await expect(page.locator('[data-feature-action-hint]')).toBeVisible();
 await page.locator('[data-feature-hint-link]').click();
 await expect(page.locator('[data-preferences-form]')).toBeVisible();
 await expect(page.locator('[data-preference-region][value="Goriška"]')).toBeChecked();
 expect(await page.evaluate(()=>localStorage.getItem('stkRacePreferencesV1'))).toBeNull();
});

test('saved-card entry preserves an existing locked goal',async({page})=>{
 await setup(page);
 await page.addInitScript(()=>{
  const races=[{version:2,eventId:'r000008',year:'2027',date:'2027-04-23',title:'UTVV I Feel Slovenia 2027',status:'following'},{version:2,eventId:'r000009',year:'2027',date:'2027-05-22',title:'Existing Goal',status:'registered',seasonGoal:true,plannedKm:10}];
  if(!localStorage.getItem('stkSavedRacesV2'))localStorage.setItem('stkSavedRacesV2',JSON.stringify({version:2,races}));
  if(!localStorage.getItem('stkSeasonPlannerV1'))localStorage.setItem('stkSeasonPlannerV1',JSON.stringify({v:1,pref:{year:'2027',from:3,to:6,surface:'',region:'',bucket:'all',maxKm:0,gap:14,monthly:true,mode:'short',family:false,query:''},anchor:'2027:r000009',picks:[{key:'2027:r000009',title:'Existing Goal',date:'2027-05-22',km:10}]}));
 });
 await page.goto('/moji-teki/');
 const card=page.locator('.my-race-card').filter({hasText:'UTVV'});
 await expect(card).toBeVisible();
 const before=await page.evaluate(()=>[localStorage.getItem('stkSavedRacesV2'),localStorage.getItem('stkSeasonPlannerV1')]);
 await card.getByRole('link',{name:'Načrtujte okoli tega teka'}).click();
 await expect(page.locator('.sp-quick-goal summary')).toContainText('Existing Goal');
 await expect(page.getByText('Obstoječi glavni tek je ohranjen.',{exact:false})).toBeVisible();
 expect(await page.evaluate(()=>[localStorage.getItem('stkSavedRacesV2'),localStorage.getItem('stkSeasonPlannerV1')])).toEqual(before);
});

test('a stale saved-race URL does not select an unverified edition',async({page})=>{
 await setup(page);
 await page.goto('/moji-teki/?view=planner&plannerFrom=saved-race&year=2027&goal=r000008&goalDate=2027-04-22');
 await expect(page.locator('[data-sp-heading]')).toBeVisible();
 await expect(page.locator('.sp-quick-goal summary')).not.toContainText('Glavni tek: UTVV');
 expect(await page.evaluate(()=>localStorage.getItem('stkSeasonPlannerV1'))).toBeNull();
});
