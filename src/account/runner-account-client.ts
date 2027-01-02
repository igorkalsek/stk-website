import {mountDirectoryNotice} from './runner-directory-client.js';
import { guidedMyRaces } from '../utils-guided-my-races.js';
import {PROFILE_CONSENT_VERSION,PROFILE_NAME_CHOICE_VERSION,PROFILE_REGIONS,parseProfilePreferences,parseRunnerDisplayName,displayInitials,type ContactChoices,type RunnerProfile} from './runner-profile-contract.js';
import {PREFERENCE_DISTANCE_BUCKETS,PREFERENCE_SURFACE_CATEGORIES} from '../utils-race-preferences.js';
import {formatEnglishRegion} from '../utils-english.js';
import {createMyRacesBackup} from '../utils-my-races-backup.js';
import {SAVED_RACE_STATUS_LABELS,readSavedRaces} from '../utils-saved-races.js';
import {parseImport,parseAccount,previewImport,type AccountView,type ImportData} from './runner-account-contract.js';
import {runnerCall as call,readyRunnerStorage,refreshRunnerStorage,getRunnerAccount,adoptRunnerAccount,settleRunnerStorage,getGuestStorage,clearGuestOverride,notifyRunnerSessionChanged,type RunnerApi as Api,publicAccountEnabled} from './runner-storage.js';
import {PUBLIC_POLICY_VERSION,MIN_RUNNER_ACCOUNT_AGE,EMAIL_LOGIN_POLICY_VERSION} from './account-public-config.js';
const elm=<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string,cls?:string)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
export function initRunnerAccountPreview(root:ParentNode=document){
 const found=root.querySelector<HTMLElement>('[data-runner-account]');if(!found||found.dataset.ready==='true')return;const host:HTMLElement=found;
 host.dataset.ready='true';
 const isPublic=host.dataset.publicAccount==='true',profileEnabled=host.dataset.profileEnabled==='true';if(isPublic&&!publicAccountEnabled){host.hidden=true;return;}
 const en=host.dataset.language==='en',lang=en?'en':'sl';
 const emailEnabled=isPublic&&host.dataset.emailLogin==='true';
 let emailToken:string|null=null;
 const receiveEmailToken=()=>{
  if(!emailEnabled||!location.hash.startsWith('#stk-email-login='))return false;
  const token=location.hash.slice('#stk-email-login='.length);
  emailToken=/^[A-Za-z0-9_-]{43}$/.test(token)?token:null;
  history.replaceState(null,'',location.pathname+location.search);
  return !!emailToken;
 };
 receiveEmailToken();
 const t=(sl:string,eng:string)=>en?eng:sl;
 const buttons=host.querySelector<HTMLElement>('[data-account-controls]')!,priv=host.querySelector<HTMLElement>('[data-account-private]')!,msg=host.querySelector<HTMLElement>('[data-account-message]')!;
 let view:AccountView|null=null,canDelete=false,busy=false,generation=0,profileOpen=false;let openPreferences=()=>{};
 let displayName:string|null=null,badge:string|null=null;let historyDraft:{context:string;surface?:string;distance?:string}|null=null;
 const subtitle=root.querySelector<HTMLElement>('[data-mr-profile-greeting]');
 const updateIdentity=()=>{
  const trigger=buttons.querySelector<HTMLElement>('.runner-profile-trigger');if(!trigger)return;
  const avatar=trigger.querySelector<HTMLElement>('[data-profile-avatar]'), initials=trigger.querySelector<HTMLElement>('[data-profile-initials]'), icon=avatar?.querySelector('svg'),name=trigger.querySelector<HTMLElement>('[data-profile-display-name]'),medal=trigger.querySelector<HTMLElement>('[data-profile-badge]');
  if(avatar)avatar.classList.toggle('has-achievement',!!badge);
  if(initials){initials.textContent=displayName?displayInitials(displayName):'';initials.hidden=!displayName;}
  if(icon)icon.classList.toggle('mr-avatar-icon-hidden',!!displayName);
  if(name)name.textContent=displayName||t('Profil','Profile');
  if(medal){medal.textContent=badge||'';medal.hidden=!badge;}
  if(subtitle)subtitle.textContent=displayName?t('Pozdravljeni, '+displayName+'.','Hello, '+displayName+'.'):t('Vaša tekaška sezona.','Your running season.');
 };
 host.addEventListener('stk:open-preferences',()=>openPreferences());
 host.addEventListener('stk:history-preferences',e=>{if(!guidedMyRaces()||getRunnerAccount().mode!=='account')return;const detail=(e as CustomEvent<{surface?:string;distance?:string}>).detail;if(!detail)return;historyDraft={context:getRunnerAccount().context,surface:PREFERENCE_SURFACE_CATEGORIES.some(k=>k===detail.surface)?detail.surface:undefined,distance:PREFERENCE_DISTANCE_BUCKETS.some(k=>k===detail.distance)?detail.distance:undefined};openPreferences();const panel=priv.querySelector<HTMLElement>('[data-profile-panel]');if(panel)void mountProfile(panel);});
 host.addEventListener('stk:runner-display',e=>{if(getRunnerAccount().mode!=='account')return;const detail=(e as CustomEvent<{name?:unknown;badge?:string|null}>).detail;if(!detail)return;if(Object.hasOwn(detail,'name'))displayName=parseRunnerDisplayName(detail.name)??null;if(Object.hasOwn(detail,'badge'))badge=typeof detail.badge==='string'?detail.badge:null;updateIdentity();});

 const message=(s:string)=>{msg.textContent=s;};
 const button=(label:string,fn:()=>void,cls='')=>{const b=elm('button',label,'runner-button '+cls);b.type='button';b.addEventListener('click',()=>{if(!busy)fn();});return b;};
 const lock=(on:boolean)=>{busy=on;host.querySelectorAll<HTMLButtonElement|HTMLSelectElement>('button,select').forEach(e=>{e.disabled=on;});};
 const description=host.querySelector<HTMLElement>('[data-account-description]');
 const clear=()=>{if(localHint)localHint.hidden=true;generation++;view=null;profileOpen=false;openPreferences=()=>{};historyDraft=null;displayName=null;badge=null;if(subtitle)subtitle.textContent=t('Vaša tekaška sezona.','Your running season.');canDelete=false;priv.replaceChildren();priv.hidden=true;buttons.replaceChildren();};
 type Turnstile={render:(target:HTMLElement,options:Record<string,unknown>)=>string;remove:(id:string)=>void};
 const turnstile=()=> (window as unknown as {turnstile?:Turnstile}).turnstile;
 async function challenge(target:HTMLElement):Promise<string>{
  const key=host.dataset.sitekey;if(!key)throw Error('challenge unavailable');
  if(!turnstile()){
   await new Promise<void>((resolve,reject)=>{let script=document.querySelector<HTMLScriptElement>('script[data-runner-turnstile]');if(!script){script=document.createElement('script');script.dataset.runnerTurnstile='true';script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;document.head.append(script);}
    const timeout=setTimeout(()=>reject(Error('challenge unavailable')),12000);script.addEventListener('load',()=>{clearTimeout(timeout);resolve()},{once:true});script.addEventListener('error',()=>{clearTimeout(timeout);script!.remove();reject(Error('challenge unavailable'))},{once:true});if(turnstile()){clearTimeout(timeout);resolve();}});
  }
  const api=turnstile();if(!api)throw Error('challenge unavailable');
  let widget='';try{return await new Promise<string>((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('challenge timeout')),120000);const fail=()=>{clearTimeout(timeout);reject(Error('challenge failed'));};widget=api.render(target,{sitekey:key,action:'runner-account-start',language:lang,size:'flexible',callback:(token:unknown)=>{clearTimeout(timeout);typeof token==='string'&&token?resolve(token):reject(Error('challenge failed'));},'error-callback':fail,'expired-callback':fail,'timeout-callback':fail});});}finally{if(widget)try{api.remove(widget)}catch{}}
 }
 const login=async(ageConfirmed=false,challengeTarget?:HTMLElement,contact?:ContactChoices,importName=false)=>{if(busy)return;lock(true);try{clearGuestOverride();const fields={returnPath:en?'/en/my-races/':'/moji-teki/'};const {r,v}=await call('start',isPublic?{...fields,ageConfirmed,termsAccepted:ageConfirmed,policyVersion:PUBLIC_POLICY_VERSION,turnstileToken:await challenge(challengeTarget!),...(contact&&(contact.alerts||contact.news)?{contact,contactPolicy:PROFILE_CONSENT_VERSION}:{}),...(importName?{nameChoice:PROFILE_NAME_CHOICE_VERSION}:{})}:fields);if(!r.ok||!v.url)throw Error();const url=new URL(v.url,location.origin);if(url.origin!=='https://accounts.google.com')throw Error();if(guidedMyRaces())try{sessionStorage.setItem('stk-guided-auth-return',JSON.stringify({time:Date.now(),path:fields.returnPath,year:new URLSearchParams(location.search).get('year')}));}catch{}location.assign(url.href);}catch{message(t('Prijava ni na voljo. Vaši lokalni teki ostajajo dostopni.','Sign-in is unavailable. Your local races remain accessible.'));}finally{lock(false);}};
 const localHint=host.querySelector<HTMLElement>('[data-account-local-hint]');
 const updateGuestHint=()=>{if(!localHint)return;localHint.hidden=host.dataset.accountState!=='guest'||readSavedRaces(getGuestStorage()).state.races.length===0;};
 window.addEventListener('stk:saved-races-changed',updateGuestHint);
 function guest(){clear();host.dataset.accountState='guest';host.hidden=false;updateGuestHint();const accountTitle=host.querySelector<HTMLElement>('[data-account-title]');if(accountTitle)accountTitle.textContent=guidedMyRaces()?t('Vaši teki na vseh napravah','Your races on every device'):t('Odklenite celoten Moj STK. Brezplačno.','Unlock all of My STK. Free.');if(description)description.textContent=guidedMyRaces()?t('Teke lahko shranjujete tudi brez računa.','Save races without an account.'):t('Teke lahko shranjujete tudi brez računa. Brezplačen račun vam odpre napredne možnosti.','Save races without an account or unlock advanced features with a free account.');
  buttons.append(button(t('Nadaljujte z Googlom','Continue with Google'),()=>{
   if(!isPublic){void login();return;}if(priv.querySelector('[data-public-login]'))return;priv.querySelector('[data-email-start]')?.remove();priv.hidden=false;
   const panel=elm('div',undefined,'runner-row runner-signup-panel');panel.dataset.publicLogin='true';
   panel.append(elm('h3',t('Brezplačen račun Moj STK','Free My STK account')));
   const makeCheck=(copy:string)=>{const label=elm('label',undefined,'runner-choice'),check=elm('input');check.type='checkbox';label.append(check,document.createTextNode(copy));panel.append(label);return check;};
   const age=makeCheck(t(`Star/a sem vsaj ${MIN_RUNNER_ACCOUNT_AGE} let.`,`I am at least ${MIN_RUNNER_ACCOUNT_AGE} years old.`));
   const terms=makeCheck(t('Poznam pogoje uporabe in politiko zasebnosti.','I have read the terms of use and privacy notice.'));
   const privacy=elm('p',undefined,'runner-note');const policy=elm('a',t('Pogoji','Terms'));policy.href=en?'/en/terms-of-use/':'/pogoji-uporabe/';const privacyLink=elm('a',t('Zasebnost','Privacy'));privacyLink.href='/o-projektu-in-zasebnost/#moj-stk-zasebnost';privacy.append(policy,document.createTextNode(' · '),privacyLink);
   const target=elm('div');const validation=elm('p',undefined,'runner-note');validation.setAttribute('role','status');
   if(profileEnabled)panel.append(elm('p',t('Googlovo ime je za pozdrav, e-naslov za račun in podporo. Oboje lahko odstranite v nastavitvah. Promocija le z vašo privolitvijo.','Google first name is for your greeting, email for account support. Remove either in settings. Promotions require your consent.'),'runner-note'));
   panel.append(privacy,elm('p',t('Uporaba brez prijave ostaja na voljo. Teke s te naprave lahko prenesete po prijavi, le z vašo potrditvijo.','You can continue without an account. Import races from this device after signing in, only with your confirmation.'),'runner-note'),validation,target,button(t('Nadaljujte','Continue'),()=>{if(!age.checked||!terms.checked){validation.textContent=t('Potrdite starost in seznanitev s pogoji.','Confirm your age and acknowledgement of the terms.');(!age.checked?age:terms).focus();return;}validation.textContent='';void login(true,target);},'runner-primary'),button(t('Prekličite','Cancel'),()=>{panel.remove();priv.hidden=true;buttons.querySelector('button')?.focus();}));priv.append(panel);age.focus();
  },'runner-primary'));
  if(emailEnabled){
   buttons.append(button(t('Nadaljujte z e-pošto','Continue with email'),()=>showEmailForm(priv,false),'runner-primary'));
   buttons.append(button(t('Obnovite dostop z obnovitveno kodo','Recover access with a recovery code'),()=>showEmailForm(priv,false,false,true),'runner-recovery-link'));
   if(emailToken)showEmailConfirmation(priv);
  }
 }

 const showEmailConfirmation=(container:HTMLElement)=>{
  container.hidden=false;container.querySelector('[data-email-confirmation]')?.remove();
  const panel=elm('div',undefined,'runner-row runner-signup-panel');panel.dataset.emailConfirmation='true';
  panel.append(elm('h3',t('Potrdite prijavo z e-pošto','Confirm email sign-in')),elm('p',t('Povezava je veljavna 10 minut. Potrdite samo, če ste prijavo zahtevali sami.','The link expires in 10 minutes. Confirm only if you requested it yourself.')));
  panel.append(button(t('Potrdite','Confirm'),async()=>{
   if(!emailToken)return;lock(true);
   try{const result=await call('email-finish',{token:emailToken});
    if(!result.r.ok||!result.v.url||!(['/moji-teki/?account=ready','/en/my-races/?account=ready','/moji-teki/?account=email-changed','/en/my-races/?account=email-changed','/moji-teki/?account=recovered','/en/my-races/?account=recovered'].includes(result.v.url)||/^\/(?:tek|en\/races)\/20\d{2}\/r\d{6}-[a-z0-9-]+\/\?feedback=1#race-feedback$/.test(result.v.url)))throw Error();
    emailToken=null;clearGuestOverride();notifyRunnerSessionChanged();if(result.v.url.includes('?feedback=1#race-feedback'))try{sessionStorage.removeItem('stk-feedback-return-v1')}catch{}location.assign(result.v.url);
   }catch{emailToken=null;message(t('Prijavna povezava ni veljavna ali je bila odprta v drugem brskalniku. Zahtevajte novo povezavo.','The link is invalid or was opened in another browser. Request a new link.'));panel.remove();}
   finally{lock(false);}
  },'runner-primary'));
  panel.append(button(t('Prekličite','Cancel'),()=>{emailToken=null;panel.remove();}));
  container.prepend(panel);
 };
 const showEmailForm=(container:HTMLElement,linkExisting:boolean,changeEmail=false,recover=false)=>{
  if(container.querySelector('[data-email-start]'))return;container.hidden=false;
  container.querySelector('[data-public-login]')?.remove();
  const panel=elm('div',undefined,'runner-row runner-signup-panel');panel.dataset.emailStart='true';
  panel.append(elm('h3',recover?t('Obnovite dostop do računa','Recover your account'):changeEmail?t('Spremenite prijavni e-naslov','Change sign-in email'):linkExisting?t('Povežite prijavo z e-pošto','Link email sign-in'):t('Prijava brez gesla','Passwordless sign-in')));
  panel.append(elm('p',recover?t('Vnesite shranjeno obnovitveno kodo in nov e-naslov, do katerega imate dostop. Ko potrdite povezavo, bomo ohranili vaš račun in teke ter preklicali prejšnje seje. Koda je namenjena enkratni uporabi.','Enter your saved recovery code and a new email address you control. Confirm the link to keep your account and races and revoke previous sessions. The recovery code is single-use.'):changeEmail?t('Na novi e-naslov pošljemo povezavo. Potrebna je sveža prijava s starim naslovom. Po potrditvi stari naslov ne bo več veljal in druge seje bodo preklicane.','We send a link to the new address. A recent sign-in using the old email is required. After confirmation the old email stops working, and other sessions are revoked.'):linkExisting?t('Povežite naslov z obstoječim računom. Vsi vaši teki ostanejo. Za povezavo je potrebna sveža prijava z Googlom.','Link an email address to your existing account. All your races stay. A recent Google sign-in is required.'):t('Pošljemo vam enkratno prijavno povezavo. Že uporabljate Google? Najprej povežite e-pošto v svojem profilu.','We send a one-time sign-in link. Already using Google? Link your email in your profile first.')));
  if(!recover&&!changeEmail&&!linkExisting){const details=elm('details',undefined,'runner-management');details.append(elm('summary',t('Varnost in obnovitev dostopa','Security and account recovery')),elm('p',t('Po prijavi pripravite obnovitveno kodo. Brez dostopa do predala in kode ponastavitev prek podpore ni mogoča.','After sign-in, create a recovery code. Without your mailbox and code, support cannot reset access.'),'runner-note'));panel.append(details);}
  const label=elm('label',t('E-poštni naslov','Email address'));const input=elm('input');input.type='email';input.autocomplete='email';input.required=true;input.maxLength=254;label.append(input);panel.append(label);
  const recoveryInput=recover?elm('input'):null;
  if(recoveryInput){const recoveryLabel=elm('label',t('Obnovitvena koda','Recovery code'));recoveryInput.type='password';recoveryInput.autocomplete='off';recoveryInput.required=true;recoveryInput.maxLength=43;recoveryInput.pattern='[A-Za-z0-9_\\-]{43}';recoveryLabel.append(recoveryInput);panel.append(recoveryLabel);}
  const check=(copy:string)=>{const label=elm('label',undefined,'runner-choice'),input=elm('input');input.type='checkbox';label.append(input,document.createTextNode(copy));panel.append(label);return input;};
  const age=check(t('Star/a sem vsaj 16 let.','I am at least 16 years old.'));
  const terms=check(t('Poznam pogoje uporabe in politiko zasebnosti.','I have read the terms of use and privacy notice.'));
  const ack=linkExisting||changeEmail||recover?null:check(t('Nimam drugega Google računa Moj STK ali pa sem ga že povezal/a z e-pošto.','I have no other Google-based My STK account, or already linked it to email.'));
  const privacy=elm('p',undefined,'runner-note'),a=elm('a',t('Pogoji','Terms')),p=elm('a',t('Zasebnost','Privacy'));a.href=en?'/en/terms-of-use/':'/pogoji-uporabe/';p.href='/o-projektu-in-zasebnost/#moj-stk-zasebnost';privacy.append(a,document.createTextNode(' · '),p);panel.append(privacy);
  const status=elm('p',undefined,'runner-note');status.setAttribute('role','status');const target=elm('div');panel.append(status,target);
  panel.append(button(t('Pošljite prijavno povezavo','Send sign-in link'),async()=>{
   if(!input.checkValidity()||recoveryInput&&!recoveryInput.checkValidity()||!age.checked||!terms.checked||(ack&&!ack.checked)){input.reportValidity();recoveryInput?.reportValidity();status.textContent=t('Vnesite e-naslov in potrdite zahtevane pogoje.','Enter an email address and confirm the requirements.');return;}
   lock(true);try{
    const returnPath=en?'/en/my-races/':'/moji-teki/';
    let feedbackReturn:string|undefined;
    if(!linkExisting&&!changeEmail)try{const x=JSON.parse(sessionStorage.getItem('stk-feedback-return-v1')||'null');if(x&&typeof x.at==='number'&&Date.now()-x.at>=0&&Date.now()-x.at<1800000&&typeof x.path==='string'&&/^\/(?:tek|en\/races)\/20\d{2}\/r\d{6}-[a-z0-9-]+\/$/.test(x.path)&&x.path.length<=300)feedbackReturn=x.path;}catch{}
    const {r,v}=await call('email-start',{email:input.value,emailPolicyVersion:EMAIL_LOGIN_POLICY_VERSION,linkExisting,...(changeEmail?{changeEmail:true}:{}),...(recover&&recoveryInput?{recoveryCode:recoveryInput.value.trim()}:{}),...(linkExisting||changeEmail||recover?{}:{acknowledgeNew:true}),...(feedbackReturn?{feedbackReturn}:{}),returnPath,ageConfirmed:true,termsAccepted:true,policyVersion:PUBLIC_POLICY_VERSION,turnstileToken:await challenge(target)});
    if(v.code==='fresh_email_required'){status.textContent=t('Za spremembo se odjavite in ponovno prijavite s starim e-naslovom.','Sign out and sign in again with your old email before changing it.');return;}
    if(v.code==='fresh_google_required'){status.textContent=t('Za povezovanje se odjavite in ponovno prijavite z Googlom.','Sign out and sign in again with Google to link your email.');return;}
    if(!r.ok)throw Error();
    input.value='';if(recoveryInput)recoveryInput.value='';status.textContent=t('Če je zahteva sprejeta, boste prejeli povezavo. Odprite jo v istem brskalniku ali jo kopirajte in prilepite spodaj. V ta zavihek se vrnite, da ohranite nedokončan načrt.','If the request is accepted, you will receive a link. Open it in the same browser, or copy and paste the link below. Return to this tab to keep your unfinished plan.');
    if(guidedMyRaces())try{sessionStorage.setItem('stk-guided-auth-return',JSON.stringify({time:Date.now(),path:returnPath,year:new URLSearchParams(location.search).get('year')}));}catch{}
    if(!panel.querySelector('[data-email-paste]')){const paste=elm('input');paste.dataset.emailPaste='true';paste.autocomplete='off';paste.type='password';paste.placeholder=t('Prilepite prijavno povezavo','Paste the sign-in link');panel.append(paste,button(t('Uporabite povezavo','Use link'),()=>{
     try{const u=new URL(paste.value.trim());if(u.origin!==location.origin||!['/moji-teki/','/en/my-races/'].includes(u.pathname)||!/^#stk-email-login=[A-Za-z0-9_-]{43}$/.test(u.hash))throw Error();emailToken=u.hash.slice('#stk-email-login='.length);paste.value='';showEmailConfirmation(container);}catch{status.textContent=t('Povezava ni veljavna.','Invalid link.');}
    }));}
   }catch{status.textContent=t('Prijava trenutno ni dosegljiva. Poskusite znova.','Sign-in is unavailable. Try again.');}finally{lock(false);}
  },'runner-primary'),button(t('Prekličite','Cancel'),()=>{panel.remove();if(host.dataset.accountState==='guest'){container.hidden=true;buttons.querySelector('button')?.focus();}}));
  container.append(panel);input.focus();
 };

 const accept=(v:Api)=>{adoptRunnerAccount(v);view=getRunnerAccount().view;canDelete=getRunnerAccount().canDelete;};
 async function load(announce=false){const mine=++generation;try{await readyRunnerStorage();if(announce)await refreshRunnerStorage();if(mine!==generation)return;const state=getRunnerAccount();if(state.mode==='guest'){guest();if(announce)message(t('Račun ni prijavljen.','Not signed in.'));return;}if(state.mode!=='account'||!state.view)throw Error();view=state.view;canDelete=state.canDelete;render();if(announce){const p=priv.querySelector<HTMLDetailsElement>('[data-account-profile-settings]');const panel=p?.querySelector<HTMLElement>('[data-profile-panel]');if(p?.open&&panel)await mountProfile(panel);message(t('Stanje računa je osveženo.','Account is refreshed.'));}}catch{if(mine!==generation)return;clear();host.dataset.accountState='unavailable';host.hidden=false;buttons.append(button(t('Poskusite znova','Try again'),()=>location.reload()));message(t('Račun trenutno ni dosegljiv. Lokalni podatki ostanejo na napravi.','Account currently unavailable. Local data remains on this device.'));}}
 async function mutate(a:string,body:object){if(!view||busy)return;lock(true);const gen=generation;try{if(!await settleRunnerStorage())throw Error();const v0=getRunnerAccount();if(!v0.view)throw Error();if(v0.view.revision!==view.revision)throw Error();const {r,v}=await call(a,{...body,context:v0.context,revision:view.revision});if(gen!==generation)return;if(r.status===409){message(t('Račun je bil medtem spremenjen na drugi napravi. Osvežite in znova potrdite spremembo.','The account changed on another device. Refresh and confirm again.'));await load(true);return;}if(r.status===401){location.reload();return;}if(!r.ok)throw Error();accept(v);render();message(t('Sprememba računa je shranjena.','Account change saved.'));}catch{message(t('Sprememba ni potrjena. Osvežite račun, preden poskusite znova.','Change not confirmed. Refresh the account before retrying.'));}finally{lock(false);}}
 async function exportData(){if(!view||busy)return;lock(true);const requested=getRunnerAccount().context,gen=generation;try{
  if(!requested||!await settleRunnerStorage()||getRunnerAccount().context!==requested)throw Error();
  const {r,v}=await call('export');if(!r.ok||!v.ok||v.context!==requested||generation!==gen||getRunnerAccount().context!==requested||!Array.isArray(v.races)||!Array.isArray(v.snapshots)||profileEnabled&&!v.profile||v.feedback!==undefined&&!Array.isArray(v.feedback))throw Error();
  const data={kind:'stk-my-races-backup',version:1,exportedAt:new Date().toISOString(),savedRaces:{version:2,races:v.races},completedSnapshots:{version:1,snapshots:v.snapshots},...(v.profile?{accountProfile:v.profile}:{}),...(typeof v.emailLogin==='boolean'?{emailLogin:v.emailLogin}:{}),...(v.directoryNotice?{directoryNotice:v.directoryNotice}:{}),...(v.feedback?{feedback:v.feedback,feedbackImportAllowed:false}:{})};
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=elm('a');a.href=url;a.download='stk-moj-racun-izvoz.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1200);message(t('Izvoz je pripravljen. Hranite ga zasebno.','Export prepared. Keep it private.'));
 }catch{message(t('Izvoz računa trenutno ni dosegljiv ali se je račun spremenil. Poskusite znova.','Account export unavailable or the account changed. Try again.'));}finally{lock(false);}}

 function importPreview(){
  if(!view)return;let local:ImportData|null=null;try{const guest=getGuestStorage();const backup=guest?createMyRacesBackup(guest):null;if(backup)local=parseImport({races:backup.savedRaces.races,snapshots:backup.completedSnapshots.snapshots.filter(s=>backup.savedRaces.races.some(r=>r.status==='completed'&&r.eventId===s.eventId&&r.year===s.year&&r.date===s.date&&r.title===s.title))});}catch{}
  if(!local){message(t('Lokalnih podatkov ni mogoče varno prebrati. Pred prenosom uporabite obstoječi izvoz.','Local data cannot be read safely. Use the existing export first.'));return;}
  const plan=previewImport(local,view),captured=local;
  const requestedRevision=view.revision,requestedContext=getRunnerAccount().context;
  const panel=elm('div',undefined,'runner-row');panel.dataset.importPreview='true';
  panel.append(elm('h4',t('Pregled pred prenosom','Review before import')),elm('p',t('Dodani: ','Added: ')+plan.missing.length+' · '+t('enaki: ','matching: ')+plan.unchanged.length+' · '+t('razlike: ','conflicts: ')+plan.conflicts.length+' · '+t('prej odstranjeni: ','previously removed: ')+plan.deleted.length));
  if(plan.missing.length){const list=elm('ul');for(const race of plan.missing)list.append(elm('li',race.title+' · '+race.date));panel.append(list);}
  const choices:Record<string,string>=Object.create(null);
  for(const [i,c] of plan.conflicts.entries()){
   const row=elm('fieldset');row.append(elm('legend',c.remote.title+' · '+c.remote.date));
   const opt=(value:string,label:string,checked:boolean)=>{const l=elm('label',undefined,'runner-choice'),r=elm('input');r.type='radio';r.name='account-conflict-'+i;r.value=value;r.checked=checked;r.addEventListener('change',()=>{choices[c.key]=value;});l.append(r,document.createTextNode(label));return l;};
   const describe=(r:typeof c.local)=>SAVED_RACE_STATUS_LABELS[lang][r.status]+(r.plannedKm?' · '+r.plannedKm+' km':'')+(r.completedTimeSeconds?' · '+Math.floor(r.completedTimeSeconds/60)+' min':'');
   choices[c.key]='remote';row.append(opt('remote',t('Obdrži račun: ','Keep account: ')+describe(c.remote),true));
   if(!c.identityMismatch)row.append(opt('local',t('Uporabi s te naprave: ','Use this device: ')+describe(c.local),false));
   else row.append(elm('p',t('Drugačna identiteta izdaje; ne prepisujemo osebnih podatkov.','Edition identity differs; personal data will not be overwritten.')));
   panel.append(row);
  }
  if(plan.deleted.length)panel.append(elm('p',t('Prej odstranjeni teki ne bodo ponovno dodani.','Previously removed races will not be restored.')));
  panel.append(elm('p',t('Prenos se izvede samo s potrditvijo. Vaši lokalni podatki se ne spremenijo.','Import requires confirmation. Your local data will not change.')));
  panel.append(button(t('Potrdite prenos','Confirm import'),()=>{const now=getRunnerAccount();if(now.context!==requestedContext||now.view?.revision!==requestedRevision){message(t('Račun se je spremenil. Ponovno odprite pregled prenosa.','Account changed. Reopen import review.'));panel.remove();return;}void mutate('import',{consent:true,local:captured,choices});},'runner-primary'),button(t('Prekličite','Cancel'),()=>panel.remove()));
  priv.querySelector('[data-import-preview]')?.remove();priv.prepend(panel);panel.scrollIntoView({block:'nearest'});
 }
 async function logout(remove=false){if(busy)return;lock(true);try{if(!await settleRunnerStorage())throw Error();const {r}=await call(remove?'delete':'logout',{context:getRunnerAccount().context,...(remove?{confirm:true}:{})});if(!r.ok)throw Error();notifyRunnerSessionChanged();location.reload();}catch{if(remove){message(t('Izbris ni potrjen. Prijavite se sveže in poskusite znova.','Deletion not confirmed. Sign in again and retry.'));}else{message(t('Odjava ni potrjena. Najprej razrešite morebitne neshranjene spremembe, nato poskusite znova.','Sign-out not confirmed. Resolve unconfirmed changes, then retry.'));}}finally{lock(false);}}
 function deletePrompt(){priv.querySelector('[data-delete-preview]')?.remove();const p=elm('div',undefined,'runner-row');p.dataset.deletePreview='true';p.append(elm('h4',t('Trajno izbrišite račun?','Permanently delete account?')),elm('p',t('Izbriše sinhronizirano zgodovino, izkušnje tekačev in prekliče seje na vseh napravah. Lokalni seznam ni del izbrisa.','Deletes synced history and race feedback, and revokes sessions on every device. Local list is not part of deletion.')),button(t('Najprej izvozite','Export first'),exportData));if(canDelete)p.append(button(t('Potrdite trajni izbris','Confirm permanent deletion'),()=>void logout(true),'runner-danger'));else p.append(elm('p',t('Za izbris je potrebna sveža prijava. Odjavite se in se ponovno prijavite.','A fresh sign-in is required. Sign out and sign in again.')));p.append(button(t('Prekličite','Cancel'),()=>p.remove()));priv.prepend(p);}
 function contactControls(selected:ContactChoices){const box=elm('div',undefined,'runner-row');box.append(elm('h4',t('Obvestila (neobvezno)','Updates (optional)')));
 const make=(sl:string,eng:string,checked:boolean)=>{const label=elm('label',undefined,'runner-choice'),input=elm('input');input.type='checkbox';input.checked=checked;label.append(input,document.createTextNode(t(sl,eng)));box.append(label);return input;};
 const alerts=make('Obvestila o izbranih tekih, rokih in spremembah','Updates about saved races, deadlines and changes',selected.alerts),news=make('Novosti STK, ugodnosti in ponudbe','STK news, benefits and offers',selected.news);
 box.append(elm('p',t('Če izberete obvestila, uporabimo preverjen Google e-naslov. Pošiljanje še ni aktivno; izbiro lahko spremenite.','If selected, we use your verified Google email. Delivery is not active yet; change choices any time.')));
 return{box,read:()=>({alerts:alerts.checked,news:news.checked})};}
 const profileLoads=new WeakMap<HTMLElement,number>();
 async function mountProfile(panel:HTMLElement){
  const load=(profileLoads.get(panel)||0)+1;profileLoads.set(panel,load);
  panel.replaceChildren(elm('p',t('Nalaganje nastavitev …','Loading preferences …')));
  const context=getRunnerAccount().context;
  try{const response=await call('profile');if(!response.r.ok||!response.v.profile)throw Error();if(!panel.isConnected||context!==getRunnerAccount().context||profileLoads.get(panel)!==load)return;
   const profile=response.v.profile;displayName=parseRunnerDisplayName(profile.displayName)??null;updateIdentity();panel.replaceChildren();
   const displayLabel=elm('label',t('Prikazno ime (neobvezno)','Display name (optional)'),'runner-display-label');const nameInput=elm('input');nameInput.type='text';nameInput.maxLength=40;nameInput.autocomplete='off';nameInput.value=displayName||'';nameInput.placeholder=t('Vaše ime ali vzdevek','Your name or nickname');nameInput.dataset.runnerDisplayName='true';displayLabel.append(nameInput);panel.append(displayLabel,elm('p',t('Vidno v vašem računu in zaščitenem registru upravljavca; ni javno.','Visible in your account and the controller’s protected register; not public.'),'runner-note'));

   if(profile.accountEmail){const accountEmailBox=elm('details',undefined,'runner-row');accountEmailBox.append(elm('summary',t('E-naslov računa','Account email')),elm('p',profile.accountEmail),elm('p',t('Samo za upravljanje računa in podporo, ne za promocije.','For account management and support only, not promotions.')));accountEmailBox.append(button(t('Odstranite e-naslov za podporo','Remove support email'),async()=>{if(!confirm(t('Odstranite e-naslov za podporo? Izbire obvestil ostanejo nespremenjene.','Remove the support email? Notification choices remain unchanged.')))return;lock(true);try{const result=await call('remove-account-email',{context,confirm:true});if(!result.r.ok)throw Error();if(panel.isConnected)await mountProfile(panel);}catch{message(t('Odstranitev ni potrjena.','Removal was not confirmed.'));}finally{lock(false);}}));panel.append(accountEmailBox);}
   panel.append(elm('p',t('Izberite najljubše teke za osebna priporočila, ne glede na napravo.','Choose the races you like for recommendations on every device.')));
   const group=(title:string,values:readonly string[],labels:readonly string[],selected:string[])=>{const list=elm('details',undefined,'runner-row');list.append(elm('summary',title+(selected.length?' · '+selected.length:'')));const entries=values.map((value,i)=>{const label=elm('label',undefined,'runner-choice'),input=elm('input');input.type='checkbox';input.value=value;input.checked=selected.includes(value);label.append(input,document.createTextNode(labels[i]||value));list.append(label);return input;});panel.append(list);return()=>entries.filter(e=>e.checked).map(e=>e.value);};
   const draft=historyDraft?.context===context?historyDraft:null;historyDraft=null;
   if(draft)panel.append(elm('p',t('Predlog iz vaše zgodovine. Preglejte izbiro in shranite le, če vam ustreza; obstoječe želje ostanejo označene.','Suggestion from your recorded history. Review and save only if it fits; existing preferences remain selected.'),'runner-note'));
   const distance=group(t('Razdalje','Distances'),PREFERENCE_DISTANCE_BUCKETS,['≤ 5 km','5–10 km','10–21 km','21–42 km','Ultra'],[...new Set([...profile.preferences.distanceBuckets,...(draft?.distance?[draft.distance]:[])])]);
   const surface=group(t('Podlaga','Terrain'),PREFERENCE_SURFACE_CATEGORIES,[t('Cesta','Road'),'Trail',t('Gorski','Mountain')],[...new Set([...profile.preferences.surfaceCategories,...(draft?.surface?[draft.surface]:[])])]);
   const regions=group(t('Regije','Regions'),PROFILE_REGIONS,PROFILE_REGIONS.map(r=>en?formatEnglishRegion(r):r),profile.preferences.regions);
   const familyLabel=elm('label',undefined,'runner-choice'),family=elm('input');family.type='checkbox';family.checked=profile.preferences.familyFriendly;familyLabel.append(family,document.createTextNode(t('Družinam prijazni teki','Family-friendly races')));panel.append(familyLabel);
   if(draft)panel.querySelectorAll<HTMLDetailsElement>('details.runner-row').forEach(x=>x.open=true);
   const contacts=contactControls(profile),target=elm('div');if(profile.email)contacts.box.append(elm('p',t('Povezani e-naslov: ','Connected email: ')+profile.email));panel.append(contacts.box,target);
   const status=elm('p');status.setAttribute('role','status');
   const save=button(t('Shranite nastavitve','Save preferences'),async()=>{if(busy)return;lock(true);try{const preferences=parseProfilePreferences({version:1,distanceBuckets:distance(),surfaceCategories:surface(),regions:regions(),familyFriendly:family.checked,active:true});if(!preferences)throw Error();const newName=parseRunnerDisplayName(nameInput.value);if(newName===undefined){status.textContent=t('Vnesite ime ali vzdevek (do 40 znakov).','Enter a name or nickname (up to 40 characters).');return;}const choices=contacts.read();
      const requireEmail=!profile.email&&(choices.alerts||choices.news);
      if(requireEmail&&emailEnabled){const statusResult=await call('email-status');if(statusResult.r.ok&&statusResult.v.emailLogin===true){
       status.textContent=t('Obvestila še niso aktivna. Nastavitev kontaktnega naslova za račune z e-poštno prijavo bo dodana ločeno. Druge želje shranite brez izbire obvestil.','Notifications are not active yet. Contact email setup for email sign-in accounts will be added separately. Save other preferences without selecting notifications.');
       return;
      }}
      const result=await call('profile',{context,revision:profile.revision,preferences,contact:requireEmail?{alerts:false,news:false}:choices,contactPolicy:PROFILE_CONSENT_VERSION,displayName:newName});if(!result.r.ok){if(result.r.status===409){if(panel.isConnected){await mountProfile(panel);message(t('Nastavitve so se spremenile na drugi napravi. Osvežene so; ponovno izberite in shranite spremembo.','Preferences changed on another device. They are refreshed; select and save again.'));}return;}throw Error();}
      if(requireEmail){displayName=newName;updateIdentity();lock(false);void login(true,target,choices);return;}
      if(panel.isConnected){await mountProfile(panel);window.dispatchEvent(new Event('stk:preferences-saved'));message(t('Nastavitve so shranjene.','Preferences saved.'));}
     }catch{status.textContent=t('Nastavitve niso potrjene. Osvežite račun in poskusite znova.','Preferences not confirmed. Refresh and retry.');}finally{lock(false);}},'runner-primary');
   const link=elm('a',t('Pokažite priporočene teke','See recommended races'),'runner-button');link.href=(en?'/en/find-races/':'/iskalnik-tekov/')+'?account_preferences=1#finder-preferences';if(guidedMyRaces()){const url=new URL(link.href);url.searchParams.set('guided','1');const year=new URLSearchParams(location.search).get('year');if(year)url.searchParams.set('year',year);link.href=url.href;}link.hidden=!profile.preferences.active;
   panel.append(save,link,status);
  }catch{if(panel.isConnected&&profileLoads.get(panel)===load)panel.replaceChildren(elm('p',t('Nastavitve trenutno niso dosegljive.','Preferences temporarily unavailable.')),button(t('Poskusite znova','Try again'),()=>void mountProfile(panel)));}
 }
 function render(){if(!view)return;if(emailEnabled&&emailToken)profileOpen=true;const existingSettings=priv.querySelector<HTMLDetailsElement>('[data-account-profile-settings]');const wasOpen=!!priv.querySelector<HTMLDetailsElement>('details[data-account-management]')?.open;host.dataset.accountState='member';host.hidden=false;if(localHint)localHint.hidden=true;
  const trigger=button(t('Profil','Profile'),()=>{profileOpen=!profileOpen;priv.hidden=!profileOpen;trigger.setAttribute('aria-expanded',String(profileOpen));},'runner-profile-trigger');
  trigger.setAttribute('aria-controls','runner-account-settings');trigger.setAttribute('aria-expanded',String(profileOpen));trigger.setAttribute('aria-label',t('Nastavitve profila','Profile settings'));
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('fill','none');icon.setAttribute('stroke','currentColor');icon.setAttribute('stroke-width','1.7');icon.setAttribute('aria-hidden','true');
  const circle=document.createElementNS(icon.namespaceURI,'circle');circle.setAttribute('cx','12');circle.setAttribute('cy','8');circle.setAttribute('r','3.2');const path=document.createElementNS(icon.namespaceURI,'path');path.setAttribute('d','M5 20v-1a7 7 0 0 1 14 0v1');icon.append(circle,path);const avatar=elm('span',undefined,'runner-avatar');avatar.dataset.profileAvatar='true';const initials=elm('span');initials.dataset.profileInitials='true';initials.hidden=true;avatar.append(icon,initials);
  const identity=elm('span',undefined,'runner-avatar-identity');const name=elm('strong',t('Profil','Profile'));name.dataset.profileDisplayName='true';const medal=elm('small');medal.dataset.profileBadge='true';medal.hidden=true;identity.append(name,medal);trigger.replaceChildren(avatar,identity);
  buttons.replaceChildren(trigger);updateIdentity();priv.replaceChildren();priv.hidden=!profileOpen;
  priv.append(elm('h3',t('Vaš profil','Your profile')));if(guidedMyRaces()){const close=button(t('Zaprite','Close'),()=>{if(profileOpen)trigger.click();trigger.focus();},'runner-profile-close');priv.prepend(close);priv.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();if(profileOpen)trigger.click();trigger.focus();}};}if(profileEnabled){const identityEdit=button(t('Uredite prikazno ime','Edit display name'),()=>openPreferences());identityEdit.classList.add('mg-profile-identity-edit');priv.append(identityEdit);}
  const actions=elm('div',undefined,'runner-inline-actions');actions.append(button(t('Prenos s te naprave','Import from this device'),()=>{const v=getRunnerAccount();if(v.dirty||v.blocked){message(t('Počakajte na sinhronizacijo.','Wait for sync.'));return;}view=v.view;importPreview();},'runner-primary'));if(!guidedMyRaces())priv.append(actions);
  if(profileEnabled&&existingSettings){priv.append(existingSettings);}else if(profileEnabled){const settings=elm('details',undefined,'runner-management');settings.dataset.accountProfileSettings='true';settings.append(elm('summary',t('Tekaške želje in obvestila','Running preferences and updates')));const panel=elm('div',undefined,'runner-row');panel.dataset.profilePanel='true';settings.append(panel);settings.addEventListener('toggle',()=>{if(settings.open&&!busy)void mountProfile(panel);});priv.append(settings);}
  if(guidedMyRaces()){const advanced=elm('details',undefined,'runner-management');advanced.append(elm('summary',t('Prenos podatkov','Data transfer')),actions);priv.append(advanced);}
  const management=elm('details',undefined,'runner-management');management.dataset.accountManagement='true';management.open=wasOpen;management.append(elm('summary',t('Upravljanje računa','Manage account')),elm('p',t('Gostujoči seznam ostaja ločen. Nedokončani predlog načrtovalnika je le v trenutnem zavihku.','Your guest list stays separate. Unfinished planner suggestions stay in this tab.'),'runner-note'));
  const more=elm('div',undefined,'runner-actions');more.append(button(t('Osvežite račun','Refresh account'),()=>void load(true)),button(t('Izvozite račun','Export account'),()=>{view=getRunnerAccount().view;exportData();}),button(t('Izbrišite račun','Delete account'),()=>{view=getRunnerAccount().view;canDelete=getRunnerAccount().canDelete;deletePrompt();},'runner-danger'));management.append(more);if(emailEnabled){
   const section=elm('div',undefined,'runner-row');management.append(section);
   const emailStatus=elm('p',undefined,'runner-note');emailStatus.setAttribute('role','status');section.append(emailStatus);
   void call('email-status').then(({r,v})=>{if(!section.isConnected||!r.ok||typeof v.emailLogin!=='boolean')return;
    if(v.emailLogin){section.append(elm('p',t('Prijava z e-pošto je omogočena za ta račun.','Email sign-in is enabled for this account.'),'runner-note'));
     section.append(button(t('Spremenite prijavni e-naslov','Change sign-in email'),()=>{if(v.canChangeEmail!==true){emailStatus.textContent=t('Najprej se ponovno prijavite s trenutnim e-naslovom.','First sign in again using your current email.');return;}showEmailForm(priv,false,true);}));
     if(!v.hasGoogleLogin)section.append(button(t(v.hasRecovery?'Zamenjajte obnovitveno kodo':'Pripravite obnovitveno kodo',v.hasRecovery?'Replace recovery code':'Create recovery code'),async()=>{
      if(v.hasRecovery&&!confirm(t('Prejšnja obnovitvena koda ne bo več veljala. Nadaljujete?','Your previous recovery code will stop working. Continue?')))return;
      lock(true);try{
       const result=await call('email-recovery-generate',{context:getRunnerAccount().context,confirm:true});
       if(!result.r.ok||typeof result.v.recoveryCode!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(result.v.recoveryCode)){message(t('Za obnovitveno kodo se ponovno prijavite z e-pošto. Če ste pravkar že ustvarjali kodo, poskusite pozneje.','Sign in again with email to create a recovery code. If you recently created one, retry later.'));return;}
       section.replaceChildren(elm('h4',t('Vaša obnovitvena koda','Your recovery code')),elm('p',t('Shranite jo na varno mesto, ločeno od e-pošte. Prikazujemo jo samo zdaj. Z njo in dostopom do novega e-naslova lahko enkrat obnovite račun.','Keep it somewhere safe, separate from your mailbox. It is shown only now. Use it once with access to a new email to recover your account.')));
       const code=elm('output',result.v.recoveryCode);code.style.cssText='display:block;overflow-wrap:anywhere;user-select:all;font-family:monospace;font-size:1rem;padding:.7rem;border:1px solid #aac2c2;border-radius:8px;';section.append(code,button(t('Kodo sem shranil/a','I saved the code'),()=>render()));
      }catch{message(t('Ustvarjanje kode ni potrjeno.','Code generation was not confirmed.'));}finally{lock(false);}
     }));
     if(v.hasGoogleLogin)section.append(button(t('Odstranite prijavo z e-pošto','Remove email sign-in'),async()=>{
      if(!confirm(t('Odstranite prijavo prek e-pošte in prekličite druge seje? Prijava z Googlom ostane.','Remove email sign-in and revoke other sessions? Google sign-in remains.')))return;
      lock(true);try{const result=await call('email-unlink',{context:getRunnerAccount().context,confirm:true});if(!result.r.ok){message(t('Za odstranitev se sveže prijavite z Googlom.','Sign in again with Google to remove email sign-in.'));return;}render();message(t('Prijavo z e-pošto smo odstranili.','Email sign-in was removed.'));}catch{message(t('Odstranitev ni potrjena.','Removal was not confirmed.'));}finally{lock(false);}
     }));
    }
    else section.append(button(t('Povežite prijavo z e-pošto','Link email sign-in'),()=>{if(v.canLinkEmail!==true){emailStatus.textContent=t('Najprej se ponovno prijavite z Googlom. Teki ostanejo shranjeni.','First sign in again with Google. Your races stay saved.');return;}showEmailForm(priv,true);}));
   }).catch(()=>{});
  }mountDirectoryNotice(management,en);const legal=elm('p',undefined,'runner-note');const privacy=elm('a',t('Zasebnost','Privacy'));privacy.href='/o-projektu-in-zasebnost/#moj-stk-zasebnost';const terms=elm('a',t('Pogoji','Terms'));terms.href=en?'/en/terms-of-use/':'/pogoji-uporabe/';legal.append(privacy,document.createTextNode(' · '),terms);management.append(legal);priv.append(management,button(t('Odjava','Sign out'),()=>void logout()));if(emailEnabled&&emailToken)showEmailConfirmation(priv);
  const preferenceEntry=()=>{if(!profileOpen)trigger.click();const settings=priv.querySelector<HTMLDetailsElement>('[data-account-profile-settings]');if(settings){settings.open=true;if(guidedMyRaces()){window.scrollTo({top:0,behavior:'instant'});settings.querySelector('summary')?.focus({preventScroll:true});}else{settings.scrollIntoView({block:'nearest'});settings.querySelector('summary')?.focus();}}};
  openPreferences=preferenceEntry;
 }
 window.addEventListener('hashchange',()=>{if(receiveEmailToken()){if(getRunnerAccount().mode==='account'){profileOpen=true;render();}else showEmailConfirmation(priv);}});
 window.addEventListener('pagehide',clear);
 window.addEventListener('pageshow',e=>{if(e.persisted)void load();});
 window.addEventListener('stk:account-loaded',()=>{if(!busy){view=getRunnerAccount().view;canDelete=getRunnerAccount().canDelete;if(view)render();else guest();}});
 if(new URLSearchParams(location.search).has('account')){const u=new URL(location.href);const value=u.searchParams.get('account');try{const raw=sessionStorage.getItem('stk-guided-auth-return');sessionStorage.removeItem('stk-guided-auth-return');const saved=raw?JSON.parse(raw):null;if(saved&&saved.path===u.pathname&&Date.now()-saved.time>=0&&Date.now()-saved.time<20*60000&&['ready','contact-unavailable','login-failed','email-changed','recovered'].includes(value??'')){u.searchParams.set('guided','1');if(saved.year==='2026'||saved.year==='2027')u.searchParams.set('year',saved.year);}}catch{}u.searchParams.delete('account');history.replaceState(null,'',u.pathname+u.search+u.hash);if(value==='ready'||value==='contact-unavailable'||value==='email-changed'||value==='recovered')notifyRunnerSessionChanged();if(value==='recovered')message(t('Dostop do računa je obnovljen. Za prihodnje primere pripravite novo obnovitveno kodo.','Account access recovered. Create a new recovery code for future use.'));if(value==='email-changed')message(t('Prijavni e-naslov je spremenjen. Druge seje so preklicane.','Your sign-in email has changed. Other sessions are signed out.'));if(value==='contact-unavailable')message(t('Prijavljeni ste. E-poštni naslov ni bil povezan; nastavitve lahko dopolnite.','Signed in. Email was not connected; update your preferences if desired.'));if(value==='login-failed')message(t('Prijava ni uspela. Poskusite znova.','Sign-in failed. Try again.'));}
 void load();
}
