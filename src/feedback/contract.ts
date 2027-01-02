export const FEEDBACK_POLICY_VERSION='feedback-2027-v2';
export const FEEDBACK_ADMIN_NOTICE_VERSION='feedback-admin-2027-v1';
export const FEEDBACK_FUTURE_USE_VERSION='feedback-aggregate-2027-v1';
export const FEEDBACK_NEW_TOPICS=['value','organization','route','safety','support','communication','experience','race_services'] as const;
export type NewTopic=typeof FEEDBACK_NEW_TOPICS[number];
export const FEEDBACK_METHOD_VERSION='bands-2027-v1';
export const FEEDBACK_ANSWERS=['yes','qualified','no'] as const;
export const FEEDBACK_TOPICS=['course','markings','aid','atmosphere','access','info'] as const;
export type Answer=typeof FEEDBACK_ANSWERS[number];
export type LegacyTopic=typeof FEEDBACK_TOPICS[number];
export type Topic=LegacyTopic|NewTopic;
export type FeedbackIdentity={year:number;row:number;date:string;title:string;place:string;region:string};
export type FeedbackEntryInput={source:FeedbackIdentity;edition:string;snapshotVersion:string;course:string|null;answer:Answer;strength:Topic|null;improve:Topic|null;policyVersion:typeof FEEDBACK_POLICY_VERSION;declaration:true;consent:true;revision:number;generation:string|null;createEpoch:number;adminNotice?:typeof FEEDBACK_ADMIN_NOTICE_VERSION;futureUse?:typeof FEEDBACK_FUTURE_USE_VERSION};
export type FeedbackWithdrawal={edition:string;revision:number;generation:string};
const exact=(v:unknown,keys:string[]):Record<string,unknown>|null=>{
 if(!v||typeof v!=='object'||Array.isArray(v))return null;
 const x=v as Record<string,unknown>;return Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k))?x:null;
};
export const isFeedbackId=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
export const isAnswer=(x:unknown):x is Answer=>typeof x==='string'&&(FEEDBACK_ANSWERS as readonly string[]).includes(x);
export const isLegacyTopic=(x:unknown):x is LegacyTopic=>typeof x==='string'&&(FEEDBACK_TOPICS as readonly string[]).includes(x);
export const isNewTopic=(x:unknown):x is NewTopic=>typeof x==='string'&&(FEEDBACK_NEW_TOPICS as readonly string[]).includes(x);
export const isTopic=(x:unknown):x is Topic=>isLegacyTopic(x)||isNewTopic(x);
export const rev=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&x<Number.MAX_SAFE_INTEGER;
export function parseFeedbackIdentity(v:unknown):FeedbackIdentity|null{
 const x=exact(v,['year','row','date','title','place','region']);
 if(!x||!Number.isInteger(x.year)||Number(x.year)<2026||Number(x.year)>2099||!Number.isInteger(x.row)||Number(x.row)<2||Number(x.row)>999999||typeof x.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||x.date.slice(0,4)!==String(x.year)||typeof x.title!=='string'||!x.title||[x.title,x.place,x.region].some(v=>typeof v!=='string'||v.length>300))return null;
 const n=Date.parse(x.date+'T00:00:00Z');if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==x.date)return null;
 return x as FeedbackIdentity;
}
export function parseFeedbackEntry(v:unknown):FeedbackEntryInput|null{
 const fields=['source','edition','snapshotVersion','course','answer','strength','improve','policyVersion','declaration','consent','revision','generation','createEpoch'];
 const hasNotice=!!v&&typeof v==='object'&&Object.hasOwn(v,'adminNotice');
 const hasFuture=!!v&&typeof v==='object'&&Object.hasOwn(v,'futureUse');
 const x=exact(v,[...fields,...(hasNotice?['adminNotice']:[]),...(hasFuture?['futureUse']:[])]);
 if(hasFuture&&x?.futureUse!==FEEDBACK_FUTURE_USE_VERSION)return null;
 const topicCheck=hasFuture?isNewTopic:isLegacyTopic;
 if(hasNotice&&(x?.adminNotice!==FEEDBACK_ADMIN_NOTICE_VERSION||x.revision!==0))return null;
 if(!x||!parseFeedbackIdentity(x.source)||!isFeedbackId(x.edition)||!isFeedbackId(x.snapshotVersion)||!(x.course===null||isFeedbackId(x.course))||!isAnswer(x.answer)||!(x.strength===null||topicCheck(x.strength))||!(x.improve===null||topicCheck(x.improve))||x.policyVersion!==FEEDBACK_POLICY_VERSION||x.declaration!==true||x.consent!==true||!rev(x.revision)||!rev(x.createEpoch)||(x.revision===0?x.generation!==null:!isFeedbackId(x.generation)))return null;
 return x as FeedbackEntryInput;
}
export function parseFeedbackWithdrawal(v:unknown):FeedbackWithdrawal|null{
 const x=exact(v,['edition','revision','generation']);return x&&isFeedbackId(x.edition)&&isFeedbackId(x.generation)&&rev(x.revision)&&x.revision>0?x as FeedbackWithdrawal:null;
}
export type FeedbackCounts={n:number;yes:number;strength:Partial<Record<Topic,number>>;improve:Partial<Record<Topic,number>>};
export const SAMPLE_BANDS=['20–49','50–99','100+'] as const;
export type FeedbackSummary={stage:'published';sampleBand:typeof SAMPLE_BANDS[number];recommendBand:string;participation:'self';strength?:Topic;improve?:Topic};
export function wilsonLower(yes:number,n:number,z=1.96){
 if(!Number.isSafeInteger(n)||n<1||!Number.isSafeInteger(yes)||yes<0||yes>n)throw Error('invalid counts');
 const p=yes/n,h=z*z/n;return Math.max(0,(p+h/2-z*Math.sqrt(p*(1-p)/n+h/(4*n)))/(1+h));
}
export function makeFeedbackSummary(c:FeedbackCounts):FeedbackSummary|null{
 if(!Number.isSafeInteger(c.n)||c.n<0||!Number.isSafeInteger(c.yes)||c.yes<0||c.yes>c.n)throw Error('invalid counts');
 if(c.n<20||c.yes<5||c.n-c.yes<5)return null;
 const best=(values:Partial<Record<Topic,number>>)=>{
  const choices=FEEDBACK_TOPICS.map(topic=>({topic,count:values[topic]??0}));
  if(choices.some(x=>!Number.isSafeInteger(x.count)||x.count<0||x.count>c.n)||choices.reduce((a,x)=>a+x.count,0)>c.n)throw Error('invalid themes');
  return choices.filter(x=>x.count>=5&&c.n-x.count>=5).sort((a,b)=>b.count-a.count)[0]?.topic;
 };
 const strength=best(c.strength),improve=best(c.improve);
 const lower=Math.floor(10*c.yes/c.n)*10;
 return{stage:'published',sampleBand:c.n<50?'20–49':c.n<100?'50–99':'100+',recommendBand:lower+'–'+(lower+9),participation:'self',...(strength?{strength}:{}),...(improve?{improve}:{})};
}
// Never accept raw counts, identifiers, precise percentages or a stored arbitrary payload.
export function parseFeedbackSummary(v:unknown):FeedbackSummary|null{
 if(!v||typeof v!=='object'||Array.isArray(v))return null;
 const x=v as Record<string,unknown>;
 if(x.stage!=='published'||!Object.keys(x).every(k=>['stage','sampleBand','recommendBand','participation','strength','improve'].includes(k))||!(SAMPLE_BANDS as readonly unknown[]).includes(x.sampleBand)||typeof x.recommendBand!=='string'||!['0–9','10–19','20–29','30–39','40–49','50–59','60–69','70–79','80–89','90–99'].includes(x.recommendBand)||x.participation!=='self')return null;
 if((Object.hasOwn(x,'strength')&&!isLegacyTopic(x.strength))||(Object.hasOwn(x,'improve')&&!isLegacyTopic(x.improve)))return null;
 return x as FeedbackSummary;
}

// A rolling multi-season catalogue can exceed the old one-year cap (307).
// Keep server discovery and build-time key validation under one hard limit.
export const FEEDBACK_DISCOVERY_MAX=1500;
export function feedbackEligibleKeys(raw:unknown):Set<string>|null{
 if(typeof raw!=='string'||raw.length>24000)return null;
 const keys=raw.split(','),set=new Set(keys);
 return keys.length<=FEEDBACK_DISCOVERY_MAX&&keys.every(k=>/^20[0-9]{2}:[1-9][0-9]{0,5}$/.test(k))&&set.size===keys.length?set:null;
}
// Build-time request minimisation only; server still validates full identity and proof.
export function feedbackProfileEligible(raw:unknown,year:unknown,row:unknown){
 return feedbackEligibleKeys(raw)?.has(String(year)+':'+String(row))??false;
}
