export const FEEDBACK_POLICY_VERSION='feedback-2027-v1';
export const FEEDBACK_ANSWERS=['yes','qualified','no'] as const;
export const FEEDBACK_TOPICS=['course','markings','aid','atmosphere','access','info'] as const;
export type Answer=typeof FEEDBACK_ANSWERS[number];
export type Topic=typeof FEEDBACK_TOPICS[number];
export type FeedbackEntryInput={edition:string;snapshotVersion:string;course:string|null;answer:Answer;strength:Topic|null;improve:Topic|null;policyVersion:typeof FEEDBACK_POLICY_VERSION;declaration:true;revision:number;generation:string|null};
export type FeedbackWithdrawal={edition:string;revision:number;generation:string};
const exact=(v:unknown,keys:string[]):Record<string,unknown>|null=>{
  if(!v||typeof v!=='object'||Array.isArray(v))return null;
  const x=v as Record<string,unknown>;
  return Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k))?x:null;
};
export const isFeedbackId=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
export const isAnswer=(x:unknown):x is Answer=>typeof x==='string'&&(FEEDBACK_ANSWERS as readonly string[]).includes(x);
export const isTopic=(x:unknown):x is Topic=>typeof x==='string'&&(FEEDBACK_TOPICS as readonly string[]).includes(x);
const rev=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&x<Number.MAX_SAFE_INTEGER;
export function parseFeedbackEntry(v:unknown):FeedbackEntryInput|null{
 const x=exact(v,['edition','snapshotVersion','course','answer','strength','improve','policyVersion','declaration','revision','generation']);
 if(!x||!isFeedbackId(x.edition)||!isFeedbackId(x.snapshotVersion)||!(x.course===null||isFeedbackId(x.course))||!isAnswer(x.answer)||!(x.strength===null||isTopic(x.strength))||!(x.improve===null||isTopic(x.improve))||x.policyVersion!==FEEDBACK_POLICY_VERSION||x.declaration!==true||!rev(x.revision)||(x.revision===0?x.generation!==null:!isFeedbackId(x.generation)))return null;
 return x as FeedbackEntryInput;
}
export function parseFeedbackWithdrawal(v:unknown):FeedbackWithdrawal|null{
 const x=exact(v,['edition','revision','generation']);return x&&isFeedbackId(x.edition)&&isFeedbackId(x.generation)&&rev(x.revision)&&x.revision>0?x as FeedbackWithdrawal:null;
}
export type FeedbackCounts={n:number;yes:number;strength:Partial<Record<Topic,number>>;improve:Partial<Record<Topic,number>>};
export type FeedbackSummary={stage:'collecting'}|{stage:'published';n:number;recommendPct:number;participation:'self';strength?:{topic:Topic;count:number};improve?:{topic:Topic;count:number}};
export function wilsonLower(yes:number,n:number,z=1.96){
 if(!Number.isSafeInteger(n)||n<1||!Number.isSafeInteger(yes)||yes<0||yes>n)throw Error('invalid counts');
 const p=yes/n,h=z*z/n;return Math.max(0,(p+h/2-z*Math.sqrt(p*(1-p)/n+h/(4*n)))/(1+h));
}
export function makeFeedbackSummary(c:FeedbackCounts):FeedbackSummary|null{
 if(!Number.isSafeInteger(c.n)||c.n<0||!Number.isSafeInteger(c.yes)||c.yes<0||c.yes>c.n)throw Error('invalid counts');
 if(c.n<5)return null;
 if(c.n<10)return{stage:'collecting'};
 const best=(values:Partial<Record<Topic,number>>)=>{
  const choices=FEEDBACK_TOPICS.map(topic=>({topic,count:values[topic]??0}));
  if(choices.some(x=>!Number.isSafeInteger(x.count)||x.count<0||x.count>c.n)||choices.reduce((a,x)=>a+x.count,0)>c.n)throw Error('invalid themes');
  return c.n>=20?choices.filter(x=>x.count>=5&&c.n-x.count>=5).sort((a,b)=>b.count-a.count)[0]:undefined;
 };
 const strength=best(c.strength),improve=best(c.improve);
 return{stage:'published',n:c.n,recommendPct:Math.round(100*c.yes/c.n),participation:'self',...(strength?{strength}:{}),...(improve?{improve}:{})};
}
// A reviewed release is an explicit allowlisted shape, never a stored row or arbitrary JSON.
export function parseFeedbackSummary(v:unknown):FeedbackSummary|null{
 if(!v||typeof v!=='object'||Array.isArray(v))return null;
 const x=v as Record<string,unknown>;
 if(x.stage==='collecting')return Object.keys(x).length===1?{stage:'collecting'}:null;
 if(x.stage!=='published'||!Object.keys(x).every(k=>['stage','n','recommendPct','participation','strength','improve'].includes(k))||typeof x.n!=='number'||!Number.isSafeInteger(x.n)||x.n<10||typeof x.recommendPct!=='number'||!Number.isSafeInteger(x.recommendPct)||x.recommendPct<0||x.recommendPct>100||x.participation!=='self')return null;
 const valid=(y:unknown)=>{const a=exact(y,['topic','count']);return a&&isTopic(a.topic)&&typeof a.count==='number'&&Number.isSafeInteger(a.count)&&a.count>=5&&typeof x.n==='number'&&x.n>=20&&x.n-a.count>=5;};
 if((Object.hasOwn(x,'strength')&&!valid(x.strength))||(Object.hasOwn(x,'improve')&&!valid(x.improve)))return null;
 return x as FeedbackSummary;
}
