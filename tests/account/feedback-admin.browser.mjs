import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile,readdir,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {setup} from './feedback-fixture.mjs';
import {FEEDBACK_ADMIN_NOTICE_VERSION} from '../../.cache/account-test/src/feedback/contract.js';
const origin='https://tekaski-koledar.si',root=resolve(process.env.STK_TEST_DIST||'dist');
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const migration=await readFile(new URL('../../src/server/feedback/schema-feedback-admin.sql',import.meta.url),'utf8');
const browser=await chromium.launch({channel:process.env.STK_TEST_CHROME==='1'?'chrome':undefined,headless:true});
const out=process.env.STK_TEST_SCREENSHOTS;if(out)await mkdir(out,{recursive:true});
try{for(const [lang,width,height,optOut] of [['sl',390,844,false],['en',1440,900,false],['sl',390,844,true],['en',1440,900,true]]){
 const t=setup(),en=lang==='en',base=en?'en/races/2026':'tek/2026',slug=(await readdir(resolve(root,base))).find(x=>x.startsWith('r000257-'));
 const ctx=await browser.newContext({viewport:{width,height},hasTouch:width<500,isMobile:width<500});const page=await ctx.newPage(),errors=[],requests=[];page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));await page.clock.setFixedTime(new Date(t.now*1000));
 t.db.exec(migration);t.env.STK_FEEDBACK_ADMIN_SCHEMA_READY='true';t.env.STK_FEEDBACK_ADMIN_POLICY_APPROVED=FEEDBACK_ADMIN_NOTICE_VERSION;t.env.STK_FEEDBACK_TELEMETRY_ENABLED='true';t.env.STK_FEEDBACK_SUMMARIES='false';
 const jar=new Map();await t.login(jar,'admin-browser-'+lang+'-'+optOut);await ctx.addCookies([...jar].map(([name,value])=>({name,value,url:origin,secure:true,httpOnly:name!=='__Host-stk-runner-hint',sameSite:'Lax'})));
 if(optOut)await page.addInitScript(()=>localStorage.setItem('stkAnalyticsOptOut','true'));
 await ctx.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url());
  if(url.origin!==origin)return r.abort();
  if(url.pathname==='/api/runner-account'){
   const action=url.searchParams.get('action'),headers=new Headers(await req.allHeaders());headers.set('CF-Connecting-IP','192.0.2.10');
   if(action==='feedback-telemetry'){assert.equal(headers.get('Cookie'),null);const b=JSON.parse(req.postData());assert.deepEqual(Object.keys(b),['kind']);requests.push(b.kind);}
   const response=await t.route(new Request(url,{method:req.method(),headers,...(req.method()==='POST'?{body:req.postData()}: {})}),t.env);
   return r.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  }
  if(url.pathname.startsWith('/api/'))return r.fulfill({status:404});
  try{const p=resolve(root,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));if(!p.startsWith(root+'/'))return r.abort();return r.fulfill({contentType:types[extname(p)]||'application/octet-stream',body:await readFile(p)});}catch{return r.fulfill({status:404});}
 });
 try{
  await page.goto(origin+'/'+base+'/'+slug+'/');const button=page.locator('[data-feedback-profile]').getByRole('button',{name:en?'Share feedback':'Delite izkušnjo'});await button.waitFor();await button.scrollIntoViewIfNeeded();
  if(!optOut)await page.waitForFunction(()=>document.querySelector('[data-feedback-telemetry="true"]'));
  if(!optOut){for(let i=0;i<30&&!requests.includes('impression');i++)await page.waitForTimeout(100);assert(requests.includes('impression'));}
  await button.click();const modal=page.locator('dialog.stk-feedback-form[open]');await modal.waitFor();assert((await modal.innerText()).includes(en?'authorised STK controller':'pooblaščeni upravljavec STK'));
  assert(await modal.evaluate(e=>e.scrollWidth<=e.clientWidth+2));if(out)await page.screenshot({path:resolve(out,lang+'-'+width+'-notice.png')});
  await modal.locator('label:has(input[value=yes])').click();await modal.locator('.stk-feedback-consent input').check();await modal.getByRole('button',{name:en?'Submit response':'Oddajte odgovor'}).click();await modal.waitFor({state:'detached'});
  assert.equal(t.db.prepare('select admin_notice from feedback_entry').get().admin_notice,FEEDBACK_ADMIN_NOTICE_VERSION);
  const day=Math.floor(t.now/86400),counts=t.db.prepare("select kind,total from runner_public_daily where day=? and kind like 'public:feedback_%' order by kind").all(day);
  assert.deepEqual(counts.map(x=>[x.kind,x.total]),optOut?[['public:feedback_submitted',1]]:[['public:feedback_clicks',1],['public:feedback_impressions',1],['public:feedback_submitted',1]]);
  assert.deepEqual(errors,[]);console.log('PASS',lang,width,optOut?'opt-out honoured':'anonymous view/click exactly once','new notice and consent, committed submission; isolated');
 }finally{await ctx.close();t.db.close();}
}}finally{await browser.close();}
