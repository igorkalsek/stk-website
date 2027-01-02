import {observeFeedbackPrompt} from './telemetry.js';
import {trackRunnerFeature} from '../lib/stkAnalytics.js';
import {FEEDBACK_ANSWERS,FEEDBACK_TOPICS,FEEDBACK_NEW_TOPICS,FEEDBACK_FUTURE_USE_VERSION,FEEDBACK_POLICY_VERSION,FEEDBACK_ADMIN_NOTICE_VERSION,isFeedbackId,isAnswer,isTopic,isNewTopic,isLegacyTopic,rev,parseFeedbackSummary,type Answer,type Topic,type FeedbackSummary} from './contract.js';
import {guestOverride,hasRunnerSessionHint,readyRunnerStorage,getRunnerAccount} from '../account/runner-storage.js';
import {clearFeedbackOwnership,publishFeedbackOwnership,refreshCompletedFeedbackPrompts,feedbackIdentityKey} from './discovery.js';
type Lang='sl'|'en';
type Identity={year:number;row:number;date:string;title:string;place:string;region:string};
type Catalogue={edition:string;snapshotVersion:string;year:number;date:string;title:string;open:boolean;courses:{id:string;sl:string;en:string}[];summary:FeedbackSummary|null;priorAllowed:boolean;quickForm?:boolean};
type Mine=Identity&{edition:string;snapshotVersion:string;course:string|null;courseSL:string|null;courseEN:string|null;answer:Answer;strength:Topic|null;improve:Topic|null;state:string;generation:string;revision:number;createdAt:number;updatedAt:number;expiresAt:number;policyVersion:string;evidence:string;adminNotice?:string|null;futureUse?:string|null};
type User={guest:boolean;items:Mine[];context:string;createEpoch:number;version:number;next:string|null};
const enabled=()=>import.meta.env?.PUBLIC_STK_FEEDBACK_ENABLED==='true';
const t=(l:Lang,sl:string,en:string)=>l==='en'?en:sl;
const names={sl:{yes:'Da',qualified:'Z zadržkom',no:'Ne',course:'Trasa',markings:'Označbe',aid:'Okrepčevalnice',atmosphere:'Vzdušje',access:'Prihod',info:'Obveščanje',value:'Vrednost za startnino',organization:'Organizacija',route:'Atraktivnost trase',safety:'Označbe in varnost',support:'Okrepčila',communication:'Informacije',experience:'Vzdušje',race_services:'Štart, cilj in storitve'},en:{yes:'Yes',qualified:'With reservations',no:'No',course:'Course',markings:'Markings',aid:'Aid stations',atmosphere:'Atmosphere',access:'Getting there',info:'Information',value:'Value for entry fee',organization:'Organisation',route:'Course appeal',safety:'Markings and safety',support:'Aid stations',communication:'Information',experience:'Atmosphere',race_services:'Start, finish and services'}} as const;
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',cls='')=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;};
const btn=(text:string,fn:()=>void,primary=false)=>{const b=el('button',text,'button button-small '+(primary?'button-primary':'button-secondary-light'));b.type='button';b.onclick=fn;return b;};
const asObject=(x:unknown):Record<string,unknown>|null=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:null;
const privateAllowed=()=>!guestOverride()&&hasRunnerSessionHint();
async function api(action:string,params?:URLSearchParams,body?:object){
 if(action!=='feedback-catalog'&&!privateAllowed())throw Error('account unavailable');
 const q=new URLSearchParams({action});if(params)params.forEach((v,k)=>q.set(k,v));
 const r=await fetch('/api/runner-account?'+q,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000),...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 let v:Record<string,unknown>|null=null;try{v=asObject(await r.json());}catch{}
 if(action!=='feedback-catalog'&&!privateAllowed())throw Error('account changed');
 return{status:r.status,v};
}
function identity(host:HTMLElement):Identity{
 const d=host.dataset;return{year:Number(d.feedbackYear),row:Number(d.feedbackRow),date:d.feedbackDate||'',title:d.feedbackTitle||'',place:d.feedbackPlace||'',region:d.feedbackRegion||''};
}
function parseCatalogue(v:unknown,id:Identity):Catalogue|null{
 const x=asObject(v);if(!x||!isFeedbackId(x.edition)||!isFeedbackId(x.snapshotVersion)||x.year!==id.year||x.date!==id.date||x.title!==id.title||typeof x.open!=='boolean'||typeof x.priorAllowed!=='boolean'||!Array.isArray(x.courses)||x.courses.length>100)return null;
 const courses=x.courses.filter(c=>c&&isFeedbackId(c.id)&&typeof c.sl==='string'&&typeof c.en==='string'&&c.sl.length<=200&&c.en.length<=200);
 if(courses.length!==x.courses.length)return null;
 const summary=x.summary===null?null:parseFeedbackSummary(x.summary);
 if(x.summary!==null&&!summary)return null;
 return{edition:x.edition,snapshotVersion:x.snapshotVersion,year:id.year,date:id.date,title:id.title,open:x.open,courses,summary,priorAllowed:x.priorAllowed,quickForm:x.quickForm===true};
}
async function catalog(id:Identity){
 const p=new URLSearchParams({year:String(id.year),row:String(id.row),date:id.date,title:id.title,place:id.place,region:id.region});
 const r=await api('feedback-catalog',p);if(r.status===404)return null;if(r.status!==200||r.v?.ok!==true)throw Error('catalog unavailable');
 if(r.v.catalog===null)return null;const c=parseCatalogue(r.v.catalog,id);if(!c)throw Error('invalid catalogue');return c;
}
function parseMine(v:unknown,max=100):Mine[]|null{
 if(!Array.isArray(v)||v.length>max)return null;
 const data:Mine[]=[];
 for(const a of v){
  const x=asObject(a);if(!x||!isFeedbackId(x.edition)||!isFeedbackId(x.snapshotVersion)||typeof x.year!=='number'||typeof x.row!=='number'||typeof x.title!=='string'||typeof x.date!=='string'||typeof x.place!=='string'||typeof x.region!=='string'||!isAnswer(x.answer)||!(x.course===null||isFeedbackId(x.course))||!(x.courseSL===null||typeof x.courseSL==='string')||!(x.courseEN===null||typeof x.courseEN==='string')||!(x.strength===null||isTopic(x.strength))||!(x.improve===null||isTopic(x.improve))||!['accepted','hold','rejected','archived','expired'].includes(String(x.state))||!rev(x.revision)||x.revision<1||!isFeedbackId(x.generation)||!rev(x.createdAt)||!rev(x.updatedAt)||!rev(x.expiresAt)||typeof x.policyVersion!=='string'||x.evidence!=='self')return null;
  const quick=x.futureUse===FEEDBACK_FUTURE_USE_VERSION;if(x.futureUse!==undefined&&x.futureUse!==null&&!quick)return null;
  const validTopic=quick?isNewTopic:isLegacyTopic;if(x.strength!==null&&!validTopic(x.strength)||x.improve!==null&&!validTopic(x.improve))return null;
  data.push({edition:x.edition,snapshotVersion:x.snapshotVersion,year:x.year,row:x.row,title:x.title,date:x.date,place:x.place,region:x.region,course:isFeedbackId(x.course)?x.course:null,courseSL:typeof x.courseSL==='string'?x.courseSL:null,courseEN:typeof x.courseEN==='string'?x.courseEN:null,answer:x.answer,strength:isTopic(x.strength)?x.strength:null,improve:isTopic(x.improve)?x.improve:null,state:String(x.state),revision:x.revision,generation:x.generation,createdAt:x.createdAt,updatedAt:x.updatedAt,expiresAt:x.expiresAt,policyVersion:x.policyVersion,evidence:x.evidence,...(x.futureUse===FEEDBACK_FUTURE_USE_VERSION?{futureUse:FEEDBACK_FUTURE_USE_VERSION}:{}),...(x.adminNotice===FEEDBACK_ADMIN_NOTICE_VERSION?{adminNotice:FEEDBACK_ADMIN_NOTICE_VERSION}:x.adminNotice===null?{adminNotice:null}:{})});
 }
 return data;
}
const contextValid=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x);
async function mine(edition?:string,after?:string):Promise<User>{
 if(!privateAllowed())return{guest:true,items:[],context:'',createEpoch:0,version:0,next:null};
 const q=new URLSearchParams();if(edition)q.set('edition',edition);if(after)q.set('after',after);
 const r=await api('feedback-mine',q);
 if(r.status===401)return{guest:true,items:[],context:'',createEpoch:0,version:0,next:null};
 const items=parseMine(r.v?.feedback),context=r.v?.context,createEpoch=r.v?.createEpoch,version=r.v?.version,next=r.v?.next;
 if(r.status!==200||r.v?.ok!==true||!items||!contextValid(context)||!rev(createEpoch)||!rev(version)||!(next===null||isFeedbackId(next)))throw Error('unavailable');
 return{guest:false,items,context,createEpoch,version,next:isFeedbackId(next)?next:null};
}
const safeArchivePath=(s:string)=>/^\/(?:tek|en\/races)\/20\d{2}\/r\d{6}-[a-z0-9-]+\/$/.test(s)?s:null;
const returnKey='stk-feedback-return-v1';
function signIn(l:Lang,target:string,title:string){
 const path=safeArchivePath(target);if(path)try{sessionStorage.setItem(returnKey,JSON.stringify({path,title:title.slice(0,200),at:Date.now()}));}catch{}
 location.assign(l==='en'?'/en/my-races/':'/moji-teki/');
}
function addReturn(host:HTMLElement,l:Lang,guest=false){
 let path:string|null=null,title='';
 try{const x=JSON.parse(sessionStorage.getItem(returnKey)||'null');if(x&&typeof x.at==='number'&&Date.now()-x.at>=0&&Date.now()-x.at<1800000&&typeof x.path==='string'){path=safeArchivePath(x.path);title=typeof x.title==='string'?x.title.slice(0,200):'';}}catch{}
 if(!path)return;
 const link=el('a',guest?t(l,'Nazaj na profil teka','Back to the race profile'):t(l,'Nadaljujte z izkušnjo teka','Continue race feedback'),guest?'button button-small button-secondary-light':'button button-primary');link.href=path+'?feedback=1#race-feedback';link.onclick=()=>{try{sessionStorage.removeItem(returnKey);}catch{}};
 host.append(el('h2',guest&&title?title:guest?t(l,'Delite izkušnjo teka','Share race feedback'):t(l,'Nadaljujte svojo izkušnjo','Continue your feedback')));
 if(title&&!guest)host.append(el('strong',title));
 host.append(el('p',guest?t(l,'Prijavite se in delite svojo izkušnjo.','Sign in to share your experience.'):t(l,'Vaš odgovor še ni oddan. Vrnite se na profil teka.','Your response has not been submitted. Return to the race profile.')),link);
}
function download(items:Mine[]){const blob=new Blob([JSON.stringify({kind:'stk-feedback-export',version:2,feedback:items},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='stk-izkusnje.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1200);}
function message(l:Lang,status:number){return status===413?t(l,'Izvoz presega dovoljeni obseg. Obrnite se na STK.','This export exceeds the supported size. Contact STK.'):status===409?t(l,'Stanje se je spremenilo. Osvežite in znova potrdite.','The response changed. Refresh and confirm again.'):status===429?t(l,'Začasna omejitev. Poskusite pozneje.','Temporary limit. Try again later.'):t(l,'Sprememba ni potrjena. Osvežite stanje.','The change was not confirmed. Refresh the response.');}
function announce(host:HTMLElement,text:string){if(text){const status=el('p',text,'stk-feedback-notice');status.setAttribute('role','status');host.prepend(status);}}
const changeKey='stk-feedback-changed-v2';
function notify(){try{localStorage.setItem(changeKey,String(Date.now())+':'+Math.random());}catch{}}
function dialogue(l:Lang,title:string){
 const d=el('dialog','','stk-feedback-form'),close=btn('×',()=>d.close());close.className='stk-feedback-close';close.setAttribute('aria-label',t(l,'Zaprite','Close'));
 const h=el('h2',title);h.id='feedback-dialog-title';d.setAttribute('aria-labelledby',h.id);d.append(close,h);const active=document.activeElement;
 d.addEventListener('close',()=>{d.remove();if(active instanceof HTMLElement&&active.isConnected)active.focus();},{once:true});document.body.append(d);return d;
}
function topicSelect(l:Lang,label:string,value:Topic|null,topics:readonly Topic[]){
 const wrapper=el('fieldset','','stk-feedback-topics'),group=el('div','','stk-feedback-topic-grid');
 wrapper.append(el('legend',label));let selected=value||'';
 for(const x of topics){const b=el('button',names[l][x],'stk-feedback-chip');b.type='button';b.setAttribute('aria-pressed',String(selected===x));b.onclick=()=>{selected=selected===x?'':x;for(const chip of group.querySelectorAll('button'))chip.setAttribute('aria-pressed',String(chip===b&&selected===x));};group.append(b);}
 wrapper.append(group);return{wrapper,get value(){return selected;}};
}
// Keep a draft when returning from the privacy link, but close it on changed account/intent.
const recheckDialog=new WeakMap<HTMLDialogElement,()=>Promise<boolean>>();
async function recheckOpenDialog(){const d=document.querySelector<HTMLDialogElement>('dialog.stk-feedback-form[open]');if(!d)return;try{const ok=await recheckDialog.get(d)?.();if(!ok&&d.open)d.close();}catch{if(d.open)d.close();}}
function editForm(l:Lang,c:Catalogue,source:Identity,owned:Mine|undefined,user:User,onChange:(notice?:string)=>void){
 if(!privateAllowed()||document.querySelector('dialog.stk-feedback-form[open]'))return;
 if(!owned)trackRunnerFeature('feedback_form_open');
 const d=dialogue(l,t(l,'Bi ta tek priporočili?','Would you recommend this race?'));
 recheckDialog.set(d,async()=>{const fresh=await mine(c.edition),x=fresh.items[0];return fresh.context===user.context&&(owned?x?.generation===owned.generation&&x.revision===owned.revision:!x&&fresh.createEpoch===user.createEpoch);});
 d.append(el('p',c.title+' · '+c.year));
 const form=el('form'),group=el('fieldset');group.append(el('legend',t(l,'Vaša izkušnja','Your experience')));
 const choices=el('div','','stk-feedback-choices');
 for(const a of FEEDBACK_ANSWERS){const label=el('label',names[l][a]),input=el('input');input.type='radio';input.name='answer';input.value=a;input.required=true;input.checked=owned?.answer===a;label.prepend(input);choices.append(label);}
 group.append(choices);form.append(group);
 const quick=owned?owned.futureUse===FEEDBACK_FUTURE_USE_VERSION:c.quickForm===true;
 if(quick)d.classList.add('stk-feedback-quick');
 if(quick&&!c.quickForm){d.remove();onChange();return;}
 const extras=el('div','','stk-feedback-course');
 const course=el('select');course.append(new Option(t(l,'Celotna prireditev','Whole event'),''));
 c.courses.forEach(x=>course.append(new Option(x[l],x.id)));course.value=owned?.course||'';if(!course.value)course.value='';
 if(c.courses.length){const label=el('label',t(l,'Disciplina','Discipline'),'stk-feedback-field');label.append(course);extras.append(label);}
 const topics=quick?FEEDBACK_NEW_TOPICS:FEEDBACK_TOPICS;
 const plus=topicSelect(l,t(l,'Kaj vam je bilo všeč?','What did you like?'),owned?.strength??null,topics),minus=topicSelect(l,t(l,'Kaj bi izboljšali?','What could improve?'),owned?.improve??null,topics);
 const footer=el('div','','stk-feedback-submit-footer');
 const notice=quick?el('div','','stk-feedback-inline-notice'):footer;
 notice.append(el('p',t(l,'Z oddajo potrdite: 16+, tekli ste, niste v organizacijski ekipi.','By submitting, you confirm: 16+, you participated, not on the organising team.'),'stk-feedback-tag'));
 const policy=el('a',t(l,'Zasebnost izkušenj','Feedback privacy'));policy.href=l==='en'?'/en/terms-of-use/#feedback-privacy':'/pogoji-uporabe/#feedback-privacy';policy.target='_blank';policy.rel='noopener noreferrer';
 const adminNotice=!owned&&import.meta.env?.PUBLIC_STK_FEEDBACK_ADMIN_NOTICE==='true';
 if(adminNotice&&!quick)footer.append(el('p',t(l,'Odziv in prikazano ime vidi le pooblaščeni upravljavec STK.','Only the authorised STK controller can see your response and display name.'),'stk-feedback-tag'));
 if(quick)notice.append(el('p',t(l,'Privolite v zasebno obdelavo za izboljšave tekov in prihodnje anonimne skupne ocene, lestvice ter povzetke za organizatorje. Odziv in prikazano ime (če ga imate) vidi le pooblaščeni upravljavec STK.','Agree to private processing to improve races and prepare future anonymous aggregate ratings, rankings and organiser summaries. Only the authorised STK controller can see your response and display name (if set).'),'stk-feedback-tag'));
 const consentLabel=el('label','','stk-feedback-consent'),consent=el('input');consent.type='checkbox';consent.checked=owned?.policyVersion===FEEDBACK_POLICY_VERSION;consent.required=true;consentLabel.append(consent,document.createTextNode(t(l,'Privolim v opisano obdelavo svojega odziva.','I consent to the described processing of my feedback.')));notice.append(policy);if(!quick)footer.append(consentLabel);else form.append(notice);
 form.append(plus.wrapper,minus.wrapper);if(c.courses.length&&!quick)form.append(extras);
 const actions=el('div','','stk-feedback-actions'),submit=el('button',owned?t(l,'Shranite spremembe','Save changes'):(quick?t(l,'Oddajte mnenje in se strinjajte','Submit feedback and agree'):t(l,'Oddajte odgovor','Submit response')),'button button-primary');submit.type='submit';const feedback=el('p');feedback.setAttribute('role','status');
 let busy=false,stale=false;
 const update=()=>{submit.disabled=busy||stale||(!quick&&!consent.checked)||!form.querySelector('input[name=answer]:checked');};
 form.onchange=update;update();
 const cancel=btn(t(l,'Prekličite','Cancel'),()=>d.close());actions.append(submit);footer.append(actions,feedback);form.append(footer);d.append(form);
 const finish=()=>{notify();d.close();onChange(t(l,'Odgovor je shranjen. Uredite ali umaknete ga lahko v Mojih tekih.','Response saved. Edit or withdraw it in My races.'));};
 form.onsubmit=async ev=>{ev.preventDefault();if(busy||stale)return;const choice=new FormData(form).get('answer');if(!isAnswer(choice)||(!quick&&!consent.checked))return;
  const payload={context:user.context,source:{year:source.year,row:source.row,date:source.date,title:source.title,place:source.place,region:source.region},edition:c.edition,snapshotVersion:c.snapshotVersion,revision:owned?.revision??0,generation:owned?.generation??null,createEpoch:user.createEpoch,course:quick?(owned?.course??null):course.value||null,answer:choice,strength:plus.value||null,improve:minus.value||null,policyVersion:FEEDBACK_POLICY_VERSION,declaration:true,consent:true,...(quick?{futureUse:FEEDBACK_FUTURE_USE_VERSION}:{}),...(adminNotice?{adminNotice:FEEDBACK_ADMIN_NOTICE_VERSION}:{})};
  busy=true;update();form.querySelectorAll('input,select,.stk-feedback-chip').forEach(x=>(x as HTMLInputElement).disabled=true);cancel.disabled=true;const close=d.querySelector<HTMLButtonElement>('.stk-feedback-close');if(close)close.disabled=true;feedback.textContent=t(l,'Shranjujemo …','Saving …');
  let status=503;try{const r=await api('feedback-save',undefined,payload);status=r.status;if(r.status===200&&r.v?.ok===true&&typeof r.v.mutation==='object'&&privateAllowed()){finish();return;}}catch{}
  // No blind resubmission. Read same account and compare the actual durable record after any ambiguous response.
  try{const fresh=await mine(c.edition),x=fresh.items[0];if(fresh.context===user.context&&x&&x.snapshotVersion===payload.snapshotVersion&&x.revision===payload.revision+1&&(owned?x.generation===owned.generation:fresh.createEpoch===user.createEpoch)&&x.answer===payload.answer&&x.course===payload.course&&x.strength===payload.strength&&x.improve===payload.improve&&(x.futureUse??null)===(payload.futureUse??null)){finish();return;}}catch{}
  stale=true;busy=false;update();cancel.disabled=false;if(close)close.disabled=false;feedback.textContent=message(l,status);actions.append(btn(t(l,'Osvežite stanje','Refresh response'),()=>{d.close();onChange();}));};
 d.addEventListener('cancel',e=>{if(busy)e.preventDefault()});d.showModal();
}
function withdrawForm(l:Lang,x:Mine,user:User,onChange:(notice?:string)=>void){
 if(!privateAllowed()||document.querySelector('dialog.stk-feedback-form[open]'))return;
 const d=dialogue(l,t(l,'Umaknete odgovor?','Withdraw your feedback?'));recheckDialog.set(d,async()=>{const fresh=await mine(x.edition),f=fresh.items[0];return fresh.context===user.context&&f?.generation===x.generation&&f.revision===x.revision;});d.append(el('p',t(l,'Dosežek in osebni čas ostaneta v Mojih tekih.','Your achievement and personal time stay in My races.')));
 const status=el('p');status.setAttribute('role','status');
 let busy=false;const finish=()=>{notify();d.close();onChange(t(l,'Odgovor je umaknjen. Dosežek je ostal.','Response withdrawn. Your result is unchanged.'));};
 const b=btn(t(l,'Da, umaknite','Yes, withdraw'),async()=>{if(busy||!privateAllowed())return;busy=true;b.disabled=true;const close=d.querySelector<HTMLButtonElement>('.stk-feedback-close');if(close)close.disabled=true;let code=503;try{const r=await api('feedback-withdraw',undefined,{context:user.context,edition:x.edition,revision:x.revision,generation:x.generation});code=r.status;if(r.status===200&&r.v?.withdrawn===true){finish();return;}}catch{}
  try{const fresh=await mine(x.edition);if(fresh.context===user.context&&!fresh.items.length){finish();return;}}catch{}
  busy=false;if(close)close.disabled=false;status.textContent=message(l,code);a.append(btn(t(l,'Osvežite stanje','Refresh response'),()=>{d.close();onChange();}));},true);
 const a=el('div','','stk-feedback-actions');a.append(b,btn(t(l,'Prekličite','Cancel'),()=>{if(!busy)d.close();}));d.append(a,status);d.addEventListener('cancel',e=>{if(busy)e.preventDefault()});d.showModal();
}
function renderSummary(host:HTMLElement,l:Lang,s:FeedbackSummary){
 const metric=el('div','','stk-feedback-metric');metric.append(el('strong',s.recommendBand+' %'),el('span',t(l,'bi priporočilo tek','would recommend the race')+' · '+s.sampleBand+' '+t(l,'odzivov','responses')));host.append(metric);
 for(const [x,heading] of [[s.strength,t(l,'Pohvala','Strength')],[s.improve,t(l,'Za izboljšavo','Could improve')]] as const)if(x)host.append(el('div',heading+' · '+names[l][x],'stk-feedback-topic'));
 host.append(el('small',t(l,'Udeležbo so navedli tekači sami. Delež je odgovor »Da« med vsemi tremi možnostmi; objavljeni so le razponi.','Participation is self-reported. The share counts “Yes” among all three options; only ranges are published.'),'stk-feedback-tag'));
}
const loads=new WeakMap<HTMLElement,number>();
function begin(host:HTMLElement){const n=(loads.get(host)||0)+1;loads.set(host,n);host.hidden=true;host.replaceChildren();return()=>loads.get(host)===n;}
async function renderProfile(host:HTMLElement,auto=false,notice=''){
 const current=begin(host),l=host.dataset.feedbackLanguage==='en'?'en':'sl';let prior=false;
 try{
  let c=await catalog(identity(host));
  if(!auto&&c?.priorAllowed&&host.dataset.feedbackPrior==='true'&&host.dataset.feedbackPriorIdentity){const previous=await catalog(JSON.parse(host.dataset.feedbackPriorIdentity));if(previous?.summary){c=previous;prior=true;}}
  if(!current())return;
  if(!c||(!c.open&&!c.summary)){if(auto||notice){host.hidden=false;announce(host,notice||t(l,'Zbiranje izkušenj za to izvedbo trenutno ni odprto.','Feedback collection is not open for this edition.'));}return;}
  host.hidden=false;host.append(el('p',(prior?t(l,'Prejšnja izvedba','Previous edition'):t(l,'Izkušnje tekačev','Runner feedback'))+' · '+c.year,'stk-feedback-kicker'));announce(host,notice);
  if(c.summary)renderSummary(host,l,c.summary);
  if(prior){const href=safeArchivePath(host.dataset.feedbackPriorHref||'');if(href){const a=el('a',t(l,'Poglejte izvedbo','See edition')+' '+c.year+' →','stk-feedback-prior-link');a.href=href;host.append(a);}return;}
  if(!c.open)return;
  host.append(el('h2',t(l,'Ste tekli? Vaša izkušnja šteje.','Did you race? Your experience counts.')));
  let user:User|null=null;
  if(privateAllowed())try{user=await mine(c.edition);}catch{}
  if(!current())return;
  if(!privateAllowed())user=null;
  const owned=user?.items[0];
  if(owned)host.append(el('p',t(l,'Vaš odgovor','Your response')+': '+names[l][owned.answer]));
  else if(privateAllowed()&&!user){host.append(el('p',t(l,'Vaša izkušnja trenutno ni dosegljiva. Osvežite stran.','Your feedback is temporarily unavailable. Refresh the page.')));return;}
  else host.append(el('p',privateAllowed()&&!user?.guest?t(l,'Pomagajte izboljšati prireditve in prepoznati najboljše teke. Dovolj je nekaj dotikov. Vaš posamezni odziv je zaseben.','Help improve events and recognise the best races. Just a few taps. Your individual response is private.'):t(l,'Pomagajte izboljšati prireditve in prepoznati najboljše teke. Za hitro oddajo zasebne izkušnje se prijavite v Moj STK.','Help improve events and recognise the best races. Sign in to My STK to share private feedback.')));
  const actions=el('div','','stk-feedback-actions'),onChange=(n?:string)=>void renderProfile(host,false,n);
  if(!owned||owned.state==='accepted'&&owned.snapshotVersion===c.snapshotVersion)actions.append(btn(owned?t(l,'Uredite odgovor','Edit response'):t(l,'Delite izkušnjo','Share feedback'),async()=>{
   try{const fresh=await mine(c.edition);if(fresh.guest){signIn(l,host.dataset.feedbackHref||location.pathname,c.title);return;}const found=fresh.items[0];if(found&&(found.state!=='accepted'||found.snapshotVersion!==c.snapshotVersion)){onChange();return;}editForm(l,c,identity(host),found,fresh,onChange);}catch{announce(host,message(l,503));}
  },true));
  const prompt=actions.querySelector<HTMLElement>('button');if(prompt&&!owned)observeFeedbackPrompt(prompt,true);
  if(owned&&user)actions.append(btn(t(l,'Umaknite','Withdraw'),()=>withdrawForm(l,owned,user!,onChange)));
  host.append(actions);
  if(auto&&user&&!user.guest&&(!owned||owned.state==='accepted'&&owned.snapshotVersion===c.snapshotVersion))editForm(l,c,identity(host),owned,user,onChange);
 }catch{if(current()&&(auto||notice)){host.hidden=false;announce(host,message(l,503));}}
}
export async function openPendingFeedback(l:Lang,id:Identity){
 const host=document.querySelector<HTMLElement>('[data-feedback-own]');
 if(!host||!privateAllowed())return;
 try{
  const c=await catalog(id);if(!c?.open){void renderOwn(host);return;}
  const user=await mine(c.edition),account=getRunnerAccount();
  if(user.guest||user.items.length||account.mode!=='account'||account.context!==user.context||account.dirty||account.blocked){void renderOwn(host);return;}
  editForm(l,c,id,undefined,user,n=>void renderOwn(host,n));
 }catch{const card=document.querySelector<HTMLElement>('[data-feedback-pending]');if(card)announce(card,message(l,503));}
}
let ownHashHandled=false;
async function renderOwn(host:HTMLElement,notice='',after='',expected?:User){
 const current=begin(host),l=host.dataset.feedbackLanguage==='en'?'en':'sl';
 clearFeedbackOwnership();
 const entry=document.querySelector<HTMLElement>('[data-feedback-return]');if(entry){entry.hidden=true;entry.replaceChildren();}
 try{if(privateAllowed())await readyRunnerStorage();if(!current())return;const account=getRunnerAccount();const user=account.mode==='account'&&privateAllowed()?await mine(undefined,after):{guest:true,items:[],context:'',createEpoch:0,version:0,next:null};if(!current())return;if(!user.guest&&(!privateAllowed()||getRunnerAccount().mode!=='account'||getRunnerAccount().context!==user.context)){host.hidden=true;host.replaceChildren();return;}if(user.guest){if(entry&&enabled()&&(getRunnerAccount().mode==='guest'||guestOverride()||!hasRunnerSessionHint())){addReturn(entry,l,true);entry.hidden=!entry.children.length;}return;}if(expected&&(user.context!==expected.context||user.version!==expected.version)){void renderOwn(host,t(l,'Stanje se je spremenilo.','Feedback changed.'));return;}
 publishFeedbackOwnership(user.context,user.items,!after&&user.next===null);
  if(entry){entry.replaceChildren();if(enabled())addReturn(entry,l);entry.hidden=!entry.children.length;}if(user.items.length||notice||after){host.append(el('h2',t(l,'Moje izkušnje','My feedback')),el('p',t(l,'Odgovori so ločeni od vaših dosežkov.','Responses are separate from your achievements.')));announce(host,notice);
  for(const x of user.items){const row=el('div','','stk-feedback-own-row');row.append(el('h3',x.title+' · '+x.year),el('p',names[l][x.answer]+(x.course?(l==='en'?' · '+x.courseEN:' · '+x.courseSL):'')));
   if(x.strength)row.append(el('small',t(l,'Pohvala: ','Strength: ')+names[l][x.strength],'stk-feedback-tag'));if(x.improve)row.append(el('small',t(l,'Za izboljšavo: ','Could improve: ')+names[l][x.improve],'stk-feedback-tag'));
   if(x.state!=='accepted')row.append(el('p',x.state==='expired'?t(l,'Rok hrambe je potekel. Čaka na izbris.','Retention expired. Pending deletion.'):x.state==='archived'?t(l,'Prejšnja različica izvedbe.','Previous edition version.'):t(l,'Zadržano ali zavrnjeno. Umik ostaja mogoč.','Held or rejected. Withdrawal remains available.')));
   const actions=el('div','','stk-feedback-actions');if(enabled()&&x.state==='accepted'){const edit=btn(t(l,'Uredite odgovor','Edit response'),async()=>{try{const c=await catalog(x),fresh=await mine(x.edition),found=fresh.items[0];if(c?.open&&c.edition===x.edition&&c.snapshotVersion===x.snapshotVersion&&fresh.context===user.context&&found?.generation===x.generation&&found.revision===x.revision)editForm(l,c,x,found,fresh,n=>void renderOwn(host,n));else announce(row,t(l,'Urejanje je trenutno zaprto. Umik ostaja mogoč.','Editing is currently closed. Withdrawal remains available.'));}catch{announce(row,message(l,503));}});edit.dataset.feedbackOwnerEdit=feedbackIdentityKey(x);edit.hidden=true;actions.append(edit);}
   actions.append(btn(t(l,'Umaknite','Withdraw'),()=>withdrawForm(l,x,user,n=>void renderOwn(host,n))));row.append(actions);host.append(row);
  }
  if(after)host.append(btn(t(l,'Na začetek','First page'),()=>void renderOwn(host)));if(user.next)host.append(btn(t(l,'Naslednji odgovori','Next responses'),()=>void renderOwn(host,'',user.next!,user)));
  host.append(btn(t(l,'Izvoz mojih izkušenj','Export my feedback'),async()=>{try{const r=await api('feedback-export'),items=parseMine(r.v?.feedback,3100);if(!current()||!privateAllowed()||getRunnerAccount().context!==user.context||r.status!==200||r.v?.ok!==true||r.v.context!==user.context||!items){announce(host,message(l,r.status));return;}download(items);}catch{announce(host,message(l,503));}}));
  }
  host.hidden=!host.children.length;refreshCompletedFeedbackPrompts();
  if(!host.hidden&&!ownHashHandled&&location.hash==='#my-feedback'){ownHashHandled=true;requestAnimationFrame(()=>{if(current()&&!host.hidden&&location.hash==='#my-feedback')host.scrollIntoView({block:'start'});});}
 }catch{if(current()&&privateAllowed()){host.hidden=false;announce(host,t(l,'Izkušnje trenutno niso dosegljive.','Feedback is temporarily unavailable.'));}}
}
let finderOwnerPending:Promise<void>|null=null,finderOwnerInvalidated=false;
function readFinderOwner(force=false){
 if(finderOwnerPending){if(force){finderOwnerInvalidated=true;clearFeedbackOwnership();}return finderOwnerPending;}if(!privateAllowed()||!document.querySelector('[data-feedback-context]')){clearFeedbackOwnership();return Promise.resolve();}
 clearFeedbackOwnership();finderOwnerPending=(async()=>{try{await readyRunnerStorage();const account=getRunnerAccount();if(account.mode!=='account'||!privateAllowed())return;const user=await mine();if(!finderOwnerInvalidated&&!user.guest&&privateAllowed()&&getRunnerAccount().context===user.context&&getRunnerAccount().mode==='account')publishFeedbackOwnership(user.context,user.items,user.next===null);}catch{/* unknown is intentionally not an invitation */}finally{finderOwnerPending=null;if(finderOwnerInvalidated){finderOwnerInvalidated=false;void readFinderOwner();}}})();return finderOwnerPending;
}
export function refreshContextualOwnerState(){const own=document.querySelector<HTMLElement>('[data-feedback-own]');if(own)return renderOwn(own);return readFinderOwner();}
let initialized=false;
export function initFeedbackSurfaces(){
 if(initialized)return;initialized=true;
 const profile=enabled()?document.querySelector<HTMLElement>('[data-feedback-profile]'):null;
 const own=document.querySelector<HTMLElement>('[data-feedback-own]');
 const finder=!profile&&!own&&enabled();
 const refresh=()=>{if(profile)void renderProfile(profile);if(own)void renderOwn(own);if(finder)void readFinderOwner(true);};
 if(profile)void renderProfile(profile,new URLSearchParams(location.search).get('feedback')==='1');if(own)void renderOwn(own);if(finder)void readFinderOwner();
 window.addEventListener('stk:account-loaded',()=>{if(own)void renderOwn(own);if(finder)void readFinderOwner();});const recheck=()=>{if(!privateAllowed()){const d=document.querySelector<HTMLDialogElement>('dialog.stk-feedback-form[open]');if(d)d.close();}else void recheckOpenDialog();refresh();};window.addEventListener('storage',e=>{if(e.key===changeKey)recheck();});window.addEventListener('pageshow',e=>{if(e.persisted)recheck();});document.addEventListener('visibilitychange',()=>{if(!document.hidden)recheck();});
 // Already-read public results cannot be recalled, but do not keep an active stale panel indefinitely.
 if(profile)setInterval(()=>{if(!document.hidden&&profile.querySelector('.stk-feedback-metric')&&!document.querySelector('dialog.stk-feedback-form[open]'))void renderProfile(profile);},60000);
}
