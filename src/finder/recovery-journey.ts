// Fixed anonymous actions only. Filter signatures exist solely in page memory.
// A short-lived tab-local handoff is tied to one clicked profile; nothing is
// sent about the profile, query, user, account or individual journey.
export type RecoveryStage = 'offered'|'selected'|'found'|'saved'|'registration';
export type FinderPath = '/iskalnik-tekov/'|'/en/find-races/';
export const RECOVERY_TTL = 10 * 60 * 1000;
export const RECOVERY_STORAGE = 'stk:finder-recovery:v1';
export type RecoveryHandoff = { origin:FinderPath; destination:string; expires:number };
export const isFinderPath = (path:unknown):path is FinderPath => path==='/iskalnik-tekov/'||path==='/en/find-races/';
export const isRacePath = (path:unknown):path is string => typeof path==='string'&&/^\/(?:tek|en\/races)\/202[67]\/[^/?#]+\/?$/.test(path);
export function validHandoff(value:unknown, path:string, now:number):RecoveryHandoff|null {
  if(!value||typeof value!=='object')return null;
  const h=value as RecoveryHandoff;
  return isFinderPath(h.origin)&&isRacePath(h.destination)&&h.destination===path&&Number.isFinite(h.expires)&&h.expires>now&&h.expires<=now+RECOVERY_TTL ? h:null;
}
export class FinderRecoveryJourney {
  private signature='';
  private eligible=false;
  private offered=false;
  private selecting=false;
  private expires=0;
  private timer:ReturnType<typeof setTimeout>|undefined;
  constructor(private emit:(stage:RecoveryStage)=>void,private now=Date.now,private enabled=()=>true){}
  private clearTimer(){if(this.timer!==undefined)clearTimeout(this.timer);this.timer=undefined;}
  reset(){this.clearTimer();this.signature='';this.eligible=false;this.offered=false;this.selecting=false;this.expires=0;}
  private offer(){if(this.eligible&&!this.offered&&this.enabled()){this.offered=true;this.emit('offered');}}
  observe(signature:string,eligible:boolean,count:number){
    if(!this.enabled()){this.reset();return;}
    if(this.selecting){this.selecting=false;this.clearTimer();this.signature=signature;this.eligible=false;this.offered=false;
      if(count>0){this.expires=this.now()+RECOVERY_TTL;this.emit('found');return;}this.expires=0;}
    if(signature!==this.signature){this.reset();this.signature=signature;}
    if(count>0||!eligible){this.clearTimer();this.eligible=false;this.offered=false;if(count<=0)this.expires=0;return;}
    this.eligible=true;
    if(!this.offered&&this.timer===undefined)this.timer=setTimeout(()=>{this.timer=undefined;this.offer();},700);
  }
  select(){
    if(!this.enabled()||!this.eligible||this.selecting)return false;
    this.clearTimer();this.offer();this.selecting=true;this.eligible=false;this.expires=0;this.emit('selected');return true;
  }
  take():number{
    const expiry=this.expires;this.expires=0;
    return this.enabled()&&expiry>this.now()?expiry:0;
  }
}
