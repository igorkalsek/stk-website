import { openProfileGroup } from './profile-disclosure-helpers';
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
  await openProfileGroup(page,'smart-more');
  await page.locator('.event-detail-organizer-tools > details > summary').press('Enter');
  await expect(page.locator('[data-confirmed-organizer-next]')).toBeVisible();
  await openProfileGroup(page,'smart-my');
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
 test(`Registration return saves only on explicit click: ${en} ${width}`,async({page})=>{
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
  await expect(page.locator('[data-feature-hint-save]')).toBeVisible();
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')||'{"races":[]}').races)).toHaveLength(0);
  const beforeScroll=await page.evaluate(()=>scrollY);
  await page.locator('[data-feature-hint-save]').click();
  await expect(page.locator('[data-feature-hint-link]')).toHaveAttribute('href',/plannerFrom=saved-race/);
  const items=await page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races);
  expect(items).toHaveLength(1);
  expect(items[0].status).toBe('following');
  expect(Math.abs(await page.evaluate(()=>scrollY)-beforeScroll)).toBeLessThan(3);
  await expect(page.locator('.event-detail-my-race-panel [data-race-status-control]')).toHaveValue('following');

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
for(const en of [false,true])for(const width of [390,1100,1440]){
 test(`Preference editor groups fit the sidebar at ${width}px, EN=${en}`,async({page})=>{
  await setup(page);
  await page.setViewportSize({width,height:900});
  await page.goto((en?'/en/find-races/':'/iskalnik-tekov/')+'?year=2027#finder-preferences');
  const panel=page.locator('#finder-preferences');
  await panel.locator('[data-edit-preferences]').click();
  const grid=panel.locator('.race-preferences-grid');
  await expect(grid).toBeVisible();
  const result=await grid.evaluate(node=>{
   const groups=[...node.querySelectorAll('fieldset')].map(e=>e.getBoundingClientRect());
   return {stacked:groups.every((g,i)=>i===0||g.top>=groups[i-1].bottom), labels:[...node.querySelectorAll('label:has([data-preference-distance]) span')].map(e=>({width:e.clientWidth,scroll:e.scrollWidth,height:e.getBoundingClientRect().height,lineHeight:parseFloat(getComputedStyle(e).lineHeight)}))};
  });
  expect(result.stacked).toBe(true);
  for(const label of result.labels){expect(label.scroll).toBeLessThanOrEqual(label.width+1);expect(label.height).toBeLessThanOrEqual(label.lineHeight+2);}
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 });
}

test('race-specific tips repeat for different editions, not for the same edition', async({page})=>{
 await setup(page);
 await page.goto('/tek/2027/r000008-utvv-i-feel-slovenia-2027/');
 const hint=page.locator('[data-feature-action-hint]');
 for(const kind of ['registration-return','saved']){
  const emit=async(eventId:string,date:string)=>page.evaluate(({kind,eventId,date})=>window.dispatchEvent(new CustomEvent('stk:feature-discovery-hint',{detail:{kind,race:{year:'2027',eventId,date}}})),{kind,eventId,date});
  await emit('r000008','2027-04-23');
  await expect(hint).toBeVisible();
  await hint.locator('[data-feature-hint-dismiss]').click();
  await emit('r000008','2027-04-23');
  await expect(hint).toBeHidden();
  await emit('r000009','2027-05-22');
  await expect(hint).toBeVisible();
  await hint.locator('[data-feature-hint-dismiss]').click();
 }
});
test('failed direct save does not claim success or change profile state', async({page})=>{
 await setup(page);
 await page.goto('/tek/2027/r000008-utvv-i-feel-slovenia-2027/');
 const link=page.locator('a[data-analytics-link-type="prijava"][data-analytics-placement="race_detail"]').first();
 await link.evaluate(node=>node.addEventListener('click',event=>event.preventDefault()));
 await link.click();
 await page.evaluate(()=>{window.dispatchEvent(new Event('blur'));window.dispatchEvent(new Event('focus'));});
 await expect(page.locator('[data-feature-hint-save]')).toBeVisible();
 await page.evaluate(()=>{const original=Storage.prototype.setItem; Storage.prototype.setItem=function(key,value){if(key==='stkSavedRacesV2')throw Error('test storage failure');return original.call(this,key,value);};});
 await page.locator('[data-feature-hint-save]').click();
 await expect(page.locator('[data-feature-hint-message]')).toContainText('Shranjevanje ni uspelo');
 await expect(page.locator('[data-feature-hint-save]')).toBeVisible();
 await expect(page.locator('.event-detail-my-race-panel [data-race-status-control]')).toHaveValue('');
});

test('a different explicit saved-race action replaces—not stacks—the current tip',async({page})=>{
 await setup(page);
 await page.goto('/iskalnik-tekov/?year=2027');
 const emit=async(eventId:string,date:string)=>page.evaluate(({eventId,date})=>window.dispatchEvent(new CustomEvent('stk:feature-discovery-hint',{detail:{kind:'saved',race:{year:'2027',eventId,date}}})),{eventId,date});
 await emit('r000008','2027-04-23');
 await expect(page.locator('[data-feature-hint-link]')).toHaveAttribute('href',/goal=r000008/);
 await emit('r000009','2027-05-22');
 await expect(page.locator('[data-feature-action-hint]:visible')).toHaveCount(1);
 await expect(page.locator('[data-feature-hint-link]')).toHaveAttribute('href',/goal=r000009/);
});
