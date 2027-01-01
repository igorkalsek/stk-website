import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile,readdir,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {setup} from './feedback-fixture.mjs';

const root=resolve(process.env.STK_TEST_DIST||'dist'),snapshot=resolve(process.env.STK_TEST_CATALOGUE||'tests/account/fixtures');
const origin='https://tekaski-koledar.si';
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const browser=await chromium.launch({channel:process.env.STK_TEST_CHROME==='1'?'chrome':undefined,headless:true});
const output=process.env.STK_TEST_SCREENSHOTS;
if(output)await mkdir(output,{recursive:true});
try{
 for(const [lang,width] of [['sl',390],['en',1440],['sl',320],['en',768]]){
  const t=setup(),ctx=await browser.newContext({viewport:{width,height:900}}),jar=new Map();
  const base=lang==='en'?'en/races/2026':'tek/2026';
  const slug=(await readdir(resolve(root,base))).find(x=>x.startsWith('r000257-'));
  assert(slug,'archive sample is present');
  const path='/'+base+'/'+slug+'/';
  const page=await ctx.newPage();page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',async r=>{
   const request=r.request(),url=new URL(request.url());
   if(url.origin!==origin)return r.abort();
   if(url.pathname==='/api/runner-account'){
    const headers=new Headers(await request.allHeaders());headers.set('CF-Connecting-IP','192.0.2.10');
    const req=new Request(url,{method:request.method(),headers,...(request.method()==='POST'?{body:request.postData()}: {})});
    const response=await t.route(req,t.env);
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
  await page.goto(origin+path);await feedback.waitFor({state:'attached'});
  const data=await feedback.evaluate(el=>({...el.dataset}));
  assert.equal(data.feedbackPrior,'false');
  t.db.prepare('UPDATE feedback_edition SET year=?,master_row=?,title=?,event_date=?,event_place=?,event_region=? WHERE edition_uid=?').run(Number(data.feedbackYear),Number(data.feedbackRow),data.feedbackTitle,data.feedbackDate,data.feedbackPlace,data.feedbackRegion,'demoA');
  await page.reload();await feedback.getByRole('button',{name:en?'Share feedback':'Delite izkušnjo'}).click();
  await page.waitForURL(en?'**/en/my-races/':'**/moji-teki/');
  assert.equal(t.db.prepare('select count(*) n from feedback_entry').get().n,0);
  await t.login(jar,'browser-'+lang+'-'+width);
  await ctx.addCookies([...jar].map(([name,value])=>({name,value,url:origin,secure:true,httpOnly:name!=='__Host-stk-runner-hint',sameSite:'Lax'})));
  await page.reload();const continuation=page.getByRole('link',{name:en?'Continue race feedback':'Nadaljujte z izkušnjo teka'});
  await continuation.click({timeout:15000});
  const modal=page.locator('dialog.stk-feedback-form');
  await modal.waitFor({state:'visible'});assert.equal(t.db.prepare('select count(*) n from feedback_entry').get().n,0);
  await modal.locator('label:has(input[value=yes])').click();await modal.locator('select').nth(1).selectOption('course');
  if(output)await page.screenshot({path:resolve(output,lang+'-'+width+'-form.png')});
  assert(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'dialog no horizontal overflow');
  await modal.getByRole('button',{name:en?'Submit response':'Oddajte odgovor'}).click();
  await modal.waitFor({state:'detached'});
  await feedback.getByRole('button',{name:en?'Edit response':'Uredite odgovor'}).click();
  await modal.locator('label:has(input[value=no])').click();await modal.getByRole('button',{name:en?'Submit response':'Oddajte odgovor'}).click();
  await modal.waitFor({state:'detached'});assert.equal(t.db.prepare('select answer from feedback_entry').get().answer,'no');
  await feedback.getByRole('button',{name:en?'Withdraw':'Umaknite',exact:true}).click();
  await modal.getByRole('button',{name:en?'Yes, withdraw':'Da, umaknite'}).click();
  await modal.waitFor({state:'detached'});assert.equal(t.db.prepare('select count(*) n from feedback_entry').get().n,0);
  // The next edition can show reviewed synthetic prior summary, but cannot collect for the prior edition.
  const nextBase=en?'en/races/2027':'tek/2027';
  const next=(await readdir(resolve(root,nextBase))).find(x=>x.startsWith('r000085-'));
  assert(next);t.db.prepare('INSERT INTO feedback_release VALUES (?,?,?,?,?)').run('demoA','snap1',JSON.stringify({stage:'published',n:40,recommendPct:95,participation:'self'}),t.now,t.now+1000);
  await page.goto(origin+'/'+nextBase+'/'+next+'/');
  await feedback.getByText('95 %',{exact:true}).waitFor();assert.equal(await feedback.getByRole('button').count(),0);
  const nextData=await feedback.evaluate(el=>({...el.dataset}));
  t.db.prepare('UPDATE feedback_edition SET year=?,master_row=?,title=?,event_date=?,event_place=?,event_region=?,opens_at=? WHERE edition_uid=?').run(Number(nextData.feedbackYear),Number(nextData.feedbackRow),nextData.feedbackTitle,nextData.feedbackDate,nextData.feedbackPlace,nextData.feedbackRegion,t.now-1,'demoB');
  // Even an erroneously open future catalogue cannot collect on a future date.
  await page.reload();await feedback.getByText('95 %',{exact:true}).waitFor();assert.equal(await feedback.getByRole('button').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS',lang,width,'guest→existing account→save→edit→withdraw, no real network');
  await ctx.close();t.db.close();
 }
}finally{await browser.close();}
