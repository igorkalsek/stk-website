import { planFinderYear, planFinderReturn } from './utils-plan-finder-context.js';
import {accountPreviewEnabled,readyRunnerStorage,getRunnerStorage,getRunnerAccount,settleRunnerStorage} from './account/runner-storage.js';
import { trackCompletionStamp } from './stamp-analytics.js';
import { trackStkEvent } from './lib/stkAnalytics.js';
import { savedRaceChangeConfirmation, hasRecordedAchievement, sameSavedRaceEdition, getSavedRaceStatus, isRaceSaved, isSavedRaceStatus, readSavedRaces, removeSavedRaceFromStorage, SAVED_RACE_STATUS_COPY, SAVED_RACE_STATUS_LABELS, setSavedRaceStatusInStorage, toggleSavedRaceInStorage, type MinimalStorage, type SavedRaceInput } from './utils-saved-races.js';
import { dispatchSavedRacesChanged } from './saved-races-events.js';
import { getEventDatePhase, isCompletionAllowed } from './utils-date.js';
import { ensureCompletedRaceSnapshot, upsertCompletedRaceSnapshot } from './utils-completed-snapshots.js';
import { dispatchFeatureDiscoveryHint, racePlannerPath } from './feature-discovery-events.js';

type Language = 'sl' | 'en';
const LABELS = {
  sl: { unsaved: 'Shrani tek', saved: 'Shranjeno', saveAria: 'Shrani tek', removeAria: 'Odstrani iz Mojih tekov' },
  en: { unsaved: 'Save race', saved: 'Saved', saveAria: 'Save race', removeAria: 'Remove from My races' }
} as const;

const getStorage = (): MinimalStorage | null => {
  return getRunnerStorage();
};

// A deliberate, contextual save is not a generic discovery prompt.
async function showPlanSaveFeedback(race: SavedRaceInput, language: Language) {
  const year=planFinderYear(window.location?.search ?? '');
  if(!year)return false;
  const ok=await settleRunnerStorage();
  if(!ok||!isRaceSaved(readSavedRaces(getStorage()).state,race))return true;
  const hint=document.querySelector<HTMLElement>('[data-feature-action-hint]');
  if(!hint)return true;
  const message=hint.querySelector<HTMLElement>('[data-feature-hint-message]');
  const link=hint.querySelector<HTMLAnchorElement>('[data-feature-hint-link]');
  if(!message||!link)return true;
  const save=hint.querySelector<HTMLButtonElement>('[data-feature-hint-save]');
  if(save)save.hidden=true;
  const en=language==='en';
  message.textContent=en?'Race added to My races.':'Tek je dodan v Moje teke.';
  link.textContent=en?'Return to My plan':'Vrnite se v Moj načrt';
  link.href=planFinderReturn(language,race.year===year?year:race.year);
  link.hidden=false;hint.hidden=false;
  hint.dataset.planSavedRace=race.year+':'+race.eventId;
  return true;
}
function clearPlanSaveFeedback(race:SavedRaceInput){
  if(!planFinderYear(window.location?.search ?? ''))return;
  const hint=document.querySelector<HTMLElement>('[data-feature-action-hint]');
  if(hint?.dataset.planSavedRace===race.year+':'+race.eventId){hint.hidden=true;delete hint.dataset.planSavedRace;}
}
const getLanguage = (button: HTMLElement): Language => button.dataset.language === 'en' ? 'en' : 'sl';
const getPlacement = (button: HTMLElement) => button.dataset.analyticsPlacement || (typeof button.closest === 'function' ? button.closest<HTMLElement>('[data-analytics-placement]')?.dataset.analyticsPlacement : '') || 'unknown';
const getRace = (button: HTMLElement): SavedRaceInput | null => {
  const eventId = button.dataset.eventId?.trim() ?? '';
  const year = button.dataset.eventYear?.trim() ?? '';
  if (!eventId || !/^\d{4}$/.test(year)) return null;
  return { eventId, year, date: button.dataset.eventDate?.trim() ?? '', title: button.dataset.eventTitle?.trim() ?? '' };
};

const editionConflict = (state:ReturnType<typeof readSavedRaces>['state'],race:SavedRaceInput) =>
  state.races.some(existing=>existing.year===race.year&&existing.eventId===race.eventId&&!sameSavedRaceEdition(existing,race));
const showEditionConflict=(control:HTMLElement)=>{
  const language=getLanguage(control),note=document.createElement('span');
  note.className='muted-note';note.setAttribute('role','status');note.dataset.savedEditionConflict='true';
  note.textContent=language==='en'?'The saved race no longer matches this edition. Manage the original in My races.':'Shranjeni tek se ne ujema s to izvedbo. Izvirni zapis uredite v Mojih tekih.';
  control.parentElement?.querySelector('[data-saved-edition-conflict]')?.remove();control.after(note);
};

const buttonsForRace = (race: Pick<SavedRaceInput, 'eventId' | 'year'>) => Array.from(document.querySelectorAll<HTMLButtonElement>(`[data-saved-race-button][data-event-id="${CSS.escape(race.eventId)}"][data-event-year="${CSS.escape(race.year)}"]`));
const controlsForRace = (race: Pick<SavedRaceInput, 'eventId' | 'year'>) => Array.from(document.querySelectorAll<HTMLSelectElement>(`[data-race-status-control][data-event-id="${CSS.escape(race.eventId)}"][data-event-year="${CSS.escape(race.year)}"]`));

const setButtonState = (button: HTMLButtonElement, saved: boolean) => {
  const labels = LABELS[getLanguage(button)];
  button.setAttribute('aria-pressed', saved ? 'true' : 'false');
  const iconOnly = button.dataset.savedRaceIconOnly === 'true';
  button.setAttribute('aria-label', saved ? button.dataset.savedRaceRemoveLabel || labels.removeAria : labels.saveAria);
  if (iconOnly && button.title) button.title = saved ? labels.removeAria : labels.saveAria;
  button.classList.toggle('saved-race-button-saved', saved);
  const icon = button.querySelector<HTMLElement>('.action-icon');
  if (icon) icon.textContent = saved ? '★' : '☆';
  const label = button.querySelector<HTMLElement>('[data-saved-race-label]');
  if (label) label.textContent = saved ? labels.saved : labels.unsaved;
  else if (!iconOnly) button.textContent = saved ? labels.saved : labels.unsaved;
};

const setControlState = (control: HTMLSelectElement, status: string | null) => { control.value = status || ''; };
const syncPassportPrompt = (control: HTMLSelectElement, status?: string | null) => {
  const panel = control.closest('.event-detail-my-race-panel');
  const prompt = panel?.querySelector<HTMLElement>('[data-race-passport-prompt]');
  const feedback = panel?.querySelector<HTMLElement>('[data-race-passport-feedback]');
  if (prompt) prompt.hidden = status === 'completed' || getEventDatePhase(control.dataset.eventDate || '') !== 'past';
  if (feedback && status !== 'completed') feedback.hidden = true;
};

const syncRaceControls = (race: SavedRaceInput, saved: boolean, status?: string | null) => {
  document.querySelectorAll<HTMLAnchorElement>('[data-plan-around-race]').forEach(link => {
    if (link.dataset.eventId !== race.eventId || link.dataset.eventYear !== race.year) return;
    const path = racePlannerPath(race, getLanguage(link));
    link.hidden = !saved || status === 'completed' || !path;
    if (path) link.href = path;
  });
  buttonsForRace(race).forEach((relatedButton) => setButtonState(relatedButton, saved));
  controlsForRace(race).forEach((control) => {
    const next = saved ? status || 'following' : null;
    setControlState(control, next);
    syncPassportPrompt(control, next);
  });
};
const prepareStatusControl = (control: HTMLSelectElement) => {
  const language = control.dataset.language === 'en' ? 'en' : 'sl';
  if (!control.options.length) {
    const copy = SAVED_RACE_STATUS_COPY[language];
    control.append(new Option(copy.empty, ''), new Option(SAVED_RACE_STATUS_LABELS[language].following, 'following'), new Option(SAVED_RACE_STATUS_LABELS[language].planning, 'planning'), new Option(SAVED_RACE_STATUS_LABELS[language].registered, 'registered'), new Option(SAVED_RACE_STATUS_LABELS[language].completed, 'completed'));
  }
  const completed = Array.from(control.options).find((option) => option.value === 'completed');
  if (completed) completed.disabled = !isCompletionAllowed(control.dataset.eventDate || '');
};
const ensureCompletedSnapshotForControl = (control: HTMLSelectElement, race: SavedRaceInput, status: string | null, overwrite = false) => {
  if (status !== 'completed' || !isCompletionAllowed(race.date) || !['eventPlace', 'eventRegion', 'eventSurface'].every((key) => key in control.dataset)) return;
  const event = { id: race.eventId, row: '', year: race.year, date: race.date, title: race.title, naziv_prireditve: race.title, place: control.dataset.eventPlace || '', region: control.dataset.eventRegion || '', surface: control.dataset.eventSurface || '' };
  if (overwrite) upsertCompletedRaceSnapshot(getStorage(), event, race.eventId);
  else ensureCompletedRaceSnapshot(getStorage(), event, race.eventId);
};

// This profile note must follow the actual storage mode, not the presence of a
// sign-in hint. A server-confirmed account revision is required for synced copy.
const updateRaceStorageHelper = (root: ParentNode = document) => {
  const helper = root.querySelectorAll<HTMLElement>('#race-detail-status-helper')[0];
  if (!helper) return;
  const en = document.documentElement.lang === 'en';
  const state = getRunnerAccount();
  let copy: string;
  if (state.mode === 'loading') copy = en ? 'Checking how your data is stored …' : 'Preverjanje načina shranjevanja …';
  else if (state.mode === 'unavailable') copy = en ? 'My STK is unavailable. Account data cannot be confirmed.' : 'Moj STK trenutno ni dosegljiv. Podatkov računa ni mogoče potrditi.';
  else if (state.mode === 'account' && state.view) {
    if (state.blocked) copy = en ? 'Change not confirmed. Reload My STK before retrying.' : 'Sprememba ni potrjena. Pred ponovnim poskusom osvežite Moj STK.';
    else if (state.dirty) copy = en ? 'Syncing to My STK … change not yet confirmed.' : 'Sinhronizacija z Mojim STK … sprememba še ni potrjena.';
    else if (navigator.onLine === false) copy = en ? 'Offline. Showing the last confirmed My STK data.' : 'Brez povezave. Prikazani so zadnji potrjeni podatki Mojega STK.';
    else copy = en ? 'Data is stored in My STK and available across your devices.' : 'Podatki so shranjeni v Mojem STK in dostopni na vaših napravah.';
  } else copy = getStorage()
    ? (en ? 'Data is stored only in this browser.' : 'Podatki se hranijo samo v tem brskalniku.')
    : (en ? 'Browser storage is currently unavailable.' : 'Shranjevanje v brskalniku trenutno ni na voljo.');
  if (helper.textContent !== copy) helper.textContent = copy;
};
export const initSavedRaceButtons = (root: ParentNode = document) => {
  updateRaceStorageHelper(root);
  if(accountPreviewEnabled&&getStorage()===null){void readyRunnerStorage().then(()=>{if(getStorage()!==null)initSavedRaceButtons(root);});return;}
  const storage = getStorage();
  const state = readSavedRaces(storage).state;
  root.querySelectorAll<HTMLButtonElement>('[data-saved-race-button]').forEach((button) => {
    const race = getRace(button);
    setButtonState(button, race ? isRaceSaved(state, race) : false);
    if (button.dataset.savedRaceInitialized === 'true') return;
    button.dataset.savedRaceInitialized = 'true';
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const clickedRace = getRace(button);
      if (!clickedRace) return;
      const beforeState = readSavedRaces(getStorage()).state;
      if(editionConflict(beforeState,clickedRace)){showEditionConflict(button);return;}
      const before = isRaceSaved(beforeState, clickedRace);
      const confirmation = before ? savedRaceChangeConfirmation(beforeState, clickedRace, null, getLanguage(button)) : null;
      if (confirmation && !window.confirm(confirmation)) return;
      const result = toggleSavedRaceInStorage(getStorage(), clickedRace);
      if (before === result.saved) return;
      syncRaceControls(clickedRace, result.saved, result.saved ? 'following' : null);
      if (!result.persistent || isRaceSaved(readSavedRaces(getStorage()).state, clickedRace) !== result.saved) return;
      trackStkEvent({
        event_type: result.saved ? 'race_saved' : 'race_unsaved',
        event_id: clickedRace.eventId,
        event_name: clickedRace.title,
        event_date: clickedRace.date,
        event_year: clickedRace.year,
        language: getLanguage(button),
        placement: getPlacement(button)
      });
      dispatchSavedRacesChanged();
      if (result.saved) { if(planFinderYear(window.location?.search ?? ''))void showPlanSaveFeedback(clickedRace,getLanguage(button));else dispatchFeatureDiscoveryHint('saved', clickedRace); }
      else clearPlanSaveFeedback(clickedRace);
    });
  });
  root.querySelectorAll<HTMLSelectElement>('[data-race-status-control]').forEach((control) => {
    if (control.dataset.myRaceStatusSelect !== undefined) return;
    prepareStatusControl(control);
    const race = getRace(control);
    const current = race ? getSavedRaceStatus(state, race) : null;
    setControlState(control, current);
    syncPassportPrompt(control, current);
    if (race) syncRaceControls(race, Boolean(current), current);
    if (race) ensureCompletedSnapshotForControl(control, race, current);
    if (control.dataset.raceStatusInitialized === 'true') return;
    control.dataset.raceStatusInitialized = 'true';
    const panel = control.closest('.event-detail-my-race-panel');
    const stampButton = panel?.querySelector<HTMLButtonElement>('[data-race-passport-complete]');
    const feedback = panel?.querySelector<HTMLElement>('[data-race-passport-feedback]');
    const message = feedback?.querySelector<HTMLElement>('[data-race-passport-message]');
    stampButton?.addEventListener('click', () => {
      if (getEventDatePhase(control.dataset.eventDate || '') !== 'past' || control.value === 'completed') return;
      control.value = 'completed';
      control.dispatchEvent(new Event('change', { bubbles: true }));
      if (feedback && !feedback.hidden) feedback.querySelector<HTMLElement>('[data-race-passport-season]')?.focus({ preventScroll: true });
    });
    control.addEventListener('change', () => {
      const changedRace = getRace(control);
      if (!changedRace) return;
      const beforeState = readSavedRaces(getStorage()).state;
      const beforeStatus = getSavedRaceStatus(beforeState, changedRace);
      if(editionConflict(beforeState,changedRace)){setControlState(control,beforeStatus);showEditionConflict(control);return;}
      const nextStatus = control.value;
      if (nextStatus === (beforeStatus || '')) return;
      const confirmation = savedRaceChangeConfirmation(beforeState, changedRace, isSavedRaceStatus(nextStatus) ? nextStatus : null, getLanguage(control));
      if (confirmation && !window.confirm(confirmation)) { setControlState(control, beforeStatus); return; }
      if (nextStatus && isSavedRaceStatus(nextStatus)) {
        if (nextStatus === 'completed' && !isCompletionAllowed(changedRace.date)) { setControlState(control, beforeStatus); return; }
        const oldRace = readSavedRaces(getStorage()).state.races.find(saved => saved.year === changedRace.year && saved.eventId === changedRace.eventId);
        const sameEdition = !oldRace || (oldRace.date === changedRace.date && oldRace.title === changedRace.title);
        const result = setSavedRaceStatusInStorage(getStorage(), oldRace && !sameEdition && hasRecordedAchievement(oldRace) ? oldRace : changedRace, nextStatus, sameEdition ? control.dataset.eventDistances : undefined);
        if (!result.persistent) { setControlState(control, beforeStatus); return; }
        syncRaceControls(changedRace, true, nextStatus);
        if (sameEdition) ensureCompletedSnapshotForControl(control, changedRace, nextStatus, true);
        if (!beforeStatus) trackStkEvent({ event_type: 'race_saved', event_id: changedRace.eventId, event_name: changedRace.title, event_date: changedRace.date, event_year: changedRace.year, language: getLanguage(control), placement: getPlacement(control) });
        const verified = readSavedRaces(getStorage()).state.races.find(saved => saved.year === changedRace.year && saved.eventId === changedRace.eventId);
        if (beforeStatus !== nextStatus && verified?.status === nextStatus) {
          dispatchSavedRacesChanged();
          if (nextStatus === 'completed') trackCompletionStamp(getStorage(),beforeState.races.some(item=>item.status==='completed'),'race_detail',getLanguage(control));
          if (nextStatus === 'completed' && feedback && message) {
            const previousHint = document.querySelector<HTMLElement>('[data-feature-action-hint]');
            if (previousHint) previousHint.hidden = true;
            const en = getLanguage(control) === 'en';
            const km = verified.completedKm;
            const distance = km === undefined ? '' : ` · ${new Intl.NumberFormat(en ? 'en-GB' : 'sl-SI', { maximumFractionDigits: 2 }).format(km)} km`;
            const next = feedback.querySelector<HTMLAnchorElement>('[data-completion-plan-next]');
            if (next) next.hidden = readSavedRaces(getStorage()).state.races.some(r => Boolean(racePlannerPath(r, en?'en':'sl')) && ['planning','registered'].includes(r.status));
            feedback.hidden = false;
            message.textContent = (en ? 'Stamp added' : 'Žig je dodan') + distance + '.';
          } else if (nextStatus === 'completed') dispatchFeatureDiscoveryHint('completed');
          else if (!beforeStatus) {if(planFinderYear(window.location?.search ?? ''))void showPlanSaveFeedback(changedRace,getLanguage(control));else dispatchFeatureDiscoveryHint('saved', changedRace);}
        }
      } else {
        const result = removeSavedRaceFromStorage(getStorage(), changedRace);
        if (!result.persistent) { setControlState(control, beforeStatus); return; }
        syncRaceControls(changedRace, false, null);
        clearPlanSaveFeedback(changedRace);
        if (beforeStatus) trackStkEvent({ event_type: 'race_unsaved', event_id: changedRace.eventId, event_name: changedRace.title, event_date: changedRace.date, event_year: changedRace.year, language: getLanguage(control), placement: getPlacement(control) });
        if (beforeStatus && !getSavedRaceStatus(readSavedRaces(getStorage()).state, changedRace)) dispatchSavedRacesChanged();
      }
    });
  });
};

let registrationReturnInitialized = false;
export function initRegistrationReturnHint() {
  if (registrationReturnInitialized) return;
  registrationReturnInitialized = true;
  const profile = document.querySelector<HTMLElement>('.event-detail-my-race-panel [data-race-status-control]');
  if (!profile) return;
  let pending = 0, left = false;
  const away = () => { if (pending) left = true; };
  const returning = () => {
    if (!pending || !left || document.visibilityState === 'hidden') return;
    const withinWindow = Date.now() - pending < 30 * 60 * 1000;
    pending = 0; left = false;
    const race = getRace(profile);
    if (withinWindow && race && racePlannerPath(race, getLanguage(profile)) &&
        !isRaceSaved(readSavedRaces(getStorage()).state, race)) dispatchFeatureDiscoveryHint('registration-return', race);
  };
  window.addEventListener('stk:save-registration-hint', event => {
    const detail = (event as CustomEvent<{ race: SavedRaceInput; saved: boolean }>).detail;
    const race = getRace(profile);
    if (!detail?.race || !race || detail.race.eventId !== race.eventId || detail.race.year !== race.year || detail.race.date !== race.date || !racePlannerPath(race, getLanguage(profile))) return;
    const existing = getSavedRaceStatus(readSavedRaces(getStorage()).state, race);
    if (existing) { syncRaceControls(race, true, existing); detail.saved = true; return; }
    const result = setSavedRaceStatusInStorage(getStorage(), race, 'following', profile.dataset.eventDistances);
    if (!result.persistent || getSavedRaceStatus(readSavedRaces(getStorage()).state, race) !== 'following') return;
    syncRaceControls(race, true, 'following');
    trackStkEvent({ event_type:'race_saved', event_id:race.eventId, event_name:race.title, event_date:race.date, event_year:race.year, language:getLanguage(profile), placement:getPlacement(profile) });
    dispatchSavedRacesChanged();
    detail.saved = true;
  });
  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target.closest('a[data-analytics-link-type]') : null;
    if (!target || !['prijava','registration_click'].includes(target.getAttribute('data-analytics-link-type') || '') ||
        target.getAttribute('data-analytics-placement') !== 'race_detail') return;
    pending = Date.now(); left = false;
  });
  window.addEventListener('blur', away);
  window.addEventListener('focus', returning);
  document.addEventListener('visibilitychange', () => document.hidden ? away() : returning());
  window.addEventListener('pagehide', away);
  window.addEventListener('pageshow', returning);
}
if (typeof document !== 'undefined') {
  if(accountPreviewEnabled){
    window.addEventListener('stk:account-loaded',()=>initSavedRaceButtons());
    window.addEventListener('stk:account-sync-changed',()=>updateRaceStorageHelper());
    window.addEventListener('online',()=>updateRaceStorageHelper());
    window.addEventListener('offline',()=>updateRaceStorageHelper());
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { initSavedRaceButtons(); initRegistrationReturnHint(); });
  else { initSavedRaceButtons(); initRegistrationReturnHint(); }
}
