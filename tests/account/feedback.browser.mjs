import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile,readdir,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {setup} from './feedback-fixture.mjs';

const root=resolve(process.env.STK_TEST_DIST||'dist'),snapshot=resolve(process.env.STK_TEST_CATALOGUE||'tests/account/fixtures');
const origin='https://tekaski-koledar.si';
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const browser=await chromium.launch({channel:process.env.STK_TEST_CHROME==='1'?'chrome':undefined,headless:true});
const output=process.env.STK_TEST_SCREENSHOTS,ownerOnly=process.env.STK_TEST_FEEDBACK_OWNER_ONLY==='1';
if(output)await mkdir(output,{recursive:true});
try{
 for(const [lang,width,height] of (ownerOnly?[['sl',390,844],['en',1440,900]]:[['sl',320,568],['en',320,568],['sl',390,844],['en',390,844],['sl',768,1024],['en',768,1024],['sl',1440,900],['en',1440,900]])){
  const t=setup(),ctx=await browser.newContext({viewport:{width,height},hasTouch:width<500,isMobile:width<500,acceptDownloads:true}),jar=new Map();
  const base=lang==='en'?'en/races/2026':'tek/2026';
  const slug=(await readdir(resolve(root,base))).find(x=>x.startsWith('r000257-'));
  assert(slug,'archive sample is present');
  const path='/'+base+'/'+slug+'/',minePath=lang==='en'?'/en/my-races/':'/moji-teki/';
  const page=await ctx.newPage();page.setDefaultTimeout(15000);const errors=[];page.on('pageerror',e=>errors.push(e.message));let failCommitted=false;
  await page.clock.setFixedTime(new Date(t.now*1000));
  await ctx.route('**/*',async r=>{
   const request=r.request(),url=new URL(request.url());
   if(url.origin!==origin)return r.abort();
   if(url.pathname==='/api/runner-account'){
    const headers=new Headers(await request.allHeaders());headers.set('CF-Connecting-IP','192.0.2.10');
    const req=new Request(url,{method:request.method(),headers,...(request.method()==='POST'?{body:request.postData()}: {})});
    const response=await t.route(req,t.env);
    if(failCommitted&&url.searchParams.get('action')==='feedback-save'&&response.status===200){failCommitted=false;return r.fulfill({status:503,contentType:'application/json',body:'{"ok":false}'});}
    return r.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
   }
   if(url.pathname.startsWith('/api/')){
    const y=url.searchParams.get('year')||'2027';
    if(['2026','2027'].includes(y)){
     for(const kind of ['master','additional'])if(url.pathname.includes(kind))try{return r.fulfill({contentType:'application/json',body:await readFile(resolve(snapshot,kind+'-'+y+'.json'),'utf8')})}catch{}
    }
    return r.fulfill({status:404,contentType:'application/json',body:'{}'});
   }
   try{const p=resolve(root,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));if(!p.startsWith(root+'/'))return r.abort();return r.fulfill({contentType:types[extname(p)]||'application/octet-stream',body:await readFile(p)});}catch{return r.fulfill({status:404,body:''});}
  });
  const en=lang==='en',feedback=page.locator('[data-feedback-profile]');
  if(ownerOnly){
   await page.goto(origin+path);assert.equal(await feedback.count(),0);
   const context=await t.login(jar,'owner-only-'+lang);assert.equal((await t.request(jar,'feedback-save',t.draft(context))).status,200);
   t.env.STK_FEEDBACK_COLLECT='false';t.env.STK_FEEDBACK_SUMMARIES='false';
   await ctx.addCookies([...jar].map(([name,value])=>({name,value,url:origin,secure:true,httpOnly:name!=='__Host-stk-runner-hint',sameSite:'Lax'})));
   await page.goto(origin+minePath);const own=page.locator('[data-feedback-own]');await own.getByRole('button',{name:en?'Withdraw':'Umaknite',exact:true}).waitFor();assert.equal(await own.getByRole('button',{name:en?'Edit response':'Uredite odgovor'}).count(),0);
   const [file]=await Promise.all([page.waitForEvent('download'),own.getByRole('button',{name:en?'Export my feedback':'Izvoz mojih izkušenj'}).click()]);assert.equal(JSON.parse(await readFile(await file.path(),'utf8')).feedback.length,1);
   await own.getByRole('button',{name:en?'Withdraw':'Umaknite',exact:true}).click();await page.locator('dialog').getByRole('button',{name:en?'Yes, withdraw':'Da, umaknite'}).click();await page.locator('dialog.stk-feedback-form').waitFor({state:'detached'});assert.equal(t.db.prepare('select count(*) n from feedback_entry').get().n,0);
   assert.deepEqual(errors,[]);console.log('PASS owner-only',lang,width,height,'no public prompt, fresh export and withdraw');await ctx.close();t.db.close();continue;
  }
  await page.goto(origin+path);await feedback.waitFor({state:'attached'});
  const data=await feedback.evaluate(el=>({...el.dataset}));
  assert.deepEqual([+data.feedbackYear,+data.feedbackRow,data.feedbackTitle,data.feedbackDate,data.feedbackPlace,data.feedbackRegion],[t.past.year,t.past.row,t.past.title,t.past.date,t.past.place,t.past.region]);
  assert.equal(data.feedbackPrior,'false');
  await feedback.getByRole('button',{name:en?'Share feedback':'Delite izkušnjo'}).click();await page.waitForURL('**'+minePath);
  assert.equal(t.db.prepare('select count(*) n from feedback_entry').get().n,0);
  const context=await t.login(jar,'browser-'+lang+'-'+width);
  await ctx.addCookies([...jar].map(([name,value])=>({name,value,url:origin,secure:true,httpOnly:name!=='__Host-stk-runner-hint',sameSite:'Lax'})));
  await page.reload();const continuation=page.locator('[data-feedback-return]').getByRole('link',{name:en?'Continue race feedback':'Nadaljujte z izkušnjo teka'});
  await continuation.click({timeout:15000});
  const modal=page.locator('dialog.stk-feedback-form');
  await modal.waitFor({state:'visible'});assert.equal(t.db.prepare('select count(*) n from feedback_entry').get().n,0);
  assert.equal(await modal.locator('details').count(),0);assert.equal(await modal.locator('.stk-feedback-chip').count(),12);
  // Escape cancels without mutation and focus returns; then reopen.
  await page.keyboard.press('Escape');await modal.waitFor({state:'detached'});
  await feedback.getByRole('button',{name:en?'Share feedback':'Delite izkušnjo'}).click();
  if(width===1440){await modal.locator('input[value=yes]').focus();await page.keyboard.press('Space');assert(await modal.locator('input[value=yes]').isChecked());}else await modal.locator('label:has(input[value=yes])').click();
  const submit=modal.getByRole('button',{name:en?'Submit response':'Oddajte odgovor'});
  assert.equal(await submit.isEnabled(),false);
  await modal.locator('.stk-feedback-consent input').check();
  if(output)await page.screenshot({path:resolve(output,lang+'-'+width+'-compact.png')});
  assert(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'dialog no horizontal overflow');
  if(width===1440){await modal.evaluate(e=>e.style.zoom='2');assert(await modal.evaluate(e=>e.scrollWidth<=e.clientWidth+2),'200% CSS zoom: no horizontal overflow');await modal.evaluate(e=>e.style.zoom='');}
  await modal.locator('select').nth(0).selectOption('short2');await modal.locator('.stk-feedback-topics').first().getByRole('button').first().click();
  if(width===320)failCommitted=true;await submit.click();
  await modal.waitFor({state:'detached'});assert.equal(t.db.prepare('select course_uid from feedback_entry').get().course_uid,'short2');assert.equal(t.db.prepare('select answer from feedback_entry').get().answer,'yes');
  await feedback.getByText(en?'Response saved. Edit or withdraw it in My races.':'Odgovor je shranjen. Uredite ali umaknete ga lahko v Mojih tekih.').waitFor();
  // Fresh full account export through actual UI including selected course, not an in-memory backup.
  await page.goto(origin+minePath);const trigger=page.getByRole('button',{name:en?'Profile settings':'Nastavitve profila'});
  await trigger.click();await page.getByText(en?'Manage account':'Upravljanje računa',{exact:true}).click();
  const [whole]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:en?'Export account':'Izvozite račun'}).click()]);
  const exported=JSON.parse(await readFile(await whole.path(),'utf8'));assert.equal(exported.feedback.length,1);assert.equal(exported.feedback[0].course,'short2');assert.equal(exported.feedbackImportAllowed,false);
  const closeProfile=page.locator('.runner-profile-close');if(await closeProfile.isVisible())await closeProfile.click();else await trigger.click();
  // Own export of a stale visible page must reread, not download withdrawn response.
  await page.locator('[data-feedback-own]').getByRole('button',{name:en?'Export my feedback':'Izvoz mojih izkušenj'}).waitFor();
  if(width===1440&&en){
   const other=new Map();await t.login(other,'other-browser');
   let leaked=false;const leak=()=>{leaked=true;};page.on('download',leak);
   await ctx.addCookies([...other].map(([name,value])=>({name,value,url:origin,secure:true,httpOnly:name!=='__Host-stk-runner-hint',sameSite:'Lax'})));
   const [foreign]=await Promise.all([page.waitForResponse(r=>r.url().includes('action=feedback-export')),page.locator('[data-feedback-own]').getByRole('button',{name:'Export my feedback'}).click()]);
   assert.equal((await foreign.json()).feedback.length,0);await page.locator('[data-feedback-own]').getByText('The change was not confirmed. Refresh the response.').waitFor();
   assert(!leaked);page.off('download',leak);
   await ctx.addCookies([...jar].map(([name,value])=>({name,value,url:origin,secure:true,httpOnly:name!=='__Host-stk-runner-hint',sameSite:'Lax'})));
  }
  const original=t.db.prepare('select * from feedback_entry').get();
  assert.equal((await t.request(jar,'feedback-withdraw',{context,edition:'demoA',revision:original.revision,generation:original.generation})).status,200);
  const [separate,response]=await Promise.all([page.waitForEvent('download'),page.waitForResponse(r=>r.url().includes('action=feedback-export')),page.locator('[data-feedback-own]').getByRole('button',{name:en?'Export my feedback':'Izvoz mojih izkušenj'}).click()]);assert.equal(response.status(),200);
  assert.deepEqual(JSON.parse(await readFile(await separate.path(),'utf8')).feedback,[]);
  assert.equal(t.db.prepare('select count(*) n from feedback_entry').get().n,0);
  await page.goto(origin+path);await feedback.getByRole('button',{name:en?'Share feedback':'Delite izkušnjo'}).click();
  await modal.locator('label:has(input[value=qualified])').click();await modal.locator('.stk-feedback-consent input').check();await submit.click();await modal.waitFor({state:'detached'});
  await feedback.getByRole('button',{name:en?'Edit response':'Uredite odgovor'}).click();
  await modal.locator('label:has(input[value=no])').click();await modal.getByRole('button',{name:en?'Save changes':'Shranite spremembe',exact:true}).click();await modal.waitFor({state:'detached'});assert.equal(t.db.prepare('select answer from feedback_entry').get().answer,'no');
  if(width<500){t.env.STK_FEEDBACK_COLLECT='false';t.env.STK_FEEDBACK_SUMMARIES='false';await page.reload();await feedback.waitFor({state:'hidden'});await page.goto(origin+minePath);await page.locator('[data-feedback-own]').getByRole('button',{name:en?'Withdraw':'Umaknite',exact:true}).click();}
  else await feedback.getByRole('button',{name:en?'Withdraw':'Umaknite',exact:true}).click();
  await modal.getByRole('button',{name:en?'Yes, withdraw':'Da, umaknite'}).click();await modal.waitFor({state:'detached'});assert.equal(t.db.prepare('select count(*) n from feedback_entry').get().n,0);
  t.env.STK_FEEDBACK_COLLECT='true';t.env.STK_FEEDBACK_SUMMARIES='true';
  // The next edition can show reviewed synthetic prior summary only after one closed release.
  const nextBase=en?'en/races/2027':'tek/2027';
  const next=(await readdir(resolve(root,nextBase))).find(x=>x.startsWith('r000085-'));assert(next);
  t.seed('demoA','snap1',20,14);t.close('demoA');assert(await t.approve());
  await page.goto(origin+'/'+nextBase+'/'+next+'/');await feedback.getByText('70–79 %',{exact:true}).waitFor();assert.equal(await feedback.getByRole('button').count(),0);
  t.db.prepare("DELETE FROM feedback_entry WHERE account_id='synthetic-demoA-0'").run();await page.reload();await feedback.waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);
  console.log('PASS',lang,width,height,'guest→existing account→explicit consent→save→fresh exports→edit→withdraw→reviewed prior→revocation; no real network');
  await ctx.close();t.db.close();
 }
}finally{await browser.close();}

// Run the promotion journey only for the feedback-enabled isolated candidate.
if(!ownerOnly)await import("./feedback-discovery.browser.mjs");

if(!ownerOnly)await import('./feedback-context.browser.mjs');
