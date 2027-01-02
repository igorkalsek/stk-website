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
 for(const [lang,width,height] of [['sl',390,844],['en',1440,900]]){
  const t=setup(),ctx=await browser.newContext({viewport:{width,height},hasTouch:width<500,isMobile:width<500,acceptDownloads:true}),jar=new Map();
  const base=lang==='en'?'en/races/2026':'tek/2026';
  const slug=(await readdir(resolve(root,base))).find(x=>x.startsWith('r000257-'));
  assert(slug,'archive sample is present');
  const path='/'+base+'/'+slug+'/',minePath=lang==='en'?'/en/my-races/':'/moji-teki/';
  const page=await ctx.newPage();page.setDefaultTimeout(15000);const errors=[];page.on('pageerror',e=>errors.push(e.message));let failCommitted=false,unavailable=false;const calls=[],discoveryAuth=[];
  await page.clock.setFixedTime(new Date(t.now*1000));
  await ctx.route('**/*',async r=>{
   const request=r.request(),url=new URL(request.url());
   if(url.origin!==origin)return r.abort();
   if(url.pathname==='/api/runner-account'){
    const action=url.searchParams.get('action'); calls.push(action); if(unavailable&&action==='session')return r.fulfill({status:503,contentType:'application/json',body:'{}'});
    const headers=new Headers(await request.allHeaders());if(action==='feedback-discovery'&&(headers.has('cookie')||headers.has('authorization')))discoveryAuth.push(action);headers.set('CF-Connecting-IP','192.0.2.10');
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

  await page.goto(origin+minePath);await page.waitForTimeout(700);const guestCalls=calls.filter(x=>x==='feedback-mine').length;
  const context=await t.login(jar,'guest-override-synthetic-'+lang);assert.equal((await t.request(jar,'feedback-save',t.draft(context))).status,200);
  await ctx.addCookies([...jar].map(([name,value])=>({name,value,url:origin,secure:true,httpOnly:name!=='__Host-stk-runner-hint',sameSite:'Lax'})));
  unavailable=true;await page.reload();
  const fallback=page.getByRole('button',{name:en?'Use without account':'Uporabi brez računa',exact:true});await fallback.waitFor();
  calls.length=0;await fallback.click();unavailable=false;await page.waitForTimeout(800);
  const guest=await page.evaluate(()=>sessionStorage.getItem('stkAccountGuestMode'));
  const controls=await page.locator('[data-feedback-own]').getByRole('button',{name:en?'Withdraw':'Umaknite',exact:true}).isVisible();
  const mineCalls=calls.filter(x=>x==='feedback-mine').length;calls.length=0;
  await page.goto(origin+path);await page.waitForTimeout(800);if(ownerOnly)assert.equal(await feedback.count(),0);
  const raceVisible=await feedback.getByText(en?/Your response/:/Vaš odgovor/).first().isVisible();const profileCalls=calls.filter(x=>x==='feedback-mine').length;
  assert.equal(guest,'true');assert.equal(guestCalls,0);assert.equal(mineCalls,0);assert.equal(controls,false);assert.equal(raceVisible,false);assert.equal(calls.filter(x=>x.startsWith('feedback-')&&x!=='feedback-catalog').length,0);
  await page.goBack();await page.waitForTimeout(500);assert.equal(await page.locator('[data-feedback-own]').getByRole('button',{name:en?'Withdraw':'Umaknite',exact:true}).isVisible(),false);
  // New review shortcut may request only the anonymous public discovery list; guest override must never load private responses.
  assert.equal(calls.filter(x=>x.startsWith('feedback-')&&x!=='feedback-catalog'&&(!(!ownerOnly&&x==='feedback-discovery'))).length,0);
  assert.deepEqual(discoveryAuth,[]);
  // Synthetic deliberate return to the signed-in mode (same session, no Google traffic).
  await page.evaluate(()=>sessionStorage.removeItem('stkAccountGuestMode'));await page.reload();await page.locator('[data-feedback-own]').getByRole('button',{name:en?'Withdraw':'Umaknite',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({lang,width,guestCalls,guestMode:guest,privateRequests:mineCalls,ownerControlsVisible:controls,privateProfileVisible:raceVisible,profileCalls,restoredAccount:true,errors}));
  await ctx.close();t.db.close();
 }
}finally{await browser.close();}
