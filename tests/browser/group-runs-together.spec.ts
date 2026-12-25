import { test, expect } from '@playwright/test';
const API = 'https://stk-master-api.igor-kalsek.workers.dev';
const reg = [
  {row:2,naziv:'Ljubljana Run Club',kraj:'Ljubljana',regija:'Osrednjeslovenska',tip:'skupinski tek',udelezba:'Brezplačno',termin:'torek in sobota; aktualna ura in lokacija po objavi organizatorja',povezava:'https://example.com/lj'},
  {row:3,naziv:'UTVV – pripravljalne ture',kraj:'Vipavska dolina',regija:'Goriška',tip:'trail runda',udelezba:'Ni jasno',termin:'Sezona oktober 2026–marec 2027; termini po koledarju organizatorja.',povezava:'https://example.com/vv'},
  {row:4,naziv:'AK S12R – Zimska tekaška runda',kraj:'Kranj',regija:'Gorenjska',tip:'skupinski tek',udelezba:'Brezplačno',termin:'Nedelje ob 8:00; sezona 15. 11. 2026–8. 2. 2027.',povezava:'https://example.com/kr'}
];
const event=(row:number,naziv:string,termin:string,extra={})=>({...reg[0], row,naziv,termin,tip:'enkratni skupinski tek',kraj:'Sora',opombe:'Zbor pri cerkvi. || EN: Meet by the church.',...extra});
const rows=[...reg,event(5,'Old social run','2026-12-23'),event(6,'Operation Potica','2026-12-26 08:45'),event(7,'Today run','2026-12-24'),event(8,'UTVV January','2027-01-23 09:00'),event(9,'UTVV March','2027-03-27'),event(10,'Invalid run','2027-02-30'),event(11,'Bad link','2027-01-01',{povezava:'javascript:alert(1)'})];
for(const lang of ['sl','en']) for(const width of [320,390,1440]){
 test(`group together ${lang} ${width}: dates, groups, destination and accessibility`,async({page,context})=>{
  await page.setViewportSize({width,height:900});
  await page.clock.setFixedTime(new Date('2026-12-24T11:00:00Z'));
  await page.addInitScript(()=>localStorage.setItem('stkAnalyticsOptOut','true'));
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.hostname==='127.0.0.1')return route.continue();
   if(url.href.startsWith(API+'/group-runs'))return route.fulfill({json:{ok:true,row_count:rows.length,data:rows}});
   return route.abort();
  });
  await page.goto(lang==='sl'?'/skupinski-teki/':'/en/group-runs/');
  await expect(page.locator('[data-group-destination] .group-destination-image span')).toHaveCount(0);
  await expect(page.locator('.group-image-sources')).toContainText(lang==='sl'?'simbolna AI podoba STK':'STK illustrative AI image');
  await expect(page.locator('h1')).toHaveText(lang==='sl'?'Tecimo skupaj.':'Run together.');
  await expect(page.locator('.group-upcoming-card')).toHaveCount(3);
  await expect(page.locator('.group-run-card')).toHaveCount(3);
  await expect(page.locator('.group-upcoming-card h3')).toHaveText(['Today run','Operation Potica','UTVV January']);
  await expect(page.locator('.group-upcoming-card').nth(1)).toContainText(lang==='sl'?'Zbor pri cerkvi.':'Meet by the church.');
  await page.locator('[data-group-upcoming-more]').click();
  await expect(page.locator('.group-upcoming-card')).toHaveCount(4);
  await expect(page.getByText('Old social run')).toHaveCount(0);
  await expect(page.getByText('Invalid run')).toHaveCount(0);
  await expect(page.getByText('Bad link')).toHaveCount(0);
  await page.locator('[data-group-destination="vipava"]').click();
  await expect(page.locator('.group-run-card')).toHaveCount(1);
  await expect(page.locator('.group-run-card')).toContainText('UTVV');
  await expect(page.locator('[data-group-directory-count]')).toContainText(lang==='sl'?'Vipavska dolina':'Vipava Valley');
  await expect(page).toHaveURL(/destination=vipava/);
  await page.reload();
  await expect(page.locator('.group-run-card')).toHaveCount(1);
  await expect(page.locator('.group-run-card')).toContainText('UTVV');
  await page.locator('[data-clear-filters]').click();
  expect(new URL(page.url()).searchParams.has('destination')).toBe(false);
  await expect(page.locator('.group-run-card')).toHaveCount(3);
  await page.locator('select[name="participation"]').selectOption('Brezplačno');
  await expect(page.locator('.group-run-card')).toHaveCount(2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
 });
}
test('expired events are absent, regular groups stay usable',async({page,context})=>{
 await page.clock.setFixedTime(new Date('2027-03-28T00:00:00+01:00'));
 await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():new URL(route.request().url()).pathname==='/group-runs'?route.fulfill({json:{ok:true,data:rows}}):route.abort());
 await page.goto('/skupinski-teki/');
 await expect(page.locator('.group-run-card')).toHaveCount(3);
 await expect(page.locator('.group-upcoming-card')).toHaveCount(0);
 await expect(page.locator('.group-upcoming-empty')).toBeVisible();
});
