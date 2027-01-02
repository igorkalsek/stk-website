import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const root=resolve(process.env.STK_TEST_DIST||'dist'), origin='https://tekaski-koledar.si', snapshot=resolve(process.env.STK_TEST_CATALOGUE||'tests/account/fixtures');
const data={};
for(const y of ['2026','2027'])for(const kind of ['master','additional'])data[kind+'-'+y]=JSON.parse(await readFile(resolve(snapshot,kind+'-'+y+'.json'),'utf8'));
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const browser=await chromium.launch({channel:process.env.STK_TEST_CHROME==='1'?'chrome':undefined,headless:true});
const screen=process.env.STK_TEST_SCREENSHOTS;if(screen)await mkdir(screen,{recursive:true});
const pref=(extra={})=>({version:1,distanceBuckets:[],surfaceCategories:[],regions:[],familyFriendly:false,active:false,...extra});
const real=row=>data['master-2027'].data.find(x=>Number(x.row)===row);
const make=(row,date,title,km)=>({row:String(row),datum:date,naziv_prireditve:title,kraj:'Test',regija:'Savinjska',tip_podlage:'cesta',razdalje_km:km,status_dogodka:'potrjeno',vidno_v_javnem_koledarju:'DA'});
const synthetic=[make(901,'2027-03-20','Test March Race','5;10;20'),make(902,'2027-04-17','Test April Race','5;10;20'),make(903,'2027-05-15','Test Peak Goal','10;21;42'),make(904,'2027-06-12','Test June Race','10;20')];
const saved=(r,status,extra={})=>({version:2,year:r.datum.slice(0,4),eventId:'r'+String(r.row).padStart(6,'0'),date:r.datum,title:r.naziv_prireditve.replace(/[‐‑‒–—―]/g,'-').replace(/\s+/g,' ').trim(),status,...extra});
try{for(const [lang,width] of [['sl',320],['en',390],['sl',1440],['en',768]]){
 const en=lang==='en',path=en?'/en/my-races/':'/moji-teki/',base=origin+path+'?year=2027&guided=1';
 async function scenario(label,fn,{seed=[],account=false,personal=null,localPrefs=null,syntheticData=false}={}){
  const ctx=await browser.newContext({viewport:{width,height:900}}),errors=[];let races=account?seed:[],revision=0,writes=0;
  let profile={revision:0,displayName:'Test',seasonGoals:{},preferences:personal||pref(),email:null,alerts:false,news:false,consentVersion:null,consentAt:null};
  if(account)await ctx.addCookies([{name:'__Host-stk-runner-hint',value:'1',domain:'tekaski-koledar.si',path:'/',secure:true}]);
  await ctx.route('**/*',async r=>{
    const req=r.request(),url=new URL(req.url());
    if(url.hostname==='stk-master-api.igor-kalsek.workers.dev'){
      const y=url.searchParams.get('year')||'2026',kind=url.pathname.includes('additional')?'additional':'master';
      if(syntheticData&&y==='2027')return r.fulfill({json:{data:kind==='master'?synthetic:[]}});
      return r.fulfill({json:data[kind+'-'+y]||{data:[]}});
    }
    if(url.origin!==origin)return r.abort();
    if(url.pathname==='/api/runner-account'){
      const a=url.searchParams.get('action');if(a==='session')return r.fulfill({json:{ok:true,signedIn:account}});
      if(a==='feedback-discovery')return r.fulfill({json:{ok:true,items:[],validUntil:0}});
      if(!account)return r.fulfill({status:401,json:{ok:false}});
      if(a==='profile'){if(req.method()==='POST'){writes++;profile={...profile,preferences:req.postDataJSON().preferences,revision:profile.revision+1};}return r.fulfill({json:{ok:true,profile}});}
      if(a==='sync'){writes++;races=req.postDataJSON().data.races;revision++;}
      return r.fulfill({json:{ok:true,data:{races,snapshots:[],deleted:[],revision},context:'x'.repeat(43),canDelete:true}});
    }
    if(url.pathname.startsWith('/api/')||req.method()!=='GET')return r.abort();
    try{const file=resolve(root,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));if(!file.startsWith(root+'/'))return r.abort();return r.fulfill({contentType:types[extname(file)]||'application/octet-stream',body:await readFile(file)});}catch{return r.fulfill({status:404});}
  });
  const p=await ctx.newPage();p.on('pageerror',e=>errors.push(String(e)));p.setDefaultTimeout(12000);
  await p.clock.setFixedTime(new Date('2027-01-01T16:35:00+01:00'));
  await p.addInitScript(({seed,account,localPrefs})=>{localStorage.setItem('stkAnalyticsOptOut','true');if(!sessionStorage.getItem('seed-stabilization')){if(!account)localStorage.setItem('stkSavedRacesV2',JSON.stringify({version:2,races:seed}));if(localPrefs)localStorage.setItem('stkRacePreferencesV1',JSON.stringify(localPrefs));sessionStorage.setItem('seed-stabilization','1');}},{seed,account,localPrefs});
  const local=async()=>account?races:p.evaluate(()=>JSON.parse(localStorage.getItem('stkSavedRacesV2')||'{"races":[]}').races);
  const planner=async()=>{await p.goto(base+'&view=planner');await p.locator('[data-planner-action=guided-mode]').first().waitFor();};
  const goal=async(q,km,key)=>{await planner();await p.locator('[data-planner-action=guided-mode][data-key=short]').click();assert.equal(await p.locator('[data-planner-action=guided-step][data-key="3"]').isDisabled(),true);await p.locator('[data-sp-goal-search]').fill(q);await p.locator('[name=quickGoal]').selectOption(key);const kms=p.locator('[name=goalKm]');if(await kms.isVisible())await kms.selectOption(String(km));const cs=p.locator('[name=goalCourse]');if(await cs.isVisible()&&await cs.isEnabled()){const v=await cs.locator('option').evaluateAll(o=>o.find(x=>x.value&&!x.disabled)?.value);if(v)await cs.selectOption(v);}await p.locator('[data-sp-goal-form] button[type=submit]').click();await p.locator('.sp-anchor').waitFor();};
  try{await fn({p,local,planner,goal,profile:()=>profile,writes:()=>writes});assert.deepEqual(errors,[]);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));if(screen)await p.screenshot({path:resolve(screen,lang+'-'+width+'-'+label+'.png')});console.log('PASS',lang,width,label);}
  finally{await ctx.close();}
 }
 await scenario('follow-month',async({p,planner,local})=>{await planner();await p.locator('[data-planner-action=guided-mode][data-key=calendar]').click();await p.locator('[name=from]').selectOption('3');await p.locator('[name=to]').selectOption('3');await p.locator('[data-sp-form] button[type=submit]').click();await p.locator('.mg-review').waitFor();assert(await p.locator('.sp-race').count()>0);assert.equal((await local())[0].status,'following');},{seed:[saved(real(4),'following')]});
 await scenario('follow-goal',async({p,goal,local})=>{await goal('Maraton treh src',42.195,'2027:r000011');for(const ck of await p.locator('input[data-sp-select]').all()){if(await ck.getAttribute('data-key')!=='2027:r000011'&&await ck.isChecked())await ck.uncheck();}await p.locator('[data-planner-action=save]').click();await p.locator('[data-my-races-tab=plan][aria-selected=true]').waitFor();const r=(await local()).find(r=>r.eventId==='r000011');assert.equal(r.status,'planning');assert.equal(r.seasonGoal,true);},{seed:[saved(real(11),'following')]});
 await scenario('registered-protected',async({p,goal,local})=>{await goal('Test Peak Goal',21,'2027:r000903');assert.equal(await p.locator('[data-sp-select][data-key="2027:r000901"]').count(),0);await p.locator('[data-planner-action=save]').click();await p.locator('[data-my-races-tab=plan][aria-selected=true]').waitFor();assert.deepEqual((await local()).find(r=>r.eventId==='r000901'),saved(synthetic[0],'registered',{plannedKm:20}));},{seed:[saved(synthetic[0],'registered',{plannedKm:20})],syntheticData:true});
 await scenario('identity-protected',async({p,planner,local})=>{await p.goto(base);await p.getByText('Old Different Race',{exact:true}).first().waitFor();assert(await p.getByText(en?'This saved race no longer matches the calendar. Your original record is preserved.':'Shranjeni tek se ne ujema več s koledarjem. Izvirni zapis je ohranjen.',{exact:true}).isVisible());await planner();await p.locator('[data-planner-action=guided-mode][data-key=short]').click();await p.locator('[data-sp-goal-search]').fill('Test March Race');assert.equal(await p.locator('[name=quickGoal] option[value="2027:r000901"]').count(),0);assert.equal((await local())[0].title,'Old Different Race');},{seed:[{...saved(synthetic[0],'following'),title:'Old Different Race',date:'2027-03-19',plannedKm:5}],syntheticData:true});
 await scenario('guest-family',async({p,writes,profile})=>{await p.goto(base);await p.locator('[data-smart-transfer]').click();const d=p.locator('dialog[data-smart-preferences]');await d.locator('input[name=family]').waitFor();assert(await d.locator('input[name=family]').isChecked());assert.equal(writes(),0);await d.locator('button[type=submit]').click();await d.waitFor({state:'detached'});assert.equal(profile().preferences.familyFriendly,true);assert.equal(writes(),1);},{account:true,localPrefs:pref({familyFriendly:true,active:true})});
 await scenario('guest-mixed',async({p,writes})=>{await p.goto(base);await p.locator('[data-smart-transfer]').click();const d=p.locator('dialog[data-smart-preferences]');await d.locator('input[name=family]').waitFor();assert(await d.locator('input[name=family]').isChecked());assert(await d.locator('input[name=surface][value=trail]').isChecked());assert.equal(writes(),0);},{account:true,localPrefs:pref({familyFriendly:true,surfaceCategories:['trail'],active:true})});
 await scenario('empty-season',async({p,local})=>{await p.goto(base+'&view=season');await p.locator('.ms-first-season').waitFor();assert.equal(await p.locator('.ms-achievement-gallery,.ms-map,.ms-history').count(),0);assert.equal(await p.locator('[data-toggle-past-races]').count(),1);await p.locator('[data-toggle-past-races]').click();assert(await p.locator('dialog[data-past-race-picker]').isVisible());assert.equal((await local()).length,0);await p.locator('[data-past-close]').click();await p.locator('dialog[data-past-race-picker]').waitFor({state:'hidden'});await p.locator('[data-my-season-year]').selectOption('2026');await p.locator('.ms-first-season').waitFor();assert(await p.locator('dialog[data-past-race-picker]').isHidden());assert.equal(await p.locator('[data-toggle-past-races]').count(),1);});
 await scenario('past-picker-fallback',async({p,local})=>{await p.clock.setFixedTime(new Date('2027-01-02T10:35:00+01:00'));await p.goto(base+'&view=season');await p.locator('[data-toggle-past-races]').click();const d=p.locator('dialog[data-past-race-picker]');await d.waitFor();await p.waitForFunction(()=>document.querySelector('dialog[data-past-race-picker] select')?.value==='2026');assert.equal(new URL(p.url()).searchParams.get('year'),'2027');await d.locator('select').first().selectOption('2027');await d.locator('[data-past-race-search]').fill('No match');await p.waitForFunction(()=>document.querySelector('dialog[data-past-race-picker] select')?.value==='2027');assert.equal((await local()).length,0);},{syntheticData:true});
 // A completed race in the selected year unlocks the premium cards. As the
 // real catalogue has only started in 2027, use a past synthetic edition.
 const completed=make(905,'2027-01-01','Completed test','10');
 synthetic.push(completed);
 await scenario('completed-season',async({p})=>{await p.goto(base+'&view=season');await p.locator('.ms-achievement-gallery').waitFor();assert.equal(await p.locator('.ms-map').count(),1);assert.equal(await p.locator('.ms-history').count(),1);assert.equal(await p.locator('.ms-first-season').count(),0);},{seed:[saved(completed,'completed',{completedKm:10})],syntheticData:true});
 synthetic.push(real(51),real(60),real(65));
 await scenario('no-overlap',async({p,local})=>{await p.goto(base+'&view=season');await p.locator('.ms-map').waitFor();await p.locator('[data-ms-challenge-accept]').first().waitFor();assert.equal(await p.locator('[data-ms-challenge-accept][data-ms-challenge-accept="2027:r000060"]').count(),0);const dates=await p.locator('[data-ms-challenge-date]').evaluateAll(es=>es.map(e=>e.dataset.msChallengeDate));assert(dates.length>0);assert(dates.every(date=>date!==real(51).datum));const sel=p.locator('[data-ms-region-select]');const options=await sel.locator('option').evaluateAll(es=>es.map(e=>e.value));const region=options.find(x=>x==='gorenjska');if(region){await sel.selectOption(region);await p.locator('[data-ms-region-view]').click();assert.equal(await p.locator('[data-ms-region-candidates] [data-ms-challenge-accept="2027:r000060"]').count(),0);}assert.equal((await local()).find(r=>r.eventId===saved(real(51),'registered').eventId).status,'registered');},{seed:[saved(real(51),'registered'),saved(completed,'completed',{completedKm:10})],syntheticData:true});
 synthetic.splice(-4);

}}finally{await browser.close();}
