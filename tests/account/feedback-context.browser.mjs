import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {setup} from './feedback-fixture.mjs';

// Every HTTP request is intercepted; no real user, vote, session or analytics write.
const root=resolve(process.env.STK_TEST_DIST||'dist'),snapshot=resolve(process.env.STK_TEST_CATALOGUE||'tests/account/fixtures'),origin='https://tekaski-koledar.si';
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const browser=await chromium.launch({channel:process.env.STK_TEST_CHROME==='1'?'chrome':undefined,headless:true});
const out=process.env.STK_TEST_SCREENSHOTS;if(out)await mkdir(out,{recursive:true});
try{for(const [lang,width,height] of [['sl',390,844],['en',1440,900],['en',390,844],['sl',1440,900]]){
 const t=setup(),en=lang==='en',mine=en?'/en/my-races/':'/moji-teki/',finder=en?'/en/find-races/':'/iskalnik-tekov/';
 t.env.STK_FEEDBACK_SUMMARIES='false';
 const race={version:2,eventId:'r000257',year:'2026',date:t.past.date,title:t.past.title,status:'completed',completedKm:6.2,completedTimeSeconds:1500};
 const ctx=await browser.newContext({viewport:{width,height},hasTouch:width<500,isMobile:width<500});
 const p=await ctx.newPage(),errors=[],calls=[];p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));await p.clock.setFixedTime(new Date(t.now*1000));
 let ownerUnavailable=false,missingIdentity=false,syncFailure=false;
 await p.addInitScript(()=>localStorage.setItem('stkAnalyticsOptOut','true'));
 await ctx.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url());
  if(url.hostname==='stk-master-api.igor-kalsek.workers.dev'){
   const y=url.searchParams.get('year')||'2026',kind=url.pathname.includes('additional')?'additional':'master';
   try{return r.fulfill({contentType:'application/json',body:await readFile(resolve(snapshot,kind+'-'+y+'.json'),'utf8')})}catch{return r.fulfill({json:{data:[]}})}
  }
  if(url.origin!==origin)return r.abort();
  if(url.pathname==='/api/runner-account'){
   const action=url.searchParams.get('action');calls.push({action,method:req.method()});
   if(action==='sync'&&syncFailure)return r.fulfill({status:503,json:{ok:false}});
   if(action==='feedback-mine'&&ownerUnavailable)return r.fulfill({status:503,json:{ok:false}});
   if(action==='feedback-discovery'&&missingIdentity)return r.fulfill({json:{ok:true,items:[{...t.past,title:'Different edition'}],validUntil:t.now+300}});
   const headers=new Headers(await req.allHeaders());headers.set('CF-Connecting-IP','192.0.2.10');
   const response=await t.route(new Request(url,{method:req.method(),headers,...(req.method()==='POST'?{body:req.postData()}: {})}),t.env);
   return r.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  }
  if(url.pathname.startsWith('/api/'))return r.fulfill({status:404});
  try{const file=resolve(root,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));if(!file.startsWith(root+'/'))return r.abort();return r.fulfill({contentType:types[extname(file)]||'application/octet-stream',body:await readFile(file)});}catch{return r.fulfill({status:404});}
 });
 try{
  // Ordinary official results keep the actual result and get one secondary link.
  const resultsUrl=origin+finder+'?year=2026&past=1&results=1&q=Celje';
  await p.goto(resultsUrl);const card=p.locator('article.search-event-card[data-event-row="257"]');await card.waitFor();const resultCta=card.locator('[data-feedback-placement="results"]');await resultCta.waitFor();assert.equal(await p.locator('#search-title').textContent(),en?'Races with official results':'Teki z uradnimi rezultati');
  assert.equal(await card.getByRole('link',{name:en?'Official results':'Uradni rezultati',exact:true}).count(),1);assert.equal(await resultCta.count(),1);assert((await resultCta.getAttribute('href')).includes('feedback=1#race-feedback'));
  assert.equal(calls.filter(x=>x.action==='feedback-mine').length,0);if(out)await p.screenshot({path:resolve(out,lang+'-'+width+'-results.png')});
  await resultCta.click();const profile=p.locator('[data-feedback-profile]');await profile.waitFor();assert((await profile.innerText()).includes(en?'Sign in to My STK':'prijavite v Moj STK'));await profile.getByRole('button',{name:en?'Share feedback':'Delite izkušnjo'}).click();const back=p.locator('[data-feedback-return]').getByRole('link',{name:en?'Back to the race profile':'Nazaj na profil teka'});await back.waitFor();await back.click();await profile.waitFor();
  // Guest adds a real catalogue race to their disposable local list.
  // No duplicate invitation survives while the confirmation is visible.
  await p.goto(origin+mine+'?year=2026&guided=1&view=season');await p.locator('[data-toggle-past-races]').click();const picker=p.locator('[data-past-race-picker]');await picker.locator('[data-past-race-search]').fill('Celjski mali maraton');await picker.locator('[data-add-past-race="2026:r000257"]').click();await picker.locator('form[data-mg-completed] button[type=submit]').click();await picker.waitFor({state:'hidden'});
  const confirm=p.locator('[data-feedback-placement="confirmation"]:visible');await confirm.waitFor();assert.equal(await p.locator('[data-my-season-app] [data-feedback-completed]:visible').count(),0);assert(await confirm.evaluate(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+2}));if(out)await p.screenshot({path:resolve(out,lang+'-'+width+'-completion.png')});
  await p.locator('[data-dismiss-my-races-completion]').click();const completed=p.locator('[data-my-season-app] [data-feedback-completed]:visible');await completed.waitFor();assert.equal(await completed.count(),1);
  await p.locator('[data-my-season-year]').selectOption('2027');await p.locator('[data-my-season-year]').waitFor();assert((await p.locator('#site-navigation a[href*="iskalnik-tekov"],#site-navigation a[href*="find-races"]').first().getAttribute('href')).includes('year=2027'));await p.locator('[data-my-season-year]').selectOption('2026');await completed.waitFor();assert((await p.locator('#site-navigation a[href*="iskalnik-tekov"],#site-navigation a[href*="find-races"]').first().getAttribute('href')).includes('year=2026'));
  // Exact live discovery mismatch suppresses prompts, even for the same row.
  missingIdentity=true;const discoveryResponse=p.waitForResponse(r=>r.url().includes('action=feedback-discovery'));await p.reload();await p.locator('[data-my-season-app] [data-feedback-completed]').waitFor({state:'attached'});await discoveryResponse;assert.equal(await p.locator('[data-my-season-app] [data-feedback-completed]:visible').count(),0);missingIdentity=false;
  // Seed the completed race and a private reply through the actual isolated route.
  const jar=new Map(),context=await t.login(jar,'context-'+lang+'-'+width);assert.equal((await t.request(jar,'sync',{context,revision:0,data:{races:[race],snapshots:[]}})).status,200);assert.equal((await t.request(jar,'feedback-save',t.draft(context))).status,200);
  await ctx.addCookies([...jar].map(([name,value])=>({name,value,url:origin,secure:true,httpOnly:name!=='__Host-stk-runner-hint',sameSite:'Lax'})));
  await p.reload();const owner=p.locator('[data-feedback-own]');await owner.getByRole('button',{name:en?'Withdraw':'Umaknite',exact:true}).waitFor();await completed.waitFor();assert((await completed.innerText()).includes(en?'Feedback submitted':'Izkušnja oddana'));assert.equal(await p.locator('[data-feedback-manage-shortcut]:visible').count(),1);await owner.getByRole('button',{name:en?'Edit response':'Uredite odgovor',exact:true}).waitFor();if(out)await p.screenshot({path:resolve(out,lang+'-'+width+'-owner.png')});
  await completed.click();const modal=p.locator('dialog.stk-feedback-form[open]');await modal.waitFor();assert(await modal.locator('input[value=yes]').isChecked());assert(await modal.getByRole('button',{name:en?'Save changes':'Shranite spremembe'}).isVisible());await p.keyboard.press('Escape');await modal.waitFor({state:'hidden'});
  await p.goto(resultsUrl);await resultCta.waitFor();assert((await resultCta.innerText()).includes(en?'Feedback submitted':'Izkušnja oddana'));
  // Closed collection removes invitations and edits but preserves own rights.
  t.env.STK_FEEDBACK_COLLECT='false';await p.goto(origin+mine+'?year=2026&guided=1&view=season');await owner.getByRole('button',{name:en?'Withdraw':'Umaknite',exact:true}).waitFor();assert.equal(await owner.getByRole('button',{name:en?'Edit response':'Uredite odgovor',exact:true}).count(),0);await completed.waitFor();assert((await completed.innerText()).includes(en?'Manage':'Upravljajte'));assert.equal(await completed.getAttribute('href'),'#my-feedback');assert(await owner.getByRole('button',{name:en?'Export my feedback':'Izvoz mojih izkušenj'}).isVisible());
  // Account read failure cannot create a fresh invitation. A known guest
  // override also makes zero private feedback requests.
  t.env.STK_FEEDBACK_COLLECT='true';ownerUnavailable=true;await p.reload();await owner.getByText(en?'Feedback is temporarily unavailable.':'Izkušnje trenutno niso dosegljive.').waitFor();assert.equal(await p.locator('[data-my-season-app] [data-feedback-completed]:visible').count(),0);ownerUnavailable=false;
  await p.evaluate(()=>sessionStorage.setItem('stkAccountGuestMode','true'));calls.length=0;await p.reload();await p.locator('[data-my-season-app]').waitFor();assert.equal(await p.locator('[data-feedback-manage-shortcut]:visible').count(),0);assert.equal(await p.locator('[data-feedback-placement="confirmation"]:visible').count(),0);assert.equal(calls.filter(x=>x.action==='feedback-mine').length,0);
  // A new signed-in account also receives the prompt after a successful durable
  // completed-race write; the feedback entry is still voluntary and absent.
  const successful=new Map();await t.login(successful,'context-success-'+lang+'-'+width);await ctx.addCookies([...successful].map(([name,value])=>({name,value,url:origin,secure:true,httpOnly:name!=='__Host-stk-runner-hint',sameSite:'Lax'})));await p.evaluate(()=>sessionStorage.removeItem('stkAccountGuestMode'));await p.reload();await p.locator('[data-toggle-past-races]').click();await picker.locator('[data-past-race-search]').fill('Celjski mali maraton');await picker.locator('[data-add-past-race="2026:r000257"]').click();await picker.locator('form[data-mg-completed] button[type=submit]').click();await picker.waitFor({state:'hidden'});await confirm.waitFor();assert.equal((await (await t.request(successful,'data')).json()).data.races[0].status,'completed');assert.equal((await (await t.request(successful,'feedback-mine')).json()).feedback.length,0);
  // A separate synthetic account with no response cannot get a new prompt
  // when its completed-race write fails verification.
  const noResponse=new Map();await t.login(noResponse,'context-unsynced-'+lang+'-'+width);await ctx.addCookies([...noResponse].map(([name,value])=>({name,value,url:origin,secure:true,httpOnly:name!=='__Host-stk-runner-hint',sameSite:'Lax'})));await p.evaluate(()=>sessionStorage.removeItem('stkAccountGuestMode'));await p.reload();await p.locator('[data-toggle-past-races]').waitFor();syncFailure=true;await p.locator('[data-toggle-past-races]').click();await picker.locator('[data-past-race-search]').fill('Celjski mali maraton');await picker.locator('[data-add-past-race="2026:r000257"]').click();await picker.locator('form[data-mg-completed] button[type=submit]').click();await picker.getByText(en?'Save not confirmed. Refresh before retrying.':'Shranjevanje ni potrjeno. Pred ponovitvijo osvežite stran.').waitFor();assert.equal(await p.locator('[data-feedback-placement="confirmation"]:visible').count(),0);syncFailure=false;assert.equal((await (await t.request(noResponse,'data')).json()).data.races.length,0);
  assert.equal(t.db.prepare('select count(*) n from feedback_entry').get().n,1);assert.deepEqual(errors,[]);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));console.log('PASS contextual',lang,width,height,'results, guest return, completion, dedup, nav year, exact identity, ownership, edit, HOLD, unavailable, guest override, successful sync, failed sync');
 }finally{await ctx.close();t.db.close();}
}}finally{await browser.close();}
