import {DIRECTORY_NOTICE_VERSION,type RunnerDirectoryNotice} from './runner-directory-contract.js';
import {runnerCall,getRunnerAccount} from './runner-storage.js';
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
// Closed-by-default voluntary settings; never part of registration, feedback or marketing.
export function mountDirectoryNotice(management:HTMLDetailsElement,en:boolean){
 // This compiled visibility flag is off by default. Keep it visible during any future runtime pause so owners can withdraw.
 if(import.meta.env.PUBLIC_STK_RUNNER_DIRECTORY_NOTICE!=='true')return;
 const t=(sl:string,eng:string)=>en?eng:sl,host=el('details');host.className='runner-management';host.dataset.directoryNotice='true';
 host.append(el('summary',t('Zasebni register in podpora','Private account register and support')));const panel=el('div');panel.className='runner-row';host.append(panel);management.append(host);
 let generation=0;const still=(g:number,context:string)=>g===generation&&host.open&&host.isConnected&&getRunnerAccount().context===context;
 const button=(label:string,run:()=>void)=>{const b=el('button',label);b.type='button';b.className='runner-button';b.onclick=run;return b;};
 function render(v:RunnerDirectoryNotice,g:number,context:string){
  panel.replaceChildren(el('p',t('S prostovoljno izbiro lahko upravljavcu STK omogočite zaseben pregled načina prijave, različice obvestila, izbir obvestil in števila še veljavnih mnenj, za katera ste dovolili tak pregled. Podatki niso javni in to ni privolitev za promocijo.','You can voluntarily allow the STK controller to see your sign-in method, notice version, notification choices and the number of unexpired responses for which you allowed this access. These data are private; this is not marketing consent.')));
  const link=el('a',t('Namen, hramba in vaše pravice','Purpose, retention and your rights'));link.href='/o-projektu-in-zasebnost/#moj-stk-zasebnost';panel.append(link);
  if(v.version===DIRECTORY_NOTICE_VERSION){panel.append(el('p',t('Pregled je omogočen.','The extended register is allowed.')));if(v.signInEmail)panel.append(el('p',t('Shranjeni prijavni naslov: ','Retained sign-in email: ')+v.signInEmail));panel.append(button(t('Umaknite dovoljenje in shranjeni prijavni naslov','Withdraw permission and retained sign-in email'),()=>void change('directory-notice-revoke',{context,confirm:true},g,context)));}
  if(!v.canGrant)return;
  const choice=el('label');choice.className='runner-choice';const check=el('input');check.type='checkbox';choice.append(check,document.createTextNode(t('Dovolim navedeni zasebni pregled.','Allow the private register described above.')));panel.append(choice);
  const optional=el('details');optional.className='runner-management';optional.append(el('summary',t('Neobvezno: shranite potrjeni prijavni e-naslov','Optional: retain verified email sign-in address')),el('p',t('Naslov lahko shranimo šifriran za upravljanje računa in podporo le po sveži prijavi z istim e-naslovom. Ni obvezno. Če nadaljujete brez te izbire, morebitni prej shranjeni prijavni naslov odstranimo.','We can retain this address encrypted for account management and support only after a recent sign-in with that same email. This is optional. Continuing without this choice removes any previously retained sign-in address.')));
  const emailLabel=el('label',t('Prijavni e-naslov','Sign-in email'));const email=el('input');email.type='email';email.autocomplete='email';email.maxLength=254;emailLabel.append(email);optional.append(emailLabel);panel.append(optional);
  panel.append(button(t('Shranite izbiro','Save choice'),()=>{if(!check.checked){check.focus();return;}if(optional.open&&email.value.trim()&&!email.checkValidity()){email.reportValidity();return;}void change('directory-notice-grant',{context,noticeVersion:DIRECTORY_NOTICE_VERSION,confirm:true,signInEmail:optional.open&&email.value.trim()?email.value.trim():null},g,context); }));
 }
 async function change(action:string,body:object,g:number,context:string){
  const on=panel.querySelectorAll<HTMLButtonElement>('button');on.forEach(b=>b.disabled=true);
  try{const {r,v}=await runnerCall(action,body);if(!still(g,context))return;if(r.ok&&v.directoryNotice){render(v.directoryNotice,g,context);return;}
   const msg=el('p',v.code==='email_not_available'||v.code==='fresh_required'?t('Za to izbiro se morate najprej sveže prijaviti. Če ste naslov za podporo prej odstranili, ga ne shranjujemo.','Sign in again before making this choice. We do not retain an email if you previously removed the support address.'):t('Sprememba ni potrjena.','Change not confirmed.'));msg.setAttribute('role','status');panel.append(msg);
  }catch{if(still(g,context))panel.append(el('p',t('Sprememba ni potrjena.','Change not confirmed.')));}finally{on.forEach(b=>b.disabled=false);}
 }
 host.addEventListener('toggle',async()=>{const g=++generation;panel.replaceChildren();if(!host.open)return;const context=getRunnerAccount().context;if(!context)return;try{const {r,v}=await runnerCall('directory-notice-status');if(!still(g,context))return;if(r.ok&&v.directoryNotice)render(v.directoryNotice,g,context);else panel.append(el('p',t('Nastavitev trenutno ni dosegljiva.','Setting unavailable right now.')));}catch{if(still(g,context))panel.append(el('p',t('Nastavitev trenutno ni dosegljiva.','Setting unavailable right now.')));}});
 // No account details or sign-in address remain in this closed control.
 const observer=new MutationObserver(()=>{if(!management.isConnected){observer.disconnect();generation++;panel.replaceChildren();return;}if(host.open&&(!management.open||management.closest<HTMLElement>('[data-account-private]')?.hidden)){generation++;host.open=false;panel.replaceChildren();}});
 observer.observe(management,{attributes:true,attributeFilter:['open']});const privateHost=management.closest<HTMLElement>('[data-account-private]');if(privateHost)observer.observe(privateHost,{attributes:true,attributeFilter:['hidden'],childList:true});
}
