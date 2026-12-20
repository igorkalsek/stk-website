import { trackCompletionStamp } from './stamp-analytics.js';
import { trackStkEvent } from './lib/stkAnalytics.js';
import { getSavedRaceStatus, isRaceSaved, isSavedRaceStatus, readSavedRaces, removeSavedRaceFromStorage, SAVED_RACE_STATUS_COPY, SAVED_RACE_STATUS_LABELS, setSavedRaceStatusInStorage, toggleSavedRaceInStorage, type MinimalStorage, type SavedRaceInput } from './utils-saved-races.js';
import { dispatchSavedRacesChanged } from './saved-races-events.js';
import { getEventDatePhase, isCompletionAllowed } from './utils-date.js';
import { ensureCompletedRaceSnapshot, upsertCompletedRaceSnapshot } from './utils-completed-snapshots.js';
import { dispatchFeatureDiscoveryHint } from './feature-discovery-events.js';

type Language = 'sl' | 'en';
const LABELS = {
  sl: { unsaved: 'Shrani tek', saved: 'Shranjeno', saveAria: 'Shrani tek', removeAria: 'Odstrani iz Mojih tekov' },
  en: { unsaved: 'Save race', saved: 'Saved', saveAria: 'Save race', removeAria: 'Remove from My races' }
} as const;

const getStorage = (): MinimalStorage | null => {
  try { return window.localStorage; } catch { return null; }
};

const getLanguage = (button: HTMLElement): Language => button.dataset.language === 'en' ? 'en' : 'sl';
const getPlacement = (button: HTMLElement) => button.dataset.analyticsPlacement || (typeof button.closest === 'function' ? button.closest<HTMLElement>('[data-analytics-placement]')?.dataset.analyticsPlacement : '') || 'unknown';
const getRace = (button: HTMLElement): SavedRaceInput | null => {
  const eventId = button.dataset.eventId?.trim() ?? '';
  const year = button.dataset.eventYear?.trim() ?? '';
  if (!eventId || !/^\d{4}$/.test(year)) return null;
  return { eventId, year, date: button.dataset.eventDate?.trim() ?? '', title: button.dataset.eventTitle?.trim() ?? '' };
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

export const initSavedRaceButtons = (root: ParentNode = document) => {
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
      const before = isRaceSaved(readSavedRaces(getStorage()).state, clickedRace);
      const result = toggleSavedRaceInStorage(getStorage(), clickedRace);
      if (before === result.saved) return;
      syncRaceControls(clickedRace, result.saved, result.saved ? 'following' : null);
      trackStkEvent({
        event_type: result.saved ? 'race_saved' : 'race_unsaved',
        event_id: clickedRace.eventId,
        event_name: clickedRace.title,
        event_date: clickedRace.date,
        event_year: clickedRace.year,
        language: getLanguage(button),
        placement: getPlacement(button)
      });
      if (result.persistent && isRaceSaved(readSavedRaces(getStorage()).state, clickedRace) === result.saved) {
        dispatchSavedRacesChanged();
        if (result.saved) dispatchFeatureDiscoveryHint('saved');
      }
    });
  });
  root.querySelectorAll<HTMLSelectElement>('[data-race-status-control]').forEach((control) => {
    if (control.dataset.myRaceStatusSelect !== undefined) return;
    prepareStatusControl(control);
    const race = getRace(control);
    const current = race ? getSavedRaceStatus(state, race) : null;
    setControlState(control, current);
    syncPassportPrompt(control, current);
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
      const nextStatus = control.value;
      if (nextStatus && isSavedRaceStatus(nextStatus)) {
        if (nextStatus === 'completed' && !isCompletionAllowed(changedRace.date)) { setControlState(control, beforeStatus); return; }
        const oldRace = readSavedRaces(getStorage()).state.races.find(saved => saved.year === changedRace.year && saved.eventId === changedRace.eventId);
        const sameEdition = !oldRace || (oldRace.date === changedRace.date && oldRace.title === changedRace.title);
        const result = setSavedRaceStatusInStorage(getStorage(), changedRace, nextStatus, sameEdition ? control.dataset.eventDistances : undefined);
        if (!result.persistent) { setControlState(control, beforeStatus); return; }
        syncRaceControls(changedRace, true, nextStatus);
        ensureCompletedSnapshotForControl(control, changedRace, nextStatus, true);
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
            feedback.hidden = false;
            message.textContent = (en ? 'Stamp added' : 'Žig je dodan') + distance + '.';
          } else if (nextStatus === 'completed') dispatchFeatureDiscoveryHint('completed');
          else if (!beforeStatus) dispatchFeatureDiscoveryHint('saved');
        }
      } else {
        const result = removeSavedRaceFromStorage(getStorage(), changedRace);
        if (!result.persistent) return;
        syncRaceControls(changedRace, false, null);
        if (beforeStatus) trackStkEvent({ event_type: 'race_unsaved', event_id: changedRace.eventId, event_name: changedRace.title, event_date: changedRace.date, event_year: changedRace.year, language: getLanguage(control), placement: getPlacement(control) });
        if (beforeStatus && !getSavedRaceStatus(readSavedRaces(getStorage()).state, changedRace)) dispatchSavedRacesChanged();
      }
    });
  });
};

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => initSavedRaceButtons());
  else initSavedRaceButtons();
}
