import {PROFILE_CONSENT_VERSION,PROFILE_REGIONS,parseProfilePreferences,type ContactChoices,type RunnerProfile} from './runner-profile-contract.js';
import {PREFERENCE_DISTANCE_BUCKETS,PREFERENCE_SURFACE_CATEGORIES} from '../utils-race-preferences.js';
import {formatEnglishRegion} from '../utils-english.js';
import {createMyRacesBackup} from '../utils-my-races-backup.js';
import {SAVED_RACE_STATUS_LABELS} from '../utils-saved-races.js';
import {parseImport,parseAccount,previewImport,type AccountView,type ImportData} from './runner-account-contract.js';
import {runnerCall as call,readyRunnerStorage,refreshRunnerStorage,getRunnerAccount,adoptRunnerAccount,settleRunnerStorage,getGuestStorage,clearGuestOverride,notifyRunnerSessionChanged,type RunnerApi as Api,publicAccountEnabled} from './runner-storage.js';
import {PUBLIC_POLICY_VERSION,MIN_RUNNER_ACCOUNT_AGE} from './account-public-config.js';
const elm=<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string,cls?:string)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
export function initRunnerAccountPreview(root:ParentNode=document){
 const found=root.querySelector<HTMLElement>('[data-runner-account]');if(!found||found.dataset.ready==='true')return;const host:HTMLElement=found;
 host.dataset.ready='true';
 const isPublic=host.dataset.publicAccount==='true',profileEnabled=host.dataset.profileEnabled==='true';if(isPublic&&!publicAccountEnabled){host.hidden=true;return;}host.hidden=false;
 const en=host.dataset.language==='en',lang=en?'en':'sl';
 const t=(sl:string,eng:string)=>en?eng:sl;
 const buttons=host.querySelector<HTMLElement>('[data-account-controls]')!,priv=host.querySelector<HTMLElement>('[data-account-private]')!,msg=host.querySelector<HTMLElement>('[data-account-message]')!;
 let view:AccountView|null=null,canDelete=false,busy=false,generation=0;
 const message=(s:string)=>{msg.textContent=s;};
 const button=(label:string,fn:()=>void,cls='')=>{const b=elm('button',label,'runner-button '+cls);b.type='button';b.addEventListener('click',()=>{if(!busy)fn();});return b;};
 const lock=(on:boolean)=>{busy=on;host.querySelectorAll<HTMLButtonElement|HTMLSelectElement>('button,select').forEach(e=>{e.disabled=on;});};
 const description=host.querySelector<HTMLElement>('[data-account-description]');
 const clear=()=>{generation++;view=null;canDelete=false;priv.replaceChildren();priv.hidden=true;buttons.replaceChildren();};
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
 const login=async(ageConfirmed=false,challengeTarget?:HTMLElement,contact?:ContactChoices)=>{if(busy)return;lock(true);try{clearGuestOverride();const fields={returnPath:en?'/en/my-races/':'/moji-teki/'};const {r,v}=await call('start',isPublic?{...fields,ageConfirmed,policyVersion:PUBLIC_POLICY_VERSION,turnstileToken:await challenge(challengeTarget!),...(contact&&(contact.alerts||contact.news)?{contact,contactPolicy:PROFILE_CONSENT_VERSION}:{})}:fields);if(!r.ok||!v.url)throw Error();const url=new URL(v.url,location.origin);if(url.origin!=='https://accounts.google.com')throw Error();location.assign(url.href);}catch{message(t('Prijava ni na voljo. Vaši lokalni teki ostajajo dostopni.','Sign-in is unavailable. Your local races remain accessible.'));}finally{lock(false);}};
 function guest(){clear();if(description)description.textContent=isPublic?(profileEnabled?t('Vaši teki, osebna priporočila in načrt sezone na vseh napravah.','Your races, personal recommendations and season plan on every device.'):t('Vaši teki, načrt sezone in dosežki na vseh napravah.','Your races, season plan and achievements on every device.')):t('Sinhronizirajte svoje teke med napravami.','Sync your saved races across devices.');
  buttons.append(button(t('Nadaljujte z Googlom','Continue with Google'),()=>{if(!isPublic){void login();return;}if(priv.querySelector('[data-public-login]'))return;priv.hidden=false;const panel=elm('div',undefined,'runner-row');panel.dataset.publicLogin='true';const label=elm('label',undefined,'runner-choice'),check=elm('input');check.type='checkbox';label.append(check,document.createTextNode(t(`Star/a sem vsaj ${MIN_RUNNER_ACCOUNT_AGE} let in poznam pogoje ter zasebnost.`,`I am at least ${MIN_RUNNER_ACCOUNT_AGE} and have read the privacy notice and terms.`)));const target=elm('div');const choice=profileEnabled?contactControls({alerts:false,news:false}):null;
 if(choice)panel.append(choice.box);
 panel.prepend(label);panel.append(target,button(t('Nadaljuj','Continue'),()=>{if(!check.checked){message(t('Potrdite starost in seznanitev.','Confirm your age and acknowledgement.'));return;}void login(true,target,choice?.read());},'runner-primary'),button(t('Prekliči','Cancel'),()=>{panel.remove();priv.hidden=true;}));priv.append(panel);},'runner-primary'));}
 const accept=(v:Api)=>{adoptRunnerAccount(v);view=getRunnerAccount().view;canDelete=getRunnerAccount().canDelete;};
 async function load(announce=false){const mine=++generation;try{await readyRunnerStorage();if(announce)await refreshRunnerStorage();if(mine!==generation)return;const state=getRunnerAccount();if(state.mode==='guest'){guest();if(announce)message(t('Račun ni prijavljen.','Not signed in.'));return;}if(state.mode!=='account'||!state.view)throw Error();view=state.view;canDelete=state.canDelete;render();if(announce)message(t('Stanje računa je osveženo.','Account is refreshed.'));}catch{if(mine!==generation)return;clear();host.hidden=false;buttons.append(button(t('Poskusite znova','Try again'),()=>location.reload()));message(t('Račun trenutno ni dosegljiv. Lokalni podatki ostanejo na napravi.','Account currently unavailable. Local data remains on this device.'));}}
 async function mutate(a:string,body:object){if(!view||busy)return;lock(true);const gen=generation;try{if(!await settleRunnerStorage())throw Error();const v0=getRunnerAccount();if(!v0.view)throw Error();if(v0.view.revision!==view.revision)throw Error();const {r,v}=await call(a,{...body,context:v0.context,revision:view.revision});if(gen!==generation)return;if(r.status===409){message(t('Račun je bil medtem spremenjen na drugi napravi. Osvežite in znova potrdite spremembo.','The account changed on another device. Refresh and confirm again.'));await load(true);return;}if(r.status===401){location.reload();return;}if(!r.ok)throw Error();accept(v);render();message(t('Sprememba računa je shranjena.','Account change saved.'));}catch{message(t('Sprememba ni potrjena. Osvežite račun, preden poskusite znova.','Change not confirmed. Refresh the account before retrying.'));}finally{lock(false);}}
 async function exportData(){if(!view)return;let profile:RunnerProfile|undefined;if(profileEnabled){try{const {r,v}=await call('profile');if(!r.ok||!v.profile)throw Error();profile=v.profile;}catch{message(t('Izvoz računa trenutno ni dosegljiv. Poskusite znova.','Account export currently unavailable. Try again.'));return;}}const data={kind:'stk-my-races-backup',version:1,exportedAt:new Date().toISOString(),savedRaces:{version:2,races:view.races},completedSnapshots:{version:1,snapshots:view.snapshots},...(profile?{accountProfile:profile}:{})};const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=elm('a');a.href=url;a.download='stk-moj-racun-izvoz.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1200);message(t('Izvoz je pripravljen. Hranite ga zasebno.','Export prepared. Keep it private.'));}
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
  panel.append(button(t('Potrdite prenos','Confirm import'),()=>{const now=getRunnerAccount();if(now.context!==requestedContext||now.view?.revision!==requestedRevision){message(t('Račun se je spremenil. Ponovno odprite pregled prenosa.','Account changed. Reopen import review.'));panel.remove();return;}void mutate('import',{consent:true,local:captured,choices});},'runner-primary'),button(t('Prekliči','Cancel'),()=>panel.remove()));
  priv.querySelector('[data-import-preview]')?.remove();priv.prepend(panel);panel.scrollIntoView({block:'nearest'});
 }
 async function logout(remove=false){if(busy)return;lock(true);try{if(!await settleRunnerStorage())throw Error();const {r}=await call(remove?'delete':'logout',{context:getRunnerAccount().context,...(remove?{confirm:true}:{})});if(!r.ok)throw Error();notifyRunnerSessionChanged();location.reload();}catch{if(remove){message(t('Izbris ni potrjen. Prijavite se sveže in poskusite znova.','Deletion not confirmed. Sign in again and retry.'));}else{message(t('Odjava ni potrjena. Najprej razrešite morebitne neshranjene spremembe, nato poskusite znova.','Sign-out not confirmed. Resolve unconfirmed changes, then retry.'));}}finally{lock(false);}}
 function deletePrompt(){priv.querySelector('[data-delete-preview]')?.remove();const p=elm('div',undefined,'runner-row');p.dataset.deletePreview='true';p.append(elm('h4',t('Trajno izbrišite račun?','Permanently delete account?')),elm('p',t('Izbriše sinhronizirano zgodovino in prekliče seje na vseh napravah. Lokalni seznam ni del izbrisa.','Deletes synced history and revokes sessions on every device. Local list is not part of deletion.')),button(t('Najprej izvozite','Export first'),exportData));if(canDelete)p.append(button(t('Potrdite trajni izbris','Confirm permanent deletion'),()=>void logout(true),'runner-danger'));else p.append(elm('p',t('Za izbris je potrebna sveža prijava. Odjavite se in se ponovno prijavite.','A fresh sign-in is required. Sign out and sign in again.')));p.append(button(t('Prekliči','Cancel'),()=>p.remove()));priv.prepend(p);}
 function contactControls(selected:ContactChoices){const box=elm('div',undefined,'runner-row');box.append(elm('h4',t('Želite biti na tekočem? (neobvezno)','Stay in the loop? (optional)')));
 const make=(sl:string,eng:string,checked:boolean)=>{const label=elm('label',undefined,'runner-choice'),input=elm('input');input.type='checkbox';input.checked=checked;label.append(input,document.createTextNode(t(sl,eng)));box.append(label);return input;};
 const alerts=make('Obvestila o izbranih tekih, rokih in spremembah','Updates about saved races, deadlines and changes',selected.alerts),news=make('Novosti STK, ugodnosti in ponudbe','STK news, benefits and offers',selected.news);
 box.append(elm('p',t('Če izberete obvestila, uporabimo preverjen Google e-naslov. Pošiljanje še ni aktivno; izbiro lahko kadarkoli spremenite.','If you opt in, we use your verified Google email. Delivery is not active yet; change your choices any time.')));
 return{box,read:()=>({alerts:alerts.checked,news:news.checked})};}
 async function mountProfile(panel:HTMLElement){
  panel.replaceChildren(elm('p',t('Nalaganje nastavitev …','Loading preferences …')));
  const context=getRunnerAccount().context;
  try{const response=await call('profile');if(!response.r.ok||!response.v.profile)throw Error();if(!panel.isConnected||context!==getRunnerAccount().context)return;
   const profile=response.v.profile;panel.replaceChildren();
   panel.append(elm('p',t('Izberite najljubše teke za osebna priporočila, ne glede na napravo.','Choose the races you like for recommendations on every device.')));
   const group=(title:string,values:readonly string[],labels:readonly string[],selected:string[])=>{const list=elm('details',undefined,'runner-row');list.append(elm('summary',title+(selected.length?' · '+selected.length:'')));const entries=values.map((value,i)=>{const label=elm('label',undefined,'runner-choice'),input=elm('input');input.type='checkbox';input.value=value;input.checked=selected.includes(value);label.append(input,document.createTextNode(labels[i]||value));list.append(label);return input;});panel.append(list);return()=>entries.filter(e=>e.checked).map(e=>e.value);};
   const distance=group(t('Razdalje','Distances'),PREFERENCE_DISTANCE_BUCKETS,['≤ 5 km','5–10 km','10–21 km','21–42 km','Ultra'],profile.preferences.distanceBuckets);
   const surface=group(t('Podlaga','Terrain'),PREFERENCE_SURFACE_CATEGORIES,[t('Cesta','Road'),'Trail',t('Gorski','Mountain')],profile.preferences.surfaceCategories);
   const regions=group(t('Regije','Regions'),PROFILE_REGIONS,PROFILE_REGIONS.map(r=>en?formatEnglishRegion(r):r),profile.preferences.regions);
   const familyLabel=elm('label',undefined,'runner-choice'),family=elm('input');family.type='checkbox';family.checked=profile.preferences.familyFriendly;familyLabel.append(family,document.createTextNode(t('Družinam prijazni teki','Family-friendly races')));panel.append(familyLabel);
   const contacts=contactControls(profile),target=elm('div');if(profile.email)contacts.box.append(elm('p',t('Povezani e-naslov: ','Connected email: ')+profile.email));panel.append(contacts.box,target);
   const status=elm('p');status.setAttribute('role','status');
   const save=button(t('Shrani nastavitve','Save preferences'),async()=>{if(busy)return;lock(true);try{const preferences=parseProfilePreferences({version:1,distanceBuckets:distance(),surfaceCategories:surface(),regions:regions(),familyFriendly:family.checked,active:true});if(!preferences)throw Error();const choices=contacts.read();
      const requireEmail=!profile.email&&(choices.alerts||choices.news);
      const result=await call('profile',{context,revision:profile.revision,preferences,contact:requireEmail?{alerts:false,news:false}:choices,contactPolicy:PROFILE_CONSENT_VERSION});if(!result.r.ok){if(result.r.status===409)throw Error('conflict');throw Error();}
      if(requireEmail){lock(false);void login(true,target,choices);return;}
      if(panel.isConnected){await mountProfile(panel);message(t('Nastavitve so shranjene.','Preferences saved.'));}
     }catch{status.textContent=t('Nastavitve niso potrjene. Osvežite račun in poskusite znova.','Preferences not confirmed. Refresh and retry.');}finally{lock(false);}},'runner-primary');
   const link=elm('a',t('Pokaži priporočene teke','See recommended races'),'runner-button');link.href=(en?'/en/find-races/':'/iskalnik-tekov/')+'?account_preferences=1#finder-preferences';link.hidden=!profile.preferences.active;
   panel.append(save,link,status);
  }catch{if(panel.isConnected)panel.replaceChildren(elm('p',t('Nastavitve trenutno niso dosegljive.','Preferences temporarily unavailable.')),button(t('Poskusi znova','Try again'),()=>void mountProfile(panel)));}
 }
 function render(){if(!view)return;const wasOpen=!!priv.querySelector<HTMLDetailsElement>('details.runner-management')?.open;buttons.replaceChildren(button(t('Odjava','Sign out'),()=>void logout()));priv.replaceChildren();priv.hidden=false;
  if(description)description.textContent=t('Prijavljeni · vaši teki in dosežki so v računu.','Signed in · your races and achievements are in your account.');
  const actions=elm('div',undefined,'runner-inline-actions');actions.append(button(t('Prenos s te naprave','Import from this device'),()=>{const v=getRunnerAccount();if(v.dirty||v.blocked){message(t('Počakajte na sinhronizacijo.','Wait for sync.'));return;}view=v.view;importPreview();},'runner-primary'));priv.append(actions);
  if(profileEnabled){const settings=elm('details',undefined,'runner-management');settings.append(elm('summary',t('Moje želje in obvestila','My preferences and updates')));const panel=elm('div',undefined,'runner-row');settings.append(panel);let loaded=false;settings.addEventListener('toggle',()=>{if(settings.open&&!loaded){loaded=true;void mountProfile(panel);}});priv.append(settings);}
  const management=elm('details',undefined,'runner-management');management.open=wasOpen;management.append(elm('summary',t('Upravljanje računa','Manage account')),elm('p',t('Gostujoči seznam ostaja ločen. Nedokončani predlog načrtovalnika je le v trenutnem zavihku.','Your guest list stays separate. Unfinished planner suggestions stay in this tab.'),'runner-note'));
  const more=elm('div',undefined,'runner-actions');more.append(button(t('Osveži račun','Refresh account'),()=>void load(true)),button(t('Izvozi račun','Export account'),()=>{view=getRunnerAccount().view;exportData();}),button(t('Izbriši račun','Delete account'),()=>{view=getRunnerAccount().view;canDelete=getRunnerAccount().canDelete;deletePrompt();},'runner-danger'));management.append(more);priv.append(management);
 }
 window.addEventListener('pagehide',clear);
 window.addEventListener('pageshow',e=>{if(e.persisted)void load();});
 window.addEventListener('stk:account-loaded',()=>{if(!busy){view=getRunnerAccount().view;canDelete=getRunnerAccount().canDelete;if(view)render();else guest();}});
 if(new URLSearchParams(location.search).has('account')){const u=new URL(location.href);const value=u.searchParams.get('account');u.searchParams.delete('account');history.replaceState(null,'',u.pathname+u.search+u.hash);if(value==='ready'||value==='contact-unavailable')notifyRunnerSessionChanged();if(value==='contact-unavailable')message(t('Prijavljeni ste. E-poštni naslov ni bil povezan; nastavitve lahko dopolnite.','Signed in. Email was not connected; update your preferences if desired.'));if(value==='login-failed')message(t('Prijava ni uspela. Poskusite znova.','Sign-in failed. Try again.'));}
 void load();
}
