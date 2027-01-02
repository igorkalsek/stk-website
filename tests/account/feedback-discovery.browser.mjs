import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {setup} from './feedback-fixture.mjs';

const root=resolve(process.env.STK_TEST_DIST||'dist'),snapshot=resolve(process.env.STK_TEST_CATALOGUE||'tests/account/fixtures');
const origin='https://tekaski-koledar.si';
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const browser=await chromium.launch({channel:process.env.STK_TEST_CHROME==='1'?'chrome':undefined,headless:true});
const output=process.env.STK_TEST_SCREENSHOTS;if(output)await mkdir(output,{recursive:true});
try{for(const [lang,width,height] of [['sl',390,844],['en',390,844],['sl',1440,900],['en',1440,900]]){
 const t=setup(),ctx=await browser.newContext({viewport:{width,height},hasTouch:width<500,isMobile:width<500});
 const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));await p.clock.setFixedTime(new Date(t.now*1000));
 await p.addInitScript(()=>{localStorage.setItem('stkRacePreferencesV1',JSON.stringify({version:1,distanceBuckets:['ultra'],surfaceCategories:['trail'],regions:['Zasavska'],familyFriendly:false,active:true}));localStorage.setItem('stkAnalyticsOptOut','true');});
 const hist=JSON.parse(await readFile(resolve(snapshot,'master-2026.json'),'utf8'));
 const other=hist.data.find(r=>String(r.row)==='221');
 const exact=hist.data.find(r=>String(r.row)==='257');assert(exact&&other);
 const calls=[];let writes=0,mode='open';
 await ctx.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url());
  if(url.hostname==='stk-master-api.igor-kalsek.workers.dev'){
   const y=url.searchParams.get('year')||'2026';
   const kind=url.pathname.includes('additional')?'additional':'master';
   try{return r.fulfill({contentType:'application/json',body:await readFile(resolve(snapshot,kind+'-'+y+'.json'),'utf8')})}catch{return r.fulfill({json:{data:[]}})}
  }
  if(url.origin!==origin)return r.abort();
  if(url.pathname==='/api/runner-account'){
   const action=url.searchParams.get('action');calls.push(action);if(req.method()==='POST')writes++;
   const headers=new Headers(await req.allHeaders());headers.set('CF-Connecting-IP','192.0.2.10');
   if(action==='feedback-discovery'&&mode==='hold')return r.fulfill({json:{ok:true,items:[],validUntil:t.now}});
   if(action==='feedback-discovery'&&mode==='expired')return r.fulfill({json:{ok:true,items:[t.past],validUntil:t.now}});
   const response=await t.route(new Request(url,{method:req.method(),headers,...(req.method()==='POST'?{body:req.postData()}: {})}),t.env);
   return r.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  }
  if(url.pathname.startsWith('/api/'))return r.fulfill({status:404});
  try{const file=resolve(root,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));if(!file.startsWith(root+'/'))return r.abort();return r.fulfill({contentType:types[extname(file)]||'application/octet-stream',body:await readFile(file)});}catch{return r.fulfill({status:404,body:''});}
 });
 const en=lang==='en',home=en?'/en/':'/',finder=en?'/en/find-races/':'/iskalnik-tekov/',mine=en?'/en/my-races/':'/moji-teki/';
 await p.goto(origin+home);const promo=p.locator('[data-feedback-discovery=home]');await promo.waitFor();assert.equal(await p.locator('.home-news .news-grid > li').count(),4);
 assert((await promo.textContent()).includes(en?'individual response is private':'posamezni odziv je zaseben'));
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));if(output){await promo.scrollIntoViewIfNeeded();await p.screenshot({path:resolve(output,lang+'-'+width+'-discovery-home.png')});}
 await promo.locator('a').click();await p.waitForURL('**'+finder+'?year=2026&feedback=1*');
 const card=p.locator('[data-search-results] article.search-event-card[data-event-row="257"]');await card.waitFor();
 assert.equal(await p.locator('#search-title').textContent(),en?'Find a race you completed':'Poiščite tek, ki ste ga opravili');
 assert(await p.locator('.finder-archive-control').isHidden());
 assert(await p.locator('[data-finder-season-planner]').isHidden());
 assert.equal(await p.locator('[data-search-results] article.search-event-card[data-event-row]').count(),1);
 assert((await card.locator('a.search-detail-cta').getAttribute('href')).includes('feedback=1#race-feedback'));
 await p.locator('[data-filter=search]').fill('Celje');await p.waitForFunction(()=>new URL(location.href).searchParams.get('q')==='Celje');
 assert.equal(await p.locator('[data-search-results] article.search-event-card[data-event-row]').count(),1);
 assert.equal(new URL(p.url()).searchParams.get('feedback'),'1');
 assert(await p.evaluate(()=>JSON.parse(localStorage.getItem('stkRacePreferencesV1')).active));
 if(output)await p.screenshot({path:resolve(output,lang+'-'+width+'-discovery-finder.png')});
 await card.locator('a.search-detail-cta').click();const profile=p.locator('[data-feedback-profile]');await profile.waitFor();
 const cta=profile.getByRole('button',{name:en?'Share feedback':'Delite izkušnjo'});await cta.waitFor();
 const position=await cta.evaluate(e=>{const facts=document.querySelector('.smart-profile-top-facts');return{y:e.getBoundingClientRect().top+scrollY,aboveFacts:!facts||!!(e.compareDocumentPosition(facts)&Node.DOCUMENT_POSITION_FOLLOWING)}});assert(position.aboveFacts);assert(position.y<height,'Feedback CTA starts below first viewport: '+JSON.stringify(position));
 if(output){await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:resolve(output,lang+'-'+width+'-discovery-profile.png')});}
 await cta.click();const entry=p.locator('[data-feedback-return]');await entry.waitFor();assert((await entry.innerText()).includes(t.past.title));assert(await entry.evaluate(e=>!!(e.compareDocumentPosition(document.querySelector('.my-races-header'))&Node.DOCUMENT_POSITION_FOLLOWING)));const returnLink=entry.getByRole('link',{name:en?'Back to the race profile':'Nazaj na profil teka'});assert((await returnLink.getAttribute('href')).includes('feedback=1#race-feedback'));await returnLink.click();await profile.waitFor();
 await p.goto(origin+finder+'?year=2026&feedback=1');await p.locator('[data-filter=search]').fill('Celje');await card.waitFor();
 assert.equal(new URL(p.url()).searchParams.get('feedback'),'1');
 // Only a completed race with the exact current public identity gets a personal invitation.
 const stored=[exact,other].map(r=>({version:2,eventId:'r'+String(r.row).padStart(6,'0'),year:'2026',date:r.datum,title:r.naziv_prireditve.replace(/[‐‑‒–—―]/g,'-').replace(/\s+/g,' ').trim(),status:'completed'}));
 await p.addInitScript(races=>{localStorage.setItem('stkSavedRacesV2',JSON.stringify({version:2,races}));localStorage.setItem('stkAnalyticsOptOut','true');},stored);
 await p.goto(origin+mine+'?year=2026&guided=1&view=season');
 const completed=p.locator('[data-my-season-app] [data-feedback-completed]');await completed.waitFor();assert.equal(await completed.count(),1);
 assert((await completed.getAttribute('href')).includes('feedback=1#race-feedback'));
 if(output){await completed.scrollIntoViewIfNeeded();await p.screenshot({path:resolve(output,lang+'-'+width+'-discovery-completed.png')});}
 // The server gate removes invitations without changing any saved race or publishing an answer.
 mode='hold';await p.reload();await p.locator('[data-my-season-app] [data-feedback-completed]').waitFor({state:'attached'});assert(await completed.isHidden());assert(await p.locator('[data-feedback-discovery=my-races] [data-feedback-discovery-link]').isHidden());
 await p.goto(origin+home);assert(await promo.isHidden());
 await p.goto(origin+finder+'?year=2026&feedback=1');await p.getByText(en?'Feedback is not available':'Oddaja izkušenj trenutno ni na voljo',{exact:true}).waitFor();assert.equal(await p.locator('[data-search-results] article.search-event-card[data-event-row]').count(),0);
 mode='expired';await p.goto(origin+home);assert(await promo.isHidden());
 assert.equal(t.db.prepare('select count(*) n from feedback_entry').get().n,0);
 assert.equal(writes,0);assert.deepEqual(errors,[]);
 console.log('PASS',lang,width,height,'homepage preserves 4 cards, exact finder, language-specific CTA, completed link, HOLD + expired hidden, no writes');
 await ctx.close();t.db.close();
}}finally{await browser.close();}
