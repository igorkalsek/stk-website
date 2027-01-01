import { getRunnerAccount, readyRunnerStorage, getGuestStorage, runnerCall } from './runner-storage.js';
import { PROFILE_CONSENT_VERSION, PROFILE_REGIONS, parseProfilePreferences, type RunnerProfile } from './runner-profile-contract.js';
import { PREFERENCE_DISTANCE_BUCKETS, PREFERENCE_SURFACE_CATEGORIES, readRacePreferences, writeRacePreferences, validateRacePreferences, hasMeaningfulRacePreferences, type RacePreferencesV1 } from '../utils-race-preferences.js';
import { formatEnglishRegion } from '../utils-english.js';

export type PreferenceContext={mode:'guest';preferences:RacePreferencesV1}|{mode:'account';context:string;profile:RunnerProfile;preferences:RacePreferencesV1};
export async function readSmartPreferences():Promise<PreferenceContext|null>{
 await readyRunnerStorage();const a=getRunnerAccount();
 if(a.mode==='guest')return {mode:'guest',preferences:readRacePreferences(getGuestStorage()).preferences};
 if(a.mode!=='account')return null;
 try{const {r,v}=await runnerCall('profile');const p=r.ok?parseProfilePreferences(v.profile?.preferences):null;if(p&&v.profile&&getRunnerAccount().context===a.context)return{mode:'account',context:a.context,profile:v.profile,preferences:p};}catch{}
 return null;
}
export async function saveSmartPreferences(base:PreferenceContext,next:RacePreferencesV1):Promise<RacePreferencesV1|null>{
 const state=getRunnerAccount();
 if(base.mode==='guest'&&state.mode==='guest'){const result=writeRacePreferences(getGuestStorage(),next);return result.persistent?result.preferences:null;}
 if(base.mode!=='account'||state.mode!=='account'||state.context!==base.context)return null;
 const p=parseProfilePreferences(next);if(!p)return null;
 try{const profile=base.profile;const {r,v}=await runnerCall('profile',{context:base.context,revision:profile.revision,preferences:p,contact:{alerts:profile.alerts,news:profile.news},contactPolicy:PROFILE_CONSENT_VERSION});const verified=r.ok?parseProfilePreferences(v.profile?.preferences):null;return getRunnerAccount().context===base.context&&verified&&JSON.stringify(verified)===JSON.stringify(p)?verified:null;}catch{return null;}
}
const esc=(x:unknown)=>String(x??'').replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]!));
export async function openSmartPreferences(language:'sl'|'en',trigger:HTMLElement,opts:{initial?:RacePreferencesV1;intro?:boolean;onSaved?:(p:RacePreferencesV1)=>void}={}){
 if(document.querySelector('dialog[data-smart-preferences][open]'))return;
 const en=language==='en',t=(sl:string,enText:string)=>en?enText:sl;
 const d=document.createElement('dialog');d.className='mg-dialog mg-smart-dialog';d.dataset.smartPreferences='true';d.setAttribute('aria-label',t('Moje tekaške želje','My running preferences'));d.innerHTML='<p role="status">'+t('Nalaganje želja …','Loading preferences …')+'</p>';document.body.append(d);d.showModal();
 let busy=false;d.addEventListener('cancel',e=>{if(busy)e.preventDefault()});d.addEventListener('close',()=>{d.remove();trigger.focus({preventScroll:true});},{once:true});
 const base=await readSmartPreferences();if(!d.isConnected)return;
 if(!base){d.innerHTML='<p>'+t('Želje trenutno niso dosegljive.','Preferences are temporarily unavailable.')+'</p><button class="button button-secondary-light">'+t('Zaprite','Close')+'</button>';d.querySelector('button')?.addEventListener('click',()=>d.close());return;}
 const p=opts.initial??base.preferences;
 const chips=(name:string,keys:readonly string[],labels:readonly string[],selected:readonly string[])=>keys.map((k,i)=>'<label class="mg-smart-chip"><input type="checkbox" name="'+name+'" value="'+esc(k)+'"'+(selected.includes(k)?' checked':'')+'><span>'+esc(labels[i])+'</span></label>').join('');
 d.innerHTML='<h2>'+t('Kakšne teke imate radi?','What races do you enjoy?')+'</h2><p>'+t('Izberite kar vam ustreza. Dovolj je ena izbira; želje lahko kadarkoli spremenite.','Choose what suits you. One choice is enough; change your preferences any time.')+'</p><form><fieldset><legend>'+t('Podlaga','Terrain')+'</legend><div class="mg-smart-chips">'+chips('surface',PREFERENCE_SURFACE_CATEGORIES,en?['Road','Trail','Mountain']:['Cesta','Trail','Gorski'],p.surfaceCategories)+'</div></fieldset><fieldset><legend>'+t('Razdalje','Distances')+'</legend><div class="mg-smart-chips">'+chips('distance',PREFERENCE_DISTANCE_BUCKETS,['≤ 5 km','5–10 km','10–21 km','21–42 km','Ultra'],p.distanceBuckets)+'</div></fieldset><details'+(p.regions.length?' open':'')+'><summary>'+t('Regije (neobvezno)','Regions (optional)')+(p.regions.length?' · '+p.regions.length:'')+'</summary><div class="mg-smart-chips">'+chips('region',PROFILE_REGIONS,PROFILE_REGIONS.map(r=>en?formatEnglishRegion(r):r),p.regions)+'</div></details><label class="mg-smart-chip mg-smart-family"><input type="checkbox" name="family"'+(p.familyFriendly?' checked':'')+'><span>'+t('Družinam prijazni teki','Family-friendly races')+'</span></label><p role="status"></p><div class="mg-dialog-actions"><button type="button" class="button button-secondary-light" data-mg-cancel>'+t('Prekličite','Cancel')+'</button><button type="submit" class="button button-primary">'+(opts.intro?t('Teki zame','Show races'):t('Shranite želje','Save preferences'))+'</button></div></form>';
 d.querySelector('[data-mg-cancel]')?.addEventListener('click',()=>{if(!busy)d.close()});
 d.querySelector('form')?.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;const form=e.currentTarget as HTMLFormElement,v=new FormData(form);const next=validateRacePreferences({version:1,distanceBuckets:v.getAll('distance'),surfaceCategories:v.getAll('surface'),regions:v.getAll('region'),familyFriendly:v.has('family'),active:true});const status=form.querySelector('[role=status]')!;if(!next||opts.intro&&!hasMeaningfulRacePreferences(next)){status.textContent=t('Izberite vsaj eno željo.','Choose at least one preference.');return;}busy=true;const controls=Array.from(form.querySelectorAll<HTMLInputElement|HTMLButtonElement>('input,button'));controls.forEach(x=>x.disabled=true);status.textContent=t('Shranjujemo …','Saving …');const saved=await saveSmartPreferences(base,next);busy=false;if(!saved){controls.forEach(x=>x.disabled=false);status.textContent=t('Shranjevanje ni potrjeno. Zaprite okno in poskusite znova.','Save not confirmed. Close and try again.');return;}d.close();opts.onSaved?.(saved);window.dispatchEvent(new Event('stk:preferences-saved'));});
}
