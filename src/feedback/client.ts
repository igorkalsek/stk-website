import {FEEDBACK_ANSWERS,FEEDBACK_TOPICS,FEEDBACK_POLICY_VERSION,isFeedbackId,isAnswer,isTopic,parseFeedbackSummary,type Answer,type Topic,type FeedbackSummary} from './contract.js';
type Lang='sl'|'en';
type Identity={year:number;row:number;date:string;title:string;place:string;region:string};
type Catalogue={edition:string;snapshotVersion:string;year:number;date:string;title:string;open:boolean;courses:{id:string;sl:string;en:string}[];summary:FeedbackSummary|null};
type Mine=Identity&{edition:string;course:string|null;answer:Answer;strength:Topic|null;improve:Topic|null;state:string;generation:string;revision:number;createdAt:number;expiresAt:number};
const enabled=()=>import.meta.env?.PUBLIC_STK_FEEDBACK_ENABLED==='true';
const t=(l:Lang,sl:string,en:string)=>l==='en'?en:sl;
const names={sl:{yes:'Da',qualified:'Z zadržkom',no:'Ne',course:'Trasa',markings:'Označbe',aid:'Okrepčevalnice',atmosphere:'Vzdušje',access:'Prihod',info:'Obveščanje'},en:{yes:'Yes',qualified:'With reservations',no:'No',course:'Course',markings:'Markings',aid:'Aid stations',atmosphere:'Atmosphere',access:'Getting there',info:'Information'}} as const;
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',cls='')=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;};
const btn=(text:string,fn:()=>void,primary=false)=>{const b=el('button',text,'button button-small '+(primary?'button-primary':'button-secondary-light'));b.type='button';b.onclick=fn;return b;};
const asObject=(x:unknown):Record<string,unknown>|null=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:null;
async function api(action:string,params?:URLSearchParams,body?:object){
 const q=new URLSearchParams({action});if(params)params.forEach((v,k)=>q.set(k,v));
 const r=await fetch('/api/runner-account?'+q,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000),...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 let v:Record<string,unknown>|null=null;try{v=asObject(await r.json());}catch{}
 return{status:r.status,v};
}
function identity(host:HTMLElement):Identity{
 const d=host.dataset;return{year:Number(d.feedbackYear),row:Number(d.feedbackRow),date:d.feedbackDate||'',title:d.feedbackTitle||'',place:d.feedbackPlace||'',region:d.feedbackRegion||''};
}
function parseCatalogue(v:unknown,id:Identity):Catalogue|null{
 const x=asObject(v);if(!x||!isFeedbackId(x.edition)||!isFeedbackId(x.snapshotVersion)||x.year!==id.year||x.date!==id.date||x.title!==id.title||typeof x.open!=='boolean'||!Array.isArray(x.courses)||x.courses.length>100)return null;
 const courses=x.courses.filter(c=>c&&isFeedbackId(c.id)&&typeof c.sl==='string'&&typeof c.en==='string'&&c.sl.length<=200&&c.en.length<=200);
 if(courses.length!==x.courses.length)return null;
 const summary=x.summary===null?null:parseFeedbackSummary(x.summary);
 if(x.summary!==null&&!summary)return null;
 return{edition:x.edition,snapshotVersion:x.snapshotVersion,year:id.year,date:id.date,title:id.title,open:x.open,courses,summary};
}
async function catalog(id:Identity){
 const p=new URLSearchParams({year:String(id.year),row:String(id.row),date:id.date,title:id.title,place:id.place,region:id.region});
 const r=await api('feedback-catalog',p);return r.status===200&&r.v?.ok===true?parseCatalogue(r.v.catalog,id):null;
}
function parseMine(v:unknown):Mine[]|null{
 if(!Array.isArray(v)||v.length>3000)return null;
 const data:Mine[]=[];
 for(const a of v){
  const x=asObject(a);if(!x||!isFeedbackId(x.edition)||typeof x.year!=='number'||typeof x.row!=='number'||typeof x.title!=='string'||typeof x.date!=='string'||typeof x.place!=='string'||typeof x.region!=='string'||!isAnswer(x.answer)||!(x.course===null||isFeedbackId(x.course))||!(x.strength===null||isTopic(x.strength))||!(x.improve===null||isTopic(x.improve))||!['accepted','hold','rejected'].includes(String(x.state))||typeof x.revision!=='number'||!Number.isSafeInteger(x.revision)||x.revision<1||!isFeedbackId(x.generation)||typeof x.createdAt!=='number'||typeof x.expiresAt!=='number')return null;
  data.push({edition:x.edition,year:x.year,row:x.row,title:x.title,date:x.date,place:x.place,region:x.region,course:x.course,answer:x.answer,strength:x.strength,improve:x.improve,state:String(x.state),revision:x.revision,generation:x.generation,createdAt:x.createdAt,expiresAt:x.expiresAt});
 }
 return data;
}
async function mine(){
 const r=await api('feedback-mine');
 if(r.status===401)return{guest:true,items:[] as Mine[],context:''};
 const items=parseMine(r.v?.feedback),context=r.v?.context;
 if(r.status!==200||r.v?.ok!==true||!items||typeof context!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(context))throw Error('unavailable');
 return{guest:false,items,context};
}
const safeArchivePath=(s:string)=>/^\/(?:tek|en\/races)\/20\d{2}\/r\d{6}-[a-z0-9-]+\/$/.test(s)?s:null;
const returnKey='stk-feedback-return-v1';
function signIn(l:Lang,target:string){
 const path=safeArchivePath(target);if(path)try{sessionStorage.setItem(returnKey,JSON.stringify({path,at:Date.now()}));}catch{}
 location.assign(l==='en'?'/en/my-races/':'/moji-teki/');
}
function addReturn(host:HTMLElement,l:Lang){
 let path:string|null=null;
 try{const x=JSON.parse(sessionStorage.getItem(returnKey)||'null');if(x&&typeof x.at==='number'&&Date.now()-x.at>=0&&Date.now()-x.at<1800000&&typeof x.path==='string')path=safeArchivePath(x.path);}catch{}
 if(!path)return;
 const link=el('a',t(l,'Nadaljujte z izkušnjo teka','Continue race feedback'),'button button-primary');link.href=path+'?feedback=1#race-feedback';link.onclick=()=>{try{sessionStorage.removeItem(returnKey);}catch{}};
 host.append(el('p',t(l,'Vaš odgovor še ni oddan. Vrnite se na profil teka.','Your response has not been submitted. Return to the race profile.')),link);
}
function download(items:Mine[]){const blob=new Blob([JSON.stringify({kind:'stk-feedback-export',version:1,feedback:items},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='stk-izkusnje.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1200);}
function message(l:Lang,status:number){return status===409?t(l,'Stanje se je spremenilo. Zaprite okno in poskusite znova.','The response changed. Close this dialog and try again.'):status===429?t(l,'Začasna omejitev. Poskusite pozneje.','Temporary limit. Try again later.'):t(l,'Sprememba ni potrjena. Poskusite pozneje.','The change was not confirmed. Try again later.');}
function dialogue(l:Lang,title:string){
 const d=el('dialog','','stk-feedback-form'),close=btn('×',()=>d.close());close.className='stk-feedback-close';close.setAttribute('aria-label',t(l,'Zaprite','Close'));
 const h=el('h2',title);h.id='feedback-dialog-title';d.setAttribute('aria-labelledby',h.id);d.append(close,h);const active=document.activeElement;
 d.addEventListener('close',()=>{d.remove();if(active instanceof HTMLElement&&active.isConnected)active.focus();},{once:true});document.body.append(d);return d;
}
function topicSelect(l:Lang,label:string,value:Topic|null){
 const wrapper=el('label',label,'stk-feedback-field'),s=el('select');s.append(new Option(t(l,'Brez izbire','No selection'),''));
 FEEDBACK_TOPICS.forEach(x=>s.append(new Option(names[l][x],x)));s.value=value||'';wrapper.append(s);return{wrapper,s};
}
function editForm(l:Lang,c:Catalogue,owned:Mine|undefined,context:string,onChange:()=>void){
 if(document.querySelector('dialog.stk-feedback-form[open]'))return;
 const d=dialogue(l,t(l,'Bi ta tek priporočili?','Would you recommend this race?'));
 d.append(el('p',c.title+' · '+c.year));
 const form=el('form'),group=el('fieldset');group.append(el('legend',t(l,'Vaša izkušnja','Your experience')));
 const choices=el('div','','stk-feedback-choices');
 for(const a of FEEDBACK_ANSWERS){const label=el('label',names[l][a]),input=el('input');input.type='radio';input.name='answer';input.value=a;input.required=true;input.checked=owned?.answer===a;label.prepend(input);choices.append(label);}
 group.append(choices);form.append(group);
 const course=el('select');course.append(new Option(t(l,'Celotna prireditev','Whole event'),''));
 c.courses.forEach(x=>course.append(new Option(x[l],x.id)));course.value=owned?.course||'';if(!course.value)course.value='';
 if(c.courses.length){const label=el('label',t(l,'Disciplina (neobvezno)','Discipline (optional)'),'stk-feedback-field');label.append(course);form.append(label);}
 const plus=topicSelect(l,t(l,'Kaj je izstopalo? (neobvezno)','What stood out? (optional)'),owned?.strength??null),minus=topicSelect(l,t(l,'Kaj bi izboljšali? (neobvezno)','What could improve? (optional)'),owned?.improve??null);
 form.append(plus.wrapper,minus.wrapper,el('p',t(l,'Z oddajo potrjujete lastno udeležbo in da niste del organizacijske ekipe. Udeležba ni neodvisno preverjena. Vaše ime ostane zasebno.','By submitting, you confirm that you took part and are not on the organising team. Attendance is not independently verified. Your name stays private.'),'stk-feedback-tag'));
 const policy=el('a',t(l,'Zasebnost in pravila','Privacy and rules'));policy.href=l==='en'?'/en/terms-of-use/':'/o-projektu-in-zasebnost/';policy.target='_blank';policy.rel='noopener noreferrer';form.append(policy);
 const actions=el('div','','stk-feedback-actions'),submit=el('button',t(l,'Oddajte odgovor','Submit response'),'button button-primary');submit.type='submit';submit.disabled=!owned;const feedback=el('p');feedback.setAttribute('role','status');
 form.onchange=()=>{submit.disabled=!new FormData(form).get('answer');};
 actions.append(submit,btn(t(l,'Prekličite','Cancel'),()=>d.close()));form.append(actions,feedback);d.append(form);
 form.onsubmit=async ev=>{ev.preventDefault();const choice=new FormData(form).get('answer');if(!isAnswer(choice))return;submit.disabled=true;
  const payload={context,edition:c.edition,snapshotVersion:c.snapshotVersion,revision:owned?.revision??0,generation:owned?.generation??null,course:course.value||null,answer:choice,strength:plus.s.value||null,improve:minus.s.value||null,policyVersion:FEEDBACK_POLICY_VERSION,declaration:true};
  try{const r=await api('feedback-save',undefined,payload);if(r.status===200&&r.v?.ok===true&&parseMine(r.v.feedback)){d.close();onChange();return;}feedback.textContent=message(l,r.status);}catch{feedback.textContent=message(l,503);}submit.disabled=false;};
 d.showModal();
}
function withdrawForm(l:Lang,x:Mine,context:string,onChange:()=>void){
 if(document.querySelector('dialog.stk-feedback-form[open]'))return;
 const d=dialogue(l,t(l,'Umaknete odgovor?','Withdraw your feedback?'));d.append(el('p',t(l,'Dosežek in osebni čas ostaneta v Mojih tekih.','Your achievement and personal time stay in My races.')));
 const status=el('p');status.setAttribute('role','status');const b=btn(t(l,'Da, umaknite','Yes, withdraw'),async()=>{b.disabled=true;try{const r=await api('feedback-withdraw',undefined,{context,edition:x.edition,revision:x.revision,generation:x.generation});if(r.status===200&&r.v?.ok===true&&parseMine(r.v.feedback)){d.close();onChange();return;}status.textContent=message(l,r.status);}catch{status.textContent=message(l,503);}b.disabled=false;},true);
 const a=el('div','','stk-feedback-actions');a.append(b,btn(t(l,'Prekličite','Cancel'),()=>d.close()));d.append(a,status);d.showModal();
}
function renderSummary(host:HTMLElement,l:Lang,s:FeedbackSummary){
 if(s.stage==='collecting'){host.append(el('p',t(l,'Za povzetek še zbiramo odzive.','We’re still collecting feedback.')));return;}
 const metric=el('div','','stk-feedback-metric');metric.append(el('strong',s.recommendPct+' %'),el('span',t(l,'bi priporočilo tek','would recommend the race')+' · '+s.n+' '+t(l,'odzivov','responses')));host.append(metric);
 for(const [x,heading] of [[s.strength,t(l,'Pohvala','Strength')],[s.improve,t(l,'Za izboljšavo','Could improve')]] as const)if(x){const row=el('div',heading+' · '+names[l][x.topic],'stk-feedback-topic');row.append(el('b',x.count+' / '+s.n));host.append(row);}
 host.append(el('small',t(l,'Udeležbo so navedli tekači sami. Delež šteje le odgovore »Da« med vsemi odgovori.','Participation is self-reported. Percentage counts only “Yes” among all responses.')+(s.n<20?' '+t(l,'Majhen vzorec.','Small sample.') : ''),'stk-feedback-tag'));
}
async function renderProfile(host:HTMLElement,auto=false){
 const l=host.dataset.feedbackLanguage==='en'?'en':'sl';let prior=false;host.replaceChildren();host.hidden=true;
 try{
  let c=await catalog(identity(host));
  if(!auto&&(!c||!c.open&&!c.summary)&&host.dataset.feedbackPrior==='true'&&host.dataset.feedbackPriorIdentity){const previous=await catalog(JSON.parse(host.dataset.feedbackPriorIdentity));if(previous?.summary){c=previous;prior=true;}}
  if(!c||(!c.open&&!c.summary)){
   if(auto&&!prior){host.hidden=false;host.append(el('p',t(l,'Zbiranje izkušenj za to izvedbo trenutno ni odprto.','Feedback collection is not open for this edition.')));}
   return;
  }
  host.hidden=false;host.append(el('p',t(l,'Izkušnje tekačev','Runner feedback')+' · '+c.year,'stk-feedback-kicker'));
  if(c.summary)renderSummary(host,l,c.summary);
  if(prior){const href=safeArchivePath(host.dataset.feedbackPriorHref||'');if(href){const a=el('a',t(l,'Poglejte izvedbo','See edition')+' '+c.year+' →','stk-feedback-prior-link');a.href=href;host.append(a);}return;}
  if(!c.open)return;
  host.append(el('h2',t(l,'Bi ta tek priporočili?','Would you recommend this race?')));
  let user:Awaited<ReturnType<typeof mine>>|null=null;
  // A cookie hint decides whether to fetch, never grants access.
  if(document.cookie.split(';').some(x=>x.trim()==='__Host-stk-runner-hint=1'))try{user=await mine();}catch{}
  const owned=user?.items.find(x=>x.edition===c.edition);
  if(owned)host.append(el('p',t(l,'Vaš odgovor','Your response')+': '+names[l][owned.answer]));
  else host.append(el('p',t(l,'Pomagajte drugim tekačem pri izbiri.','Help other runners choose.')));
  const actions=el('div','','stk-feedback-actions'),onChange=()=>void renderProfile(host);
  if(!owned||owned.state==='accepted')actions.append(btn(owned?t(l,'Uredite odgovor','Edit response'):t(l,'Delite izkušnjo','Share feedback'),async()=>{
   try{const current=await mine();if(current.guest){signIn(l,host.dataset.feedbackHref||location.pathname);return;}const found=current.items.find(x=>x.edition===c.edition);if(found&&found.state!=='accepted')return;editForm(l,c,found,current.context,onChange);}catch{host.append(el('p',message(l,503)));}
  },true));
  if(owned&&user)actions.append(btn(t(l,'Umaknite','Withdraw'),()=>withdrawForm(l,owned,user!.context,onChange)));
  host.append(actions);
  if(auto&&user&&!user.guest&&(!owned||owned.state==='accepted'))editForm(l,c,owned,user.context,onChange);
 }catch{if(auto&&!prior){host.hidden=false;host.append(el('p',message(l,503)));}}
}
async function renderOwn(host:HTMLElement){
 const l=host.dataset.feedbackLanguage==='en'?'en':'sl';host.hidden=true;host.replaceChildren();
 try{const user=await mine();if(user.guest)return;
  addReturn(host,l);if(user.items.length){host.append(el('h2',t(l,'Moje izkušnje','My feedback')),el('p',t(l,'Odgovori so ločeni od vaših dosežkov.','Responses are separate from your achievements.')));
  for(const x of user.items){const row=el('div','','stk-feedback-own-row');row.append(el('h3',x.title+' · '+x.year),el('p',names[l][x.answer]));const actions=el('div','','stk-feedback-actions');
   if(x.state==='accepted')actions.append(btn(t(l,'Uredite odgovor','Edit response'),async()=>{try{const c=await catalog(x);if(c?.open&&c.edition===x.edition)editForm(l,c,x,user.context,()=>void renderOwn(host));else row.append(el('p',t(l,'Urejanje je trenutno zaprto. Umik ostaja mogoč.','Editing is currently closed. Withdrawal remains available.')));}catch{row.append(el('p',message(l,503)));}}));
   actions.append(btn(t(l,'Umaknite','Withdraw'),()=>withdrawForm(l,x,user.context,()=>void renderOwn(host))));row.append(actions);host.append(row);
  }
  host.append(btn(t(l,'Izvoz mojih izkušenj','Export my feedback'),()=>download(user.items)));
  }
  host.hidden=!host.children.length;
 }catch{/* Existing My Races stays usable. */}
}
let initialized=false;
export function initFeedbackSurfaces(){
 if(!enabled()||initialized)return;initialized=true;
 const profile=document.querySelector<HTMLElement>('[data-feedback-profile]');if(profile)void renderProfile(profile,new URLSearchParams(location.search).get('feedback')==='1');
 const own=document.querySelector<HTMLElement>('[data-feedback-own]');if(own){
  const refresh=()=>void renderOwn(own);refresh();window.addEventListener('stk:account-loaded',refresh);
 }
}
