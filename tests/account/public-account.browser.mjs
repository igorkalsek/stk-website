import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
const root=resolve(process.env.STK_TEST_DIST||'dist'),snapshot=resolve(process.env.STK_TEST_CATALOGUE||'tests/account/fixtures');
const origin='https://tekaski-koledar.si';const growth=process.env.STK_TEST_PROFILE==='1';const staging=process.env.STK_TEST_STAGE==='1';
const accountHeadersText=await readFile(resolve(root,'_headers'),'utf8');const csp=accountHeadersText.split('\n').find(x=>x.startsWith('  Content-Security-Policy: '))?.split('Content-Security-Policy: ')[1];assert(csp&&csp.includes("frame-ancestors 'none'"));
const browser=await chromium.launch({headless:true});
const sampleCatalogue=JSON.parse(await readFile(resolve(snapshot,'master-2027.json'),'utf8'));
const sampleRace=sampleCatalogue.data.find(r=>String(r.row)==='2');
assert(sampleRace&&sampleRace.datum==='2027-01-09');
const sampleSaved={version:2,year:'2027',eventId:'r000002',date:sampleRace.datum,title:sampleRace.naziv_prireditve.replace(/[‐‑‒–—―]/g,'-'),status:'planning',plannedKm:16};
const secondRace=sampleCatalogue.data.find(r=>String(r.row)==='61');assert(secondRace&&secondRace.datum==='2027-01-10');
const secondSaved={version:2,year:'2027',eventId:'r000061',date:secondRace.datum,title:secondRace.naziv_prireditve.replace(/[‐‑‒–—―]/g,'-').replace(/\s+/g,' ').trim(),status:'registered'};
const historyCatalogue=JSON.parse(await readFile(resolve(snapshot,'master-2026.json'),'utf8'));
const historyRecords=['2026-10','2026-11'].map(month=>historyCatalogue.data.find(r=>r.datum.startsWith(month)&&r.status_dogodka.toLowerCase()==='potrjeno'&&r.vidno_v_javnem_koledarju==='DA'));
assert(historyRecords.every(Boolean));
const historyRaces=historyRecords.map((r,i)=>({version:2,year:'2026',eventId:'r'+String(r.row).padStart(6,'0'),date:r.datum,title:r.naziv_prireditve.replace(/[‐‑‒–—―]/g,'-').replace(/\s+/g,' ').trim(),status:'completed',completedKm:i===0?5:6,completedTimeSeconds:i===0?1570:2142}));
const historySnapshots=historyRecords.map((r,i)=>({version:1,eventId:historyRaces[i].eventId,year:'2026',date:r.datum,title:historyRaces[i].title,place:r.kraj,region:r.regija,surface:r.tip_podlage}));
let checks=0;const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
try{
 for(const [width,language] of [[320,'sl'],[320,'en'],[390,'sl'],[390,'en'],[1440,'sl'],[1440,'en']]){
  const context=await browser.newContext({viewport:{width,height:900}});let api=0,challenge=0,startBody=null,errors=[],fakeSignedIn=false,writeCalls=0,accountRevision=0,syncGate=null,rejectSync=false,tracked=[],accountRaces=[sampleSaved],accountSnapshots=[],profile={revision:0,displayName:null,seasonGoals:{},preferences:{version:1,distanceBuckets:[],surfaceCategories:[],regions:[],familyFriendly:false,active:false},email:null,alerts:false,news:false,consentVersion:null,consentAt:null};
  // Entire test intercepts the canonical host locally; never reaches STK or a real Google/Turnstile service.
  await context.route('**/*',async r=>{
   const u=new URL(r.request().url());
   if(u.hostname==='challenges.cloudflare.com'){challenge++;return r.fulfill({contentType:'application/javascript',body:"window.turnstile={render:(node,options)=>{node.textContent='Synthetic test';setTimeout(()=>options.callback('synthetic-browser-token'),0);return 'test';},remove:()=>{}};"})}
   if(u.hostname==='stk-master-api.igor-kalsek.workers.dev'){const year=u.searchParams.get('year')||'2026';const file=(u.pathname.includes('additional')?'additional-':'master-')+year+'.json';try{return r.fulfill({contentType:'application/json',body:await readFile(resolve(snapshot,file))})}catch{return r.fulfill({status:404})}}
   if(u.origin!==origin)return r.abort();
   if(u.pathname==='/api/runner-account'){if(u.searchParams.get('action')==='audience')return r.fulfill({json:{ok:true}});api++;if(fakeSignedIn){if(r.request().method()==='POST')writeCalls++;const action=u.searchParams.get('action');if(action==='track'){const body=r.request().postDataJSON();if(body.kind&&/^(season_|planner_)/.test(body.kind)){assert.deepEqual(Object.keys(body),['kind']);tracked.push(body.kind);}return r.fulfill({json:{ok:true}});}if(action==='sync'){const body=r.request().postDataJSON();assert.equal(body.revision,accountRevision);if(syncGate)await syncGate;if(rejectSync)return r.fulfill({status:409,json:{ok:false,code:'conflict'}});accountRaces=body.data.races;accountSnapshots=body.data.snapshots;accountRevision++;return r.fulfill({json:{ok:true,data:{races:accountRaces,snapshots:accountSnapshots,deleted:[],revision:accountRevision},context:'x'.repeat(43),canDelete:true}});}if(action==='session')return r.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,signedIn:true})});if(action==='profile'&&growth){if(r.request().method()==='POST'){const body=r.request().postDataJSON();if(body.revision!==profile.revision)return r.fulfill({status:409,json:{ok:false,code:'conflict'}});profile={...profile,revision:profile.revision+1,preferences:body.preferences,displayName:body.displayName===undefined?profile.displayName:body.displayName,seasonGoals:body.seasonGoals??profile.seasonGoals};}return r.fulfill({json:{ok:true,profile}});}if(action==='data')return r.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,data:{races:accountRaces,snapshots:accountSnapshots,deleted:[],revision:accountRevision},context:'x'.repeat(43),canDelete:true})});}if(u.searchParams.get('action')==='start'){startBody=r.request().postDataJSON();return r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({ok:false,code:'unavailable'})})}return r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({ok:false,code:'unavailable'})});}
   if(u.pathname.startsWith('/api/'))return r.fulfill({status:404});
   const file=resolve(root,'.'+u.pathname+(u.pathname.endsWith('/')?'index.html':''));if(!file.startsWith(root+'/'))return r.abort();try{return r.fulfill({contentType:mime[extname(file)]||'application/octet-stream',...(file.endsWith('.html')?{headers:{'Content-Security-Policy':csp,'X-Frame-Options':'DENY'}}:{}),body:await readFile(file)})}catch{return r.fulfill({status:404})}
  });
  const page=await context.newPage();await page.clock.setFixedTime(new Date('2027-01-02T10:00:00Z'));page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(()=>localStorage.setItem('stkAnalyticsOptOut','true'));
  const en=language==='en',path=en?'/en/my-races/':'/moji-teki/';
  await page.goto(origin+path);const panel=page.locator('[data-runner-account]');if(staging){assert.equal(await panel.isVisible(),false);assert.equal(api,0);assert.equal(challenge,0);checks++;await page.goto(origin+path+'?stk_account_preview=1');}await panel.getByRole('button',{name:en?'Continue with Google':'Nadaljujte z Googlom',exact:true}).waitFor();assert.equal(await page.locator('.mr-obzorje-personal').evaluate(el=>getComputedStyle(el).display),'contents');assert.equal(api,0);assert.equal(challenge,0);checks++;
  assert.equal(await panel.locator('[data-account-title]').innerText(),en?'Unlock all of My STK. Free.':'Odklenite celoten Moj STK. Brezplačno.');
  assert.match(await panel.locator('[data-account-description]').innerText(),en?/Save races without an account/:/Teke lahko shranjujete tudi brez računa/);
  assert.equal(await panel.locator('.runner-signup-benefits li').count(),3);
  assert.equal(await panel.locator('.runner-signup-offer').innerText(),en?'Unlock advanced My STK features with a free account.':'Z brezplačnim računom odklenete napredne funkcije Mojega STK.');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);checks++;
  if(growth&&!staging&&width===390&&language==='sl'){
   const audienceResponse=r=>r.url().endsWith('/api/runner-account?action=audience');
   const [viewResponse]=await Promise.all([page.waitForResponse(audienceResponse),page.goto(origin+path+'?stk_analytics=on')]);
   assert.deepEqual(viewResponse.request().postDataJSON(),{kind:'my_races_viewed',mode:'guest'});
   const [seasonResponse]=await Promise.all([page.waitForResponse(audienceResponse),page.locator('[data-my-races-tab="season"]').click()]);
   assert.deepEqual(seasonResponse.request().postDataJSON(),{kind:'season_viewed',mode:'guest'});
   await page.goto(origin+path+'?stk_analytics=off');assert.equal(api,0);checks++;
  }
  const localHint=panel.locator('[data-account-local-hint]');assert.equal(await localHint.isVisible(),false);await page.evaluate(()=>{localStorage.setItem('stkSavedRacesV2',JSON.stringify({version:2,races:[{version:2,eventId:'r000060',year:'2027',date:'2027-01-03',title:'Krvavec',status:'planning'}]}));window.dispatchEvent(new Event('stk:saved-races-changed'));});await localHint.waitFor({state:'visible'});assert.equal(api,0);await page.evaluate(()=>{localStorage.removeItem('stkSavedRacesV2');window.dispatchEvent(new Event('stk:saved-races-changed'));});await localHint.waitFor({state:'hidden'});const newBadge=page.locator('[data-my-races-new]');assert.equal(await newBadge.evaluate(el=>!el.hidden),true);await page.clock.setFixedTime(new Date('2027-01-10T10:00:00Z'));await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));assert.equal(await newBadge.evaluate(el=>el.hidden),true);await page.clock.setFixedTime(new Date('2027-01-02T10:00:00Z'));checks++;

  await panel.getByRole('button',{name:en?'Continue with Google':'Nadaljujte z Googlom',exact:true}).click();
  await panel.getByRole('button',{name:en?'Continue':'Nadaljujte',exact:true}).click();assert.equal(api,0);assert.equal(challenge,0);checks++;
  const age=panel.getByRole('checkbox',{name:en?/at least 16/:/vsaj 16 let/});const terms=panel.getByRole('checkbox',{name:en?/read the terms/:/Poznam pogoje/});assert.equal(await panel.getByRole('checkbox').count(),2);assert.equal(await age.isChecked(),false);assert.equal(await terms.isChecked(),false);await age.check();await panel.getByRole('button',{name:en?'Continue':'Nadaljujte',exact:true}).click();assert.equal(api,0);assert.equal(challenge,0);await terms.check();await panel.getByRole('button',{name:en?'Continue':'Nadaljujte',exact:true}).click();
  await panel.getByText(en?'Sign-in is unavailable. Your local races remain accessible.':'Prijava ni na voljo. Vaši lokalni teki ostajajo dostopni.').waitFor();
  assert.equal(challenge,1);assert.equal(api,1);assert.equal(startBody.ageConfirmed,true);assert.equal(startBody.termsAccepted,true);assert.equal(startBody.policyVersion,'2027-01-01-v3');assert.equal(startBody.turnstileToken,'synthetic-browser-token');assert.equal(startBody.contact,undefined);assert.equal(startBody.nameChoice,undefined);checks++;


  // Guest controls work in the appropriate tabs before signing in.
  const backup=page.locator('[data-my-races-backup]');await page.locator('[data-my-races-tab="plan"]').click();assert.equal(await backup.isVisible(),true);checks++;
  await page.locator('[data-my-races-tab="planner"]').click();assert.equal(await backup.isVisible(),false);checks++;
  await page.locator('[data-my-races-tab="plan"]').click();
  // A guest profile must retain truthful browser-only wording.
  const profileDir=en?'en/races/2027':'tek/2027';
  const profileSlug=(await readdir(resolve(root,profileDir))).find(n=>n.startsWith('r000002-'));
  assert(profileSlug);const profileUrl=origin+'/'+profileDir+'/'+profileSlug+'/';
  await page.goto(profileUrl);const storageHelper=page.locator('#race-detail-status-helper');
  await page.waitForFunction(text=>document.querySelector('#race-detail-status-helper')?.textContent===text,en?'Data is stored only in this browser.':'Podatki se hranijo samo v tem brskalniku.');checks++;
  await page.goto(origin+path);await panel.getByRole('button',{name:en?'Continue with Google':'Nadaljujte z Googlom',exact:true}).waitFor();await page.locator('[data-my-races-tab="planner"]').click();await page.locator('[data-my-races-tab="plan"]').click();
  // Simulate an existing verified account session in this isolated browser. No real login occurs.
  fakeSignedIn=true;await context.addCookies([{name:'__Host-stk-runner-hint',value:'1',url:origin,secure:true,sameSite:'Lax'}]);
  // Simulate another tab signing in while guest handlers and a planner storage handle were already installed.
  // The account boundary must reload the document, so no captured guest handle remains usable.
  await page.evaluate(()=>{document.documentElement.dataset.guestTestDocument='1';document.dispatchEvent(new Event('visibilitychange'));});
  await panel.getByRole('button',{name:en?'Profile settings':'Nastavitve profila',exact:true}).waitFor();assert.equal(await panel.locator('[data-account-private]').isVisible(),false);assert.equal(await localHint.isVisible(),false);assert.equal(await backup.isVisible(),false);assert.equal(await page.locator('html').getAttribute('data-guest-test-document'),null);checks++;
  // Verify a fresh signed-in page, too.
  await page.goto(origin+path+(staging?'?stk_account_preview=1':''));
  await panel.getByRole('button',{name:en?'Profile settings':'Nastavitve profila',exact:true}).waitFor();assert.equal(await panel.locator('[data-account-private]').isVisible(),false);
  const hero=page.locator('[data-mr-premium-next]');await hero.waitFor({state:'visible'});assert.match(await hero.innerText(),/Knap Trail/);assert.equal(await hero.getByRole('link',{name:en?'Race day →':'Dan tekme →'}).getAttribute('href'),'#race-day');await hero.locator('[data-mr-premium-jump]').click();assert.equal(await page.evaluate(()=>document.activeElement?.id),'race-day');checks++;
  assert.equal(await page.locator('[data-race-day-panel]').count(),1);checks++;
  for(const tab of ['plan','planner','season','plan']){await page.locator('[data-my-races-tab="'+tab+'"]').click();assert.equal(await backup.isVisible(),false);checks++;}
  await page.locator('[data-backup-export]').evaluate(el=>el.click());await page.locator('[data-backup-confirm]').evaluate(el=>el.click());assert.equal(writeCalls,0);checks++;
  if(growth){await panel.getByRole('button',{name:en?'Profile settings':'Nastavitve profila',exact:true}).click();assert.equal(await panel.getByRole('button',{name:en?'Sign out':'Odjava',exact:true}).isVisible(),true);checks++;await panel.getByText(en?'My preferences and updates':'Moje želje in obvestila',{exact:true}).click();
   await panel.locator('[data-runner-display-name]').fill('Črt Tekač');await panel.getByText(en?'Terrain':'Podlaga',{exact:true}).click();await panel.getByRole('checkbox',{name:'Trail',exact:true}).check();
   await panel.getByRole('button',{name:en?'Save preferences':'Shranite nastavitve',exact:true}).click();
   await panel.getByText(en?'Preferences saved.':'Nastavitve so shranjene.',{exact:true}).waitFor();assert.equal(await panel.locator('[data-account-message]').evaluate(e=>getComputedStyle(e).color),'rgb(224, 241, 233)');assert.deepEqual(profile.preferences.surfaceCategories,['trail']);assert.equal(profile.displayName,'Črt Tekač');assert.equal(await panel.locator('[data-profile-initials]').innerText(),'ČT');checks++;
   const recs=page.locator('[data-mr-recommendations] .mr-recommendations li');await recs.first().waitFor();assert((await recs.count())<=3);assert(!(await recs.allTextContents()).some(t=>t.includes('Knap Trail')));checks++;

   // Another device changes the profile while this panel is open. The first save
   // gets a conflict; retry succeeds without requiring a full page reload.
   profile={...profile,revision:profile.revision+1};
   await panel.getByRole('button',{name:en?'Save preferences':'Shranite nastavitve',exact:true}).click();
   await panel.getByText(en?/Preferences changed on another device/:/Nastavitve so se spremenile na drugi napravi/).waitFor();
   await panel.getByRole('button',{name:en?'Save preferences':'Shranite nastavitve',exact:true}).click();
   await panel.getByText(en?'Preferences saved.':'Nastavitve so shranjene.',{exact:true}).waitFor();checks++;
   assert.equal(await panel.getByRole('link',{name:en?'See recommended races':'Pokažite priporočene teke'}).isVisible(),true);checks++;
   const trigger=panel.getByRole('button',{name:en?'Profile settings':'Nastavitve profila',exact:true});await trigger.click();assert.equal(await panel.locator('[data-account-private]').isVisible(),false);await trigger.click();assert.equal(await panel.locator('[data-account-private]').isVisible(),true);checks++;
   assert.equal(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);checks++;
   await panel.getByRole('link',{name:en?'See recommended races':'Pokažite priporočene teke'}).click();await page.locator('[data-race-preferences-panel][data-preferences-state="active"]').waitFor();assert.equal(await page.evaluate(()=>localStorage.getItem('stkRacePreferencesV1')),null);checks++;
   // The next-race hero must not jump to a different race-day panel when a filter hides its race.
   accountRaces=[sampleSaved,secondSaved];await page.goto(origin+path);
   await hero.waitFor();assert.match(await hero.innerText(),/Knap Trail/);
   await page.locator('[data-my-races-status-filter="registered"]').click();
   assert.equal(await page.locator('#race-day').count(),1);assert.match(await page.locator('#race-day').innerText(),/Mohor/);
   await hero.locator('[data-mr-premium-jump]').click();await page.waitForFunction(()=>document.activeElement?.id==='race-day'&&document.activeElement?.closest('article')?.id==='my-race-2027-r000002');checks++;
   // Empty upcoming season with two real fixture editions and confirmed personal history.
   accountRaces=historyRaces;accountSnapshots=historySnapshots;await page.clock.setFixedTime(new Date('2026-12-26T10:00:00Z'));await page.goto(origin+path+'?year=2026');
   await page.locator('.mr-premium-challenge').waitFor();assert.match(await page.locator('.mr-challenge-credit').innerText(),en?/AI illustration/:/AI-upodobitev/);assert.equal(await page.locator('[data-my-plan-summary]').count(),0);
   await page.locator('.mr-season-chart [data-month-count="1"]').first().waitFor();assert.equal(await page.locator('.mr-season-chart [data-month-count="1"]').count(),2);assert.equal(await panel.locator('[data-profile-avatar].has-achievement').isVisible(),true);checks+=2;
   const obzorje=page.locator('.mr-obzorje-personal');assert.equal(await obzorje.evaluate(e=>{const panel=e.getBoundingClientRect(), title=e.querySelector('h1').getBoundingClientRect(), avatar=e.querySelector('[data-account-controls]').getBoundingClientRect(),cards=e.querySelectorAll('dl>div');return getComputedStyle(e).display==='block'&&getComputedStyle(e).backgroundColor==='rgb(8, 55, 68)'&&avatar.right<=panel.right-10&&avatar.top>=panel.top+10&&title.left>=panel.left+10&&getComputedStyle(e.querySelector('.runner-profile-trigger')).color==='rgb(255, 255, 255)'&&getComputedStyle(e.querySelector('.runner-profile-trigger')).backgroundColor!=='rgb(255, 255, 255)'&&cards.length===3&&[...cards].every(x=>x.getBoundingClientRect().right<=panel.right-5)}),true);checks++;
   await page.locator('[data-my-races-status-filter="completed"]').click();assert.equal(await page.locator('.mr-personal-race-card.is-completed').count(),2);assert.equal(await page.locator('.mr-card-personal-metrics').count(),2);assert.equal(await page.locator('.mr-card-visual').count(),2);checks++;
   await page.locator('[data-my-races-status-filter="planning"]').click();assert.equal(await page.locator('.mr-personal-race-card').count(),0);assert.equal(await page.locator('.mr-premium-challenge').isVisible(),true);checks++;
   await page.locator('[data-my-races-status-filter="all"]').click();await page.locator('.mr-personal-race-card.is-completed').first().waitFor();
   assert.equal(await panel.locator('[data-profile-initials]').innerText(),'ČT');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);assert(await panel.locator('[data-profile-avatar]').evaluate(e=>e.getBoundingClientRect().width>=30&&getComputedStyle(e).clipPath==='none'));assert(await page.locator('[data-my-races-stats]').evaluate(e=>e.getBoundingClientRect().width>=e.closest('header').getBoundingClientRect().width*.8));const editCard=page.locator('.mr-personal-race-card.is-completed').first();await editCard.locator('.mr-card-edit summary').click();assert.equal(await editCard.locator('[data-completed-distance] input').isVisible(),true);assert.equal(await editCard.locator('[data-completed-time] input').isVisible(),true);await editCard.locator('.mr-card-edit summary').click();checks+=3;
   // Signed-in-only personal season: stable tabs, verified history, scoped goal storage and no extra guest storage.
   const tab=page.locator('[data-my-races-tab="season"]');const tabTop=await tab.evaluate(e=>e.getBoundingClientRect().top+scrollY);
   await tab.click();await page.locator('.ms-plus').waitFor();await page.locator('[data-my-season-year]').selectOption('2026');
   await page.locator('.ms-race').first().waitFor();assert.equal(await page.locator('.ms-race').count(),2);
   if(process.env.STK_SEASON_SCREENSHOT)await page.screenshot({path:process.env.STK_SEASON_SCREENSHOT+'-'+width+'.png',fullPage:true});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   assert(Math.abs(await tab.evaluate(e=>e.getBoundingClientRect().top+scrollY)-tabTop)<3);
   await page.locator('[data-ms-filter="missing"]').click();assert.equal(await page.locator('.ms-race:visible').count(),0);
   await page.locator('[data-ms-filter="all"]').click();assert.equal(await page.locator('.ms-race:visible').count(),2);
   const knownRegion=await page.locator('.ms-race[data-ms-region]:visible').first().getAttribute('data-ms-region');const regionSelect=page.locator('[data-ms-region-select]');
   await regionSelect.selectOption(knownRegion);await page.locator('[data-ms-region-view]').click();assert((await page.locator('.ms-race:visible').count())>=1);assert((await page.locator('.ms-race:visible').all()).length===await page.locator('.ms-race[data-ms-region="'+knownRegion+'"]:visible').count());await page.locator('[data-ms-filter="all"]').click();
   // Quick jumps stay in the same seasonal view and focus the destination. Each is a full touch target.
   const jumpButtons=page.locator('.ms-quick-jumps button');
   assert.equal(await jumpButtons.count(),3);
   for(const key of ['achievements','milestones','results']){
     const button=page.locator('[data-ms-section="'+key+'"]');
     assert((await button.boundingBox()).height>=44);
     await button.click();
     assert.equal(await page.locator('[data-ms-section-target="'+key+'"] h3').evaluate(e=>e===document.activeElement),true);
   }
   assert.equal(await page.locator('button[data-ms-filter="all"]').getAttribute('aria-pressed'),'true');
   // The lead challenge is immediately accessible; secondary suggestions retain their buttons,
   // but avoid stacking multiple cards by default. Suggestions must be strictly after today's date.
   const futureChallenges=page.locator('[data-ms-challenge-races] [data-ms-challenge-date]');
   if(await futureChallenges.count()){
     assert.equal(await page.locator('[data-ms-challenge-races] [data-ms-challenge-date]:visible').count(),1);
     assert((await futureChallenges.evaluateAll(es=>es.map(e=>e.dataset.msChallengeDate))).every(date=>date>'2027-01-02'));
     if(await futureChallenges.count()>1){
       await page.locator('[data-ms-challenge-races] .ms-challenge-more summary').click();
       assert.equal(await page.locator('[data-ms-challenge-races] [data-ms-challenge-date]:visible').count(),await futureChallenges.count());
       await page.locator('[data-ms-challenge-races] .ms-challenge-more summary').click();
     }
   }
   checks+=6;
   assert.equal(await page.locator('.ms-achievement-gallery [data-achievement]').count(),6);assert.equal(await page.locator('.ms-plus-pill').count(),0);assert.equal(await page.locator('.ms-surface-ring').count(),1);
   const firstResult=page.locator('.ms-race').first();await firstResult.locator('summary').click();await firstResult.locator('input[name="km"]').fill('21.0975');assert.equal(await firstResult.locator('input[name="km"]').evaluate(el=>el.checkValidity()),true);await firstResult.locator('input[name="time"]').fill('00:42:00');await firstResult.locator('button[type="submit"]').click();await page.waitForFunction(()=>[...document.querySelectorAll('.ms-race-result strong')].some(e=>e.textContent==='00:42:00'));assert(accountRaces.some(r=>r.completedTimeSeconds===2520&&r.completedKm===21.0975));assert.equal(tracked.length,0); // opt-out respected
   await page.evaluate(()=>localStorage.removeItem('stkAnalyticsOptOut'));
   const regionBox=page.locator('[data-ms-region-candidates]');await page.locator('[data-ms-region-select]').selectOption('zasavska');await page.locator('[data-ms-region-view]').click();await regionBox.locator('[data-ms-challenge-accept]').first().waitFor();await page.locator('[data-ms-region-select]').selectOption(knownRegion);assert.equal(await regionBox.locator('[data-ms-challenge-accept]').count(),0);await new Promise(r=>setTimeout(r,150));assert(tracked.includes('season_region_explored'));
   const milestone=page.locator('[data-ms-milestone-key]').first();await milestone.click();await page.waitForFunction(()=>document.querySelector('.ms-history')!==null);await new Promise(r=>setTimeout(r,150));assert(tracked.includes('season_milestone_viewed')||tracked.includes('season_record_viewed'));
   const challengeButton=page.locator('[data-ms-challenge-races] [data-ms-challenge-accept]').first();await challengeButton.waitFor({timeout:15000});const proposedKey=await challengeButton.getAttribute('data-ms-challenge-accept');await challengeButton.click();await page.waitForFunction(key=>!document.querySelector('[data-ms-challenge-races] [data-ms-challenge-accept="'+key+'"]'),proposedKey);assert(accountRaces.some(r=>r.year+':'+r.eventId===proposedKey&&r.status==='planning'));await new Promise(r=>setTimeout(r,150));assert(tracked.includes('season_challenge_accepted'));
   await page.evaluate(()=>localStorage.setItem('stkAnalyticsOptOut','true'));checks+=8;

   const goals=page.locator('[data-ms-goal-mount]');await goals.locator('summary').waitFor();await goals.locator('summary').click();
   await goals.locator('input[name="goal"]').fill('8');await goals.locator('button[type="submit"]').click();await page.waitForFunction(()=>document.querySelector('[data-ms-goal-mount] strong')?.textContent?.includes('/ 8'));assert.equal(profile.seasonGoals['2026'],8);assert.equal(profile.displayName,'Črt Tekač');
   await page.reload();await page.waitForFunction(()=>document.querySelector('[data-ms-goal-mount] strong')?.textContent?.includes('/ 8'));await goals.locator('summary').click();await goals.locator('[data-ms-goal-clear]').click();
   await page.waitForFunction(()=>document.querySelector('[data-ms-goal-mount] strong')?.textContent?.includes(document.documentElement.lang==='en'?'Set your season challenge':'Izberite sezonski cilj'));assert.equal(profile.seasonGoals['2026'],undefined);checks+=4;

   await page.locator('[data-my-season-year]').selectOption('2027');await page.locator('.ms-plus .ms-nudge').waitFor();assert.equal(await page.locator('.ms-race').count(),0);assert.equal(await page.locator('.ms-plus .ms-nudge').isVisible(),true);checks+=8;
   const finderPath=en?'/en/find-races/':'/iskalnik-tekov/';await page.goto(origin+finderPath+'?year=2027&from_season=2026');const back=page.locator('[data-finder-return-season]');await back.waitFor();assert.equal(await back.getAttribute('href'),path+'?view=season&year=2026');await back.click();await page.locator('[data-my-races-tab="season"]').waitFor();assert(page.url().includes('year=2026'));
   await page.locator('[data-my-races-tab="plan"]').click();
   await panel.getByRole('button',{name:en?'Profile settings':'Nastavitve profila',exact:true}).click();await panel.getByText(en?'My preferences and updates':'Moje želje in obvestila',{exact:true}).click();await panel.locator('[data-runner-display-name]').fill('');await panel.getByRole('button',{name:en?'Save preferences':'Shranite nastavitve',exact:true}).click();await panel.getByText(en?'Preferences saved.':'Nastavitve so shranjene.',{exact:true}).waitFor();assert.equal(profile.displayName,null);assert.equal(await panel.locator('[data-profile-initials]').isVisible(),false);checks++;

  }

  await page.goto(origin+'/o-projektu-in-zasebnost/#moj-stk-zasebnost');assert.equal(await page.locator('#moj-stk-zasebnost').count(),1);assert.match(await page.locator('#moj-stk-zasebnost').innerText(),/My STK: account privacy/);assert.equal((await page.locator('#moj-stk-zasebnost').innerText()).includes('Račun še ni javno odprt'),staging);assert.match(await page.locator('#moj-stk-zasebnost').innerText(),/najmanj 16 let/);assert.match(await page.locator('#moj-stk-zasebnost').innerText(),/aged 16 or older/);checks++;
  await page.goto(origin+(en?'/en/terms-of-use/':'/pogoji-uporabe/'));const text=await page.locator('main').innerText();assert.equal(text.includes(en?'When launched, the optional free account':'Ob uvedbi bo neobvezni brezplačni račun'),staging);assert(text.includes(en?'optional free account':'Neobvezni brezplačni račun')||text.includes('neobvezni brezplačni račun'));assert.match(text,en?/aged 16 or older/:/najmanj 16 let/);checks++;
  if(growth&&!staging){await page.goto(origin+(en?'/en/':'/'));const news=page.locator('[data-news-entry="moj-stk-premium"]');assert.equal(await news.count(),1);assert.equal(await news.isVisible(),true);assert.equal(await news.locator('.news-cta').getAttribute('href'),path);assert.equal(await news.locator('..').getAttribute('class'),'news-grid');assert.equal(await page.locator('.news-grid [data-news-entry]').first().getAttribute('data-news-entry'),'data-partnership');checks+=2;}
  // Profile switches from confirmed to pending to confirmed only after the actual
  // account write succeeds. A rejected write must never claim synchronization.
  accountRaces=[sampleSaved];accountSnapshots=[];
  await page.goto(profileUrl);const confirmed=en?'Data is stored in My STK and available across your devices.':'Podatki so shranjeni v Mojem STK in dostopni na vaših napravah.';
  const expectHelper=async text=>{await page.waitForFunction(text=>document.querySelector('#race-detail-status-helper')?.textContent===text,text);};
  await expectHelper(confirmed);
  // Race profiles now keep personal tools in a closed disclosure by default.
  const personalGroup=page.locator('details#smart-my.smart-profile-disclosure');
  if(await personalGroup.count()&&await personalGroup.getAttribute('open')===null){const summary=personalGroup.locator(':scope > summary');await summary.focus();await summary.press('Enter');}
  const control=page.locator('[data-race-status-control]');assert.equal(await control.isVisible(),true);assert.equal(await control.inputValue(),'planning');checks++;
  await context.setOffline(true);await expectHelper(en?'Offline. Showing the last confirmed My STK data.':'Brez povezave. Prikazani so zadnji potrjeni podatki Mojega STK.');await context.setOffline(false);await expectHelper(confirmed);checks++;
  let releaseSync;syncGate=new Promise(resolve=>{releaseSync=resolve;});
  await control.selectOption('registered');await expectHelper(en?'Syncing to My STK … change not yet confirmed.':'Sinhronizacija z Mojim STK … sprememba še ni potrjena.');
  releaseSync();syncGate=null;await expectHelper(confirmed);assert.equal(accountRaces[0].status,'registered');checks++;
  rejectSync=true;await control.selectOption('following');await expectHelper(en?'Change not confirmed. Reload My STK before retrying.':'Sprememba ni potrjena. Pred ponovnim poskusom osvežite Moj STK.');assert.equal(accountRaces[0].status,'registered');checks++;
  assert.deepEqual(errors,[]);await context.close();
 }
 console.log('PASS',checks,'public candidate isolated browser assertions, 320/390/1440 SL/EN; zero guest account requests; challenge only after explicit click.');
}finally{await browser.close();}
