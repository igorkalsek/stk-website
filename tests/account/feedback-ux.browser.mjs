import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {setup} from './feedback-fixture.mjs';
import {FEEDBACK_ADMIN_NOTICE_VERSION,FEEDBACK_FUTURE_USE_VERSION} from '../../.cache/account-test/src/feedback/contract.js';
const origin='https://tekaski-koledar.si',root=resolve(process.env.STK_TEST_DIST||'dist');
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const browser=await chromium.launch({channel:process.env.STK_TEST_CHROME==='1'?'chrome':undefined,headless:true});
const out=process.env.STK_TEST_SCREENSHOTS;if(out)await mkdir(out,{recursive:true});
try{for(const [lang,width,height,details] of [['sl',375,667,true],['en',375,667,true],['sl',390,844,true],['en',1440,900,false],['en',320,700,true],['sl',1440,900,false]]){
 const t=setup(),en=lang==='en',path=en?'/en/my-races/':'/moji-teki/';
 const other={year:2026,row:111,date:'2026-09-10',title:'Synthetic second race',place:'Celje',region:'Savinjska'};if(details)t.enroll('demoD','snap4',other);
 const race2={version:2,eventId:'r000111',year:'2026',date:other.date,title:other.title,status:'completed',completedKm:5};
 const race={version:2,eventId:'r000257',year:'2026',date:t.past.date,title:t.past.title,status:'completed',completedKm:6.2,completedTimeSeconds:1500};
 t.db.exec(await readFile(new URL('../../src/server/feedback/schema-feedback-admin.sql',import.meta.url),'utf8'));
 t.db.exec(await readFile(new URL('../../src/server/feedback/schema-feedback-ux.sql',import.meta.url),'utf8'));
 Object.assign(t.env,{STK_FEEDBACK_ADMIN_SCHEMA_READY:'true',STK_FEEDBACK_ADMIN_POLICY_APPROVED:FEEDBACK_ADMIN_NOTICE_VERSION,STK_FEEDBACK_UX_SCHEMA_READY:'true',STK_FEEDBACK_UX_POLICY_APPROVED:FEEDBACK_FUTURE_USE_VERSION,STK_FEEDBACK_SUMMARIES:'false'});
 const ctx=await browser.newContext({viewport:{width,height},hasTouch:width<500,isMobile:width<500});const page=await ctx.newPage(),errors=[];page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));await page.clock.setFixedTime(new Date(t.now*1000));
 await page.addInitScript(()=>localStorage.setItem('stkAnalyticsOptOut','true'));
 const jar=new Map(),id=await t.login(jar,'quick-browser-'+lang+'-'+width);assert.equal((await t.request(jar,'sync',{context:id,revision:0,data:{races:details?[race,race2]:[race],snapshots:[]}})).status,200);
 await ctx.addCookies([...jar].map(([name,value])=>({name,value,url:origin,secure:true,httpOnly:name!=='__Host-stk-runner-hint',sameSite:'Lax'})));
 let ownerUnavailable=false;
 await ctx.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url());
  if(url.hostname==='stk-master-api.igor-kalsek.workers.dev')return r.fulfill({json:{data:url.pathname==='/'&&(url.searchParams.get('year')||'2026')==='2026'?[{row:'257',datum:t.past.date,naziv_prireditve:t.past.title,kraj:t.past.place,regija:t.past.region,tip_podlage:'cesta',razdalje_km:'6.2;10',status_dogodka:'potrjeno',vidno_v_javnem_koledarju:'DA'},...(details?[{row:'111',datum:other.date,naziv_prireditve:other.title,kraj:other.place,regija:other.region,tip_podlage:'cesta',razdalje_km:'5',status_dogodka:'potrjeno',vidno_v_javnem_koledarju:'DA'}]:[])]:[]}});
  if(url.origin!==origin)return r.abort();
  if(url.pathname==='/api/runner-account'){
   if(ownerUnavailable&&url.searchParams.get('action')==='feedback-mine')return r.fulfill({status:503,json:{ok:false}});
   const headers=new Headers(await req.allHeaders());headers.set('CF-Connecting-IP','192.0.2.10');
   const response=await t.route(new Request(url,{method:req.method(),headers,...(req.method()==='POST'?{body:req.postData()}: {})}),t.env);
   return r.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  }
  if(url.pathname.startsWith('/api/'))return r.fulfill({status:404});
  try{const p=resolve(root,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));if(!p.startsWith(root+'/'))return r.abort();return r.fulfill({contentType:types[extname(p)]||'application/octet-stream',body:await readFile(p)});}catch{return r.fulfill({status:404});}
 });
 try{
  await page.goto(origin+path+'?year=2027&guided=1');const card=page.locator('[data-feedback-pending]');await card.waitFor();assert((await card.innerText()).includes(details?(en?'2 completed races':'2 opravljena teka'):(en?'1 completed race':'en opravljen tek')));
  if(out)await page.screenshot({path:resolve(out,lang+'-'+width+'-pending.png')});
  const review=page.locator('[data-feedback-discovery=my-races] [data-feedback-discovery-link]');await review.waitFor({state:'hidden'});assert.equal(await review.getAttribute('href'),(en?'/en/find-races/':'/iskalnik-tekov/')+'?year=2026&feedback=1'); // Pending card is the only primary invitation.
  await card.getByRole('button').click();const modal=page.locator('dialog.stk-feedback-form[open]');await modal.waitFor();assert.equal(await modal.locator('.stk-feedback-chip').count(),16);assert.equal(await modal.locator('details').count(),0);assert.equal(await modal.locator('input[type=checkbox]').count(),0);
  if(width===375){const geometry=await modal.evaluate(e=>{const second=e.querySelectorAll('.stk-feedback-topics legend')[1].getBoundingClientRect(), footer=e.querySelector('.stk-feedback-submit-footer').getBoundingClientRect(), dialog=e.getBoundingClientRect(), notice=e.querySelector('.stk-feedback-inline-notice').getBoundingClientRect();return{second:second.bottom,footer:footer.top,dialog:dialog.bottom,notice:notice.bottom,first:e.querySelector('.stk-feedback-topics').getBoundingClientRect().top,hit:[...e.querySelectorAll('.stk-feedback-chip')].every(x=>x.getBoundingClientRect().height>=44)}});assert(geometry.second<=Math.min(geometry.footer,geometry.dialog),'Second question must be immediately visible: '+JSON.stringify(geometry));assert(geometry.hit);assert(geometry.notice<=geometry.first);}
  const submit=modal.getByRole('button',{name:en?'Submit feedback and agree':'Oddajte mnenje in se strinjajte'});assert(await submit.isDisabled());
  await modal.locator('label:has(input[value=yes])').click();assert(await submit.isEnabled());
  if(details){await modal.locator('.stk-feedback-topics').first().getByRole('button').first().click();await modal.locator('.stk-feedback-topics').last().getByRole('button').nth(3).click();}
  assert(await modal.evaluate(e=>e.scrollWidth<=e.clientWidth+2));if(out)await page.screenshot({path:resolve(out,lang+'-'+width+'-quick.png')});
  await submit.click();await modal.waitFor({state:'detached'});if(details){await card.getByText(en?'You have 1 completed race awaiting feedback. Help improve future races in a few taps.':'Za en opravljen tek še niste delili mnenja. Pomagajte izboljšati prihodnje prireditve.').waitFor();await card.getByRole('button').click();await modal.waitFor();await modal.locator('label:has(input[value=yes])').click();await submit.click();await modal.waitFor({state:'detached'});}await card.waitFor({state:'hidden'});await review.waitFor();assert.equal(await review.getAttribute('href'),(en?'/en/find-races/':'/iskalnik-tekov/')+'?year=2026&feedback=1');
  const row=t.db.prepare('select future_use,strength_detail,improve_detail from feedback_entry where edition_uid=?').get('demoA');assert.equal(row.future_use,FEEDBACK_FUTURE_USE_VERSION);assert.equal(row.strength_detail,details?'value':null);assert.equal(row.improve_detail,details?'safety':null);
  const data=(await(await t.request(jar,'data')).json()).data;assert.equal(data.races[0].completedTimeSeconds,1500);
  await page.reload();await page.locator('[data-feedback-own]').waitFor();assert(await card.isHidden());const ownShortcut=page.locator('[data-feedback-discovery=my-races] [data-feedback-manage-shortcut]');await ownShortcut.waitFor();assert.equal(new URL(await ownShortcut.getAttribute('href'),origin).hash,'#my-feedback');
  ownerUnavailable=true;await page.reload();await page.waitForTimeout(1000);assert(await card.isHidden());ownerUnavailable=false;
  assert.deepEqual(errors,[]);console.log('PASS quick form and pending archive',lang,width,details?'themes':'minimum answer','private, no change to achievement');
 }finally{await ctx.close();t.db.close();}
}}finally{await browser.close();}
