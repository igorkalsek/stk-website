import { test, expect, type Page } from '@playwright/test';
import {readFileSync} from 'node:fs';
type Fixture={data:{row:number;datum:string;naziv_prireditve:string}[]};
const current:Fixture=JSON.parse(readFileSync(new URL('../fixtures/race-day/public-2027.json',import.meta.url),'utf8'));
const archived:Fixture=JSON.parse(readFileSync(new URL('../fixtures/race-day/public-2026.json',import.meta.url),'utf8'));
async function setup(page:Page,row:number,today:string,year='2027',extras:Record<string,unknown>={}){
 const data=year==='2026'?archived.data:current.data;
 const race=data.find(x=>x.row===row)!;
 const analytics:any[]=[];
 await page.clock.setFixedTime(new Date(today+'T12:00:00+01:00'));
 await page.route('https://stk-master-api.igor-kalsek.workers.dev/**',async route=>{
  const url=new URL(route.request().url());
  return route.fulfill({json:url.pathname==='/'?(url.searchParams.get('year')==='2027'?current.data:archived.data):{data:[]}});
 });
 await page.route('https://script.google.com/**',async route=>{try{analytics.push(JSON.parse(route.request().postData()||'null'))}catch{};await route.fulfill({status:204,body:''});});
 await page.addInitScript(({race,year,row,extras})=>{
  Object.defineProperty(navigator,'sendBeacon',{value:undefined,configurable:true});
  if(sessionStorage.getItem('rd-test'))return;
  localStorage.clear();
  localStorage.setItem('stkSavedRacesV2',JSON.stringify({version:2,races:[{version:2,eventId:'r'+String(row).padStart(6,'0'),year,date:race.datum,title:race.naziv_prireditve,status:'registered',...extras}]}));
  sessionStorage.setItem('rd-test','1');
 },{race,year,row,extras});
 return analytics;
}
test('mobile: verified start, correct map and existing click tracking',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 const analytics=await setup(page,22,'2027-03-19','2027',{plannedKm:10.4});
 await page.goto('/moji-teki/#race-day');
 const panel=page.locator('.rd-panel');await expect(panel).toBeVisible();
 await expect(panel.locator('.rd-time')).toHaveText('11:00');
 const map=panel.getByRole('link',{name:'Navigacija do štarta'});
 await expect(map).toHaveAttribute('href',/45\.7061058/);
 await expect(map).toHaveAttribute('data-analytics-placement','my_races');
 await expect(map).toHaveAttribute('data-analytics-link-type','map_click');
 await page.locator('.is-race-day').screenshot({path:test.info().outputPath('race-day-mobile.png')});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
 await map.evaluate(a=>a.addEventListener('click',e=>e.preventDefault(),{once:true}));
 await map.click();
 // Local test only: the production analytics endpoint is intercepted.
 await expect.poll(()=>analytics.some(x=>x?.event_type==='external_link_clicked'&&x?.action_type==='map_click'&&x?.placement==='my_races'&&x?.event_id==='R000022')).toBeTruthy();
});
test('English desktop: chosen wave survives reload and first festival day',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await setup(page,8,'2027-04-23');
 await page.goto('/en/my-races/');
 const panel=page.locator('.rd-panel');await expect(panel).toBeVisible();
 await expect(panel.locator('.rd-time-unknown')).toBeVisible();
 await panel.locator('[data-race-day-choice]').selectOption('2027-04-25|legionar – drugi val');
 await expect(panel.locator('.rd-time')).toHaveText('07:30');
 await expect(panel.getByRole('link',{name:/GPX/})).toHaveAttribute('href',/legionar-30-km\.zip$/);
 await page.clock.setFixedTime(new Date('2027-04-24T12:00:00+02:00'));
 await page.reload();
 await expect(panel.locator('.rd-time')).toHaveText('07:30');
 await expect(panel.locator('.rd-countdown')).toHaveText('Tomorrow');
 await page.locator('.is-race-day [data-my-race-status-select]').selectOption('planning');
 await expect(panel.locator('.rd-time')).toHaveText('07:30');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races[0].date)).toBe('2027-04-23');
 await expect(page.locator('[data-my-plan-summary]')).toContainText('Planned: 1');
 await page.screenshot({path:test.info().outputPath('race-day-desktop.png')});
});
test('unknown start: no exact navigation is promised',async({page})=>{
 await setup(page,4,'2027-03-04');
 await page.goto('/moji-teki/');
 const panel=page.locator('.rd-panel');await expect(panel.locator('.rd-time-unknown')).toHaveText('Ni potrjena');
 await expect(panel.getByRole('link',{name:'Navigacija do štarta'})).toHaveCount(0);
});
test('archived results and personal time stay local',async({page})=>{
 const analytics=await setup(page,48,'2026-03-25','2026',{status:'completed',completedKm:10.4});
 await page.goto('/moji-teki/?view=season&year=2026');
 const container=page.locator('[data-my-races-panel="season"]');
 const editor=container.locator('.rd-completed-time').first();
 await expect(editor).toBeVisible();
 await expect(container.locator('a[data-analytics-link-type=official_results_click]').first()).toHaveAttribute('href',/IDtekme=6885/);
 await editor.locator('summary').click();
 await editor.locator('input').fill('01:45:00');
 await editor.locator('button').click();
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')!).races[0].completedTimeSeconds)).toBe(6300);
 await page.reload();await expect(editor.locator('summary')).toContainText('01:45:00');
 expect(JSON.stringify(analytics)).not.toContain('01:45:00');
});

test('nearby save tip links to the exact saved race without another pop-up',async({page})=>{
 await setup(page,22,'2027-03-19');
 await page.goto('/tek/2027/r000022-mali-kraski-maraton-2027/');
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('stk:feature-discovery-hint',{detail:{kind:'saved',race:{year:'2027',eventId:'r000022',date:'2027-03-21'}}})));
 const hint=page.locator('[data-feature-action-hint]');await expect(hint).toBeVisible();
 await expect(hint.locator('[data-feature-hint-link]')).toHaveAttribute('href','/moji-teki/#my-race-2027-r000022');
 await hint.locator('[data-feature-hint-link]').click();
 await expect(page.locator('#my-race-2027-r000022')).toBeVisible();
});
test('today takes priority over a festival wave tomorrow in plan and home',async({page})=>{
 await setup(page,8,'2027-04-24','2027',{raceDayChoice:'2027-04-25|legionar – drugi val'});
 const today={row:77,datum:'2027-04-24',naziv_prireditve:'Test race today',kraj:'Ljubljana',regija:'Osrednjeslovenska',razdalje_km:'10',cas_zacetka:'08:00',status_dogodka:'potrjeno',vidno_v_javnem_koledarju:'DA'};
 await page.route('https://stk-master-api.igor-kalsek.workers.dev/**',async route=>{
  const u=new URL(route.request().url());await route.fulfill({json:u.pathname==='/'?[...current.data,today]:{data:[]}});
 });
 await page.goto('/moji-teki/');
 await expect(page.locator('.rd-panel')).toBeVisible();
 await page.evaluate(()=>{const state=JSON.parse(localStorage.getItem('stkSavedRacesV2')!);state.races.push({version:2,eventId:'r000077',year:'2027',date:'2027-04-24',title:'Test race today',status:'registered'});localStorage.setItem('stkSavedRacesV2',JSON.stringify(state));});
 await page.reload();
 await expect(page.locator('.is-race-day')).toContainText('Test race today');
 await page.goto('/');
 await expect(page.locator('.my-stk-next-card')).toContainText('Test race today');
 await expect(page.locator('.my-stk-next-card')).toContainText('Danes');
});
