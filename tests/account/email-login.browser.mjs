import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {createPublicAccountRoute,PUBLIC_ACCOUNT_ORIGIN as origin,PUBLIC_POLICY_VERSION} from '../../.cache/account-test/src/server/account/public-account.js';
import {FEEDBACK_POLICY_VERSION,FEEDBACK_ADMIN_NOTICE_VERSION,FEEDBACK_FUTURE_USE_VERSION} from '../../.cache/account-test/src/feedback/contract.js';
const root=resolve(process.env.STK_TEST_DIST||'dist'),snapshot=resolve(process.env.STK_TEST_CATALOGUE||'tests/account/fixtures');
const schema=await readFile(new URL('../../src/server/account/schema-public.sql',import.meta.url),'utf8')+await readFile(new URL('../../src/server/account/schema-email-login.sql',import.meta.url),'utf8')+await readFile(new URL('../../src/server/feedback/schema-feedback.sql',import.meta.url),'utf8')+await readFile(new URL('../../src/server/feedback/schema-feedback-admin.sql',import.meta.url),'utf8')+await readFile(new URL('../../src/server/feedback/schema-feedback-ux.sql',import.meta.url),'utf8')+await readFile(new URL('../../src/server/account/schema-directory-notice.sql',import.meta.url),'utf8');
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
const browser=await chromium.launch({headless:true});
let checks=0;
try{
for(const [width,en] of [[375,false],[375,true],[390,false],[390,true],[1440,false],[1440,true]]){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');db.exec(schema);
 const now=Math.floor(Date.now()/1000);
 db.prepare("INSERT INTO runner_email_maintenance(singleton,status,checked_at) VALUES(1,'READY',?)").run(now);
 db.prepare("UPDATE feedback_maintenance SET state='ready',run_id='synthetic-email-integration',checked_at=?,valid_until=?").run(now,now+86400);
 db.prepare('INSERT INTO feedback_edition(edition_uid,race_id,canonical_date,opens_at,closes_at,verified_at,verified_until,proof_url,completed_at) VALUES (?,?,?,?,?,?,?,?,?)').run('demoA','RdemoA','2026-11-08',now-200,now+10000,now-300,now+10000,'https://synthetic.invalid/proof',now-300);
 db.prepare('INSERT INTO feedback_snapshot(edition_uid,snapshot_version,year,master_row,title,event_date,event_place,event_region) VALUES (?,?,?,?,?,?,?,?)').run('demoA','snap1',2026,257,'Celjski mali maraton','2026-11-08','Celje','Savinjska');
 db.prepare('UPDATE feedback_snapshot SET sealed=1 WHERE edition_uid=? AND snapshot_version=?').run('demoA','snap1');
 db.prepare('UPDATE feedback_edition SET current_snapshot=?,state=? WHERE edition_uid=?').run('snap1','open','demoA');
 const api={prepare:sql=>({bind:(...args)=>({first:async()=>db.prepare(sql).get(...args)??null,run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}}),sql,args})}),batch:async statements=>{db.exec('BEGIN');try{const results=statements.map(x=>({meta:{changes:Number(db.prepare(x.sql).run(...x.args).changes)}}));db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}}};
 const env={STK_RUNNER_DIRECTORY_SCHEMA_READY:'true',STK_RUNNER_DIRECTORY_ENABLED:'true',STK_RUNNER_DIRECTORY_POLICY_APPROVED:'runner-directory-2027-v1',STK_RUNNER_EMAIL_LOGIN_ENABLED:'true',STK_RUNNER_EMAIL_SCHEMA_READY:'true',STK_RUNNER_EMAIL_POLICY_APPROVED:'email-login-v1',STK_RUNNER_ACCOUNT_ENABLED:'true',STK_RUNNER_REGISTRATION_ENABLED:'true',STK_RUNNER_ACCESS_MODE:'public',STK_RUNNER_PUBLIC_DB:api,STK_RUNNER_GOOGLE_CLIENT_ID:'synthetic',STK_RUNNER_GOOGLE_CLIENT_SECRET:'fixture',STK_RUNNER_SUBJECT_SECRET:'s'.repeat(48),STK_RUNNER_RATE_SECRET:'r'.repeat(48),STK_TURNSTILE_SECRET_KEY:'synthetic-no-network',STK_RUNNER_POLICY_APPROVED:PUBLIC_POLICY_VERSION,STK_RUNNER_PROFILE_ENABLED:'true',STK_FEEDBACK_STORAGE_READY:'true',STK_FEEDBACK_COLLECT:'true',STK_FEEDBACK_POLICY_APPROVED:FEEDBACK_POLICY_VERSION,STK_FEEDBACK_SUMMARIES:'false',STK_FEEDBACK_ADMIN_SCHEMA_READY:'true',STK_FEEDBACK_TELEMETRY_ENABLED:'true',STK_FEEDBACK_ADMIN_POLICY_APPROVED:FEEDBACK_ADMIN_NOTICE_VERSION,STK_FEEDBACK_UX_SCHEMA_READY:'true',STK_FEEDBACK_UX_POLICY_APPROVED:FEEDBACK_FUTURE_USE_VERSION};
 let mail=null,errors=[],leaks=[],recoverySecret=null;
 const app=createPublicAccountRoute({provider:{authorize({state}){return 'https://accounts.google.com/test?state='+state;},exchange:async p=>({subject:p.code,email:p.code+'@example.invalid',givenName:'Test'})},verify:async()=>({success:true,hostname:'tekaski-koledar.si',action:'runner-account-start',challenge_ts:new Date().toISOString()}),emailSender:async m=>{mail=m}});
 const context=await browser.newContext({viewport:{width,height:width===375?667:900}});
 await context.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(recoverySecret&&(u.href.includes(recoverySecret)||(u.searchParams.get('action')!=='email-start'&&(r.request().postData()||'').includes(recoverySecret))))leaks.push('recovery credential leak');
  if(mail&&u.searchParams.get('action')!=='email-finish'){
   const token=new URL(mail.link).hash.slice('#stk-email-login='.length);
   if(u.href.includes(token)||(r.request().postData()||'').includes(token))leaks.push('credential leak');
  }
  if(u.hostname==='challenges.cloudflare.com')return r.fulfill({contentType:'application/javascript',body:"window.turnstile={render:(node,options)=>{node.textContent='Synthetic test';setTimeout(()=>options.callback('synthetic-browser-token'),0);return 'test';},remove:()=>{}};"});
  if(u.hostname==='stk-master-api.igor-kalsek.workers.dev'){const year=u.searchParams.get('year')||'2026';const file=(u.pathname.includes('additional')?'additional-':'master-')+year+'.json';try{return r.fulfill({contentType:'application/json',body:await readFile(resolve(snapshot,file))})}catch{return r.fulfill({status:404})}}
  if(u.origin!==origin)return r.abort();
  if(u.pathname==='/api/runner-account'){
   const raw=r.request(),headers=new Headers(await raw.allHeaders());headers.set('CF-Connecting-IP','192.0.2.10');
   const res=await app(new Request(u.href,{method:raw.method(),headers,...(raw.method()==='POST'?{body:raw.postData()}: {})}),env);
   for(const c of res.headers.getSetCookie()){const m=/^([^=]+)=([^;]*)/.exec(c);if(m){const max=Number(/Max-Age=(\d+)/.exec(c)?.[1]||0);await context.addCookies([{name:m[1],value:m[2],domain:'tekaski-koledar.si',path:'/',secure:true,httpOnly:!m[1].endsWith('-hint'),sameSite:'Lax',expires:max?Math.floor(Date.now()/1000)+max:1}]);}}
   return r.fulfill({status:res.status,contentType:'application/json',body:await res.text()});
  }
  if(u.pathname.startsWith('/api/'))return r.fulfill({status:404});
  const file=resolve(root,'.'+u.pathname+(u.pathname.endsWith('/')?'index.html':''));if(!file.startsWith(root+'/'))return r.abort();
  let payload;try{payload={contentType:mime[extname(file)]||'application/octet-stream',body:await readFile(file)};}catch{payload={status:404};}
  // Fast redirects may cancel an already intercepted static request. Fulfill once,
  // never attempt a second 404 on the same route. Do not mask an API or page assertion.
  try{await r.fulfill(payload);}catch(e){if(!String(e).includes('Route is already handled!'))throw e;}

 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));
 if(en)await page.addInitScript(()=>localStorage.setItem('stkAnalyticsOptOut','true'));
 const path=en?'/en/my-races/':'/moji-teki/';
 const racePath=(en?'/en/races/2026/':'/tek/2026/')+'r000257-celjski-mali-maraton/';
 await page.goto(origin+racePath);
 await page.getByRole('button',{name:en?'Share feedback':'Delite izkušnjo',exact:true}).click();
 await page.waitForURL(origin+path);
 const panel=page.locator('[data-runner-account]');
 const button=panel.getByRole('button',{name:en?'Continue with email':'Nadaljujte z e-pošto',exact:true});await button.waitFor();await button.click();
 const form=panel.locator('[data-email-start]');await form.waitFor();assert.equal(await panel.locator('.runner-account-head').isVisible(),false);const bounds=await panel.boundingBox();assert.ok(bounds.width<=480.5);assert.equal(await page.locator('.mr-portal-mark').isVisible(),true);assert.ok(await page.locator('.mr-obzorje-personal h1').evaluate(e=>parseFloat(getComputedStyle(e).fontSize))>=21);assert.equal(await page.locator('.mr-obzorje-personal h1').evaluate(e=>getComputedStyle(e).textTransform),'none');if(process.env.STK_TEST_UX_SCREENS)await page.screenshot({path:process.env.STK_TEST_UX_SCREENS+'/'+(en?'en':'sl')+'-'+width+'-login.png'});await form.locator('input[type=email]').fill('synthetic@example.invalid');
 for(const c of await form.locator('input[type=checkbox]').all())await c.check();
 await form.getByRole('button',{name:en?'Send sign-in link':'Pošljite prijavno povezavo',exact:true}).click();
 await form.locator('[data-email-paste]').waitFor();assert.ok(mail);assert.equal(db.prepare('select count(*) n from runner_accounts').get().n,0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 // Copy link into original tab (works even when email client opened it in another browser).
 if(width<=390){await form.locator('[data-email-paste]').fill(mail.link);await form.getByRole('button',{name:en?'Use link':'Uporabite povezavo',exact:true}).click();}
 else{await page.goto(mail.link);await panel.locator('[data-email-confirmation]').waitFor();assert.equal(await page.evaluate(()=>location.hash),'');}
 await panel.locator('[data-email-confirmation]').getByRole('button',{name:en?'Confirm':'Potrdite',exact:true}).click();
 await page.waitForURL(origin+racePath+'?feedback=1#race-feedback');
 const quick=page.locator('dialog.stk-feedback-form[open]');await quick.waitFor();
 assert.equal(await quick.locator('.stk-feedback-chip').count(),16);
 assert.equal(await quick.locator('details').count(),0);
 await quick.locator('label:has(input[value=yes])').click();
 await quick.locator('.stk-feedback-topics').first().getByRole('button').first().click();
 await quick.getByRole('button',{name:en?'Submit feedback and agree':'Oddajte mnenje in se strinjajte'}).click();
 await quick.waitFor({state:'detached'});
 assert.equal(db.prepare('select future_use from feedback_entry where edition_uid=?').get('demoA').future_use,FEEDBACK_FUTURE_USE_VERSION);
 assert.equal(db.prepare('select strength_detail from feedback_entry where edition_uid=?').get('demoA').strength_detail,'value');
 assert.equal(db.prepare('select admin_notice from feedback_entry where edition_uid=?').get('demoA').admin_notice,FEEDBACK_ADMIN_NOTICE_VERSION);
 assert.equal(db.prepare("select total from runner_public_daily where kind='public:feedback_submitted'").get().total,1);
 await page.goto(origin+path);
 await panel.getByRole('button',{name:en?'Profile settings':'Nastavitve profila',exact:true}).waitFor();assert.equal(db.prepare('select count(*) n from runner_accounts').get().n,1);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 const currentOwner=db.prepare('select account_id from runner_accounts').get().account_id;
 await panel.getByRole('button',{name:en?'Profile settings':'Nastavitve profila',exact:true}).click();
 await panel.locator('[data-account-management]>summary').click();
 const directory=panel.locator('[data-directory-notice]');
 if(await directory.count()){
   await directory.locator('summary').first().click();await directory.locator('input[type=checkbox]').waitFor();assert.equal(await directory.locator('input[type=checkbox]').isChecked(),false);
   assert.equal(db.prepare('select count(*) n from runner_directory_notice').get().n,0);
   await directory.locator('input[type=checkbox]').check();await directory.locator('details summary').click();await directory.locator('input[type=email]').fill('synthetic@example.invalid');
   await directory.getByRole('button',{name:en?'Save choice':'Shranite izbiro',exact:true}).click();
   await directory.getByRole('button',{name:en?'Withdraw permission and retained sign-in email':'Umaknite dovoljenje in shranjeni prijavni naslov',exact:true}).waitFor();
   const captured=db.prepare('select * from runner_directory_notice').get();assert.ok(captured.login_email_cipher);assert.ok(!JSON.stringify(captured).includes('synthetic@example.invalid'));
   await directory.locator('summary').first().click();await directory.locator('input[type=email]').waitFor({state:'detached'});
 }
 await panel.getByRole('button',{name:en?'Create recovery code':'Pripravite obnovitveno kodo',exact:true}).click();
 const output=panel.locator('[data-account-management] output');await output.waitFor();recoverySecret=await output.innerText();assert.match(recoverySecret,/^[A-Za-z0-9_-]{43}$/);
 await panel.getByRole('button',{name:en?'I saved the code':'Kodo sem shranil/a',exact:true}).click();
 await panel.getByRole('button',{name:en?'Sign out':'Odjava',exact:true}).click();
 await panel.getByRole('button',{name:en?'Recover access with a recovery code':'Obnovite dostop z obnovitveno kodo',exact:true}).click();
 const recoverForm=panel.locator('[data-email-start]');
 await recoverForm.locator('input[type=email]').fill('recovered@example.invalid');
 await recoverForm.locator('input[type=password]').fill(recoverySecret);
 for(const c of await recoverForm.locator('input[type=checkbox]').all())await c.check();
 await recoverForm.getByRole('button',{name:en?'Send sign-in link':'Pošljite prijavno povezavo',exact:true}).click();
 await recoverForm.locator('[data-email-paste]').waitFor();await recoverForm.locator('[data-email-paste]').fill(mail.link);
 await recoverForm.getByRole('button',{name:en?'Use link':'Uporabite povezavo',exact:true}).click();
 await panel.locator('[data-email-confirmation]').getByRole('button',{name:en?'Confirm':'Potrdite',exact:true}).click();
 await panel.locator('[data-email-confirmation]').waitFor({state:'detached'});
 await panel.getByRole('button',{name:en?'Profile settings':'Nastavitve profila',exact:true}).waitFor();
 assert.equal(db.prepare('select account_id from runner_email_identities').get().account_id,currentOwner);
 assert.equal(db.prepare('select count(*) n from runner_email_recovery').get().n,0);
 const oldHash=db.prepare('select email_hash from runner_email_identities').get().email_hash;
 await panel.getByRole('button',{name:en?'Profile settings':'Nastavitve profila',exact:true}).click();
 await panel.locator('[data-account-management]>summary').click();
 await panel.getByRole('button',{name:en?'Change sign-in email':'Spremenite prijavni e-naslov',exact:true}).click();
 const changeForm=panel.locator('[data-email-start]');await changeForm.locator('input[type=email]').fill('changed@example.invalid');
 for(const c of await changeForm.locator('input[type=checkbox]').all())await c.check();
 await changeForm.getByRole('button',{name:en?'Send sign-in link':'Pošljite prijavno povezavo',exact:true}).click();
 await changeForm.locator('[data-email-paste]').waitFor();await changeForm.locator('[data-email-paste]').fill(mail.link);
 await changeForm.getByRole('button',{name:en?'Use link':'Uporabite povezavo',exact:true}).click();
 await panel.locator('[data-email-confirmation]').getByRole('button',{name:en?'Confirm':'Potrdite',exact:true}).click();
 await panel.locator('[data-email-confirmation]').waitFor({state:'detached'});
 await panel.getByRole('button',{name:en?'Profile settings':'Nastavitve profila',exact:true}).waitFor();
 assert.equal(db.prepare('select account_id from runner_email_identities').get().account_id,currentOwner);
 assert.notEqual(db.prepare('select email_hash from runner_email_identities').get().email_hash,oldHash);
 assert.equal(db.prepare('select account_id from feedback_entry').get().account_id,currentOwner);assert.equal(db.prepare('select future_use from feedback_entry').get().future_use,FEEDBACK_FUTURE_USE_VERSION);
 assert.equal(errors.length,0,errors.join('\n'));assert.equal(leaks.length,0);checks++;
 await context.unrouteAll({behavior:'wait'}); await context.close();db.close();
}
console.log('Email and quick-feedback integration: '+checks+'/6 SL/EN mobile/desktop (local intercept, synthetic delivery)');
}catch(e){console.error(e);throw e;}finally{await browser.close();}
