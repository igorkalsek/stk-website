import {readFile,mkdir} from 'node:fs/promises';import {resolve,extname} from 'node:path';import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const root=resolve(process.env.STK_TEST_DIST||'dist'),origin='https://tekaski-koledar.si',snap=resolve(process.env.STK_TEST_CATALOGUE||'tests/account/fixtures');
const read=async n=>JSON.parse(await readFile(resolve(snap,n),'utf8'));
const hist=await read('master-2026.json'),fut=await read('master-2027.json');
const event=hist.data.find(r=>String(r.row)==='221'),event2=hist.data.find(r=>String(r.row)==='257'),event3=hist.data.find(r=>String(r.row)==='264');
const history=[event,event2,event3].map((r,i)=>({version:2,year:'2026',eventId:'r'+String(r.row).padStart(6,'0'),date:r.datum,title:r.naziv_prireditve.replace(/[‐‑‒–—―]/g,'-').replace(/\s+/g,' ').trim(),status:'completed',completedKm:i===1?6:5,completedTimeSeconds:1500+i*900}));
const snapshots=[event,event2,event3].map((r,i)=>({version:1,eventId:history[i].eventId,year:'2026',date:r.datum,title:history[i].title,place:r.kraj,region:r.regija,surface:r.tip_podlage}));
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
const browser=await chromium.launch({headless:true});const screenDir=process.env.STK_TEST_GUIDED_SCREENSHOTS;if(screenDir)await mkdir(screenDir,{recursive:true});
try{for(const [width,language] of [[320,'sl'],[390,'sl'],[768,'sl'],[1440,'sl'],[320,'en'],[390,'en'],[768,'en'],[1440,'en']]){
 const ctx=await browser.newContext({viewport:{width,height:900}});let profile={revision:0,displayName:'Tekač',seasonGoals:{},preferences:{version:1,distanceBuckets:[],surfaceCategories:[],regions:[],familyFriendly:false,active:false},email:null,alerts:false,news:false,consentVersion:null,consentAt:null};let writes=0,readCount=0;let races=history.map(r=>({...r}));let revision=0;const errors=[];
 await ctx.addCookies([{name:'__Host-stk-runner-hint',value:'1',domain:'tekaski-koledar.si',path:'/',secure:true}]);
 await ctx.route('**/*',async r=>{
  const u=new URL(r.request().url());if(u.hostname==='stk-master-api.igor-kalsek.workers.dev'){const year=u.searchParams.get('year')||'2026';const file=(u.pathname.includes('additional')?'additional-':'master-')+year+'.json';try{return r.fulfill({contentType:'application/json',body:await readFile(resolve(snap,file))})}catch{return r.fulfill({json:{data:[]}})}}
  if(u.origin!==origin)return r.abort();
  if(u.pathname==='/api/runner-account'){const a=u.searchParams.get('action'); if(a==='session')return r.fulfill({json:{ok:true,signedIn:true}});if(a==='data')return r.fulfill({json:{ok:true,data:{races,snapshots,deleted:[],revision},context:'x'.repeat(43),canDelete:true}});if(a==='profile'){readCount++;if(r.request().method()==='POST'){writes++;const b=r.request().postDataJSON();profile={...profile,preferences:b.preferences,revision:profile.revision+1};}return r.fulfill({json:{ok:true,profile}})}if(a==='sync'){writes++;const b=r.request().postDataJSON();races=b.data.races;revision++;return r.fulfill({json:{ok:true,data:{races,snapshots:b.data.snapshots,deleted:[],revision},context:'x'.repeat(43),canDelete:true}})}return r.fulfill({json:{ok:true}});}
  if(u.pathname.startsWith('/api/'))return r.fulfill({status:404});let file=resolve(root,'.'+u.pathname+(u.pathname.endsWith('/')?'index.html':''));if(!file.startsWith(root+'/'))return r.abort();try{return r.fulfill({contentType:mime[extname(file)]||'application/octet-stream',body:await readFile(file)})}catch{return r.fulfill({status:404})}
 });
 const p=await ctx.newPage();p.on('pageerror',e=>errors.push(String(e)));await p.clock.setFixedTime(new Date('2027-01-02T10:00:00Z'));await p.addInitScript(()=>localStorage.setItem('stkAnalyticsOptOut','true'));
 const en=language==='en',path=en?'/en/my-races/':'/moji-teki/';
 await p.goto(origin+path+'?year=2026&guided=1');await p.locator('[data-guided-actions]').waitFor();await p.locator('.runner-profile-trigger').waitFor();
 await p.locator('.mg-pref-nudge').waitFor({timeout:15000});assert.equal(writes,0);if(screenDir)await p.screenshot({path:screenDir+'/'+language+'-'+width+'-plan.png',fullPage:false});
 await p.locator('.mg-pref-nudge [data-smart-dismiss]').click();
 await p.locator('.runner-profile-trigger').click();const popup=p.locator('[data-account-private]');await popup.waitFor();const bounds=await popup.boundingBox();assert(bounds.width<=(width<680?width:400));assert((await popup.evaluate(el=>getComputedStyle(el).backgroundImage)).includes('linear-gradient'));assert.equal(await popup.locator('h3').first().evaluate(el=>getComputedStyle(el).color),'rgb(255, 255, 255)');assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(screenDir)await p.screenshot({path:screenDir+'/'+language+'-'+width+'-profile.png',fullPage:false});await popup.getByRole('button',{name:en?'Close':'Zaprite',exact:true}).click();
 await p.locator('[data-my-races-tab=season]').click();await p.locator('.mg-season-metrics').waitFor();assert((await p.locator('.mg-season-metrics').textContent()).includes('3'));assert(await p.locator('dialog[data-past-race-picker]').isHidden());assert.equal(writes,0);if(screenDir)await p.screenshot({path:screenDir+'/'+language+'-'+width+'-season.png',fullPage:true});
 await p.locator('[data-mg-history-prefs]').click();await popup.getByText(en?'Suggestion from your recorded history.':'Predlog iz vaše zgodovine.',{exact:false}).waitFor();assert.equal(writes,0);
 await p.locator('[data-account-private] input[type=checkbox][value="up-to-5"]').waitFor();assert.equal(await p.locator('[data-account-private] input[type=checkbox][value="up-to-5"]').isChecked(),true);
 if(screenDir)await p.screenshot({path:screenDir+'/'+language+'-'+width+'-history-pref.png',fullPage:false});
 const position=await popup.boundingBox();assert(position.y>=0&&position.y<900);
 await popup.getByRole('button',{name:en?'Save preferences':'Shranite nastavitve',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('[data-account-message]')?.textContent?.match(/shranjene|saved/i));assert.equal(writes,1);assert(profile.preferences.distanceBuckets.includes('up-to-5'));assert.equal(races.length,3);
 assert.deepEqual(errors,[]);await p.evaluate(()=>localStorage.setItem('stkRacePreferencesV1',JSON.stringify({version:1,distanceBuckets:['ultra'],surfaceCategories:['trail'],regions:['Zasavska'],familyFriendly:false,active:true})));
 await p.evaluate(path=>sessionStorage.setItem('stk-guided-auth-return',JSON.stringify({time:Date.now(),path,year:'2027'})),path);await p.goto(origin+path+'?account=ready');await p.locator('[data-smart-transfer]').waitFor();assert(new URL(p.url()).searchParams.get('guided')==='1');assert(new URL(p.url()).searchParams.get('year')==='2027');assert.equal(writes,1);
 await p.locator('[data-smart-transfer]').click();const quick=p.locator('dialog[data-smart-preferences]');await quick.waitFor();
 assert(await quick.locator('input[name=distance][value="up-to-5"]').isChecked());assert(!(await quick.locator('input[name=distance][value="ultra"]').isChecked()));assert(await quick.locator('input[name=surface][value="trail"]').isChecked());
 await quick.locator('button[type=submit]').click();await p.waitForFunction(()=>!document.querySelector('dialog[data-smart-preferences]'));assert.equal(writes,2);assert(profile.preferences.surfaceCategories.includes('trail'));assert(profile.preferences.distanceBuckets.includes('up-to-5'));assert.equal(races.length,3);
 await p.locator('[data-guided-actions] a').click();await p.locator('[data-race-preferences-panel][data-preferences-state="active"]').waitFor({state:'attached'});assert(await p.locator('input[data-preference-distance="up-to-5"]').isChecked());assert(!(await p.locator('input[data-preference-distance="ultra"]').isChecked()));assert.equal(writes,2);await p.locator('[data-smart-finder-mode=date]').click();assert.equal(writes,2);assert(profile.preferences.active);await p.locator('[data-smart-finder-mode=my-races]').click();assert.equal(writes,2);
 assert.deepEqual(errors,[]);await ctx.close();console.log(language+' '+width+' PASS: account profile, no writes, history consent and season');
}}finally{await browser.close()}

// Repeat the five targeted post-release audit scenarios on the same isolated candidate.
await import("./my-races-stabilization.browser.mjs");
