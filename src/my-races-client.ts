import {availablePersonalRecommendations} from './utils-season-planner.js';
import {completedFeedbackLink,refreshCompletedFeedbackPrompts,setFeedbackContextSurface,setPendingFeedbackCandidates} from './feedback/discovery.js';
import { recommendationDay, automaticCourseDistances, unavailableForAutomaticPlan } from './utils-race-recommendation.js';
import {openSmartPreferences,saveSmartPreferences,readSmartPreferences,type PreferenceContext} from './account/smart-preferences-client.js';
import {preferenceGroupCount,preferenceMatchDistance,unmatchedPreferenceGroups,mergeMissingPreferences,suggestRaceHabit} from './utils-smart-race-preferences.js';
import { parseRaceDistancesKm } from './utils-distance-filter.js';
import { guidedMyRaces, removeSelectedUncompleted, mostCommonRecordedDistance, canBulkRemoveRace } from './utils-guided-my-races.js';
import {getRaceCalendarStartTime} from './utils-calendar.js';
import {prepareGap,bindGap} from './plan-gap-view.js';
import {courseFacts} from './utils-course-facts.js';

import {accountPreviewEnabled,readyRunnerStorage,getRunnerStorage,isRunnerAccount,getRunnerAccount,getGuestStorage,runnerCall,settleRunnerStorage} from './account/runner-storage.js';
import { effectiveRaceDayDate, raceDayDays, sortByRaceDayDate, raceDayChoices, raceDayEditionMatches, raceDayEligible, renderRaceDayPanel, renderCompletedTimeEditor, parseCompletedTime, formatCompletedTime, selectedRaceDayChoice, personalRaceCalendar, personalUpcomingRace } from './utils-race-day.js';
import { rankRacesForPreferences, getRacePreferenceReasonLabels, readRacePreferences, summarizeRacePreferences, type RacePreferencesV1 } from './utils-race-preferences.js';
import { parseProfilePreferences, parseRunnerDisplayName } from './account/runner-profile-contract.js';
import { getOfficialResultLinks, renderOfficialResults } from './utils-official-results.js';
import { buildSeasonPlus, completedRaceDistance, findRepeatRaceComparison, trustedSeasonAchievementItems, getSeasonMilestones } from './utils-season-plus.js';
import { PROFILE_CONSENT_VERSION, type RunnerProfile } from './account/runner-profile-contract.js';
import { openSeasonShareCard } from './season-share-card.js';
import { racePlannerPath } from './feature-discovery-events.js';
import { findAmbiguousRaceRows, observeRacePlaceThumbnails, renderRacePlaceThumbnail } from './race-place-thumbnails.js';
import { trackCompletionStamp } from './stamp-analytics.js';
import { trackStkEvent, trackStkPageLoadEventOnce, trackRunnerFeature } from './lib/stkAnalytics.js';
import { buildGoogleCalendarEventUrl, buildIcsCalendar, buildIcsDataUrl, buildIcsFilename, buildOutlookCalendarEventUrl, buildRegistrationDeadlineCalendarInput, type CalendarEventLinkInput, type MultiIcsCalendarEventInput } from './utils-calendar.js';
import { countSavedRaceStatuses, filterSavedRaceResolutionsByStatus, getInitialMyRacesView, getSavedRaceDetailPath, getUpcomingSavedRaceDeadlines, groupPlannedRacesOnSameDay, resolveSavedRaces, sortResolvedSavedRaces, type MyRacesStatusFilter } from './utils-my-races.js';
import { savedRaceChangeConfirmation, sameSavedRaceEdition, getSavedRaceKey, getSavedRaceStatus, MAX_SAVED_RACES, inferCompletedRaceKm, isRaceSaved, isSavedRaceStatus, readSavedRaces, removeSavedRaceFromStorage, SAVED_RACE_STATUSES, SAVED_RACE_STATUS_COPY, SAVED_RACE_STATUS_LABELS, setSavedRaceStatusInStorage, writeSavedRaces, type MinimalStorage, type SavedRace, type SavedRaceStatus } from './utils-saved-races.js';
import { buildMasterApiPath, DEFAULT_PUBLIC_YEAR, getCurrentPublicYear, getPublicYearFromSearchParams, isAdditionalDataEnabledForYear, SUPPORTED_PUBLIC_YEARS, type PublicYear } from './utils-public-year.js';
import { getStableEventId, mapPublicRaceEvent, normalizeFinderSearchText, toApiRecords, type PublicRaceEvent } from './utils-event-detail.js';
import { buildPrimaryActions } from './utils-race-detail-view.js';
import { renderActionIcon } from './utils-action-icons.js';
import { getEventDatePhase, getTodayIsoInLjubljana, isCompletionAllowed } from './utils-date.js';
import { backfillCompletedRaceSnapshots, getCompletedRaceSnapshotKey, getVerifiedCompletedEvent, getVerifiedCompletionDate, upsertCompletedRaceSnapshot } from './utils-completed-snapshots.js';
import { attachAdditionalDataByMasterRow, fetchAdditionalEventData, type AdditionalEventData } from './utils-additional.js';
import { getRegistrationDeadlineCssState, type RegistrationDeadlineView } from './utils-registration-deadlines.js';
import { formatSeasonRegionLabel, formatSeasonSurfaceLabel, formatSloveneCount, getNextAchievement, getNextSavedRace, getSeasonAchievements, getSeasonRegionProgress, getSeasonSummary, normalizeBasicSurface, normalizeCanonicalSeasonRegionKey, type AchievementKey, type BasicSurface } from './utils-my-season.js';
import { formatRaceDistances } from './utils-distance-format.js';
import { buildFinderUrlForLanguage } from './utils-finder-url-state.js';
import { dispatchSavedRacesChanged } from './saved-races-events.js';
import { buildRaceWatch, getRaceWatchDeadlineWindow, getRaceWatchWindowEnd, mergeMyRaceDeadlines, RACE_WATCH_RECENT_LIMIT, type RaceWatchResult, type VerifiedWatchDeadline } from './utils-race-watch.js';
import { getSloveniaMapRegions, renderSloveniaRegionsMap } from './utils-slovenia-map.js';
import { encodeSharedRaceSelection, MAX_SHARED_RACES, toSharedRaceSelectionEntry, type SharedRaceSelectionEntry } from './utils-shared-race-selection.js';
import { applyMyRacesRestore, createMyRacesBackup, MY_RACES_BACKUP_MAX_BYTES, parseMyRacesBackup, planMyRacesRestore, type MyRacesBackup } from './utils-my-races-backup.js';

const API_BASE = 'https://stk-master-api.igor-kalsek.workers.dev';
type Language = 'sl' | 'en';
type WatchKind = 'recent' | 'deadlines' | 'deadlines2027';
type RaceWatchCache = { day: string; recent?: unknown; deadlines?: unknown; deadlines2027?: unknown; requests: Map<WatchKind, Promise<void>>; controller: AbortController };
type MyRacesRequestCache = { master: Map<PublicYear, Promise<unknown>>; additional: Map<PublicYear, Promise<AdditionalEventData[]>>; payloads: Record<string, unknown>; additionalRows: Partial<Record<PublicYear, AdditionalEventData[]>>; failedMasterYears: Set<PublicYear>; watch?: RaceWatchCache };
const pageDataCache = new WeakMap<HTMLElement, MyRacesRequestCache>();
const watchExpiryDays = new WeakMap<HTMLElement, string>();
const pageRenderVersions = new WeakMap<object, number>();
export const beginMyRacesRender = (mount: object) => {
  const renderVersion = (pageRenderVersions.get(mount) ?? 0) + 1;
  pageRenderVersions.set(mount, renderVersion);
  return () => pageRenderVersions.get(mount) === renderVersion;
};
const escapeHtml = (value: string) => value.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char);
const formatDate = (value: string, language: 'sl' | 'en') => {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'sl-SI', {
    day: 'numeric',
    month: language === 'en' ? 'long' : 'numeric',
    year: 'numeric'
  }).format(date);
};
const SLOVENIAN_GENITIVE_MONTHS = ['januarja', 'februarja', 'marca', 'aprila', 'maja', 'junija', 'julija', 'avgusta', 'septembra', 'oktobra', 'novembra', 'decembra'] as const;

const ACHIEVEMENT_NAMES: Record<'sl' | 'en', Record<AchievementKey, string>> = {
  sl: { debut: 'Debi', five: 'Petica', ten: 'Desetka', nomad: 'Nomad', 'all-terrain': 'Terenec', phoenix: 'Feniks' },
  en: { debut: 'Debut', five: 'Five', ten: 'Ten', nomad: 'Nomad', 'all-terrain': 'All-terrain', phoenix: 'Phoenix' }
};
const SURFACE_NAMES: Record<'sl' | 'en', Record<BasicSurface, string>> = {
  sl: { road: 'Cesta', trail: 'Trail', mountain: 'Gorski' }, en: { road: 'Road', trail: 'Trail', mountain: 'Mountain' }
};

const decorativeSvg = (body: string, className = '') => `<svg class="${className}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const renderSurfaceStampIcon = (surface: BasicSurface | null) => surface === 'trail'
  ? decorativeSvg('<path data-surface-icon="trail" d="M3 18c3-7 5 2 8-7s5 4 10-5"/><path d="m17 4 4 2-2 4"/>', 'season-stamp-icon')
  : surface === 'mountain'
    ? decorativeSvg('<path data-surface-icon="mountain" d="m2 19 7-12 3 5 3-4 7 11Z"/><path d="m7.5 9.5 1.5 2 1.5-2"/>', 'season-stamp-icon')
    : surface === 'road'
      ? decorativeSvg('<path data-surface-icon="road" d="M9 21 11 3M15 21 13 3M12 6v3m0 3v3m0 3v3"/>', 'season-stamp-icon')
      : decorativeSvg('<path data-surface-icon="other" d="M4 20c0-5 8-4 8-9V4m0 7c0 5 8 4 8 9M8 7l4-3 4 3"/>', 'season-stamp-icon');
const renderAchievementIcon = (key: AchievementKey) => {
  if (key === 'debut') return decorativeSvg('<path d="M5 21V4m0 1h12l-3 4 3 4H5"/><path d="m8 18 1.2 1.2L12 16"/>', 'achievement-symbol');
  if (key === 'five' || key === 'ten') return decorativeSvg(`<circle cx="12" cy="10" r="7"/><path d="m8 16-2 6 6-3 6 3-2-6"/><text x="12" y="13" text-anchor="middle" stroke="none" fill="currentColor" font-size="8" font-weight="900">${key === 'five' ? '5' : '10'}</text>`, 'achievement-symbol');
  if (key === 'nomad') return decorativeSvg('<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5Z"/>', 'achievement-symbol');
  if (key === 'all-terrain') return decorativeSvg('<path d="M2 19h20M3 16l4-5 3 3 4-8 7 10"/><path d="M5 19v-3m4 3v-2m4 2v-3"/>', 'achievement-symbol');
  return decorativeSvg('<path d="M12 20c-1-3-4-4-7-5l2-1C4 12 3 9 3 5c2 3 4 4 7 5l1-3c.4-1.6 1.8-2.5 3.2-2L17 6l-2.5 1.5L14 10c3-1 5-2 7-5 0 4-1 7-4 9l2 1c-3 1-6 2-7 5Z"/><path d="M12 17v-4"/>', 'achievement-symbol');
};

export const formatDeadlineDateAfterUntil = (value: string, language: 'sl' | 'en', includeYear = false) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return '';
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || month < 1 || month > 12 || day < 1 || day > 31) return '';
  if (language === 'sl') return `${day}. ${SLOVENIAN_GENITIVE_MONTHS[month - 1]}${includeYear ? ` ${year}` : ''}`;
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', ...(includeYear ? { year: 'numeric' as const } : {}) }).format(date);
};

type Labels = Record<'updating' | 'pastLoading' | 'pastError' | 'pastEmpty' | 'nextDeadline' | 'deadlines' | 'viewRace' | 'earlyRegistration' | 'registrationDeadline' | 'addDeadline' | 'addRace' | 'daysLeft' | 'tomorrow' | 'today' | 'loading' | 'upcoming' | 'unresolved' | 'remove' | 'details' | 'google' | 'apple' | 'outlook' | 'apiError' | 'storageError' | 'local' | 'downloadAll' | 'downloadAllNote' | 'downloadRegistered' | 'downloadRegisteredNote' | 'calendarError' | 'emptyFilter' | 'nextRace', string>;
const LABELS: Record<'sl' | 'en', Labels> = {
  sl: { updating: 'Posodabljamo podatke …', pastLoading: 'Nalagamo pretekle teke …', pastError: 'Preteklih tekov trenutno ni bilo mogoče naložiti.', pastEmpty: 'Ni preteklih tekov za prikaz.', nextDeadline: 'Naslednji prijavni rok', deadlines: 'Prijavni roki', viewRace: 'Prikažite v načrtu', earlyRegistration: 'Cenejša prijava do', registrationDeadline: 'Prijave do', addDeadline: 'Dodajte rok v koledar', addRace: 'Dodajte tek v koledar', daysLeft: 'še {n} dni', tomorrow: 'jutri', today: 'danes', loading: 'Nalagamo shranjene teke …', upcoming: 'Prihodnji teki', unresolved: 'Shranjena referenca', remove: 'Odstranite', details: 'Podrobnosti', google: 'Google koledar', apple: 'Apple/iCal', outlook: 'Outlook', apiError: 'API trenutno ni dosegljiv. Prikazane so osnovne shranjene reference.', storageError: 'Brskalnik trenutno ne dovoljuje dostopa do shranjenih tekov.', local: 'Shranjeno samo v tem brskalniku · brez računa in sinhronizacije med napravami.', downloadAll: 'Prenesite vse prihodnje teke (.ics)', downloadAllNote: 'Datoteka vsebuje prihodnje shranjene teke in znane termine izbranih disciplin. Splošni vnos je označen kot prvi dan prireditve, kadar je večdnevna.', downloadRegistered: 'Prenesite prijavljene (.ics)', downloadRegisteredNote: 'Enkraten uvoz v ločen koledar, brez sinhronizacije. Če ste naročeni na javni koledar STK, se lahko isti tek prikaže dvakrat.', emptyFilter: 'V tem statusu ni shranjenih tekov.', nextRace: 'Naslednji shranjeni tek', calendarError: 'Koledarske datoteke trenutno ni bilo mogoče pripraviti.' },
  en: { updating: 'Updating race details …', pastLoading: 'Loading past races …', pastError: 'Past races could not be loaded right now.', pastEmpty: 'There are no past races to show.', nextDeadline: 'Next registration deadline', deadlines: 'Registration deadlines', viewRace: 'Show in race plan', earlyRegistration: 'Early registration until', registrationDeadline: 'Registration until', addDeadline: 'Add deadline to calendar', addRace: 'Add race to calendar', daysLeft: '{n} days left', tomorrow: 'tomorrow', today: 'today', loading: 'Loading saved races …', upcoming: 'Upcoming races', unresolved: 'Saved reference', remove: 'Remove', details: 'Details', google: 'Google Calendar', apple: 'Apple/iCal', outlook: 'Outlook', apiError: 'The API is currently unavailable. Basic saved references are shown below.', storageError: 'The browser currently does not allow access to saved races.', local: 'Stored only in this browser · no account or cross-device sync.', downloadAll: 'Download all upcoming races (.ics)', downloadAllNote: 'The file contains upcoming saved races and the confirmed dates of selected disciplines. A generic multi-day entry is labelled as the event start day.', downloadRegistered: 'Download registered (.ics)', downloadRegisteredNote: 'One-time import into a separate calendar, without sync. If you subscribe to the public STK calendar, the same race may appear twice.', emptyFilter: 'There are no saved races with this status.', nextRace: 'Next saved race', calendarError: 'The calendar file could not be prepared at this time.' }
};

export const getStorage = (): MinimalStorage | null => {
  return getRunnerStorage();
};

// Guest backups never read or write the signed-in account adapter.
const guestBackupAllowed = () => !accountPreviewEnabled || getRunnerAccount().mode === 'guest';
const guestBackupStorage = () => guestBackupAllowed() ? getGuestStorage() : null;

export const initMyRacesBackup = (root = document) => {
  const panel = root.querySelector<HTMLElement>('[data-my-races-backup]');
  if (!panel || panel.dataset.backupReady === 'true') return;
  panel.dataset.backupReady = 'true';
  if (window.location.hash === '#my-races-backup') {
    const disclosure = panel.querySelector<HTMLDetailsElement>('details');
    if (disclosure) disclosure.open = true;
  }
  const language = panel.dataset.language === 'en' ? 'en' : 'sl';
  const en = language === 'en';
  const feedback = panel.querySelector<HTMLElement>('[data-backup-feedback]');
  const preview = panel.querySelector<HTMLElement>('[data-backup-preview]');
  const previewText = panel.querySelector<HTMLElement>('[data-backup-preview-text]');
  const fileInput = panel.querySelector<HTMLInputElement>('[data-backup-file]');
  const confirm = panel.querySelector<HTMLButtonElement>('[data-backup-confirm]');
  let pending: MyRacesBackup | null = null;
  const message = (value: string) => {
    if (feedback) { feedback.textContent = value; feedback.hidden = !value; }
  };
  const reset = () => {
    pending = null;
    if (preview) preview.hidden = true;
    if (fileInput) fileInput.value = '';
    if (confirm) confirm.disabled = true;
  };
  const updateBackupVisibility = () => {
    const selected = root.querySelector<HTMLElement>('[data-my-races-tab][aria-selected="true"]')?.dataset.myRacesTab;
    panel.hidden = !guestBackupAllowed() || selected === 'planner';
    if (!guestBackupAllowed()) { reset(); message(''); }
  };
  window.addEventListener('stk:account-loaded', updateBackupVisibility);
  updateBackupVisibility();
  panel.querySelector<HTMLButtonElement>('[data-backup-export]')?.addEventListener('click', () => {
    if (!guestBackupAllowed()) return;
    const storage = guestBackupStorage();
    const backup = storage ? createMyRacesBackup(storage) : null;
    if (!backup) { message(en ? 'Unable to read your saved data safely.' : 'Shranjene podatke trenutno ni mogoče varno prebrati.'); return; }
    try {
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `stk-my-races-backup-${backup.exportedAt.slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      message(en ? 'Backup downloaded. Keep this file private.' : 'Varnostna kopija je prenesena. Datoteko hranite zasebno.');
    } catch { message(en ? 'The backup could not be downloaded.' : 'Varnostne kopije ni bilo mogoče prenesti.'); }
  });
  panel.querySelector<HTMLButtonElement>('[data-backup-import]')?.addEventListener('click', () => { if (guestBackupAllowed()) fileInput?.click(); });
  fileInput?.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    reset();
    if (!file || !guestBackupAllowed()) return;
    if (file.size > MY_RACES_BACKUP_MAX_BYTES) {
      message(en ? 'The selected file is too large.' : 'Izbrana datoteka je prevelika.'); return;
    }
    try {
      const backup = parseMyRacesBackup(await file.text());
      if (!guestBackupAllowed()) return;
      const storage = guestBackupStorage();
      const plan = backup && storage ? planMyRacesRestore(storage, backup) : null;
      if (!backup || !plan) throw new Error('Invalid or incompatible backup');
      pending = backup;
      if (previewText) previewText.textContent = en
        ? `${plan.added} new races, ${plan.alreadySaved} already saved (kept unchanged), ${plan.snapshotsAdded} season records to restore. No existing status will be overwritten.`
        : `${plan.added} novih tekov, ${plan.alreadySaved} že shranjenih (ostanejo nespremenjeni), ${plan.snapshotsAdded} dopolnitev Moje sezone. Obstoječi statusi se ne prepišejo.`;
      if (preview) preview.hidden = false;
      if (confirm) confirm.disabled = !plan.added && !plan.snapshotsAdded;
      message('');
    } catch {
      message(en ? 'The file is invalid, incompatible or cannot be restored safely. No data was changed.' : 'Datoteka ni veljavna, ni združljiva ali je ni mogoče varno obnoviti. Podatki niso bili spremenjeni.');
    }
  });
  panel.querySelector<HTMLButtonElement>('[data-backup-cancel]')?.addEventListener('click', () => { reset(); message(''); });
  confirm?.addEventListener('click', () => {
    if (!guestBackupAllowed()) { reset(); return; }
    const storage = guestBackupStorage();
    const result = pending && storage ? applyMyRacesRestore(storage, pending) : null;
    if (!result) {
      message(en ? 'Restore failed. Check your current saved races before retrying.' : 'Obnovitev ni uspela. Pred ponovnim poskusom preverite obstoječe teke.');
      reset();
      return;
    }
    reset();
    message(en ? `Restored ${result.added} races and ${result.snapshotsAdded} season records.` : `Obnovljenih je ${result.added} tekov in ${result.snapshotsAdded} zapisov Moje sezone.`);
    dispatchSavedRacesChanged();
    void initMyRacesPage(root);
  });
};

const renderLocalNotice = (language: Language) => `<p class="muted-note my-races-local-note">${guidedMyRaces()?(isRunnerAccount()?(language==='en'?'Synced to My STK.':'Sinhronizirano v Moj STK.'):(language==='en'?'Saved on this device.':'Shranjeno na tej napravi.')):isRunnerAccount() ? (language==='en'?'Synced to My STK when confirmed. Saving is not registration.':'Sinhronizirano v Moj STK po potrditvi. Shranjen tek ni prijava.') : (language === 'en' ? 'Saved in this browser. Saving is not registration.' : 'Shranjeno v tem brskalniku. Shranjen tek ni prijava.')}</p>`;

const formatMyRaceKm = (km: number, language: Language) =>
  new Intl.NumberFormat(language === 'en' ? 'en-GB' : 'sl-SI', { maximumFractionDigits: 2 }).format(km) + ' km';

export const summarizeMyRaceDistances = (races: SavedRace[], field: 'plannedKm' | 'completedKm') => {
  const values = races.flatMap(race => {
    const value = race[field];
    return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1000 ? [value] : [];
  });
  return { km: values.length ? values.reduce((sum, value) => sum + value, 0) : null, missing: races.length - values.length };
};

// Older records stay untouched. Only a sole distance on the verified edition
// can fill a missing result in the overview; an explicit result always wins.
const getPublishedCompletionKm = (item: ReturnType<typeof resolveSavedRaces>[number], todayIso: string) =>
  inferCompletedRaceKm({}, getVerifiedCompletedEvent(item, todayIso)?.distances);

const renderOverviewStats = (items: ReturnType<typeof resolveSavedRaces>, year: PublicYear, todayIso: string, language: Language, pending: Set<string>) => {
  const en = language === 'en';
  const upcoming = items.filter(item => personalUpcomingRace(item,todayIso));
  const unresolved = items.some(item => !item.event && item.savedRace.status !== 'completed' && (pending.has(`master:${item.savedRace.year}`) || !item.savedRace.date || item.savedRace.date >= todayIso));
  const completed = getSeasonSummary(items, year, todayIso);
  const distances = completed.completed.map(item => ({
    ...item.savedRace,
    completedKm: item.savedRace.completedKm ?? getPublishedCompletionKm(item, todayIso)
  }));
  const distance = summarizeMyRaceDistances(distances, 'completedKm');
  const metric = (icon: Parameters<typeof renderActionIcon>[0], label: string, value: string | number | null, period = '') =>
    `<div><dt>${label}${period ? ` <small>${period}</small>` : ''}</dt><dd><span class="action-icon" aria-hidden="true">${renderActionIcon(icon)}</span>${value === null ? `<span aria-hidden="true">–</span><span class="sr-only">${en ? 'Not yet verified' : 'Še ni preverjeno'}</span>` : value}</dd></div>`;
  const missing = distance.missing;
  const note = missing ? `<p class="mr-overview-note">${en ? `${missing} ${missing === 1 ? 'race' : 'races'} without a distance` : `${missing} ${missing === 1 ? 'tek' : missing === 2 ? 'teka' : missing < 5 ? 'teki' : 'tekov'} brez razdalje`}</p>` : '';
  return `<dl>${metric('calendar', en ? 'Upcoming' : 'Prihodnji', unresolved ? null : upcoming.length)}${metric('cup', en ? 'Completed' : 'Opravljeni', completed.completedCount, year)}${metric('distances', en ? 'Raced distance' : 'Na tekmah', distance.km === null ? null : formatMyRaceKm(distance.km, language), year)}</dl>${note}`;
};


const renderGuidedHeader = (items: ReturnType<typeof resolveSavedRaces>, language: Language, todayIso: string, pending: Set<string>) => {
  const en=language==='en', counts={following:0,planning:0,registered:0,completed:0};
  for(const item of items){if(item.savedRace.year!==getCurrentPublicYear(todayIso))continue;if(item.savedRace.status==='completed'&&getVerifiedCompletionDate(item,todayIso))counts.completed++;else if(personalUpcomingRace(item,todayIso)&&item.savedRace.status!=='completed')counts[item.savedRace.status]++;}
  const labels={following:en?'following':'Spremljam',planning:en?'planned':'Planiram',registered:en?'marked registered':'Prijavljen',completed:en?'completed':'Opravljeni'};
  const values=(Object.keys(counts) as (keyof typeof counts)[]).filter(k=>counts[k]).map(k=>'<button type="button" data-mg-header-filter="'+k+'" title="'+(en?'Show these races':'Prikažite te teke')+'"><span class="action-icon" aria-hidden="true">'+renderActionIcon(k==='following'?'facts':k==='planning'?'calendar':k==='completed'?'cup':'ticket')+'</span><strong>'+counts[k]+'</strong> '+labels[k]+'</span>');
  if(items.some(i=>!i.event&&i.savedRace.status!=='completed'&&(!i.savedRace.date||i.savedRace.date>=todayIso)))values.push('<span>'+(pending.size?(en?'Checking race details…':'Preverjanje podatkov…'):(en?'Some race details are unavailable':'Podrobnosti nekaterih tekov niso dosegljive'))+'</span>');
  return values.length?'<div class="mg-header-facts" aria-label="'+(en?'Current season':'Aktualna sezona')+'">'+values.join('')+'</div>':'';
};

const renderPremiumNext = (items: PlanItem[], language: Language, todayIso: string) => {
  const item = getNextSavedRace(sortByRaceDayDate(items));
  if (!item || !raceDayEditionMatches(item)) return '';
  const en = language === 'en', event = item.event;
  const date = effectiveRaceDayDate(item);
  const {choices,selected:choice,unresolved}=personalRaceCalendar(item,language);
  const days = unresolved ? NaN : raceDayDays(date,todayIso);
  const count = Number.isFinite(days) && days >= 0 ? (days === 0 ? (en?'Today':'Danes') : days === 1 ? (en?'Tomorrow':'Jutri') : en?`${days} days to go`:`Čez ${days} dni`) : '';
  const distance = item.savedRace.plannedKm ? formatMyRaceKm(item.savedRace.plannedKm,language) : '';
  const status = SAVED_RACE_STATUS_LABELS[language][item.savedRace.status];
  const when = unresolved ? (en?'Discipline date not confirmed':'Datum discipline ni potrjen') : choices.length > 1 && !choice ? (en?'Event begins: ':'Začetek prireditve: ')+formatDate(event.date,language) : choice && !choice.day ? (en?'Discipline date not confirmed':'Datum discipline ni potrjen') : formatDate(date,language);
  const target = raceDayEligible(item,todayIso) ? '#race-day' : '#'+getRaceCardId(item.key);
  return `<section class="mr-premium-next" aria-label="${en?'Your next race':'Vaš naslednji tek'}">${renderRacePlaceThumbnail(event,language,escapeHtml)}<div class="mr-premium-next-top"><span>${en?'Your next race':'Vaš naslednji tek'}</span>${count?`<strong>${escapeHtml(count)}</strong>`:''}</div><h2>${escapeHtml(event.title)}</h2><p>${escapeHtml([when,event.place,event.region].filter(Boolean).join(' · '))}</p><p class="mr-premium-next-meta">${escapeHtml([distance,status].filter(Boolean).join(' · '))}</p><div class="mr-premium-next-actions"><a class="button mr-premium-primary" href="${escapeHtml(target)}" data-mr-premium-jump data-mr-card-id="${escapeHtml(getRaceCardId(item.key))}">${raceDayEligible(item,todayIso)?(en?'Race day':'Dan tekme'):(en?'View in plan':'Prikažite v načrtu')} →</a><a class="button mr-premium-secondary" href="${escapeHtml(getSavedRaceDetailPath(event,language))}">${en?'Race details':'Podrobnosti'}</a></div></section>`;
};

const renderFocusNext = (items: PlanItem[], language: Language, todayIso: string, gap:boolean, hint:string) => {
  const item = getNextSavedRace(sortByRaceDayDate(items));
  if (!item || !raceDayEditionMatches(item)) return '';
  const en = language === 'en', event = item.event;
  const date = effectiveRaceDayDate(item);
  const {choices,selected:choice,unresolved}=personalRaceCalendar(item,language);
  const days = unresolved ? NaN : raceDayDays(date,todayIso);
  const count = Number.isFinite(days) && days >= 0 ? (days === 0 ? (en?'Today':'Danes') : days === 1 ? (en?'Tomorrow':'Jutri') : en?`${days} days to go`:`Čez ${days} dni`) : '';
  const course=courseFacts(event).find(c=>choice ? c.name===choice.rawName&&c.day===choice.day : !c.name&&c.day&&c.km===item.savedRace.plannedKm);
  const km=choice?choice.distance:item.savedRace.plannedKm;
  const distance=km&&!unresolved?formatMyRaceKm(km,language):'';
  const gain=course?.gain===undefined?'':course.gain+' m+';
  const time=choice?.time||course?.time||(!choices.length&&!unresolved?getRaceCalendarStartTime(event):undefined);
  const pick=choices.length>1&&!choice && item.savedRace.raceDayChoice!=='none';
  const action=pick?`<select data-focus-choice="${escapeHtml(item.key)}" aria-label="${en?'Choose discipline':'Izberite disciplino'}">
    <option value="">${en?'Choose discipline':'Izberite disciplino'}</option>
    ${choices.map(c=>`<option value="${escapeHtml(c.key)}">${escapeHtml([c.label,c.day?formatDate(c.day,language):en?'Date pending':'Datum še ni znan',c.time].filter(Boolean).join(' · '))}</option>`).join('')}
  </select>`:'';
  // The compact pilot can take a runner with only one future race to the
  // existing season planner; no goal or saved race is modified by this link.
  const aroundPath = !gap && !raceDayEligible(item,todayIso) && (item.savedRace.seasonGoal || items.length === 1)
    ? racePlannerPath(item.savedRace,language,todayIso) : null;
  const aroundAction = aroundPath ? `<a data-focus-planner href="${escapeHtml(aroundPath+'&plan=2'+(guidedMyRaces()?'&guided=1':''))}">${item.savedRace.seasonGoal ? (en?'Plan your season around your goal race':'Načrtujte sezono okoli glavnega teka') : (en?'Plan around this race':'Načrtujte okoli tega teka')} →</a>` : '';
  const compare=gap?`<details class="pg" data-plan-gap><summary><span>${en?'Find a race in between':'Poiščite vmesni tek'}</span><small>${en?'Compare courses':'Primerjajte proge'}</small></summary><div data-gap-box></div></details>`:'';

  const status = SAVED_RACE_STATUS_LABELS[language][item.savedRace.status];
  const when = unresolved ? (en?'Discipline date not confirmed':'Datum discipline ni potrjen') : choices.length > 1 && !choice ? (en?'Event begins: ':'Začetek prireditve: ')+formatDate(event.date,language) : choice && !choice.day ? (en?'Discipline date not confirmed':'Datum discipline ni potrjen') : formatDate(date,language);
  const target = raceDayEligible(item,todayIso) ? '#race-day' : '#'+getRaceCardId(item.key);
  return `<div class="plan-focus"><section class="mr-premium-next" aria-label="${en?'Your next race':'Vaš naslednji tek'}">
  ${renderRacePlaceThumbnail(event,language,escapeHtml)}
  <div class="mr-premium-next-top"><span>${en?'Next race':'Naslednji tek'}</span>${count&&!unresolved&&!(pick&&choices.some(c=>c.day!==event.date))?`<strong>${escapeHtml(count)}</strong>`:''}</div>
  <h2><a href="${escapeHtml(getSavedRaceDetailPath(event,language))}">${escapeHtml(event.title)}</a></h2>
  <p>${escapeHtml([when,time,choice?.place|| (event.place ? (en?'Event location: ':'Kraj prireditve: ')+event.place : '')].filter(Boolean).join(' · '))}</p>
  <div class="pf-metrics"><b>${escapeHtml(status)}</b>${[distance,gain].filter(Boolean).map(f=>`<strong>${escapeHtml(f)}</strong>`).join('')}</div>
  ${choice&&choices.some(c=>c.key!==choice.key&&c.distance===choice.distance)?`<p>${escapeHtml(choice.rawName)}</p>`:''}
  <div class="pf-actions">${action}<a href="${escapeHtml(target)}" data-mr-premium-jump data-mr-card-id="${escapeHtml(getRaceCardId(item.key))}">${raceDayEligible(item,todayIso)?(en?'Race day':'Dan tekme'):(en?'View in plan':'Prikažite v načrtu')} →</a>${aroundAction}</div>
  <span role="status" data-focus-feedback></span></section>${hint}${compare}</div>`;
};

const premiumDiscoveryYear=(todayIso:string):PublicYear=>{
 const next=String(Number(todayIso.slice(0,4))+1) as PublicYear;
 return todayIso.slice(5,7)==='12'&&SUPPORTED_PUBLIC_YEARS.includes(next)?next:getCurrentPublicYear(todayIso);
};
const renderPremiumChallenge = (language:Language, year:PublicYear, guided=false) => {
 const en=language==='en';
 return `<section class="mr-premium-next mr-premium-challenge" aria-label="${en?'Your next challenge':'Vaš naslednji izziv'}"><div class="mr-premium-next-top"><span>${en?'Your next challenge':'Vaš naslednji izziv'}</span></div><h2>${en?'A new season starts with one race.':'Nova sezona se začne z enim tekom.'}</h2><p>${en?'Choose a goal and build your own race plan.':'Izberite cilj in sestavite načrt po svojih željah.'}</p>${guided?'<div data-guided-action-slot></div>':`<div class="mr-premium-next-actions"><a class="button mr-premium-primary" href="?view=planner&year=${year}">${en?'Plan your next race':'Načrtujte naslednji tek'} →</a></div>`}<a class="mr-challenge-credit" href="/o-projektu-in-zasebnost/#viri-in-nastanek-podob">${en?'AI illustration · Image credits':'AI-upodobitev · Viri podob'}</a></section>`;
};
const stateBadge=(host:HTMLElement|null,badge:string|null)=>host?.dispatchEvent(new CustomEvent('stk:runner-display',{detail:{badge}}));
const dashboardBadge = (items:ReturnType<typeof resolveSavedRaces>,year:PublicYear,todayIso:string,language:Language) => {
 const achievements=getSeasonAchievements(trustedSeasonAchievementItems(items,year,todayIso),year,todayIso);
 const earned=achievements.filter(a=>a.achieved);
 const priority:AchievementKey[]=['ten','five','nomad','all-terrain','phoenix','debut'];
 return priority.map(key=>earned.find(a=>a.key===key)).find(Boolean);
};
const renderSavedSeasonGoal=(items:ReturnType<typeof resolveSavedRaces>,year:PublicYear,todayIso:string,language:Language)=>{
 const en=language==='en',goal=items.find(i=>i.savedRace.year===year&&i.savedRace.seasonGoal&&i.savedRace.status!=='completed');
 if(year!==getCurrentPublicYear(todayIso))return '';
 const matching=goal?.event&&raceDayEditionMatches(goal);
 const data=goal?[matching?goal.event!.title:goal.savedRace.title,matching?formatDate(effectiveRaceDayDate(goal),language):'',goal.savedRace.plannedKm!==undefined?formatMyRaceKm(goal.savedRace.plannedKm,language):''].filter(Boolean).join(' · '):'';
 return '<div class="ms-main-race"><span class="ms-kicker">'+(en?'Main race':'Glavni tek')+'</span><strong>'+escapeHtml(data||(en?'Choose your main race':'Izberite glavni tek'))+'</strong><a href="?view=planner&year='+year+'&guided=1">'+(goal?(en?'Review main race':'Preglejte glavni tek'):(en?'Choose your goal':'Izberite cilj'))+' →</a></div>';
};
const renderSeasonOverview = (items:ReturnType<typeof resolveSavedRaces>,year:PublicYear,todayIso:string,language:Language) => {
 const en=language==='en',completed=getSeasonSummary(items,year,todayIso).completed;
 const months=Array.from({length:12},()=>0);
 for(const item of completed){const date=getVerifiedCompletionDate(item,todayIso);if(date)months[Number(date.slice(5,7))-1]++;}
 const known=months.reduce((a,b)=>a+b,0),highest=Math.max(1,...months);
 const badge=dashboardBadge(items,year,todayIso,language);
 const stats=(list:typeof completed,planned=false)=>{
   const known=list.map(i=>planned?i.savedRace.plannedKm:(i.savedRace.completedKm??getPublishedCompletionKm(i,todayIso))).filter((n):n is number=>typeof n==='number');
   return known.length?formatMyRaceKm(known.reduce((a,b)=>a+b,0),language)+(known.length<list.length?' · '+(en?'known distances only':'le znane razdalje'):''):'—';
 };
 const prior=year==='2027'?getSeasonSummary(items,'2026',todayIso).completed:[];
 const future=items.filter(i=>i.savedRace.year===year&&(i.savedRace.status==='planning'||i.savedRace.status==='registered')&&personalUpcomingRace(i,todayIso));
 const comparison=guidedMyRaces()?'<div class="mg-season-comparison"><strong>'+year+' · '+completed.length+' '+(en?'completed':'opravljenih')+' · '+stats(completed)+'</strong><small>'+(en?'Planned distance: ':'Načrtovana razdalja: ')+stats(future,true)+'</small>'+(prior.length?'<p class="mg-season-prior"><strong>2026 · '+prior.length+' '+(en?'completed':'opravljenih')+' · '+stats(prior)+'</strong></p>':'')+'</div>':'';

 const chart=months.map((count,i)=>{const label=new Intl.DateTimeFormat(en?'en-GB':'sl-SI',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(Number(year),i,1)));return `<div class="mr-month" title="${escapeHtml(label)}: ${count}" aria-label="${escapeHtml(label)}: ${count}"><span class="mr-month-bar" data-month-count="${count}" style="--mr-month-height:${count?Math.max(8,Math.round(count/highest*44)):0}px"></span><small aria-hidden="true">${escapeHtml(label.slice(0,1).toLocaleUpperCase(language==='en'?'en-GB':'sl-SI'))}</small></div>`;}).join('');
 return `<section class="mr-season-overview"><div class="mr-season-heading"><h2>${en?'Your season':'Vaša sezona'} ${year}</h2><a class="mr-season-open" href="?view=season&year=${year}${guidedMyRaces()?'&guided=1':''}">${en?'My season':'Moja sezona'} ›</a></div>${comparison}<div class="mr-season-chart" aria-label="${en?'Completed races by verified month':'Opravljeni teki po preverjenih mesecih'}">${chart}</div><p class="mr-season-caption">${guidedMyRaces()&&!completed.length?(en?'Your progress will appear here.':'Tukaj se bo izrisal vaš tekaški napredek.'):(en?'Completed races by month':'Opravljeni teki po mesecih')}${known<completed.length?` · ${known}/${completed.length} ${en?'with verified date':'s potrjenim datumom'}`:''}</p><div class="mr-overview-badge"><span class="mr-badge-medal" aria-hidden="true">${badge?renderAchievementIcon(badge.key):renderActionIcon('cup')}</span><div><strong>${badge?escapeHtml(ACHIEVEMENT_NAMES[language][badge.key]):en?'Your first achievement':'Vaš prvi dosežek'}</strong><small>${badge?(en?'Season achievement':'Dosežek sezone'):(en?'Record your first race':'Zabeležite svoj prvi tek')}</small></div></div></section>`;
};
type ProfileRecommendationCache = {context:string; fetchedAt:number; promise:Promise<{preferences:RacePreferencesV1;displayName:string|null;profile:RunnerProfile}|null>};
const profileRecommendationCache = new WeakMap<HTMLElement,ProfileRecommendationCache>();
const recommendationListeners = new WeakSet<HTMLElement>();
const getRecommendationPreferences = (mount:HTMLElement, context:string) => {
  let entry=profileRecommendationCache.get(mount);
  if(!entry||entry.context!==context||Date.now()-entry.fetchedAt>5*60_000){
    const promise=runnerCall('profile').then(({r,v})=>{const preferences=r.ok?parseProfilePreferences(v.profile?.preferences):null;return preferences&&v.profile?{preferences,displayName:parseRunnerDisplayName(v.profile?.displayName)??null,profile:v.profile}:null;}).catch(()=>null);
    entry={context,fetchedAt:Date.now(),promise};profileRecommendationCache.set(mount,entry);
  }
  return entry.promise;
};
const recommendationWhen=(event:PublicRaceEvent,language:Language,km?:number)=>{const d=recommendationDay(event,km);return d.day?(d.eventStart?(language==='en'?'Event starts: ':'Začetek prireditve: '):'')+formatDate(d.day,language):(language==='en'?'Discipline date not confirmed':'Datum discipline ni potrjen');};
const renderPremiumRecommendations = (p:RacePreferencesV1|null, payloads:Record<string,unknown>, saved:SavedRace[], language:Language, todayIso:string, guided=false) => {
  const en=language==='en', finder=(en?'/en/find-races/':'/iskalnik-tekov/')+'?account_preferences=1#finder-preferences';
  const allEvents=SUPPORTED_PUBLIC_YEARS.flatMap(year=>{
    const records=toApiRecords(payloads[year]), ambiguous=findAmbiguousRaceRows(records);
    return records.map((r)=>mapPublicRaceEvent(r,year,0)).filter((e):e is PublicRaceEvent=>Boolean(e && /^\d+$/.test(e.row) && !ambiguous.has(e.row)));
  });
  const events=availablePersonalRecommendations(allEvents,saved,todayIso).filter(e=>e.date>todayIso);
  const matches=p?.active?rankRacesForPreferences({events:guided?events.map(event=>({...event,distances:automaticCourseDistances(event).join(';')})):events,preferences:p}).slice(0,3):events.sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title)).slice(0,3).map(event=>({event,reasonKeys:[] as ReturnType<typeof rankRacesForPreferences>[number]['reasonKeys']}));
  const browse=guided?(en?'/en/find-races/':'/iskalnik-tekov/')+'?year='+premiumDiscoveryYear(todayIso)+'&guided=1&from_plan='+premiumDiscoveryYear(todayIso):p?.active?finder:(en?'/en/find-races/':'/iskalnik-tekov/');
  return `<section class="mr-recommendations"><div class="mr-recommendation-heading"><h2>${p?.active?(en?'Recommended for you':'Priporočeno za vas'):(en?'Your next inspiration':'Navdih za naslednji tek')}</h2><a href="${browse}">${en?'All races':'Vsi teki'} →</a></div><p>${p?.active?(en?'Based on your running preferences.':'Na podlagi vaših tekaških želja.'):(en?'Explore upcoming races.':'Odkrijte prihodnje teke.')}</p>${matches.length?`<ul>${matches.map(m=>`<li><a href="${escapeHtml((guided?guidedDetailPath(getSavedRaceDetailPath(m.event,language),m.event.year):getSavedRaceDetailPath(m.event,language)))}">${renderRacePlaceThumbnail(m.event,language,escapeHtml)||'<img class="mr-rec-fallback" src="/stk-icon-192.png" alt="" width="63" height="53">'}<span><strong>${escapeHtml(m.event.title)}</strong><small>${escapeHtml([guided?recommendationWhen(events.find(e=>e.year===m.event.year&&e.id===m.event.id)??m.event,language,p?.active?preferenceMatchDistance({...m,score:0},p):undefined):formatDate(m.event.date,language),m.event.place,...getRacePreferenceReasonLabels(m.reasonKeys,language)].filter(Boolean).join(' · '))}</small></span><span aria-hidden="true">›</span></a></li>`).join('')}</ul>`:''}${!p?.active&&!guided?`<button class="button button-small button-secondary-light" type="button" data-mr-edit-preferences>${en?'Set your preferences':'Nastavite svoje želje'} →</button>`:''}</section>`;

};

const renderSmartRecommendations=(preferences:RacePreferencesV1,payloads:Record<string,unknown>,saved:SavedRace[],language:Language,today:string,year:PublicYear,account:boolean)=>{
 const en=language==='en',events=toApiRecords(payloads[year]),ambiguous=findAmbiguousRaceRows(events);
 const available=availablePersonalRecommendations(events.flatMap(r=>{const event=mapPublicRaceEvent(r,year,0);return event&&!ambiguous.has(event.row)?[event]:[]}),saved,today);
 const groups=preferenceGroupCount(preferences), matches=rankRacesForPreferences({events:available.map(event=>({...event,distances:automaticCourseDistances(event).join(';')})),preferences}).sort((a,b)=>Number(b.reasonKeys.length===groups)-Number(a.reasonKeys.length===groups)||b.score-a.score).slice(0,3);
 const url=(en?'/en/find-races/':'/iskalnik-tekov/')+'?year='+year+'&guided=1&from_plan='+year+(account?'&account_preferences=1':'')+'#finder-preferences';
 const description=matches.length?(en?'Your preferences: ':'Vaše želje: ')+summarizeRacePreferences(preferences,language).visible:(en?'No matching race was found. Adjust your preferences or explore all races.':'Ni ujemajočega se teka. Prilagodite želje ali raziščite vse teke.');
 return '<section class="mr-recommendations"><div class="mr-recommendation-heading"><h2>'+(en?'Recommended for you':'Priporočeni teki zame')+'</h2><a href="'+escapeHtml(url)+'">'+(en?'Explore races':'Raziščite teke')+' →</a></div><p>'+description+'</p><ul>'+matches.map(m=>{const event=available.find(e=>e.id===m.event.id)??m.event,km=preferenceMatchDistance(m,preferences),missing=unmatchedPreferenceGroups(preferences,m.reasonKeys,language),full=missing.length===0;return '<li><a href="'+escapeHtml(guidedDetailPath(getSavedRaceDetailPath(m.event,language),m.event.year))+'">'+(renderRacePlaceThumbnail(m.event,language,escapeHtml)||'<img class="mr-rec-fallback" src="/stk-icon-192.png" alt="" width="63" height="53">')+'<span><strong>'+escapeHtml(m.event.title)+'</strong><small>'+escapeHtml([recommendationWhen(event,language,km),m.event.place,km!==undefined?formatMyRaceKm(km,language):''].filter(Boolean).join(' · '))+'</small><small class="'+(full?'mg-recommendation-match':'mg-recommendation-partial')+'">'+escapeHtml(full?(en?'Matches all '+groups+' preferences':'Ustreza vsem željam ('+groups+')'):(en?'Alternative: ':'Alternativa: ')+missing.join(', '))+'</small>'+(full?'':'<small>'+escapeHtml(getRacePreferenceReasonLabels(m.reasonKeys,language).join(' · '))+'</small>')+'</span><span aria-hidden="true">›</span></a><button type="button" class="button button-small button-secondary-light mg-rec-save" data-smart-save-race="'+escapeHtml(getStableEventId(m.event))+'" data-smart-year="'+year+'" aria-label="'+escapeHtml((en?'Save race: ':'Shranite tek: ')+m.event.title)+'">'+(en?'Save race':'Shranite tek')+'</button></li>'}).join('')+'</ul>'+(!account?'<p class="mg-recommendation-note">'+(en?'Your choices stay on this device. Your free account lets you reuse them on other devices.':'Želje ostanejo na tej napravi. Z brezplačnim računom jih lahko uporabljate tudi na drugih napravah.')+'</p>':'')+'<button class="button button-small button-secondary-light" data-smart-edit type="button">'+(en?'Edit preferences':'Uredite želje')+'</button></section>';
};
const smartDismissed=new WeakMap<HTMLElement,Set<string>>();
const smartPending=new WeakSet<HTMLElement>();
const renderPlanStats = (items: ReturnType<typeof resolveSavedRaces>, language: Language, todayIso: string) => {
  const en = language === 'en';
  const planned = items.filter(item=>personalUpcomingRace(item,todayIso)).map(item=>item.savedRace).filter(race=>['planning','registered'].includes(race.status));
  const distance = summarizeMyRaceDistances(planned, 'plannedKm');
  if(isRunnerAccount())return `<p class="mr-plan-summary mr-plan-inline" data-my-plan-summary><strong>${en?'Upcoming plan':'Prihodnji načrt'}</strong><span>${planned.length} ${en?'planned':'načrtovanih'} · ${planned.filter(r=>r.status==='registered').length} ${en?'marked registered':'prijavljenih'}${distance.km!==null?' · '+formatMyRaceKm(distance.km,language):''}${distance.missing?' · '+(en?'Without distance':'Brez razdalje')+': '+distance.missing:''}</span></p>`;
  return `<p class="mr-plan-summary" data-my-plan-summary><strong>${en ? 'Upcoming plan' : 'Prihodnji načrt'}</strong><span>${en ? 'Planned' : 'Načrtovani'}: ${planned.length} · ${en ? 'Marked registered' : 'Označeni kot prijavljeni'}: ${planned.filter(race => race.status === 'registered').length}${distance.km !== null ? ' · ' + formatMyRaceKm(distance.km, language) : ''}${distance.missing ? ` · ${en ? 'Without distance' : 'Brez razdalje'}: ${distance.missing}` : ''}</span></p>`;
};

const renderEmptyPlan = (language: Language) => {
  const en = language === 'en';
  if(isRunnerAccount())return `<section class="my-races-empty mr-member-empty" data-my-races-empty aria-labelledby="my-races-empty-title"><h2 id="my-races-empty-title">${en?'Your races':'Vaši teki'}</h2><p>${en?'Your saved races will appear here.':'Tukaj se bodo prikazali vaši shranjeni teki.'}</p><div class="my-races-empty-actions"><a class="button button-small button-secondary-light" href="${en?'/en/find-races/':'/iskalnik-tekov/'}">${en?'Find a race':'Poiščite tek'}</a><button type="button" class="button button-small button-secondary-light" data-start-past-race>${en?'Add a completed race':'Dodajte opravljen tek'}</button></div></section>`;
  const benefit = (icon: Parameters<typeof renderActionIcon>[0], label: string) =>
    `<li><span class="action-icon">${renderActionIcon(icon)}</span>${label}</li>`;
  return `<section class="my-races-empty" data-my-races-empty aria-labelledby="my-races-empty-title">
    <h2 id="my-races-empty-title">${en ? 'Start your running season' : 'Začnite svojo tekaško sezono'}</h2>
    <p>${en ? 'Save your first race. No account needed.' : 'Shranite svoj prvi tek. Računa ne potrebujete.'}</p>
    <ul>${benefit('calendar', en ? 'Plan upcoming races' : 'Načrtujte prihodnje teke')}${benefit('ticket', en ? 'Keep track of entry deadlines' : 'Spremljajte prijavne roke')}${benefit('cup', en ? 'Record completed races and achievements' : 'Beležite opravljene teke in dosežke')}</ul>
    <div class="my-races-empty-actions">
      <a class="button button-small button-primary" href="${en ? '/en/find-races/' : '/iskalnik-tekov/'}">${en ? 'Find a race' : 'Poiščite tek'}</a>
      <button class="button button-small button-secondary-light" type="button" data-start-past-race>${en ? 'Add a completed race' : 'Dodajte opravljen tek'}</button>
    </div>
  </section>`;
};

export const renderPrimaryActionLinks = (event: Parameters<typeof buildPrimaryActions>[0], language: 'sl' | 'en') => buildPrimaryActions(event, language)
  .map((action) => `<a class="button button-small ${action.kind === 'registration' ? 'my-race-action-registration' : 'button-secondary-light my-race-action-notice race-action-notice'}" href="${escapeHtml(action.url)}" target="_blank" rel="noopener noreferrer"><span class="action-icon">${renderActionIcon(action.kind === 'registration' ? 'registration' : 'notice')}</span> ${escapeHtml(action.label)}</a>`)
  .join('');


export const getExportableUpcomingRaceEvents = (items: ReturnType<typeof resolveSavedRaces>, language: 'sl' | 'en', todayIso?:string): MultiIcsCalendarEventInput[] => {
  const seen = new Set<string>();
  return items
    .filter(item => item.savedRace.status!=='completed'&&item.event&&
      (todayIso?personalUpcomingRace(item,todayIso):item.status==='upcoming'))
    .flatMap(item=>{
      if(!item.event||!item.event.date||!item.event.title||seen.has(item.key))return [];
      const event=item.event, plan=personalRaceCalendar(item,language);
      if(!plan.input)return [];
      seen.add(item.key);
      const stableId=item.key.split(':')[1]||event.id||item.key;
      // Preserve the existing bulk-export UID even if the personal discipline date changes.
      const uid=`${event.year}-${stableId}-${event.date.replace(/-/g,'')}@slovenski-tekaski-koledar`;
      return [{...plan.input,uid,...(!plan.selected?{location:[event.place,event.region].filter(Boolean).join(', ')}:{})}];
    })
    .sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title,language==='en'?'en':'sl-SI'));
};



const renderStatusSelect = (race: SavedRace, language: 'sl' | 'en', todayIso = getTodayIsoInLjubljana(), completionDate = race.date) => {
  const copy = SAVED_RACE_STATUS_COPY[language];
  const id = `status-${race.year}-${race.eventId}`.replace(/[^a-zA-Z0-9_-]/g, '-');
  return `<label class="sr-only" for="${escapeHtml(id)}">${escapeHtml(copy.label)}</label><select id="${escapeHtml(id)}" class="race-status-select" data-my-race-status-select data-race-status-control data-race-status="${race.status}" data-event-id="${escapeHtml(race.eventId)}" data-event-year="${escapeHtml(race.year)}" data-event-date="${escapeHtml(race.date)}" data-event-title="${escapeHtml(race.title)}" data-language="${language}"><option value="">${escapeHtml(copy.empty)}</option>${SAVED_RACE_STATUSES.map((status) => `<option value="${status}"${status === 'completed' && !isCompletionAllowed(completionDate, todayIso) ? ' disabled' : ''}${race.status === status ? ' selected' : ''}>${escapeHtml(SAVED_RACE_STATUS_LABELS[language][status])}</option>`).join('')}</select>`;
};
const statusIcons:Record<SavedRaceStatus,Parameters<typeof renderActionIcon>[0]>={following:'facts',planning:'calendar',registered:'ticket',completed:'confirmed'};
const renderStatusFilters = (counts: Record<SavedRaceStatus, number>, active: MyRacesStatusFilter, total: number, language: 'sl' | 'en') => `<div class="my-races-status-filters" role="group" aria-label="${escapeHtml(SAVED_RACE_STATUS_COPY[language].label)}">${[`<button class="my-races-status-filter" type="button" data-my-races-status-filter="all" aria-pressed="${active === 'all'}">${renderActionIcon('facts')} ${escapeHtml(SAVED_RACE_STATUS_COPY[language].all)} <span data-my-races-status-count="all">${total}</span></button>`, ...SAVED_RACE_STATUSES.map((status) => `<button class="my-races-status-filter" type="button" data-my-races-status-filter="${status}" aria-pressed="${active === status}">${renderActionIcon(statusIcons[status])} ${escapeHtml(SAVED_RACE_STATUS_LABELS[language][status])} <span data-my-races-status-count="${status}">${counts[status]}</span></button>`)].join('')}</div>`;



type DeadlineEvent = Parameters<typeof buildRegistrationDeadlineCalendarInput>[0];
const renderDeadlineCalendarMenu = (input: DeadlineEvent, labels: Labels) => {
  const cal = buildRegistrationDeadlineCalendarInput(input);
  const google = buildGoogleCalendarEventUrl(cal);
  const ics = buildIcsDataUrl(cal);
  const outlook = buildOutlookCalendarEventUrl(cal);
  if (!google && !ics && !outlook) return '';
  return `<details class="deadline-calendar-menu"><summary>${escapeHtml(labels.addDeadline)}</summary><div class="deadline-calendar-actions">${google ? `<a href="${escapeHtml(google)}" target="_blank" rel="noopener">${escapeHtml(labels.google)}</a>` : ''}${ics ? `<a href="${escapeHtml(ics)}" download="${escapeHtml(buildIcsFilename(cal))}">${escapeHtml(labels.apple)}</a>` : ''}${outlook ? `<a href="${escapeHtml(outlook)}" target="_blank" rel="noopener">${escapeHtml(labels.outlook)}</a>` : ''}</div></details>`;
};

const deadlineLabel = (deadline: RegistrationDeadlineView, labels: Labels) => deadline.kind === 'early' ? labels.earlyRegistration : labels.registrationDeadline;
const cardDeadlineLabel = (deadline: RegistrationDeadlineView, language: 'sl' | 'en') => language === 'en' ? (deadline.kind === 'early' ? 'Early entry' : 'Registration') : (deadline.kind === 'early' ? 'Cenejša prijava' : 'Prijava');
const conciseRelative = (deadline: RegistrationDeadlineView, labels: Labels, language: 'sl' | 'en') => deadline.state === 'today' ? labels.today : deadline.state === 'tomorrow' ? labels.tomorrow : language === 'en' ? `in ${deadline.daysRemaining} days` : `čez ${deadline.daysRemaining} dni`;
const cardDeadlineRelative = (deadline: RegistrationDeadlineView, labels: Labels, language: 'sl' | 'en') => deadline.state === 'today' ? labels.today : deadline.state === 'tomorrow' ? labels.tomorrow : language === 'en' ? `${deadline.daysRemaining} days left` : labels.daysLeft.replace('{n}', String(deadline.daysRemaining));

const getActiveCardDeadlines = (event: { date: string; additionalData?: AdditionalEventData | null; verifiedDeadlines?: VerifiedWatchDeadline[] }, todayIso: string) => mergeMyRaceDeadlines(event, todayIso)
  .filter((item) => item.daysRemaining >= 0);

const renderRaceCardDeadlines = (event: { id: string; year: string; title: string; date: string; registrationUrl: string; additionalData?: AdditionalEventData | null; verifiedDeadlines?: VerifiedWatchDeadline[] }, detailUrl: string, labels: Labels, language: 'sl' | 'en', todayIso: string) => {
  const deadlines = getActiveCardDeadlines(event, todayIso);
  if (!deadlines.length) return '';
  return `<section class="my-race-deadlines" data-my-race-deadlines><h4>${escapeHtml(labels.deadlines)}</h4>${deadlines.map((deadline) => {
    const verified = event.verifiedDeadlines?.find(item => item.deadline.date === deadline.date);
    return `<div class="my-race-deadline ${getRegistrationDeadlineCssState(deadline)}" data-my-race-deadline data-deadline-kind="${deadline.kind}"${verified ? ` data-deadline-v2-id="${escapeHtml(verified.deadlineId)}"` : ''}><p>${escapeHtml(verified?.label ?? cardDeadlineLabel(deadline, language))} · ${escapeHtml(formatDeadlineDateAfterUntil(deadline.date, language))} · ${escapeHtml(cardDeadlineRelative(deadline, labels, language))}</p>${verified ? `<a href="${escapeHtml(verified.source)}" target="_blank" rel="noopener noreferrer" data-deadline-v2-source>${language === 'en' ? 'Official source' : 'Uradno dokazilo'}</a>` : ''}${renderDeadlineCalendarMenu({ eventId: event.id, eventYear: event.year, eventTitle: event.title, deadlineKind: deadline.kind, deadlineDate: deadline.date, detailUrl, registrationUrl: event.registrationUrl, language }, labels)}</div>`;
  }).join('')}</section>`;
};

const renderRaceCalendarMenu = (item: PlanItem, location: string, labels: Labels, language: 'sl' | 'en', guidedChoice: 'inside' | 'outside' | 'omit'='inside') => {
  const event=item.event!;
  const plan=personalRaceCalendar(item,language,location);
  const linksFor=(input?:CalendarEventLinkInput)=>({google:input?buildGoogleCalendarEventUrl(input):'',ics:input?buildIcsDataUrl(input):'',filename:input?buildIcsFilename(input):'',outlook:input?buildOutlookCalendarEventUrl(input):''});
  const links=linksFor(plan.input);
  const en=language==='en';
  const baseDay=formatDate(event.date,language);
  const only=plan.choices.length===1?plan.choices[0].calendar:undefined;
  const equivalent=only&&plan.generic&&only.date===plan.generic.date&&only.startTime&&only.startTime===plan.generic.startTime&&only.location===plan.generic.location;
  const choices=equivalent&&!item.savedRace.raceDayChoice?[]:plan.choices;
  const options=(choices.length||plan.unresolved&&plan.matches&&plan.generic)?[{key:'none',label:baseDay+(en?' · event start day':' · prvi dan prireditve'),...linksFor(plan.generic)},...choices.map(choice=>({
    key:choice.key,label:choice.label+' · '+(choice.day?formatDate(choice.day,language)+' · '+(choice.time||(en?'all day – time not confirmed':'cel dan – ura ni potrjena')):(en?'Date not confirmed':'Datum ni potrjen')),...linksFor(choice.calendar)
  }))]:[];
  const selectedKey=plan.selected?.key??(plan.unresolved?'stale':'none');
  const staleOption=plan.unresolved&&!plan.selected&&options.length?`<option value="stale" disabled selected>${en?'Previous selection no longer confirmed':'Prejšnja izbira ni več potrjena'}</option>`:'';
  const optionHtml=options.length?`<label class="mr-calendar-choice">${en?'Your discipline (saved to plan)':'Vaša disciplina (shrani se v načrt)'}<select data-mr-calendar-choice data-calendar-race-key="${escapeHtml(item.key)}">${options.map((option,i)=>`<option value="${i}" data-choice-key="${escapeHtml(option.key)}" data-google="${escapeHtml(option.google)}" data-ics="${escapeHtml(option.ics)}" data-filename="${escapeHtml(option.filename)}" data-outlook="${escapeHtml(option.outlook)}"${option.key===selectedKey?' selected':''}>${escapeHtml(option.label)}</option>`).join('')}${staleOption}</select></label>`:'';
  if(!plan.generic&&!options.length)return '';
  const message=plan.unresolved?(!plan.matches?(en?'The saved race edition has changed or is ambiguous. Verify the current race first.':'Shranjena izvedba je spremenjena ali nejasna. Najprej preverite aktualni tek.'):(en?'The selected date is not confirmed. Choose a verified discipline or the event start day.':'Datum izbrane discipline ni potrjen. Izberite potrjeno disciplino ali prvi dan prireditve.')):options.length?(en?'The choice also updates your saved plan.':'Izbira velja tudi za vaš shranjeni načrt.'):'';
  const link=(type:'google'|'ics'|'outlook',label:string)=>`<a data-mr-calendar-type="${type}"${links[type]?` href="${escapeHtml(links[type])}"`:' hidden'}${type==='ics'?` download="${escapeHtml(links.filename)}"`:' target="_blank" rel="noopener"'}>${escapeHtml(label)}</a>`;
  return `<details class="race-calendar-menu" data-race-calendar-menu data-my-races-disclosure="calendar-${escapeHtml(item.key)}"><summary><span class="action-icon">${renderActionIcon('calendar')}</span> ${escapeHtml(labels.addRace)}</summary><div class="race-calendar-actions" data-race-calendar-actions>${guidedChoice==='omit'?'':optionHtml}<p class="mr-calendar-feedback" role="status" data-mr-calendar-feedback${message?'':' hidden'}>${escapeHtml(message)}</p>${link('google',labels.google)}${link('ics',labels.apple)}${link('outlook',labels.outlook)}</div></details>`;
};



const getRaceCardId = (key: string) => `my-race-${key.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
const renderNextStepSummary = (items: ReturnType<typeof getUpcomingSavedRaceDeadlines>, races: ReturnType<typeof resolveSavedRaces>, labels: Labels, language: 'sl' | 'en') => {
  const item = items[0];
  const deadline = item ? (() => {
    const verified = item.event.verifiedDeadlines?.find(candidate => candidate.deadline.date === item.deadline.date);
    const copy = `${escapeHtml(verified?.label ?? deadlineLabel(item.deadline, labels))} ${escapeHtml(formatDeadlineDateAfterUntil(item.deadline.date, language))} · ${escapeHtml(conciseRelative(item.deadline, labels, language))}`;
    return `<div class="next-registration-deadline" data-next-registration-deadline><p class="next-registration-deadline-title"><span class="action-icon" aria-hidden="true">${renderActionIcon('calendar')}</span> ${escapeHtml(labels.nextDeadline)}</p>${`<p class="next-registration-deadline-race"><a href="${escapeHtml(getSavedRaceDetailPath(item.event, language))}">${escapeHtml(item.event.title)}</a></p>`}<p class="next-registration-deadline-copy">${copy}</p>${`<a class="next-registration-deadline-jump" href="#${escapeHtml(getRaceCardId(item.key))}">${escapeHtml(labels.viewRace)}</a>`}</div>`;
  })() : '';
  const changes = races.filter(({ event, savedRace, ambiguousMasterIdentity }) =>
    event && !ambiguousMasterIdentity && savedRace.title === event.title && savedRace.date !== event.date);
  const recentChange = changes[0];
  const changedRace = recentChange?.event;
  const changed = changedRace && recentChange ? `<section class="next-race-step" data-my-races-date-change>
    <a href="#${escapeHtml(getRaceCardId(recentChange.key))}">
      <span class="action-icon" aria-hidden="true">${renderActionIcon('calendar')}</span>
      <span class="next-race-label">${language === 'sl' ? 'Spremenjen datum' : 'Race date changed'}</span>
      <strong>${escapeHtml(changedRace.title)}</strong>
      <span><del>${escapeHtml(formatDate(recentChange.savedRace.date, language))}</del> <span aria-hidden="true">→</span>
      <time datetime="${escapeHtml(changedRace.date)}">${escapeHtml(formatDate(changedRace.date, language))}</time></span>
    </a>
  </section>` : '';
  return changed || deadline ? `<div class="my-races-overview">${deadline}${changed}</div>` : '';
};

export const renderRaceWatch = (watch: RaceWatchResult, savedCount: number, language: 'sl' | 'en', loading = false, todayIso = getTodayIsoInLjubljana()) => {
  if (!savedCount) return '';
  const en = language === 'en';
  const copy = en
    ? { title: 'Updates to my races', visit: 'Checked when you visit this page; races are not monitored continuously.', loading: 'Checking available updates …', unavailable: 'Some updates cannot currently be verified.', unresolved: 'Some updates could not be matched reliably to your saved races.', bounded: `The calendar returns up to ${RACE_WATCH_RECENT_LIMIT} updates. Older changes may be missing.`, empty: 'There are no recent updates in the available summary.', deadlines: 'Verified upcoming deadlines in your plan', coverage: 'Only deadlines safely matched to saved races are shown.', new: 'New in the calendar', confirmed: 'Race confirmed in the calendar', updated: 'Race details have been updated' }
    : { title: 'Novosti pri mojih tekih', visit: 'Podatke preverimo ob obisku strani; tekov ne spremljamo neprekinjeno.', loading: 'Preverjamo razpoložljive novosti …', unavailable: 'Nekaterih novosti trenutno ni mogoče preveriti.', unresolved: 'Nekaterih novosti ni bilo mogoče zanesljivo povezati s shranjenimi teki.', bounded: `Koledar vrne največ ${RACE_WATCH_RECENT_LIMIT} posodobitev. Starejše spremembe lahko manjkajo.`, empty: 'V razpoložljivem povzetku ni novejših posodobitev.', deadlines: 'Preverjeni bližajoči se roki v načrtu', coverage: 'Prikazani so le roki, varno povezani s shranjenimi teki.', new: 'Nov tek v koledarju', confirmed: 'Tek je potrjen v koledarju', updated: 'Podatki teka so bili posodobljeni' };
  const links = [...new Map(watch.deadlines.map(item => [item.key, item])).values()];
  const year2027 = watch.calendar2027Deadlines;
  const year2027Note = en ? 'For 2027, these calendar deadlines are informational; check the organizer\'s terms before registering.' : 'Za leto 2027 so to informativni roki iz koledarja; pred prijavo preverite razpis organizatorja.';
  if (year2027.length) copy.coverage = `${copy.coverage} ${year2027Note}`;
  const cutoff = new Date(Date.parse(`${todayIso}T00:00:00Z`) - 14 * 86400000).toISOString().slice(0, 10);
  const recent = watch.updates.filter(item => item.date >= cutoff && item.date <= todayIso);
  const older = watch.updates.filter(item => item.date < cutoff);
  const renderUpdates = (updates: RaceWatchResult['updates']) => updates.length ? `<ul class="race-watch-updates">${updates.map(item => `<li data-watch-update="${item.type}"><a href="${escapeHtml(getSavedRaceDetailPath(item.event, language))}">${escapeHtml(item.event.title)}</a><span>${(guidedMyRaces()&&item.type==='UPDATED'?(item.publicSummary&&!en?escapeHtml(item.publicSummary):(en?'Calendar update · details unavailable':'Posodobitev koledarja · podrobnost ni na voljo')):copy[item.type.toLowerCase() as 'new' | 'confirmed' | 'updated'])} · <time datetime="${item.date}">${escapeHtml(formatDate(item.date, language))}</time></span></li>`).join('')}</ul>` : '';
  const unavailable = !watch.recentAvailable || watch.masterUnavailable || watch.deadlineStatus === 'unavailable' || !watch.calendar2027Available;
  const olderUpdates = older.length ? `<details data-my-races-disclosure="older-updates"><summary>${en ? 'Earlier updates' : 'Starejše posodobitve'} (${older.length})</summary>${renderUpdates(older)}</details>` : '';
  return `<section class="race-watch${recent.length ? ' has-recent-updates' : ''}" aria-labelledby="race-watch-title" data-race-watch>
    <h2 id="race-watch-title">${copy.title}</h2>
    ${loading ? `<p class="muted-note" role="status">${copy.loading}</p>` : ''}
    ${!loading && (unavailable || watch.unresolved) ? `<p class="muted-note" data-race-watch-unavailable>${unavailable ? copy.unavailable : ''}${unavailable && watch.unresolved ? ' ' : ''}${watch.unresolved ? copy.unresolved : ''}</p>` : ''}
    ${renderUpdates(recent.slice(0,2))}${recent.length>2 ? `<details data-my-races-disclosure="more-recent"><summary>${en?'More recent updates':'Več novosti'} (${recent.length-2})</summary>${renderUpdates(recent.slice(2))}</details>` : ''}${olderUpdates}
    <details data-my-races-disclosure="coverage"><summary>${en ? 'What we check' : 'Kaj preverjamo'}</summary>
      <p class="muted-note">${copy.visit}</p>${watch.period ? `<p class="muted-note">${en ? 'Calendar summary' : 'Povzetek koledarja'}: ${escapeHtml(formatDate(watch.period.from, language))} – ${escapeHtml(formatDate(watch.period.to, language))}.${watch.recentAvailable && !watch.recentComplete ? ` ${copy.bounded}` : ''}</p>` : ''}
      ${!recent.length && !loading && !unavailable && !watch.unresolved ? `<p>${copy.empty}</p>` : ''}
      ${links.length ? `<p data-watch-deadlines>${copy.deadlines}: ${links.map(item => `<a href="${escapeHtml(getSavedRaceDetailPath(item.event, language))}">${escapeHtml(item.event.title)}</a>`).join(', ')}.</p>` : ''}${year2027.length ? `<ul class="race-watch-updates" data-watch-deadlines-2027>${year2027.map(item => `<li data-watch-deadline-2027><a href="${escapeHtml(getSavedRaceDetailPath(item.event, language))}">${escapeHtml(item.event.title)}</a><span>${escapeHtml(item.label)} · <time datetime="${item.deadline.date}">${escapeHtml(formatDate(item.deadline.date, language))}</time> · ${escapeHtml(conciseRelative(item.deadline, LABELS[language], language))}</span></li>`).join('')}</ul>` : ''}<p class="muted-note">${copy.coverage}</p>
    </details>
  </section>`;
};

const renderGuidedWatch = (watch:RaceWatchResult,savedCount:number,language:Language,loading:boolean,todayIso:string)=>{
  if(!savedCount||loading)return '';
  const en=language==='en', updates=watch.updates.filter(u=>u.type==='UPDATED');
  const html=renderRaceWatch({...watch,updates},savedCount,language,false,todayIso);
  if(updates.length)return html;
  const incomplete=!watch.recentAvailable||watch.masterUnavailable||watch.deadlineStatus==='unavailable'||!watch.calendar2027Available||watch.unresolved;
  return incomplete?'<details class="mg-watch-quiet" data-my-races-disclosure="watch"><summary>'+(en?'Update check unavailable':'Preverjanje novosti ni popolno')+'</summary>'+html+'</details>':'';
};
const renderExportToolbar = (showAll: boolean, showRegistered: boolean, labels: Labels,skipped=0,language:Language='sl') => {
  if (!showAll && !showRegistered && !skipped) return '';
  return `<div class="my-races-toolbar">
    ${showAll ? `<div><button class="button button-small button-secondary-light" type="button" data-download-upcoming-races-ics><span class="action-icon">${renderActionIcon('calendar')}</span> ${escapeHtml(labels.downloadAll)}</button><p>${escapeHtml(labels.downloadAllNote)}</p></div>` : ''}
    ${showRegistered ? `<div><button class="button button-secondary-light" type="button" data-download-registered-races-ics aria-describedby="registered-races-ics-note">${escapeHtml(labels.downloadRegistered)}</button><p id="registered-races-ics-note">${escapeHtml(labels.downloadRegisteredNote)}</p></div>` : ''}
    ${skipped?`<p class="notice warning" data-calendar-export-omitted>${language==='en'?'Skipped races without a confirmed personal date: ':'Izpuščeni teki brez potrjenega osebnega datuma: '}${skipped}</p>`:''}
    <p class="notice warning" data-calendar-export-status aria-live="polite" hidden></p>
  </div>`;
};

const renderShareToolbar = (count: number, language: 'sl' | 'en') => count >= 2
  ? `<div class="my-races-share-toolbar"><button class="button button-small button-secondary-light" type="button" data-share-my-races><span class="action-icon">${renderActionIcon('share')}</span> ${language === 'en' ? 'Share my selection' : 'Delite moj izbor'}</button><p class="muted-note">${language === 'en' ? 'Only public races are shared, never your personal statuses.' : 'Delijo se le javni teki, brez osebnih statusov.'}${count > MAX_SHARED_RACES ? ` ${language === 'en' ? `The next ${MAX_SHARED_RACES} of ${count} races are included.` : `Vključenih je prvih ${MAX_SHARED_RACES} od ${count} tekov.`}` : ''}</p><div data-my-races-share-status class="my-races-share-status" role="status" aria-live="polite" hidden></div></div>`
  : '';

const shareMyRacesSelection = async (entries: SharedRaceSelectionEntry[], language: 'sl' | 'en', status: HTMLElement | null) => {
  const token = encodeSharedRaceSelection(entries);
  if (!token) return;
  const url = new URL(language === 'en' ? '/en/race-selection/' : '/izbor-tekov/', window.location.origin);
  url.hash = `s=${token}`; // The fragment is not sent to servers or analytics.
  const link = url.href;
  const setStatus = (message: string) => { if (status) { status.textContent = message; status.hidden = false; } };
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: language === 'en' ? 'My race selection' : 'Moj izbor tekov', url: link });
      trackStkEvent({ event_type: 'share_clicked', action_type: 'shared_selection', results_count: entries.length, placement: 'my_races', language });
      if (status) { status.textContent = ''; status.hidden = true; }
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
    }
  }
  try {
    if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
    await navigator.clipboard.writeText(link);
    setStatus(language === 'en' ? 'Selection link copied.' : 'Povezava do izbora je kopirana.');
    trackStkEvent({ event_type: 'copy_clicked', action_type: 'shared_selection', results_count: entries.length, placement: 'my_races', language });
  } catch {
    if (!status) return;
    status.textContent = language === 'en' ? 'Copy this link:' : 'Kopirajte to povezavo:';
    const input = document.createElement('input');
    input.type = 'text'; input.readOnly = true; input.value = link;
    input.setAttribute('aria-label', language === 'en' ? 'Selection link' : 'Povezava do izbora');
    status.appendChild(input); status.hidden = false; input.focus(); input.select();
  }
};

const downloadUpcomingRacesIcs = (events: MultiIcsCalendarEventInput[], labels: Labels, filename: string, status: HTMLElement | null, trackBulkExport = false) => {
  if (!events.length) return;
  try {
    const ics = buildIcsCalendar({ events, language: events[0]?.language ?? 'sl' });
    if (!ics) throw new Error('Empty calendar');
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    if (status) { status.textContent = ''; status.hidden = true; }
    if (trackBulkExport) trackStkEvent({ event_type: 'my_races_bulk_ics_exported', results_count: events.length, calendar_type: 'ics', placement: 'my_races' });
  } catch {
    if (status) { status.textContent = labels.calendarError; status.hidden = false; }
  }
};

const renderFallback = (race: SavedRace, labels: Labels, language: 'sl' | 'en', identityConflict=false) => {
 const warning=identityConflict?'<p role="status">'+(language==='en'?'This saved race no longer matches the calendar. Your original record is preserved.':'Shranjeni tek se ne ujema več s koledarjem. Izvirni zapis je ohranjen.')+'</p>':'';

 if(isRunnerAccount()){
 const en=language==='en';
 const metrics=race.status==='completed'?`<div class="mr-card-personal-metrics">${race.completedKm!==undefined?`<div><strong>${escapeHtml(formatMyRaceKm(race.completedKm,language))}</strong><small>${en?'Distance':'Razdalja'}</small></div>`:''}${race.completedTimeSeconds!==undefined?`<div><strong>${escapeHtml(formatCompletedTime(race.completedTimeSeconds))}</strong><small>${en?'Personal time':'Osebni čas'}</small></div>`:''}</div>`:'';
 return `<article class="my-race-card is-muted mr-personal-race-card${race.status==='completed'?' is-completed':''}" data-key="${escapeHtml(getSavedRaceKey(race))}"><div class="my-race-overview"><div class="mr-card-visual"><img class="mr-card-fallback" src="/stk-icon-192.png" alt="" width="96" height="96"><p class="my-race-date">${escapeHtml(formatDate(race.date,language)||race.year)}</p></div><div class="my-race-main"><h3>${escapeHtml(race.title||labels.unresolved)}</h3><p>${en?'Saved reference':'Shranjena referenca'}</p>${metrics}${warning}</div><div class="my-race-card-status">${renderStatusSelect(race,language)}</div></div><div class="my-race-actions-secondary"><button class="my-race-remove" type="button" aria-label="${escapeHtml(`${labels.remove}: ${race.title || labels.unresolved}`)}" data-remove-saved-race data-event-id="${escapeHtml(race.eventId)}" data-event-year="${escapeHtml(race.year)}" data-event-title="${escapeHtml(race.title || labels.unresolved)}" data-event-date="${escapeHtml(race.date)}">${escapeHtml(labels.remove)}</button></div></article>`;
 }
 return `<article class="my-race-card is-muted${race.status === 'completed' ? ' is-completed' : ''}" data-key="${escapeHtml(getSavedRaceKey(race))}"><div class="my-race-overview"><div class="my-race-main"><h3>${escapeHtml(race.title || labels.unresolved)}</h3><p>${escapeHtml(formatDate(race.date, language) || race.year)}</p>${warning}</div><div class="my-race-card-status">${renderStatusSelect(race, language)}</div></div><div class="my-race-actions-secondary"><button class="my-race-remove" type="button" aria-label="${escapeHtml(`${labels.remove}: ${race.title || labels.unresolved}`)}" data-remove-saved-race data-event-id="${escapeHtml(race.eventId)}" data-event-year="${escapeHtml(race.year)}" data-event-title="${escapeHtml(race.title || labels.unresolved)}" data-event-date="${escapeHtml(race.date)}">${escapeHtml(labels.remove)}</button></div></article>`;
};

const renderCompletedDistanceEditor = (item: ReturnType<typeof resolveSavedRaces>[number], language: Language, todayIso: string, compact=false, shortSummary=false) => {
  const en = language === 'en';
  const recorded = item.savedRace.completedKm;
  const published = getVerifiedCompletedEvent(item, todayIso)?.distances;
  const automatic = recorded === undefined ? getPublishedCompletionKm(item, todayIso) : undefined;
  const suggestion = recorded === undefined ? automatic ?? inferCompletedRaceKm(item.savedRace, published) : undefined;
  const label = recorded !== undefined ? (compact||shortSummary)?(en?'Edit distance':'Uredite razdaljo'):`${formatMyRaceKm(recorded, language)} · ${en ? 'Edit' : 'Uredite'}`
    : automatic !== undefined ? `${formatMyRaceKm(automatic, language)} · ${en ? 'From race profile' : 'S profila teka'}`
    : suggestion !== undefined ? (en ? `Confirm ${formatMyRaceKm(suggestion, language)}` : `Potrdite ${formatMyRaceKm(suggestion, language)}`)
    : en ? 'Record distance' : 'Vpišite pretečeno razdaljo';
  const form=`<form data-completed-distance data-distance-key="${escapeHtml(item.key)}"><label>${en ? 'Completed distance (km)' : 'Pretečena razdalja (km)'}<input type="number" name="km" min="0.01" max="1000" step="0.01" inputmode="decimal" value="${recorded ?? suggestion ?? ''}"></label><button type="submit" class="button button-small">${en ? 'Save' : 'Shranite'}</button><p role="status" data-completed-distance-feedback></p></form>`;
  return compact?form:`<details class="mr-completed-distance"><summary>${escapeHtml(label)}</summary>${form}</details>`;
};

type PlanItem = ReturnType<typeof resolveSavedRaces>[number] & { thumbnail?: string };


const guidedDetailPath=(path:string,year:string,view:'plan'|'season'='plan')=>path+(path.includes('?')?'&':'?')+'guided=1&from_'+view+'='+year;
const renderGuidedEvent=(item:PlanItem,labels:Labels,language:Language,todayIso:string,isNext:boolean)=>{
  if(!item.event)return renderFallback(item.savedRace,labels,language,item.ambiguousMasterIdentity);
  const event=item.event, en=language==='en', status=item.savedRace.status, completed=status==='completed';
  const detail=guidedDetailPath(getSavedRaceDetailPath(event,language),event.year);
  const personal=personalRaceCalendar(item,language), date=personal.selected?.day||event.date;
  const upcoming=personalUpcomingRace(item,todayIso), raceDay=upcoming&&status==='registered'&&raceDayEligible(item,todayIso);
  const distances=personal.selected?.distance??item.savedRace.plannedKm;
  const kmList=[...new Set(parseRaceDistancesKm(event.distances))].sort((a,b)=>a-b);
  const distance=distances!==undefined?formatMyRaceKm(distances,language):kmList.length>3?formatMyRaceKm(kmList[0],language).replace(/ km$/,'')+'–'+formatMyRaceKm(kmList[kmList.length-1],language)+' · '+kmList.length+' '+(en?'distances':'razdalj'):formatRaceDistances(event.distances,language);
  const when=personal.unresolved&&!completed?(en?'Discipline date not confirmed':'Datum discipline ni potrjen'):(!completed&&personal.multiDay&&!personal.selected?(en?'Event starts: ':'Začetek prireditve: '):'')+formatDate(date,language);
  const location=[event.place,event.region].filter(Boolean).join(' · ');
  const near=upcoming&&status!=='registered'&&getActiveCardDeadlines(event,todayIso).some(d=>d.daysRemaining<=14);
  const actionableDeadline=upcoming&&status!=='registered'&&(status==='planning'||near);
  const registration=buildPrimaryActions(event,language).find(a=>a.kind==='registration');
  const around=racePlannerPath(item.savedRace,language,todayIso);
  const statusControl=renderStatusSelect({...item.savedRace,date:event.date,title:event.title},language,todayIso,personal.unresolved?'':date);
  const directCourse=upcoming&&(status==='planning'||status==='registered')&&personal.choices.length>1;
  const choose=directCourse&&!personal.selected;
  const courseSelect=directCourse?'<label class="mg-personal-course">'+(en?'Your discipline':'Vaša disciplina')+'<select data-guided-course><option value="" disabled'+(!personal.selected?' selected':'')+'>'+(en?'Choose discipline':'Izberite disciplino')+'</option>'+personal.choices.map(c=>'<option value="'+escapeHtml(c.key)+'"'+(personal.selected?.key===c.key?' selected':'')+'>'+escapeHtml(c.label+(c.day?' · '+formatDate(c.day,language):' · '+(en?'date not confirmed':'datum ni potrjen')) )+'</option>').join('')+'</select></label>':'';

  const primary=completed?'' : !upcoming&&isCompletionAllowed(date,todayIso)&&!personal.unresolved?'<button class="button button-primary" type="button" data-mark-completed data-event-id="'+escapeHtml(item.savedRace.eventId)+'" data-event-year="'+escapeHtml(item.savedRace.year)+'">'+(en?'Mark as completed':'Označite kot opravljeno')+'</button>':
    status==='following'&&upcoming?'<button class="button button-primary" type="button" data-guided-plan-race>'+ (en?'Add to plan':'Dodajte v načrt')+'</button>':
    choose?'':
    status==='planning'&&upcoming&&registration?'<a class="button button-primary my-race-action-registration" href="'+escapeHtml(registration.url)+'" target="_blank" rel="noopener noreferrer">'+(en?'Registration':'Prijava')+'</a>':'';
  const official=completed&&raceDayEditionMatches(item)?renderOfficialResults(event,language,'my_races',todayIso):'';
  const edits=completed?'<details class="mg-card-tools" data-my-races-disclosure="edit-'+escapeHtml(item.key)+'"><summary>'+(en?'Edit achievement':'Uredite dosežek')+'</summary>'+renderCompletedDistanceEditor(item,language,todayIso)+renderCompletedTimeEditor(item,language,isRunnerAccount())+'</details>':'';
  const calendar=completed?'':renderRaceCalendarMenu(item,location,labels,language,raceDay||directCourse?'omit':'inside');
  const source=buildPrimaryActions(event,language).filter(a=>a.kind!=='registration').map(a=>'<a href="'+escapeHtml(a.url)+'" target="_blank" rel="noopener noreferrer">'+escapeHtml(a.label)+'</a>').join('');
  const secondary=completed?'':(registration&&(!primary.includes('my-race-action-registration'))?'<a href="'+escapeHtml(registration.url)+'" target="_blank" rel="noopener noreferrer">'+(en?'Registration':'Prijava')+'</a>':'')+(around?'<a class="my-race-plan-around" href="'+escapeHtml(around+'&guided=1')+'">'+(en?'Plan around this race':'Načrtujte okoli tega teka')+'</a>':'')+source;
  const image=item.thumbnail||'<img class="mr-card-fallback" src="/stk-icon-192.png" alt="" width="96" height="96">';
  const completedSummary=completed?[item.savedRace.completedKm!==undefined?formatMyRaceKm(item.savedRace.completedKm,language):getPublishedCompletionKm(item,todayIso)!==undefined?formatMyRaceKm(getPublishedCompletionKm(item,todayIso)!,language):'',item.savedRace.completedTimeSeconds!==undefined?formatCompletedTime(item.savedRace.completedTimeSeconds):''].filter(Boolean).join(' · '):'';
  return '<article id="'+escapeHtml(getRaceCardId(item.key))+'" class="my-race-card mg-race-card'+(isNext?' is-next mg-featured-race':'')+(completed?' is-completed':'')+'" data-key="'+escapeHtml(item.key)+'" data-analytics-placement="my_races" data-analytics-event-id="'+escapeHtml(event.id)+'" data-analytics-event-name="'+escapeHtml(event.title)+'" data-analytics-event-date="'+escapeHtml(event.date)+'" data-analytics-event-year="'+escapeHtml(event.year)+'"'+(isNext?' data-next-race="true" data-next-race-step':'')+'><div class="mg-race-visual">'+image+'<div class="mg-race-copy">'+(isNext?'<span class="mg-race-kicker">'+(status==='following'?(en?'Saved race':'Shranjeni tek'):(en?'Your next race':'Vaš naslednji tek'))+'</span>':'')+(item.savedRace.seasonGoal?'<span class="mg-race-goal">'+(en?'Main race':'Glavni tek')+'</span>':'')+'<h3><a href="'+escapeHtml(detail)+'">'+escapeHtml(event.title)+'</a></h3><p>'+escapeHtml(when+' · '+location)+'</p>'+((completed?completedSummary:distance)?'<p class="mg-race-distance">'+escapeHtml(completed?completedSummary:distance)+'</p>':'')+'</div></div><div class="mg-race-body"><div class="mg-race-status">'+(status==='following'?'<span>'+(en?'Not yet planned':'Še ni v načrtu')+'</span>':'')+''+statusControl+'</div>'+courseSelect+ (actionableDeadline?renderRaceCardDeadlines(event,detail,labels,language,todayIso):'')+'<div class="mg-race-primary">'+primary+'<a class="mg-race-detail" href="'+escapeHtml(detail)+'">'+(en?'Race details':'Podrobnosti teka')+' →</a></div>'+ (raceDay?'<details class="mg-race-day" data-my-races-disclosure="day-'+escapeHtml(item.key)+'"><summary id="'+(isNext?'race-day':'race-day-'+escapeHtml(item.key))+'">'+(en?'Race day · start and arrival':'Dan tekme · štart in prihod')+'</summary>'+renderRaceDayPanel(item,language,todayIso,directCourse)+'</details>':'')+official+(completed?completedFeedbackLink(getVerifiedCompletedEvent(item,todayIso),language,detail,escapeHtml):'')+edits+'<details class="mg-card-tools" data-my-races-disclosure="actions-'+escapeHtml(item.key)+'"><summary>'+(en?'More options':'Več možnosti')+'</summary><div class="mg-card-tools-content">'+calendar+secondary+'<button class="my-race-remove" type="button" aria-label="'+escapeHtml(labels.remove+': '+event.title)+'" data-remove-saved-race data-event-id="'+escapeHtml(item.savedRace.eventId)+'" data-event-year="'+escapeHtml(item.savedRace.year)+'" data-event-title="'+escapeHtml(event.title)+'" data-event-date="'+escapeHtml(event.date)+'">'+escapeHtml(labels.remove)+'</button></div></details></div></article>';
};

const renderEvent = (item: PlanItem, labels: Labels, language: 'sl' | 'en', todayIso: string, isNext = false) => {
  if(guidedMyRaces())return renderGuidedEvent(item,labels,language,todayIso,isNext);
  if (!item.event) return renderFallback(item.savedRace, labels, language,item.ambiguousMasterIdentity);
  const event = item.event;
  const location = [event.place, event.region].filter(Boolean).join(', ');
  const detailPath = getSavedRaceDetailPath(event, language);
  const { plannedKm, seasonGoal } = item.savedRace;
  const goalBadge = seasonGoal && item.savedRace.status !== 'completed' ? `<span class="sp-goal" data-season-goal><span aria-hidden="true">★</span> ${language === 'en' ? 'Goal race' : 'Glavni tek'}</span>` : '';
  const planBadges = item.savedRace.status === 'completed' || (!seasonGoal && !plannedKm) ? '' :
    `<div class="mr-plan-badges">${plannedKm ? `<span class="mr-plan-km" data-planned-distance>${new Intl.NumberFormat(language === 'en' ? 'en-GB' : 'sl-SI', {maximumFractionDigits:2}).format(plannedKm)} km</span>` : ''}</div>`;

  const completed = item.savedRace.status === 'completed';
  const actions = buildPrimaryActions(event, language);
  const registration = actions.filter((action) => action.kind === 'registration');
  const notices = actions.filter((action) => action.kind === 'notice');
  const isArchive = getEventDatePhase(event.date, todayIso) === 'past';
  const raceDay = isNext && raceDayEligible(item,todayIso);
  const raceDayPanel = raceDay ? renderRaceDayPanel(item,language,todayIso) : '';
  const personalDate=personalRaceCalendar(item,language);
  const selectedDay = !completed ? personalDate.selected?.day : undefined;
  const canEditCompleted=completed&&isCompletionAllowed(item.savedRace.date,todayIso);
  const completedResults=canEditCompleted&&raceDayEditionMatches(item)?renderOfficialResults(event,language,'my_races',todayIso):'';
  const compactCompleted=isRunnerAccount()&&!raceDay&&canEditCompleted;
  const completedTools=canEditCompleted?completedResults+renderCompletedTimeEditor(item,language,isRunnerAccount()):'';
  const personalCompletedTools=compactCompleted?`${completedResults}<details class="mr-card-edit" data-my-races-disclosure="edit-${escapeHtml(item.key)}"><summary>${language==='en'?'Edit achievement':'Uredite dosežek'}</summary><div class="mr-card-edit-fields">${renderCompletedDistanceEditor(item,language,todayIso,true)}${renderCompletedTimeEditor(item,language,true,true)}</div></details>`:'';
  const renderActions = (items: typeof actions) => items.map((action) => `<a class="button button-small ${action.kind === 'registration' ? `my-race-action-registration${isArchive ? ' button-secondary-light is-archive-action' : ''}` : `button-secondary-light my-race-action-notice${isArchive ? '' : ' race-action-notice'}`}" href="${escapeHtml(action.url)}" target="_blank" rel="noopener noreferrer"><span class="action-icon">${renderActionIcon(action.kind === 'registration' ? 'registration' : 'notice')}</span> ${escapeHtml(action.label)}</a>`).join('');
  const aroundPath = !completed && item.savedRace.date === event.date ? racePlannerPath(item.savedRace, language, todayIso) : null;
  const aroundLink = aroundPath ? `<a class="button button-small button-secondary-light my-race-plan-around" href="${escapeHtml(aroundPath)}">${language==='en'?'Plan around this race':'Načrtujte okoli tega teka'}</a>` : '';
  const personalCard=isRunnerAccount()&&!raceDay;
  const dateMarkup=`<p class="my-race-date"><span class="action-icon">${renderActionIcon('calendar')}</span>${escapeHtml(!completed&&personalDate.unresolved?(language==='en'?'Discipline date not confirmed':'Datum discipline ni potrjen'):formatDate(selectedDay || event.date, language))}</p>`;
  const visual=personalCard?`<div class="mr-card-visual">${item.thumbnail||'<img class="mr-card-fallback" src="/stk-icon-192.png" alt="" width="96" height="96">'}${dateMarkup}</div>`:dateMarkup;
  return `<article id="${escapeHtml(getRaceCardId(item.key))}" class="my-race-card${personalCard?' mr-personal-race-card':''}${isNext ? ' is-next' : ''}${raceDay ? ' is-race-day' : ''}${item.savedRace.status === 'completed' ? ' is-completed' : ''}" data-key="${escapeHtml(item.key)}" data-analytics-placement="my_races" data-analytics-event-id="${escapeHtml(event.id)}" data-analytics-event-name="${escapeHtml(event.title)}" data-analytics-event-date="${escapeHtml(event.date)}" data-analytics-event-year="${escapeHtml(event.year)}"${isNext ? ` data-next-race="true" data-next-race-step aria-label="${escapeHtml(`${labels.nextRace} · ${event.title}`)}"` : ''}>${raceDay ? `<div class="rd-hero" id="race-day" tabindex="-1">${item.thumbnail ?? ''}` : ''}${isNext ? `<span class="mr-next-label"><span class="action-icon">${renderActionIcon('calendar')}</span>${raceDay ? (language==='en'?'Race day':'Dan tekme') : escapeHtml(labels.nextRace)}</span>` : ''}<div class="my-race-overview">${visual}<div class="my-race-main race-place-heading"><div><h3><a href="${escapeHtml(detailPath)}">${escapeHtml(event.title)}</a>${goalBadge}</h3><p class="my-race-location"><span class="action-icon">${renderActionIcon('location')}</span>${escapeHtml(location)}</p>${planBadges}${personalCard&&completed?`<div class="mr-card-personal-metrics">${item.savedRace.completedKm!==undefined||getPublishedCompletionKm(item,todayIso)!==undefined?`<div><strong>${escapeHtml(formatMyRaceKm(item.savedRace.completedKm??getPublishedCompletionKm(item,todayIso)!,language))}</strong><small>${language==='en'?'Distance':'Razdalja'}</small></div>`:''}${item.savedRace.completedTimeSeconds!==undefined?`<div><strong>${escapeHtml(formatCompletedTime(item.savedRace.completedTimeSeconds))}</strong><small>${language==='en'?'Personal time':'Osebni čas'}</small></div>`:''}</div>`:''}</div>${raceDay || personalCard ? '' : item.thumbnail ?? ''}</div><div class="my-race-card-status">${renderStatusSelect({ ...item.savedRace, date: event.date, title: event.title }, language, todayIso, !completed&&personalDate.unresolved?'':selectedDay || event.date)}</div></div>${raceDay ? '</div>' : ''}${raceDayPanel}${aroundLink}${renderRaceCardDeadlines(event, detailPath, labels, language, todayIso)}${isCompletionAllowed(selectedDay || event.date, todayIso) && !personalDate.unresolved && item.savedRace.status !== 'completed' ? `<aside class="post-race-cta"><strong>${language === 'en' ? 'Did you run it?' : 'Ste tekli?'}</strong><button class="button button-small" type="button" data-mark-completed data-event-id="${escapeHtml(item.savedRace.eventId)}" data-event-year="${escapeHtml(item.savedRace.year)}">${language === 'en' ? 'Mark as completed' : 'Označite kot opravljeno'}</button></aside>` : ''}<div class="my-race-actions"><div class="my-race-actions-primary">${completed ? (compactCompleted?personalCompletedTools:renderCompletedDistanceEditor(item, language, todayIso) + completedTools)+completedFeedbackLink(getVerifiedCompletedEvent(item,todayIso),language,detailPath,escapeHtml) : `${renderActions(registration)}<a class="button button-small button-secondary-light my-race-action-details" href="${escapeHtml(detailPath)}"><span class="action-icon">${renderActionIcon('facts')}</span> ${escapeHtml(labels.details)}</a>${renderRaceCalendarMenu(item, location, labels, language)}`}</div><details class="mr-race-more"><summary aria-label="${language === 'en' ? 'More actions' : 'Več dejanj'}">⋯</summary><div class="my-race-actions-secondary">${completed ? '' : renderActions(notices)}<button class="my-race-remove" type="button" aria-label="${escapeHtml(`${labels.remove}: ${event.title}`)}" data-remove-saved-race data-event-id="${escapeHtml(item.savedRace.eventId)}" data-event-year="${escapeHtml(item.savedRace.year)}" data-event-title="${escapeHtml(event.title)}" data-event-date="${escapeHtml(event.date)}"><span class="action-icon">${renderActionIcon('remove')}</span>${escapeHtml(labels.remove)}</button></div></details></div></article>`;
};


const agendaMonth = (item: ReturnType<typeof resolveSavedRaces>[number], language: 'sl' | 'en') => {
  const date = effectiveRaceDayDate(item);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return language === 'en' ? 'Earlier' : 'Prej';
  return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'sl-SI', { month: 'long', year: 'numeric' }).format(new Date(`${date}T00:00:00`));
};

export const renderRaceAgenda = (items: PlanItem[], labels: Labels, language: 'sl' | 'en', todayIso: string, highlightNext = false) => {
  let previousMonth = '';
  const ordered=highlightNext?sortByRaceDayDate(items):items;
  const nextRaceKey = highlightNext ? getNextSavedRace(ordered)?.key : undefined;
  return `<ol class="my-race-agenda">${ordered.map((item) => {
    const month = agendaMonth(item, language);
    const monthHeading = month !== previousMonth ? `<h3 class="my-race-month">${escapeHtml(month)}</h3>` : '';
    previousMonth = month;
    return `<li class="my-race-agenda-item">${monthHeading}<span class="my-race-axis-marker" aria-hidden="true"></span>${renderEvent(item, labels, language, todayIso, item.key === nextRaceKey)}</li>`;
  }).join('')}</ol>`;
};

export const renderSameDayNotes = (items: PlanItem[], language: 'sl' | 'en') => {
  const groups = groupPlannedRacesOnSameDay(items);
  if (!groups.length) return '';
  const en = language === 'en';
  return `<aside class="my-races-same-day" data-my-races-same-day aria-label="${en ? 'Same-day races in my plan' : 'Teki na isti dan v mojem načrtu'}">${groups.map(({ date, races }) => `<div class="my-races-same-day-item"><p class="my-races-same-day-title"><span class="action-icon">${renderActionIcon('calendar')}</span> ${races.length} ${en ? 'races on the same day' : races.length === 2 ? 'teka na isti dan' : 'tekov na isti dan'} · ${escapeHtml(formatDate(date, language))}</p><p class="my-races-same-day-links">${races.map((item) => `<a href="#${escapeHtml(getRaceCardId(item.key))}">${escapeHtml(item.event!.title)}</a>`).join(' · ')}</p>${(()=>{const entries=races.map(i=>toSharedRaceSelectionEntry(i.event!)).filter((v):v is SharedRaceSelectionEntry=>!!v);const token=entries.length===races.length?encodeSharedRaceSelection(entries):null;return token&&guidedMyRaces()?`<a class="mg-race-detail" href="${en?'/en/race-selection/':'/izbor-tekov/'}#s=${escapeHtml(token)}">${en?'Compare races':'Primerjajte teke'} →</a>`:'';})()}</div>`).join('')}</aside>`;
};


export const removeSavedRaceFromMyRaces = (storage: MinimalStorage | null, race: Pick<SavedRace, 'eventId' | 'year'>, context: { eventName?: string; eventDate?: string; language: 'sl' | 'en' }) => {
  const before = readSavedRaces(storage).state;
  const savedRace = before.races.find((item) => getSavedRaceKey(item) === getSavedRaceKey(race));
  if (!savedRace || !isRaceSaved(before, race)) return false;
  const result = removeSavedRaceFromStorage(storage, race);
  if (!result.persistent || isRaceSaved(readSavedRaces(storage).state, race)) return false;
  trackStkEvent({
    event_type: 'race_unsaved',
    event_id: savedRace.eventId,
    event_name: context.eventName || savedRace.title,
    event_date: context.eventDate || savedRace.date,
    event_year: savedRace.year,
    language: context.language,
    placement: 'my_races'
  });
  dispatchSavedRacesChanged();
  return true;
};

const getSeasonFinderRegions = (payloads: Record<string, unknown>, todayIso: string) => {
  const byRegion = new Map<string, { year: PublicYear; values: Set<string> }>();
  const currentYear = getCurrentPublicYear(todayIso);
  const candidates:PublicRaceEvent[]=[];
  for (const year of SUPPORTED_PUBLIC_YEARS) {
    if (year < currentYear) continue;
    const records=toApiRecords(payloads[year]);const ambiguous=findAmbiguousRaceRows(records);
    for (const record of records) {
      const event = mapPublicRaceEvent(record, year);
      if (!event || !/^\d+$/.test(event.row) || ambiguous.has(event.row) || event.date < todayIso) continue;
      candidates.push(event);
      const key = normalizeCanonicalSeasonRegionKey(event.region);
      if (!key) continue;
      // Keep every exact Finder value in the earliest available year for this region.
      const existing = byRegion.get(key);
      if (!existing) byRegion.set(key, { year, values: new Set([event.region]) });
      else if (existing.year === year) existing.values.add(event.region);
    }
  }
  return { byRegion, currentYear, candidates };
};

const seasonRegionImages:Record<string,string>={pomurska:'radenci-aerial',podravska:'maribor-aerial',koroška:'slovenj-gradec-aerial',savinjska:'celje-aerial',zasavska:'hrastnik-aerial',posavska:'krsko-aerial',jugovzhodna:'novo-mesto-aerial','primorsko-notranjska':'postojna-aerial',osrednjeslovenska:'ljubljana-aerial',gorenjska:'kranj-aerial',goriška:'bovec-aerial','obalno-kraška':'sezana-aerial'};
const seasonFinderHref=(year:PublicYear,language:Language,seasonYear:PublicYear,region?:string)=>{const u=buildFinderUrlForLanguage({year,...(region?{region}:{})},language);return u+(u.includes('?')?'&':'?')+'from_season='+seasonYear+(guidedMyRaces()?'&guided=1':'');};
const seasonChallenge=(finderRegions:ReturnType<typeof getSeasonFinderRegions>,visited:Map<string,number>,language:Language,seasonYear:PublicYear,items:ReturnType<typeof resolveSavedRaces>,todayIso:string,prefs?:RacePreferencesV1)=>{
 const en=language==='en',regions=getSloveniaMapRegions([],language);
 const all=availablePersonalRecommendations(finderRegions.candidates,items.map(i=>i.savedRace),todayIso).filter(e=>e.date>todayIso);
 const byPreference=prefs?.active?rankRacesForPreferences({events:all,preferences:prefs}):[];
 const score=new Map(byPreference.map(x=>[x.event.year+':'+getStableEventId(x.event),x.score]));
 const candidates=all.sort((a,b)=>(score.get(b.year+':'+getStableEventId(b))??0)-(score.get(a.year+':'+getStableEventId(a))??0)||a.date.localeCompare(b.date)||a.title.localeCompare(b.title));
 const discovery=candidates.find(e=>{const key=normalizeCanonicalSeasonRegionKey(e.region);return key&&!visited.has(key)&&finderRegions.byRegion.get(key)?.values.size===1;});
 const key=discovery?normalizeCanonicalSeasonRegionKey(discovery.region):null;
 const selected=key?regions.find(r=>normalizeCanonicalSeasonRegionKey(r.key)===key):undefined;
 const region=discovery?.region;
 const normalizeEdition=(value:string)=>value.toLocaleLowerCase('sl-SI').normalize('NFC').replace(/^\d+\.\s+/,'').replace(/(?:[ .–-]+)20\d{2}$/,'').trim();
 const finished=items.filter(i=>i.savedRace.status==='completed'&&getVerifiedCompletedEvent(i,todayIso)).map(i=>i.event!);
 const repeat=!key?candidates.find(e=>finished.some(old=>normalizeEdition(old.naziv_prireditve)===normalizeEdition(e.naziv_prireditve)&&old.place===e.place&&normalizeBasicSurface(old.surface)===normalizeBasicSurface(e.surface))):undefined;
 const listed=key?candidates.filter(e=>normalizeCanonicalSeasonRegionKey(e.region)===key).slice(0,3):repeat?[repeat]:candidates.slice(0,3);
 const title=selected?(en?'Discover: ':'Odkrijte: ')+selected.label:repeat?(en?'Return to a familiar race':'Ponovite znano prireditev'):visited.size>=12?(en?'All 12 regions explored!':'Odkrili ste vseh 12 regij!'):(en?'Your next running challenge':'Vaš naslednji tekaški izziv');
 const image=key&&seasonRegionImages[key]?'/images/places/ai/'+seasonRegionImages[key]+'-thumb.webp':'/images/obzorje/C900.webp';
 return {title,image,listed,reason:key?(en?'A new region for your passport':'Nova regija za vaš potni list'):repeat?(en?'A race you have completed before; check the current route.':'Prireditev ste že opravili; preverite letošnjo traso.'):(en?'Upcoming races to explore':'Prihodnji teki za vaš naslednji izziv'),href:seasonFinderHref((listed[0]?.year as PublicYear|undefined)??premiumDiscoveryYear(todayIso),language,seasonYear,region)};
};
const renderSeasonChallengeRaces=(challenge:ReturnType<typeof seasonChallenge>,language:Language,compact=false,seasonYear?:PublicYear)=>{
 const en=language==='en';
 if(!challenge.listed.length)return '<p class="ms-empty">'+(en?'No verified upcoming suggestions yet.':'Trenutno ni preverjenih prihodnjih predlogov.')+'</p>';
 const cards=challenge.listed.map(e=>{const key=e.year+':'+getStableEventId(e);return '<article class="ms-challenge-race" data-ms-challenge-date="'+escapeHtml(e.date)+'"><div class="ms-race-img">'+(renderRacePlaceThumbnail(e,language,escapeHtml)||'<img src="/stk-icon-192.png" alt="">')+'</div><div><h4><a href="'+escapeHtml(guidedMyRaces()&&seasonYear?guidedDetailPath(getSavedRaceDetailPath(e,language),seasonYear,'season'):getSavedRaceDetailPath(e,language))+'">'+escapeHtml(e.title)+'</a></h4><small>'+escapeHtml([formatDate(e.date,language),e.place,e.distances?formatRaceDistances(e.distances,language):''].filter(Boolean).join(' · '))+'</small><small>'+escapeHtml(challenge.reason)+'</small></div><button class="button button-small" type="button" data-ms-challenge-accept="'+escapeHtml(key)+'">'+(en?'Add to plan':'Dodajte v načrt')+'</button></article>';});
 if(!compact||cards.length===1)return '<div class="ms-challenge-races">'+cards.join('')+'</div>';
 return '<div class="ms-challenge-races">'+cards[0]+'<details class="ms-challenge-more"><summary>'+ (en?'More suggestions':'Še več predlogov')+' <span>('+ (cards.length-1)+')</span></summary>'+cards.slice(1).join('')+'</details></div>';
};

export const renderSeason = (items: ReturnType<typeof resolveSavedRaces>, availableRegions: string[], language: 'sl' | 'en', year: PublicYear = DEFAULT_PUBLIC_YEAR, finderRegions = getSeasonFinderRegions({}, getTodayIsoInLjubljana()), todayIso = getTodayIsoInLjubljana(), plus=false) => {
  const summary = getSeasonSummary(items, year, todayIso);
  const achievementItems=plus?trustedSeasonAchievementItems(items,year,todayIso):items;
  const achievements = getSeasonAchievements(achievementItems, year, todayIso);
  const nextAchievement = getNextAchievement(achievementItems, year, todayIso);
  const plusData=plus?buildSeasonPlus(items,year,todayIso):null;
  const regionProgress = plusData?[...plusData.regional].map(([key,completedEventCount])=>({key,label:key,visited:true,completedEventCount})):getSeasonRegionProgress(items, availableRegions, year, todayIso);
  const regions = getSloveniaMapRegions(regionProgress, language);
  const visitedRegionCount = regions.filter((region) => region.visited).length;
  const copy = language === 'en'
    ? { title: `My ${year} season`, empty: 'Add a completed race to start your running passport.', passport: 'My running passport', achievements: 'My achievements', achieved: 'Achieved', active: 'In progress', locked: 'Locked', next: 'Next achievement', old: 'Saved race (details are no longer available)' }
    : { title: `Moja sezona ${year}`, empty: 'Dodajte opravljen tek za prvi žig v tekaškem potnem listu.', passport: 'Moj tekaški potni list', achievements: 'Moji dosežki', achieved: 'Osvojeno', active: 'V teku', locked: 'Zaklenjeno', next: 'Naslednji dosežek', old: 'Shranjeni tek (podrobnosti niso več na voljo)' };
  const en = language === 'en';
  const monthNames = new Intl.DateTimeFormat(en ? 'en-GB' : 'sl-SI', { month: 'long', timeZone: 'UTC' });
  const achievementCards = achievements.map((achievement) => {
    const { key, achieved, current, target } = achievement;
    const state = achieved ? 'achieved' : nextAchievement?.key === key ? 'next' : current > 0 ? 'active' : 'locked';
    const name = ACHIEVEMENT_NAMES[language][key];
    const value = `${current}/${target}`;
    const criteria = key === 'phoenix' ? `${value} ${en ? 'months' : 'mesecev'}`
      : key === 'nomad' ? `${value} ${en ? 'regions' : 'regij'}` : value;
    const progressLabel = key === 'phoenix'
      ? (en ? 'At least one completed race in 10 different months of the calendar year' : 'Vsaj en opravljen tek v 10 različnih mesecih koledarskega leta')
      : key === 'nomad' ? (en ? 'Complete races in six different regions' : 'Opravi teke v šestih različnih regijah') : name;
    const details = key === 'phoenix'
      ? `<ul class="achievement-months" role="list" aria-label="${en ? 'Months with a completed race' : 'Meseci z opravljenim tekom'}">${Array.from({ length: 12 }, (_, index) => {
        const month = monthNames.format(new Date(Date.UTC(Number(year), index, 1)));
        const completed = achievement.months.has(index + 1);
        const label = completed ? (en ? 'Completed' : 'Opravljen tek') : (en ? 'No completed race' : 'Brez opravljenega teka');
        return `<li${completed ? ' class="is-completed"' : ''} title="${escapeHtml(month)}"><span class="sr-only">${escapeHtml(month)}: ${label}</span></li>`;
      }).join('')}</ul>`
      : key === 'all-terrain' ? `<p class="achievement-surfaces">${(['road', 'trail', 'mountain'] as BasicSurface[]).map(surface =>
        `<span>${SURFACE_NAMES[language][surface]} ${summary.surfaces.has(surface) ? '✓' : '○'}</span>`).join('')}</p>` : '';
    return `<article class="achievement-card is-${state}" data-achievement="${key}" data-achievement-state="${state}" aria-labelledby="achievement-${key}-title">
      <div class="achievement-heading">
        <span class="achievement-icon" aria-hidden="true">${renderAchievementIcon(key)}</span>
        <div><h4 id="achievement-${key}-title">${name}</h4>
        <span class="achievement-status${state === 'active' || state === 'locked' ? ' sr-only' : ''}">${copy[state]}</span></div>
      </div>
      <div class="achievement-progress">
        <strong class="achievement-value">${criteria}</strong>
        <progress${key === 'phoenix' ? ' class="sr-only"' : ''} max="${target}" value="${current}" aria-label="${escapeHtml(progressLabel)}"></progress>
        ${details}
      </div>
      ${achieved ? `<button type="button" class="season-share-achievement" data-season-share-card="${key}">${renderActionIcon('share')} ${en?'Share achievement':'Delite dosežek'}</button>` : ''}
    </article>`;
  });
  const firstAchievement = Math.max(0, achievements.findIndex(achievement => achievement.key === nextAchievement?.key));
  const stampItems=plus?[...summary.completed].sort((a,b)=>(b.savedRace.date||'').localeCompare(a.savedRace.date||'')):summary.completed;
  const stamps = stampItems.map((item) => {
    if(plus){
      const verified=getVerifiedCompletedEvent(item,todayIso);const resolved=verified??(!item.event&&getVerifiedCompletionDate(item,todayIso)?item.snapshot:null);
      const region=normalizeCanonicalSeasonRegionKey(resolved?.region??'')??'';const surface=normalizeBasicSurface(resolved?.surface??'')??'unknown';
      const distance=completedRaceDistance(item,todayIso);const seconds=item.savedRace.completedTimeSeconds;const official=verified?renderOfficialResults(verified,language,'my_races',todayIso):'';
      const title=resolved?.title||item.savedRace.title||copy.old;const date=formatDate(item.savedRace.date,language);const thumbnail=verified?renderRacePlaceThumbnail(verified,language,escapeHtml):'';
      const link=verified?'<a href="'+escapeHtml(guidedMyRaces()?guidedDetailPath(getSavedRaceDetailPath(verified,language),item.savedRace.year,'season'):getSavedRaceDetailPath(verified,language))+'">'+escapeHtml(title)+'</a>':escapeHtml(title);
      const editor='<details class="rd-completed-time ms-result-editor"><summary>'+ (seconds===undefined?(en?'Add result':'Dodajte rezultat'):(en?'Edit result':'Uredite rezultat'))+'</summary><form data-ms-result data-result-key="'+escapeHtml(item.key)+'"><label>'+(en?'Distance (km)':'Razdalja (km)')+'<input type="number" name="km" min="0.01" max="1000" step="any" inputmode="decimal" value="'+(distance??'')+'"></label><label>'+(en?'Personal time (hh:mm:ss)':'Osebni čas (hh:mm:ss)')+'<input type="text" name="time" value="'+(seconds===undefined?'':escapeHtml(formatCompletedTime(seconds)))+'" placeholder="01:45:00" maxlength="9" autocomplete="off"></label><button class="button button-small" type="submit">'+(en?'Save result':'Shranite rezultat')+'</button><p role="status" data-ms-result-feedback></p></form></details>';
      return '<article class="ms-race" data-ms-race data-ms-region="'+escapeHtml(region)+'" data-ms-surface="'+surface+'" data-ms-has-time="'+(seconds!==undefined)+'" data-ms-key="'+escapeHtml(item.key)+'"><div class="ms-race-img">'+(thumbnail||'<img src="/stk-icon-192.png" alt="" width="48" height="48">')+'</div><div class="ms-race-main"><h4>'+link+'</h4><small>'+escapeHtml([date,distance===undefined?'':formatMyRaceKm(distance,language),resolved?.surface?formatSeasonSurfaceLabel(resolved.surface,language):''].filter(Boolean).join(' · '))+'</small></div><div class="ms-race-result"><strong>'+escapeHtml(seconds===undefined?'—':formatCompletedTime(seconds))+'</strong><small>'+(seconds===undefined?(en?'No time yet':'Brez časa'):(en?'Personal time':'Osebni čas'))+'</small></div><div class="ms-race-tools">'+official+editor+(verified?completedFeedbackLink(verified,language,guidedMyRaces()?guidedDetailPath(getSavedRaceDetailPath(verified,language),item.savedRace.year,'season'):getSavedRaceDetailPath(verified,language),escapeHtml):'')+'</div></article>';
    }
    const entry = (stamp: string) => `<div class="mr-passport-entry">${stamp}${item.event && !item.ambiguousMasterIdentity && item.savedRace.date===item.event.date && item.savedRace.title===item.event.title ? renderOfficialResults(item.event, language, 'my_races',todayIso) : ''}${renderCompletedDistanceEditor(item, language, todayIso)}${renderCompletedTimeEditor(item,language,isRunnerAccount())}</div>`;
    const event = item.event || item.snapshot;
    if (!event) return entry(`<article class="season-stamp is-unresolved"><strong>${escapeHtml(item.savedRace.title || copy.old)}</strong><span>${escapeHtml(item.savedRace.date || item.savedRace.year)}</span></article>`);
    const region = formatSeasonRegionLabel(event.region, language);
    const location = event.place ? `${event.place}${region ? ` · ${region}` : ''}` : region;
    const surface = normalizeBasicSurface(event.surface);
    const surfaceLabel = formatSeasonSurfaceLabel(event.surface, language);
    const body = `<span class="season-stamp-seal">${renderSurfaceStampIcon(surface)}<span>${escapeHtml(event.year)}</span></span><strong>${escapeHtml(event.title)}</strong><span class="season-stamp-date">${escapeHtml(formatDate(event.date, language))}</span><span class="season-stamp-meta">${escapeHtml([location, surfaceLabel].filter(Boolean).join(' · '))}</span>`;
    const stamp = item.event ? `<a class="season-stamp is-${surface ?? 'other'}" href="${escapeHtml(getSavedRaceDetailPath(item.event, language))}">${body}</a>` : `<article class="season-stamp is-unresolved is-${surface ?? 'other'}">${body}<span class="season-stamp-unavailable">${copy.old}</span></article>`;
    return entry(stamp);
  }).join('');
  const regionCard = (region: typeof regions[number]) => {
    const state = region.visited
      ? (language === 'en' ? `${region.completedEventCount} completed ${region.completedEventCount === 1 ? 'race' : 'races'}` : formatSloveneCount(region.completedEventCount, 'completed-race'))
      : (language === 'en' ? 'Not visited yet' : 'Še ni obiskana');
    return `<article class="season-region${region.visited ? ' is-visited' : ''}"><strong>${escapeHtml(region.label)}${region.visited ? '<span aria-hidden="true">✓</span>' : ''}</strong><span class="sr-only">${escapeHtml(state)}</span></article>`;
  };
  const visitedRegionCards = regions.filter((region) => region.visited).map(regionCard).join('');
  const remainingRegions = regions.filter((region) => !region.visited);
  const linkedRegionCards: string[] = [];
  const otherRegionCards: string[] = [];
  for (const region of remainingRegions) {
    const key = normalizeCanonicalSeasonRegionKey(region.key);
    const target = key ? finderRegions.byRegion.get(key) : undefined;
    if (!target) {
      otherRegionCards.push(regionCard(region));
      continue;
    }
    const links = [...target.values].sort((a, b) => a.localeCompare(b, 'sl-SI')).map(value => {
      const href = plus?seasonFinderHref(target.year,language,year,value):buildFinderUrlForLanguage({ year: target.year, region: value }, language);
      const label = target.values.size === 1 ? region.label : value;
      const plannerPath = en ? '/en/my-races/' : '/moji-teki/';
      const plannerQuery = new URLSearchParams({ view: 'planner', plannerFrom: 'season', year: target.year, region: value });
      const plannerLabel = en ? 'Plan a race in this region' : 'Načrtujte tek v tej regiji';
      return `<a class="season-region-link" href="${escapeHtml(href)}"><span class="sr-only">${language === 'en' ? 'Upcoming races: ' : 'Prihodnji teki: '}</span>${escapeHtml(label)}<span aria-hidden="true">→</span></a><a class="season-region-planner" href="${escapeHtml(plannerPath + '?' + plannerQuery+(guidedMyRaces()?'&guided=1':''))}" aria-label="${escapeHtml(plannerLabel + ': ' + label)}">${renderActionIcon('calendar')}<span>${en ? 'Plan' : 'Načrtuj'}</span></a>`;
    }).join('');
    linkedRegionCards.push(`<article class="season-region has-links">${links}</article>`);
  }
  const hasRegionLinks = linkedRegionCards.length > 0;
  const remainingRegionCards = [...linkedRegionCards, ...otherRegionCards].join('');
  const disclosureLabel = language === 'en'
    ? (hasRegionLinks ? 'Explore regions' : 'Region details')
    : (hasRegionLinks ? 'Razišči regije' : 'Podrobnosti regij');
  const regionDisclosure = `<details class="season-regions-disclosure"><summary>${disclosureLabel}</summary>${remainingRegionCards ? `<div class="season-regions season-regions-remaining">${remainingRegionCards}</div>` : ''}${visitedRegionCards ? `<div class="season-regions season-regions-visited">${visitedRegionCards}</div>` : ''}</details>`;
  const regionCta = remainingRegions.length && !hasRegionLinks ? `<a class="button button-small button-secondary-light season-map-cta" href="${escapeHtml(guidedMyRaces()?seasonFinderHref(finderRegions.currentYear,language,year):buildFinderUrlForLanguage({ year: finderRegions.currentYear }, language))}">${language === 'en' ? 'Find upcoming races' : 'Poišči prihodnje teke'}</a>` : '';
  const summaryStrip = `<div class="season-summary"><span class="season-metric"><strong>${visitedRegionCount} / ${regions.length}</strong><span>${language === 'en' ? 'Regions visited' : 'Obiskane regije'}</span></span><span class="season-metric"><strong>${summary.surfaceCount}</strong><span>${language === 'en' ? 'Different surfaces' : 'Različne podlage'}</span></span></div>`;
  const mapPanel = `<section class="season-map-panel" aria-labelledby="season-map-heading"><div class="season-map-copy"><h3 id="season-map-heading">${language === 'en' ? 'My running Slovenia' : 'Moja tekaška Slovenija'}</h3>${regionCta}</div>${renderSloveniaRegionsMap(regionProgress, language, 'full')}${regionDisclosure}</section>`;
  if(plus){
    const p=plusData!;
    const previous=p.previousMonths,highest=Math.max(1,...p.months,...(previous??[]));
    const chart=p.months.map((count,i)=>{const label=monthNames.format(new Date(Date.UTC(Number(year),i,1)));const bar=(n:number,prior=false)=>'<span class="'+(prior?'ms-bar-previous':'ms-bar-current')+'" style="height:'+(n?Math.max(4,Math.round(n/highest*48)):2)+'px" data-ms-month="'+n+'"></span>';return '<div class="ms-month" aria-label="'+escapeHtml(label)+': '+year+' '+count+(previous?' · '+p.prevYear+' '+previous[i]:'')+'"><div class="ms-month-bars">'+bar(count)+(previous?bar(previous[i],true):'')+'</div><small aria-hidden="true">'+escapeHtml(label.slice(0,1).toUpperCase())+'</small></div>';}).join('');
    const comparison=p.previousCount!==null&&p.cutoff?(en?'Recorded races in the same period: ':'Evidentirani teki v enakem obdobju: ')+p.currentComparable+' / '+p.previousCount:(en?'No comparable previous season yet':'Primerljiva prejšnja sezona še ni na voljo');
    const mapOptions=regions.map(r=>'<option value="'+escapeHtml(r.key)+'">'+escapeHtml(r.label)+'</option>').join('');
    const challenge=seasonChallenge(finderRegions,p.regional,language,year,items,todayIso);
    const milestones=getSeasonMilestones(items,year,todayIso);
    const prior=SUPPORTED_PUBLIC_YEARS.includes(p.prevYear as PublicYear)?buildSeasonPlus(items,p.prevYear as PublicYear,todayIso):null;
    const milestoneCard=(label:string,value:string,item:ReturnType<typeof resolveSavedRaces>[number],kind:string,detail='')=>'<article class="ms-milestone" data-ms-milestone="'+kind+'"><span class="ms-kicker">'+escapeHtml(label)+'</span><strong>'+escapeHtml(value)+'</strong><span>'+escapeHtml(item.savedRace.title)+'</span><small>'+escapeHtml(formatDate(item.savedRace.date,language))+'</small>'+(detail?'<small>'+escapeHtml(detail)+'</small>':'')+'<button type="button" class="ms-milestone-link" data-ms-milestone-key="'+escapeHtml(item.key)+'" data-ms-milestone-kind="'+kind+'">'+(en?'Race history':'Zgodovina teka')+' →</button></article>';
    const cards:string[]=[];
    if(milestones.longest)cards.push(milestoneCard(en?'Longest race':'Najdaljša tekma',formatMyRaceKm(milestones.longest.km!,language),milestones.longest.item,'distance'));
    if(milestones.elevation)cards.push(milestoneCard(en?'Highest elevation gain':'Največ višincev','+'+milestones.elevation.elevation+' m',milestones.elevation.item,'elevation'));
    for(const r of p.records){const old=prior?.records.find(q=>q.category===r.category);const delta=old?Math.abs(r.seconds-old.seconds):null;cards.push(milestoneCard((en?'Road best · ':'Cestni rekord · ')+formatMyRaceKm(r.category,language),formatCompletedTime(r.seconds),r.item,'record',old&&delta!==null?(r.seconds<=old.seconds?'−':'+')+formatCompletedTime(delta)+' · '+p.prevYear:' '));}
    const repeat=findRepeatRaceComparison(items,year,todayIso);
    const repeatMarkup=repeat?'<article class="ms-milestone ms-repeat"><span class="ms-kicker">'+(en?'Repeated race':'Ponovitev prireditve')+'</span><strong>'+escapeHtml(repeat.current.title)+'</strong><b>'+escapeHtml(formatCompletedTime(repeat.previous.seconds))+' → '+escapeHtml(formatCompletedTime(repeat.current.seconds))+'</b><small>'+escapeHtml(formatMyRaceKm(repeat.current.km,language))+' · '+(en?'Matching name, location, surface and distance; route not confirmed identical.':'Ujemanje prireditve, kraja, podlage in razdalje. Enakost trase ni potrjena.')+'</small></article>':'';
    const surfaceColors={road:'#17766f',trail:'#c48b37',mountain:'#4069a8',unknown:'#b8c2c2'};let offset=0;
    const surfaces=(['road','trail','mountain','unknown'] as const).filter(k=>p.surfaceCounts[k]>0);
    const totalSurface=surfaces.reduce((n,k)=>n+p.surfaceCounts[k],0);
    const segments=surfaces.map(k=>{const start=offset;offset+=p.surfaceCounts[k]/Math.max(1,totalSurface)*100;return surfaceColors[k]+' '+start+'% '+offset+'%';}).join(',');
    const commonKm=mostCommonRecordedDistance(stampItems.map(item=>completedRaceDistance(item,todayIso)).filter((v):v is number=>typeof v==='number'));
    const distanceNames:Record<string,string>={'up-to-5':'≤ 5 km','over-5-to-10':'5–10 km','over-10-to-half':'10–21 km','over-half-to-marathon':'21–42 km','ultra':'> 42 km'};
    const dominant=(['road','trail','mountain'] as const).map(key=>({key,count:p.surfaceCounts[key]})).sort((a,b)=>b.count-a.count);
    const topSurface=dominant[0].count>=3&&dominant[0].count>dominant[1].count?dominant[0].key:null;
    const historySuggest=topSurface||commonKm?'<button class="button button-small button-secondary-light" type="button" data-mg-history-prefs data-history-surface="'+(topSurface??'')+'" data-history-distance="'+(commonKm?.key??'')+'">'+(en?'Use this history to suggest preferences':'Predlagajte želje iz moje zgodovine')+'</button>':'';
    const observed=guidedMyRaces()?'<div class="mg-history-profile"><small>'+(en?'Recorded history only; your preferences stay unchanged.':'Na podlagi zabeleženih tekov; vaše želje ostanejo nespremenjene.')+'</small>'+(commonKm?'<p><strong>'+(en?'Most frequent distance':'Najpogostejša razdalja')+'</strong> · '+distanceNames[commonKm.key]+'</p>':'')+(topSurface?'<p><strong>'+(en?'Most common terrain':'Najpogostejša podlaga')+'</strong> · '+SURFACE_NAMES[language][topSurface]+'</p>':'')+historySuggest+'<button class="button button-small button-secondary-light" data-mg-profile-prefs>'+(en?'Review running preferences':'Preglejte tekaške želje')+'</button></div>':'';
    const diversity='<div class="ms-surface-chart"><div class="ms-surface-ring" aria-hidden="true" style="--ms-ring:'+(segments?'conic-gradient('+segments+')':'#e2e8e4')+'"><span>'+totalSurface+'</span></div><div class="ms-surface-legend">'+surfaces.map(k=>'<div><i style="background:'+surfaceColors[k]+'"></i><span>'+escapeHtml(k==='unknown'?(en?'Unconfirmed':'Nepotrjena'):SURFACE_NAMES[language][k])+'</span><b>'+p.surfaceCounts[k]+'</b></div>').join('')+(totalSurface?'':'<p>'+(en?'Your profile grows with completed races.':'Vaš profil se gradi z opravljenimi teki.')+'</p>')+'</div></div>'+observed;
    const missingWithResults=stampItems.find(item=>{const ev=getVerifiedCompletedEvent(item,todayIso);return ev&&item.savedRace.completedTimeSeconds===undefined&&getOfficialResultLinks(ev,todayIso).length>0;});
    const missing=missingWithResults??stampItems.find(item=>item.savedRace.completedTimeSeconds===undefined);
    const guidance=!p.completedCount?'<div class="ms-nudge"><strong>'+(en?'Make your first memory':'Zabeležite svoj prvi tek')+'</strong><span>'+(en?'Add a past race to start collecting stamps.':'Dodajte pretekli tek in osvojite prvi žig.')+'</span><button type="button" class="button button-small" data-ms-open-past>'+(en?'Add a race':'Dodajte tek')+'</button></div>':missing?'<div class="ms-nudge"><strong>'+(missingWithResults?(en?'Official results are available':'Uradni rezultati so na voljo'):(en?'Complete your running history':'Dopolnite svojo tekaško zgodovino'))+'</strong><span>'+escapeHtml(missing.savedRace.title)+'</span><button type="button" class="button button-small" data-ms-jump="'+escapeHtml(missing.key)+'">'+(en?'Add result':'Dodajte rezultat')+'</button></div>':'';
    const shortcuts='<nav class="ms-quick-jumps" aria-label="'+(en?'Season shortcuts':'Bližnjice sezone')+'">'+[['achievements',en?'Achievements':'Dosežki','cup'],['milestones',en?'Milestones':'Mejniki','distances'],['results',en?'Results':'Rezultati','notice']].map(([key,label,icon])=>'<button type="button" data-ms-section="'+key+'">'+renderActionIcon(icon as Parameters<typeof renderActionIcon>[0])+'<span>'+label+'</span></button>').join('')+'</nav>';
    const picker='<'+(guidedMyRaces()?'dialog':'section')+' id="my-races-past-picker" class="past-race-picker" data-past-race-picker hidden><label>'+(en?'Search by race name or place':'Poiščite tek po imenu ali kraju')+'<input type="search" data-past-race-search></label><div data-past-race-results></div>'+(guidedMyRaces()?'<button type="button" data-past-close class="button button-secondary-light">'+(en?'Close':'Zaprite')+'</button></dialog>':'</section>');
    if(guidedMyRaces()&&!p.completedCount){
      const archived=todayIso.slice(0,4)>year;
      return '<section class="my-season ms-plus" aria-labelledby="my-season-title"><div class="my-season-heading"><div class="my-season-title-group"><h2 id="my-season-title" tabindex="-1">'+(en?'My season':'Moja sezona')+'</h2></div></div>'+picker+
        '<section class="ms-hero ms-first-season"><div><span class="ms-kicker">'+(en?'Your season ':'Vaša sezona ')+year+'</span><h3>'+(archived?(en?'Your running memories':'Vaši tekaški spomini'):(en?'Every race counts.':'Vsak tek šteje.'))+'</h3><p>'+(en?'Record a race to unlock your running passport, achievements and personal results.':'Zabeležite tek in odklenite tekaški potni list, dosežke in osebne rezultate.')+'</p><button class="button button-primary" type="button" data-toggle-past-races aria-expanded="false" aria-controls="my-races-past-picker">'+(en?'Record your first race':'Zabeležite prvi tek')+'</button><a class="ms-first-credit" href="/o-projektu-in-zasebnost/#viri-in-nastanek-podob">'+(en?'Image credits':'Viri podob')+'</a></div>'+(!archived?'<div class="ms-goal" data-ms-goal-mount><span class="ms-kicker">'+(guidedMyRaces()?(en?'Race-count target':'Ciljno število tekov'):(en?'Your goal':'Vaš cilj'))+'</span></div>':'')+'</section></section>';
    }
    return '<section class="my-season ms-plus" aria-labelledby="my-season-title"><div class="my-season-heading"><div class="my-season-title-group"><h2 id="my-season-title" tabindex="-1">'+(guidedMyRaces()?(en?'My season':'Moja sezona'):(en?'My running Slovenia':'Moja tekaška Slovenija'))+'</h2></div><button class="button button-small button-secondary-light" type="button" data-toggle-past-races aria-expanded="false" aria-controls="my-races-past-picker">'+(en?'Add a completed race':'Dodajte opravljen tek')+'</button></div>'+picker+shortcuts+
    '<section class="ms-hero"><div><span class="ms-kicker">'+(en?'Your season ':'Vaša sezona ')+year+'</span><h3>'+(guidedMyRaces()&&todayIso>=year+'-12-31'?(en?'Season overview':'Povzetek sezone'):p.completedCount?(en?'Your running rhythm':'Vaš tekaški ritem'):(en?'Your new season starts here.':'Vaša nova sezona se začenja.'))+'</h3>'+(guidedMyRaces()?'<div class="mg-season-metrics"><span><strong>'+p.completedCount+'</strong> '+(en?'completed':'opravljenih')+'</span><span><strong>'+(p.totalKm===null?'–':formatMyRaceKm(p.totalKm,language))+'</strong> '+(en?'recorded distance':'zabeležena razdalja')+'</span></div>':'')+'<div class="ms-chart-legend"><span><i></i>'+year+'</span>'+(previous?'<span><i class="ms-legend-previous"></i>'+p.prevYear+' · '+(en?'same period':'enako obdobje')+'</span>':'')+'</div><div class="ms-chart">'+chart+'</div><p class="ms-chartnote">'+escapeHtml(comparison)+(p.knownDateCount<p.completedCount?' · '+p.knownDateCount+'/'+p.completedCount+(en?' with verified date':' s potrjenim datumom'):'')+'</p></div><div class="ms-goal" data-ms-goal-mount><span class="ms-kicker">'+(guidedMyRaces()?(en?'Race-count target':'Ciljno število tekov'):(en?'Your goal':'Vaš cilj'))+'</span><p>'+(en?'Preparing your season goal…':'Pripravljamo vaš sezonski cilj …')+'</p></div></section>'+guidance+
    '<section class="ms-card ms-achievements" data-ms-section-target="achievements" aria-labelledby="ms-achievements-heading"><div class="ms-card-head"><div><span class="ms-kicker">'+(en?'Running passport':'Tekaški potni list')+'</span><h3 id="ms-achievements-heading" tabindex="-1">'+(en?'Your achievements':'Vaši dosežki')+'</h3></div><span class="ms-count">'+achievements.filter(a=>a.achieved).length+'/'+achievements.length+'</span></div><div class="achievement-grid ms-achievement-gallery">'+achievementCards.join('')+'</div>'+(p.completedCount?'<button class="button button-small button-secondary-light season-share-summary" type="button" data-season-share-card="summary">'+renderActionIcon('share')+' '+(en?'Share season':'Delite sezono')+'</button>':'')+'</section>'+
    '<div class="ms-grid ms-progress-grid"><section class="ms-card" data-ms-section-target="milestones" aria-labelledby="ms-milestones-heading"><div class="ms-card-head"><div><span class="ms-kicker">'+(en?'Progress':'Tekaški napredek')+'</span><h3 id="ms-milestones-heading" tabindex="-1">'+(en?'Your running milestones':'Vaši tekaški mejniki')+'</h3></div></div><div class="ms-milestone-grid">'+(cards.length?cards.join(''):'<article class="ms-milestone ms-milestone-empty"><span class="ms-kicker">'+(en?'Your milestones':'Vaši mejniki')+'</span><strong>—</strong><small>'+(guidedMyRaces()&&p.completedCount?(en?'Add a verified distance or time to build milestones.':'Za mejnike dopolnite razdaljo ali čas.'):(en?'Complete a race to begin.':'Opravite tek za prvi mejnik.'))+'</small></article>')+repeatMarkup+'</div></section><section class="ms-card"><span class="ms-kicker">'+(en?'Your running profile':'Vaš tekaški profil')+'</span><h3>'+(en?'Variety of races':'Raznolikost tekov')+'</h3>'+diversity+'</section></div>'+
    '<section class="ms-card ms-history" data-ms-history data-ms-section-target="results" aria-labelledby="ms-results-heading"><div class="ms-card-head"><div><span class="ms-kicker">'+(en?'Race history':'Tekmovalna zgodovina')+'</span><h3 id="ms-results-heading" tabindex="-1">'+(en?'Your results':'Vaši rezultati')+'</h3></div></div><p data-ms-feedback-progress data-language="'+language+'" hidden></p><div class="ms-filters" aria-label="'+(en?'Filter results':'Filtrirajte rezultate')+'">'+[['all',en?'All':'Vsi'],['road',en?'Road':'Cesta'],['trail',en?'Trail / mountain':'Trail / gorski'],['missing',en?'No time':'Brez časa']].map(([key,label])=>'<button type="button" data-ms-filter="'+key+'" class="button button-small button-secondary-light" aria-pressed="'+(key==='all')+'">'+label+'</button>').join('')+'</div><div data-ms-history-list>'+stamps+'</div><p data-ms-empty-filter '+(p.completedCount?'hidden':'')+' class="ms-empty">'+(en?'No races in this selection.':'V tem izboru ni tekov.')+'</p></section>'+
    '<div class="ms-grid"><section class="ms-card ms-map"><div class="ms-card-head"><div><span class="ms-kicker">'+(guidedMyRaces()?(en?'Running regions':'Tekaške regije'):(en?'Running passport':'Tekaški potni list'))+'</span><h3>'+(en?'Discover Slovenia through races':'Odkrijte Slovenijo s tekom')+'</h3></div><span class="ms-count">'+p.regional.size+'/12</span></div>'+renderSloveniaRegionsMap(regionProgress,language,'full')+'<div class="ms-map-legend"><span>● '+(en?'Visited at a race':'Obiskano na tekmi')+'</span><span>○ '+(en?'Yet to discover':'Še za odkriti')+'</span></div><div class="ms-region-select"><label><span class="sr-only">'+(en?'Select region':'Izberite regijo')+'</span><select data-ms-region-select>'+mapOptions+'</select></label><p data-ms-region-info></p><button class="button button-small button-secondary-light" type="button" data-ms-region-view>'+(en?'Show races':'Prikažite teke')+'</button></div><div data-ms-region-candidates></div>'+ (guidedMyRaces()?'<a class="ms-milestone-link" href="'+escapeHtml(seasonFinderHref(finderRegions.currentYear,language,year))+'">'+(en?'Find upcoming races':'Poišči prihodnje teke')+' →</a>':'')+'</section><section class="ms-card ms-discovery"><div class="ms-card-head"><div><span class="ms-kicker">'+(en?'For you':'Predlog za vas')+'</span><h3>'+(en?'Next challenge':'Naslednji izziv')+'</h3></div></div><div class="ms-discovery-image" data-ms-discovery-image aria-hidden="true" style="--ms-discovery-image:url('+escapeHtml(challenge.image)+')"></div><h4 data-ms-challenge-title>'+escapeHtml(challenge.title)+'</h4><div data-ms-challenge-races>'+renderSeasonChallengeRaces(challenge,language,true,year)+'</div><p class="ms-challenge-feedback" role="status" data-ms-challenge-feedback></p><a class="ms-milestone-link" data-ms-challenge-link href="'+escapeHtml(challenge.href)+'">'+(en?'Explore all races':'Raziščite vse teke')+' →</a><a class="ms-credits" href="/o-projektu-in-zasebnost/#viri-in-nastanek-podob">'+(en?'Image credits':'Viri podob')+'</a></section></div></section>';

  }
  return `<section class="my-season" aria-labelledby="my-season-title"><div class="my-season-heading"><div class="my-season-title-group"><h2 id="my-season-title" tabindex="-1">${copy.title}</h2></div><button class="button button-small button-secondary-light" type="button" data-toggle-past-races aria-expanded="false" aria-controls="my-races-past-picker">${guidedMyRaces()?(language==='en'?'Add a completed race':'Dodajte opravljen tek'):(language==='en'?'Add a past race':'Dodajte pretekli tek')}</button></div><${guidedMyRaces()?'dialog':'section'} id="my-races-past-picker" class="past-race-picker" data-past-race-picker hidden><label>${language === 'en' ? 'Search by race name or place' : 'Poiščite tek po imenu ali kraju'}<input type="search" data-past-race-search></label><div data-past-race-results></div>${guidedMyRaces()?'<button type="button" data-past-close class="button button-secondary-light">'+(en?'Close':'Zaprite')+'</button></dialog>':'</section>'}${summaryStrip}${summary.completedCount ? `<button class="button button-small button-secondary-light season-share-summary" type="button" data-season-share-card="summary">${renderActionIcon('share')} ${en?'Share season':'Delite sezono'}</button>` : ''}${summary.completedCount ? '' : `<p class="season-empty">${copy.empty}</p>`}${summary.completedCount ? `<section class="my-season-section"><h3><span class="action-icon">${renderActionIcon('notice')}</span> ${copy.passport}</h3><div class="season-passport">${stamps}</div></section>` : ''}<section class="my-season-section achievements-section"><h3><span class="action-icon">${renderActionIcon('cup')}</span> ${copy.achievements}</h3><div class="achievement-grid">${achievementCards[firstAchievement] ?? ''}</div><details class="mr-other-achievements"><summary>${en ? 'Other achievements' : 'Drugi dosežki'}</summary><div class="achievement-grid">${achievementCards.filter((_, index) => index !== firstAchievement).join('')}</div></details></section>${mapPanel}</section>`;
};

const bindSeasonPlus = (seasonMount:HTMLElement,items:ReturnType<typeof resolveSavedRaces>,year:PublicYear,finderRegions:ReturnType<typeof getSeasonFinderRegions>,language:Language,todayIso:string,acceptChallenge:(key:string,button:HTMLButtonElement)=>void)=>{
  const panel=seasonMount.querySelector<HTMLElement>('.ms-plus');if(!panel)return;
  const en=language==='en', p=buildSeasonPlus(items,year,todayIso);
  if(seasonMount.dataset.msSeasonYear!==year){seasonMount.dataset.msSeasonYear=year;delete seasonMount.dataset.msFilter;delete seasonMount.dataset.msRegion;}
  const cards=[...panel.querySelectorAll<HTMLElement>('[data-ms-race]')];
  const applyFilter=(value:string)=>{
    seasonMount.dataset.msFilter=value;
    let visible=0;for(const card of cards){
      const show=value==='all'||(value==='missing'&&card.dataset.msHasTime==='false')||(value==='trail'&&['trail','mountain'].includes(card.dataset.msSurface??''))||(value==='road'&&card.dataset.msSurface==='road')||(value.startsWith('region:')&&value.slice(7)===card.dataset.msRegion);
      card.hidden=!show;if(show)visible++;
    }
    panel.querySelectorAll<HTMLButtonElement>('[data-ms-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.msFilter===value)));
    const empty=panel.querySelector<HTMLElement>('[data-ms-empty-filter]');if(empty)empty.hidden=visible!==0;
  };
  panel.querySelectorAll<HTMLButtonElement>('[data-ms-filter]').forEach(b=>b.onclick=()=>applyFilter(b.dataset.msFilter??'all'));
  applyFilter(seasonMount.dataset.msFilter??'all');
  panel.querySelectorAll<HTMLButtonElement>('[data-ms-section]').forEach(button=>button.onclick=()=>{const key=button.dataset.msSection;if(key==='results')applyFilter('all');const target=panel.querySelector<HTMLElement>('[data-ms-section-target="'+key+'"]');if(target){target.scrollIntoView({block:'start'});target.querySelector<HTMLElement>('h3')?.focus({preventScroll:true});}});
  const select=panel.querySelector<HTMLSelectElement>('[data-ms-region-select]');
  const info=panel.querySelector<HTMLElement>('[data-ms-region-info]');const open=panel.querySelector<HTMLButtonElement>('[data-ms-region-view]');
  const groups=[...panel.querySelectorAll<SVGElement>('.slovenia-map-region[data-region-key]')];
  const choose=(raw:string)=>{
    const key=normalizeCanonicalSeasonRegionKey(raw);if(!key||!select||!open||!info)return;
    const option=[...select.options].find(x=>normalizeCanonicalSeasonRegionKey(x.value)===key);if(!option)return;select.value=option.value;seasonMount.dataset.msRegion=option.value;
    const count=p.regional.get(key)??0;
    groups.forEach(g=>{const selected=normalizeCanonicalSeasonRegionKey(g.dataset.regionKey??'')===key;g.classList.toggle('ms-selected',selected);g.setAttribute('aria-pressed',String(selected));});
    info.textContent=count?(en?count+' completed '+(count===1?'race':'races'):formatSloveneCount(count,'completed-race')):(en?'Not yet visited':'Še ni obiskana');
    const target=finderRegions.byRegion.get(key),region=target&&target.values.size===1?[...target.values][0]:undefined;
    open.disabled=false;
    const box=panel.querySelector<HTMLElement>('[data-ms-region-candidates]');if(box)box.innerHTML='';
    if(count){open.textContent=en?'Show races':'Prikažite teke';open.onclick=()=>{trackRunnerFeature('season_region_explored');applyFilter('region:'+key);panel.querySelector('[data-ms-history]')?.scrollIntoView({block:'start'});};}
    else if(target&&region){open.textContent=en?'Explore region':'Raziščite regijo';open.onclick=()=>{trackRunnerFeature('season_region_explored');const box=panel.querySelector<HTMLElement>('[data-ms-region-candidates]');if(!box)return;const listed=availablePersonalRecommendations(finderRegions.candidates,items.map(i=>i.savedRace),todayIso).filter(e=>normalizeCanonicalSeasonRegionKey(e.region)===key).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,3);const label=option.textContent??region;box.innerHTML=renderSeasonChallengeRaces({listed,title:label,image:'',reason:en?'Explore this region':'Raziščite to regijo',href:seasonFinderHref(target.year,language,year,region)},language,false,year)+'<a class="ms-milestone-link" href="'+escapeHtml(seasonFinderHref(target.year,language,year,region))+'">'+(en?'All races in this region':'Vsi teki v tej regiji')+' →</a>';observeRacePlaceThumbnails(box);};}
    else if(target&&target.values.size>1){open.textContent=en?'Choose a region link':'Izberite povezavo';open.onclick=()=>{trackRunnerFeature('season_region_explored');const box=panel.querySelector<HTMLElement>('[data-ms-region-candidates]');if(box){box.innerHTML=[...target.values].map(v=>'<a class="ms-milestone-link" href="'+escapeHtml(seasonFinderHref(target.year,language,year,v))+'">'+escapeHtml(v)+' →</a>').join('');box.querySelector<HTMLElement>('a')?.focus();}};}
    else{open.textContent=en?'No verified selection':'Izbor še ni preverjen';open.disabled=true;open.onclick=null;}

  };
  const map=panel.querySelector('svg[role="img"]');map?.setAttribute('role','group');
  for(const g of groups){g.setAttribute('tabindex','0');g.setAttribute('role','button');g.addEventListener('click',()=>choose(g.dataset.regionKey??''));g.addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();choose(g.dataset.regionKey??'');}});}
  if(select){select.onchange=()=>choose(select.value);choose(seasonMount.dataset.msRegion??[...select.options].find(x=>p.regional.has(normalizeCanonicalSeasonRegionKey(x.value)??''))?.value??select.value);}
  panel.querySelector<HTMLButtonElement>('[data-ms-open-past]')?.addEventListener('click',()=>{const toggle=panel.querySelector<HTMLButtonElement>('[data-toggle-past-races]');const picker=panel.querySelector<HTMLElement>('[data-past-race-picker]');if(picker?.hidden)toggle?.click();picker?.scrollIntoView({block:'center'});picker?.querySelector('input')?.focus();});
  const jump=(key:string|undefined,openEditor:boolean)=>{applyFilter('all');const card=cards.find(x=>x.dataset.msKey===key);if(card){const detail=card.querySelector<HTMLDetailsElement>('.rd-completed-time');if(detail&&openEditor)detail.open=true;card.scrollIntoView({block:'center'});if(openEditor)detail?.querySelector<HTMLInputElement>('input[name="time"]')?.focus({preventScroll:true});else card.querySelector<HTMLElement>('a,summary')?.focus({preventScroll:true});}};
  panel.addEventListener('click',e=>{if(!(e.target instanceof Element))return;const milestone=e.target.closest<HTMLButtonElement>('[data-ms-milestone-key]');if(milestone){trackRunnerFeature(milestone.dataset.msMilestoneKind==='record'?'season_record_viewed':'season_milestone_viewed');jump(milestone.dataset.msMilestoneKey,false);return;}const button=e.target.closest<HTMLButtonElement>('[data-ms-challenge-accept]');if(button?.dataset.msChallengeAccept){acceptChallenge(button.dataset.msChallengeAccept,button);return;}const nudge=e.target.closest<HTMLButtonElement>('[data-ms-jump]');if(nudge)jump(nudge.dataset.msJump,true);});

};
const bindSeasonGoal = (seasonMount:HTMLElement,mount:HTMLElement,language:Language,year:PublicYear,items:ReturnType<typeof resolveSavedRaces>,todayIso:string,current:()=>boolean,finderRegions:ReturnType<typeof getSeasonFinderRegions>)=>{
  const panel=seasonMount.querySelector<HTMLElement>('[data-ms-goal-mount]');const context=getRunnerAccount().context;if(!panel||!context)return;
  // Goal controls are authenticated profile data, not guest storage. Reuse the same cached profile request as personal recommendations.
  const en=language==='en',count=getSeasonSummary(items,year,todayIso).completedCount;
  const alive=()=>panel.isConnected&&current()&&isRunnerAccount()&&getRunnerAccount().context===context;
  void getRecommendationPreferences(mount,context).then(result=>{
    if(!alive())return;
    if(!result){panel.innerHTML='<span class="ms-kicker">'+(guidedMyRaces()?(en?'Race-count target':'Ciljno število tekov'):(en?'Your goal':'Vaš cilj'))+'</span><p>'+(en?'Goal currently unavailable.':'Cilj trenutno ni dosegljiv.')+'</p>';return;}
    const {profile,preferences}=result;
    const challenge=seasonChallenge(finderRegions,buildSeasonPlus(items,year,todayIso).regional,language,year,items,todayIso,preferences);
    const title=seasonMount.querySelector<HTMLElement>('[data-ms-challenge-title]');if(title)title.textContent=challenge.title;
    const picture=seasonMount.querySelector<HTMLElement>('[data-ms-discovery-image]');if(picture)picture.style.setProperty('--ms-discovery-image','url('+challenge.image+')');
    const discoveryLink=seasonMount.querySelector<HTMLAnchorElement>('[data-ms-challenge-link]');if(discoveryLink)discoveryLink.href=challenge.href;const suggestions=seasonMount.querySelector<HTMLElement>('[data-ms-challenge-races]');if(suggestions){suggestions.innerHTML=renderSeasonChallengeRaces(challenge,language,true,year);observeRacePlaceThumbnails(suggestions);}
    const goals=profile.seasonGoals??{};
    const goal=goals[year];
    const valid=typeof goal==='number'&&Number.isInteger(goal)&&goal>=1&&goal<=200;
    const render=()=>{
      panel.innerHTML='<span class="ms-kicker">'+(guidedMyRaces()?(en?'Race-count target':'Ciljno število tekov'):(en?'Your goal':'Vaš cilj'))+'</span>'+(valid?'<strong>'+count+' / '+goal+'</strong><progress max="'+goal+'" value="'+Math.min(count,goal)+'" aria-label="'+(en?'Completed races toward goal':'Opravljeni teki do cilja')+'"></progress><p>'+(count>=goal?(en?'Goal achieved!':'Cilj dosežen!'):(en?'Remaining: ':'Do cilja še: ')+(goal-count))+'</p>':'<strong>'+(guidedMyRaces()?(en?'Set a target for completed races':'Določite število opravljenih tekov'):(en?'Set your season challenge':'Izberite sezonski cilj'))+'</strong>')+
      '<details><summary>'+(valid?(en?'Edit goal':'Uredite cilj'):(en?'Set a goal':'Določite cilj'))+'</summary><form data-ms-goal-form><label>'+(en?'Completed race target':'Ciljno število opravljenih tekov')+' <input type="number" min="1" max="200" step="1" name="goal" value="'+(valid?goal:'')+'" inputmode="numeric" placeholder="'+(en?'e.g. 8':'npr. 8')+'"></label><button class="button button-small" type="submit">'+(en?'Save':'Shranite')+'</button>'+(valid?'<button class="button button-small button-secondary-light" type="button" data-ms-goal-clear>'+(en?'Remove goal':'Odstranite cilj')+'</button>':'')+'<p role="status" data-ms-goal-feedback></p></form></details>';
      const form=panel.querySelector<HTMLFormElement>('[data-ms-goal-form]')!;
      const feedback=form.querySelector<HTMLElement>('[data-ms-goal-feedback]')!;
      const save=async(value:number|null)=>{
        if(!alive())return;
        if(value!==null&&(!Number.isInteger(value)||value<1||value>200)){feedback.textContent=en?'Choose a whole number from 1 to 200.':'Izberite celo število od 1 do 200.';return;}
        const next={...goals};if(value===null)delete next[year];else next[year]=value;
        const buttons=[...form.querySelectorAll<HTMLButtonElement>('button')];buttons.forEach(b=>b.disabled=true);
        feedback.textContent=en?'Saving…':'Shranjujemo …';
        try{
          const {r,v}=await runnerCall('profile',{context,revision:profile.revision,preferences,contact:{alerts:profile.alerts,news:profile.news},contactPolicy:PROFILE_CONSENT_VERSION,seasonGoals:next});
          if(r.ok&&isRunnerAccount()&&getRunnerAccount().context===context&&!alive()){profileRecommendationCache.delete(mount);window.dispatchEvent(new Event('stk:preferences-saved'));return;}
          if(!alive())return;
          if(r.status===409){profileRecommendationCache.delete(mount);feedback.textContent=en?'Your profile changed. Close and reopen My season before retrying.':'Profil se je spremenil. Pred ponovitvijo znova odprite Mojo sezono.';buttons.forEach(b=>b.disabled=false);return;}
          if(!r.ok||!v.profile||v.profile.seasonGoals?.[year]!== (value===null?undefined:value))throw Error('not confirmed');
          profileRecommendationCache.delete(mount);window.dispatchEvent(new Event('stk:preferences-saved'));
        }catch{if(alive()){feedback.textContent=en?'Goal not confirmed. Try again after refreshing.':'Cilj ni potrjen. Osvežite in poskusite znova.';buttons.forEach(b=>b.disabled=false);}}
      };
      form.onsubmit=e=>{e.preventDefault();const input=form.elements.namedItem('goal') as HTMLInputElement;if(input.reportValidity())void save(input.valueAsNumber);};
      form.querySelector<HTMLButtonElement>('[data-ms-goal-clear]')?.addEventListener('click',()=>void save(null));
    };render();
  });
};
const updateSeasonMount = (root: ParentNode, items: ReturnType<typeof resolveSavedRaces>, availableRegions: string[], language: 'sl' | 'en', year: PublicYear, finderRegions: ReturnType<typeof getSeasonFinderRegions>, onYearChange: (year: PublicYear) => void, todayIso: string, plus=false) => {
  const seasonMount = root.querySelector<HTMLElement>('[data-my-season-app]');
  if (seasonMount && 'mySeasonApp' in seasonMount.dataset) {
    seasonMount.innerHTML = renderSeason(items, availableRegions, language, year, finderRegions, todayIso, plus);
    refreshCompletedFeedbackPrompts();
    seasonMount.querySelectorAll<HTMLButtonElement>('[data-season-share-card]').forEach(button => button.addEventListener('click', () => {
      const summary = getSeasonSummary(items, year, todayIso);
      if (!summary.completedCount) return;
      const achieved = getSeasonAchievements(plus?trustedSeasonAchievementItems(items,year,todayIso):items, year, todayIso).filter(item => item.achieved);
      const achievement = achieved.find(item => item.key === button.dataset.seasonShareCard);
      if (button.dataset.seasonShareCard !== 'summary' && !achievement) return;
      const completed = summary.completed.map(item => ({...item.savedRace, completedKm:item.savedRace.completedKm ?? getPublishedCompletionKm(item,todayIso)}));
      const distance = summarizeMyRaceDistances(completed,'completedKm');
      const verifiedPlus=plus?buildSeasonPlus(items,year,todayIso):null;
      const visited=verifiedPlus?[...verifiedPlus.regional.keys()]:[...summary.regions];
      const missingRegions=verifiedPlus?summary.completedCount-[...verifiedPlus.regional.values()].reduce((a,b)=>a+b,0):summary.completed.filter(item => !normalizeCanonicalSeasonRegionKey(item.event?.region ?? item.snapshot?.region ?? '')).length;
      openSeasonShareCard({year, language, runs:summary.completedCount, visitedRegionKeys:visited, missingRegions, achievedStamps:achieved.map(item => ACHIEVEMENT_NAMES[language][item.key]), distance:distance.km, missing:distance.missing, achievement:achievement ? ACHIEVEMENT_NAMES[language][achievement.key] : undefined});
    }));

    const heading = seasonMount.querySelector<HTMLElement>('.my-season-title-group h2');
    if (heading) {
      heading.setAttribute('aria-label', heading.textContent ?? '');
      if(!plus)heading.textContent = language === 'en' ? 'My season' : 'Moja sezona';
    }
    heading?.insertAdjacentHTML('afterend', `<label class="season-year-control" for="my-season-year"><span class="sr-only">${language === 'en' ? 'Season year' : 'Leto sezone'}</span><select id="my-season-year" data-my-season-year>${SUPPORTED_PUBLIC_YEARS.map((option) => `<option value="${option}"${option === year ? ' selected' : ''}>${option}${option === '2026' && getTodayIsoInLjubljana() >= '2027-01-01' ? (language === 'en' ? ' · archive' : ' · arhiv') : ''}</option>`).join('')}</select></label>`);
    seasonMount.querySelector<HTMLSelectElement>('[data-my-season-year]')?.addEventListener('change', (event) => {
      const nextYear = (event.currentTarget as HTMLSelectElement).value;
      if (SUPPORTED_PUBLIC_YEARS.includes(nextYear as PublicYear)) onYearChange(nextYear as PublicYear);
    });
    seasonMount.classList.remove('season-loading');
    delete seasonMount.dataset.seasonLoading;
    seasonMount.removeAttribute('aria-label');
    seasonMount.removeAttribute('aria-live');
    seasonMount.closest<HTMLElement>('[data-my-races-panel="season"]')?.removeAttribute('aria-busy');
  }
};

function syncGuidedNavigationYear(){
 if(!guidedMyRaces())return;const year=new URLSearchParams(location.search).get('year');if(!year||!SUPPORTED_PUBLIC_YEARS.includes(year as PublicYear))return;
 document.querySelectorAll<HTMLAnchorElement>('#site-navigation a, .footer-links[aria-labelledby=footer-runners-title] a, .footer-meta-links a[lang]').forEach(a=>{const url=new URL(a.href,location.href);if(url.origin!==location.origin||!/^\/(?:moji-teki|en\/my-races|iskalnik-tekov|en\/find-races)\/$/.test(url.pathname))return;if(a.hasAttribute('data-language-switch')||a.hasAttribute('lang')){url.search=location.search;}else{url.searchParams.set('guided','1');url.searchParams.set('year',year);}a.href=url.href;});
}
export const initMyRacesTabs = (root = document) => {
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[data-my-races-tab]')];
  const selectTab = (button: HTMLButtonElement, updateUrl = false) => {
    const selected = button.dataset.myRacesTab || 'plan';
    const feedback = root.querySelector<HTMLElement>('[data-sp-plan-feedback]');
    if (feedback && selected !== 'plan') feedback.hidden = true;
    const backup = root.querySelector<HTMLElement>('[data-my-races-backup]');
    if (backup) backup.hidden = !guestBackupAllowed() || selected === 'planner';
    if (updateUrl) {
      const url = new URL(location.href);
      if (selected === 'planner') url.searchParams.set('view', 'planner');
      else {
        url.searchParams.delete('plannerFrom');
        url.searchParams.delete('goal'); url.searchParams.delete('goalDate');
        if (selected === 'season') url.searchParams.set('view', 'season');
        else url.searchParams.delete('view');
      }
      if (url.href !== location.href) history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    }
    if (selected === 'planner') {
      const plannerMount = root.querySelector<HTMLElement>('[data-season-planner]');
      if (plannerMount) void import('./season-planner-client.js').then(({ mountSeasonPlanner }) => {
        if (button.getAttribute('aria-selected') === 'true') mountSeasonPlanner(plannerMount, plannerMount.dataset.language === 'en' ? 'en' : 'sl', () => { void initMyRacesPage(root); });
      }).catch(() => { plannerMount.textContent = plannerMount.dataset.language === 'en' ? 'Could not open the planner. Reload the page to try again.' : 'Načrtovalnika ni bilo mogoče odpreti. Poskusite osvežiti stran.'; });
    }
    root.querySelectorAll<HTMLElement>('[data-my-races-panel]').forEach((panel) => { panel.hidden = panel.dataset.myRacesPanel !== selected; });
    const premiumNext=root.querySelector<HTMLElement>('[data-mr-premium-next]');
    if(premiumNext)premiumNext.hidden=selected!=='plan'||!premiumNext.firstElementChild;
    const seasonOverview=root.querySelector<HTMLElement>('[data-mr-season-overview]');if(seasonOverview)seasonOverview.hidden=selected!=='plan'||!seasonOverview.firstElementChild;
    tabs.forEach((tab) => { const active = tab === button; tab.setAttribute('aria-selected', String(active)); tab.tabIndex = active ? 0 : -1; });
    if(guidedMyRaces()){root.querySelector<HTMLElement>('.my-races-page')?.setAttribute('data-guided-view',selected);root.querySelectorAll<HTMLAnchorElement>('a[href]').forEach(a=>{const url=new URL(a.href,location.href);if(url.origin===location.origin&&/\/(moji-teki|my-races|iskalnik-tekov|find-races)\/$/.test(url.pathname)){url.searchParams.set('guided','1');const year=new URLSearchParams(location.search).get('year');if(year&&!url.searchParams.has('year'))url.searchParams.set('year',year);a.href=url.href;}});root.querySelectorAll<HTMLAnchorElement>('[data-language-switch]').forEach(a=>{const target=new URL(a.href);if(/\/(moji-teki|my-races)\/$/.test(target.pathname)){target.search=location.search;a.href=target.href;}});}
    syncGuidedNavigationYear();refreshCompletedFeedbackPrompts();
    document.dispatchEvent(new Event('stk:my-races-tab-changed'));
    if (selected === 'season') {
      const seasonMount = root.querySelector<HTMLElement>('[data-my-season-app]');
      if (seasonMount?.dataset.seasonLoading !== undefined) {
        seasonMount.closest<HTMLElement>('[data-my-races-panel="season"]')?.setAttribute('aria-busy', 'true');
      }
      const language = root.querySelector<HTMLElement>('[data-my-races-app]')?.dataset.language;
      trackStkPageLoadEventOnce(`season_viewed:${location.pathname}`, { event_type: 'season_viewed', language, placement: 'my_races', runner_mode:getRunnerAccount().mode });
      // Achievements are part of this same tab, not a separate user action.
    }
  };
  tabs.forEach((button, index) => {
    button.addEventListener('click', () => { selectTab(button, true); if (button.dataset.myRacesTab === 'season') void initMyRacesPage(root); });
    button.addEventListener('keydown', (event) => {
      const nextIndex = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
      if (nextIndex < 0) return;
      event.preventDefault(); tabs[nextIndex].focus(); selectTab(tabs[nextIndex], true);
      if (tabs[nextIndex].dataset.myRacesTab === 'season') void initMyRacesPage(root);
    });
  });
  const initialSearch = typeof window === 'undefined' ? '' : window.location.search;
  const initialView = new URLSearchParams(initialSearch).get('view') === 'planner' ? 'planner' : getInitialMyRacesView(initialSearch);
  const initialTab = tabs.find((tab) => tab.dataset.myRacesTab === initialView) ?? tabs[0];
  if (initialTab) selectTab(initialTab);
};

export const rebuildProgressiveRaceResolutions = (
  saved: SavedRace[],
  payloads: Record<string, unknown>,
  additionalRowsByYear: Partial<Record<PublicYear, AdditionalEventData[]>>,
  todayIso: string
) => {
  let items = sortResolvedSavedRaces(resolveSavedRaces(saved, payloads, todayIso));
  const attached = SUPPORTED_PUBLIC_YEARS.flatMap((year) => {
    const rows = additionalRowsByYear[year] ?? [];
    if (!rows.length || !isAdditionalDataEnabledForYear(year)) return [];
    return attachAdditionalDataByMasterRow(items.filter((item) => item.event?.year === year).map((item) => item.event!), rows, year);
  });
  if (!attached.length) return items;
  const byKey = new Map(attached.map((event) => [`${event.year}:${getStableEventId(event)}`, event]));
  return items.map((item) => byKey.has(item.key) ? { ...item, event: byKey.get(item.key)! } : item);
};


export const initMyRacesPage = async (root = document, refreshWatch = false) => {
  const mount = root.querySelector<HTMLElement>('[data-my-races-app]');
  if (!mount) return;
  if(accountPreviewEnabled)await readyRunnerStorage();
  // Keep the active completion draft intact across background account/data refreshes.
  if(guidedMyRaces()&&root.querySelector('dialog[data-past-race-picker][open]'))return;
  const isCurrentRender = beginMyRacesRender(mount);
  const language = mount.dataset.language === 'en' ? 'en' : 'sl';
  const guided = guidedMyRaces();
  mount.closest?.('.my-races-page')?.classList.toggle('mr-guided',guided);
  const labels = LABELS[language];
  const todayIso = getTodayIsoInLjubljana();
  const selectedYear = getPublicYearFromSearchParams(new URLSearchParams(typeof window === 'undefined' ? '' : window.location?.search ?? ''), todayIso);
  const storage = getStorage();
  const initialSaved = readSavedRaces(storage);
  setPendingFeedbackCandidates([]);
  const statsMount = root.querySelector<HTMLElement>('[data-my-races-stats]');
  const premiumNext=root.querySelector<HTMLElement>('[data-mr-premium-next]');
  const seasonOverview=root.querySelector<HTMLElement>('[data-mr-season-overview]');
  const accountHost=root.querySelector<HTMLElement>('[data-runner-account]');
  const recommendationMount=root.querySelector<HTMLElement>('[data-mr-recommendations]');
  const profileEnabled=root.querySelector<HTMLElement>('[data-runner-account]')?.dataset.profileEnabled==='true';
  if(typeof window!=='undefined'&&typeof window.addEventListener==='function'&&!recommendationListeners.has(mount)){recommendationListeners.add(mount);window.addEventListener('stk:preferences-saved',()=>{profileRecommendationCache.delete(mount);void initMyRacesPage(root);});}

  if (!storage || (!initialSaved.persistent && !initialSaved.state.races.length)) {
    if (statsMount) {statsMount.textContent = '';statsMount.hidden=false;}
    if(premiumNext){premiumNext.hidden=true;premiumNext.replaceChildren();delete premiumNext.dataset.markup;}
    if(seasonOverview){seasonOverview.hidden=true;seasonOverview.replaceChildren();}
    if(recommendationMount){recommendationMount.hidden=true;recommendationMount.replaceChildren();delete recommendationMount.dataset.markup;}
    trackStkPageLoadEventOnce(`my_races_viewed:${language}`, { event_type: 'my_races_viewed', language, placement: 'my_races', runner_mode:getRunnerAccount().mode });
    mount.innerHTML = `<p class="notice warning">${labels.storageError}</p>`;
    const seasonMount = root.querySelector<HTMLElement>('[data-my-season-app]');
    if (seasonMount) {
      seasonMount.innerHTML = mount.innerHTML;
      seasonMount.classList.remove('season-loading');
      delete seasonMount.dataset.seasonLoading;
      seasonMount.closest('[data-my-races-panel="season"]')?.removeAttribute('aria-busy');
    }
    return;
  }

  const saved = initialSaved.state.races;
  trackStkPageLoadEventOnce(`my_races_viewed:${language}`, { event_type: 'my_races_viewed', language, placement: 'my_races', runner_mode:getRunnerAccount().mode, results_count: saved.length });
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && !watchExpiryDays.has(mount)) {
    const revalidateDay = () => {
      const now = getTodayIsoInLjubljana();
      if (watchExpiryDays.get(mount) === now) return;
      watchExpiryDays.set(mount, now);
      void initMyRacesPage(root);
    };
    watchExpiryDays.set(mount, todayIso);
    const scheduleMidnight = () => {
      const day = getTodayIsoInLjubljana();
      const nextUtc = new Date(Date.parse(`${day}T00:00:00Z`) + 86400000);
      const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Ljubljana', hour: '2-digit', hourCycle: 'h23' }).format(nextUtc));
      window.setTimeout(() => { revalidateDay(); scheduleMidnight(); }, Math.max(1, nextUtc.getTime() - hour * 3600000 - Date.now()));
    };
    scheduleMidnight();
    const revisit = () => {
      if (document.visibilityState === 'hidden') return;
      watchExpiryDays.set(mount, getTodayIsoInLjubljana());
      void initMyRacesPage(root, true);
    };
    document.addEventListener('visibilitychange', revisit);
    window.addEventListener('pageshow', event => { if (event.persisted) revisit(); });
  }
  const requestCache: MyRacesRequestCache = pageDataCache.get(mount) ?? { master: new Map(), additional: new Map(), payloads: {}, additionalRows: {}, failedMasterYears: new Set() };
  pageDataCache.set(mount, requestCache);
  // Share only active requests. A new day owns a new cache, even if an old
  // transport ignores cancellation; its late result can never replace this one.
  if (!requestCache.watch || requestCache.watch.day !== todayIso || (refreshWatch && !requestCache.watch.requests.size)) {
    requestCache.watch?.controller.abort();
    requestCache.watch = { day: todayIso, requests: new Map(), controller: new AbortController() };
  }
  const watchCache = requestCache.watch;
  const deadlineWindow = getRaceWatchDeadlineWindow(todayIso);
  const watchPaths: Partial<Record<WatchKind, string>> = {
    recent: `/recent_updates?years=2026,2027&days=60&limit=${RACE_WATCH_RECENT_LIMIT}`
  };
  if (deadlineWindow) {
    const { year, from, to } = deadlineWindow;
    watchPaths.deadlines = `/deadlines?contract=2&year=${year}&from=${from}&to=${to}&limit=100`;
  }
  if (saved.some(race => race.year === '2027' && ['following', 'planning'].includes(race.status))) {
    watchPaths.deadlines2027 = `/deadlines?years=2026,2027&from=${todayIso}&to=${getRaceWatchWindowEnd(todayIso)}&limit=50`;
  }
  const watchKinds = Object.keys(watchPaths) as WatchKind[];
  const payloads = requestCache.payloads;
  const additionalRowsByYear = requestCache.additionalRows;
  const failedMasterYears = requestCache.failedMasterYears;
  let pastEvents: NonNullable<ReturnType<typeof mapPublicRaceEvent>>[] = [];
  let pastEventsState: 'idle' | 'loading' | 'ready' | 'error' = 'idle';
  let pickerYear:PublicYear=guided&&selectedYear===todayIso.slice(0,4)&&todayIso.endsWith('-01-01')&&SUPPORTED_PUBLIC_YEARS.includes(String(Number(selectedYear)-1) as PublicYear)?String(Number(selectedYear)-1) as PublicYear:selectedYear;
  let pickerYearExplicit=false;
  let pastLoadSequence=0;
  let pastSaving=false;
  // Keep the original lazy-loading contract: changing the season must not
  // fetch an unsaved year's Master or additional data until the picker opens.
  const requiredYears = [...new Set(saved.map((race) => race.year))].filter((year): year is PublicYear => SUPPORTED_PUBLIC_YEARS.includes(year as PublicYear));
  const pendingRequiredRequests = new Set(requiredYears.flatMap((year) => [payloads[year] === undefined ? `master:${year}` : '', additionalRowsByYear[year] === undefined ? `additional:${year}` : '']).filter(Boolean));
  const masterRequest = (year: PublicYear): Promise<unknown> => {
    const existing = requestCache.master.get(year);
    if (existing) return existing;
    const request = fetch(`${API_BASE}${buildMasterApiPath(year)}`, { headers: { Accept: 'application/json' } })
      .then((response) => { if (!response.ok) throw new Error(String(response.status)); return response.json(); })
      .then((payload) => { requestCache.payloads[year] = payload; requestCache.failedMasterYears.delete(year); return payload; })
      .catch((error) => { if (requestCache.master.get(year) === request) requestCache.master.delete(year); throw error; });
    requestCache.master.set(year, request);
    return request;
  };
  const additionalRequest = (year: PublicYear): Promise<AdditionalEventData[]> => {
    const existing = requestCache.additional.get(year);
    if (existing) return existing;
    const request = fetchAdditionalEventData(year)
      .then((rows) => { requestCache.additionalRows[year] = rows; return rows; })
      .catch((error) => { if (requestCache.additional.get(year) === request) requestCache.additional.delete(year); throw error; });
    requestCache.additional.set(year, request);
    return request;
  };

  const withSnapshots = (items: ReturnType<typeof resolveSavedRaces>) => {
    const snapshotState = backfillCompletedRaceSnapshots(storage, items, todayIso);
    const snapshots = new Map(snapshotState.snapshots.map((item) => [getCompletedRaceSnapshotKey(item), item]));
    return items.map((item) => ({ ...item, snapshot: snapshots.get(item.key) ?? null }));
  };
  let resolved = withSnapshots(rebuildProgressiveRaceResolutions(saved, payloads, additionalRowsByYear, todayIso));
  const setSeasonYear = (year: PublicYear) => {
    const url = new URL(window.location.href);
    url.searchParams.set('view', 'season');
    url.searchParams.set('year', year);
    window.history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
    syncGuidedNavigationYear();
  };

  const showCompletionFeedback = (race: Pick<SavedRace, 'title' | 'year' | 'eventId' | 'date'>, achievements: AchievementKey[], verifiedEvent:PublicRaceEvent|null) => {
    const feedback = root.querySelector<HTMLElement>('[data-my-races-completion]');
    const link = feedback?.querySelector<HTMLAnchorElement>('[data-my-races-completion-link]');
    const message = feedback?.querySelector<HTMLElement>('[data-my-races-completion-message]');
    const status = root.querySelector<HTMLElement>('[data-my-races-completion-status]');
    if (!feedback || !link || !message || !status) return;
    const en = language === 'en';
    const title = race.title ? `${race.title} · ` : '';
    const unlocked = achievements.map(key => ACHIEVEMENT_NAMES[language][key]).join(', ');
    message.textContent = `${title}${en ? 'Marked as completed.' : 'Tek je označen kot opravljen.'}${unlocked ? ` ${en ? 'Unlocked' : 'Osvojeno'} · ${unlocked}` : ''}`;
    status.textContent = message.textContent;
    feedback.dataset.completedRaceKey = getSavedRaceKey(race);
    let action=feedback.querySelector<HTMLElement>('[data-feedback-completion-action]');if(!action){action=document.createElement('span');action.dataset.feedbackCompletionAction='true';feedback.querySelector('[data-completion-plan-next]')?.before(action);}action.replaceChildren();
    const year = race.year as PublicYear;
    link.hidden = !SUPPORTED_PUBLIC_YEARS.includes(year);
    const dismiss = feedback.querySelector<HTMLButtonElement>('[data-dismiss-my-races-completion]');
    if (dismiss) dismiss.onclick = () => {
      feedback.hidden = true;refreshCompletedFeedbackPrompts();
      status.textContent = '';
      root.querySelector<HTMLButtonElement>('[data-my-races-tab][aria-selected="true"]')?.focus({ preventScroll: true });
    };
    if (!link.hidden) {
      const url = new URL(window.location.href);
      url.searchParams.set('view', 'season');
      url.searchParams.set('year', year);
      url.hash = '';
      link.href = url.href;
      link.textContent = en ? `View my ${year} season` : `Poglejte sezono ${year}`;
      link.onclick = (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        setSeasonYear(year);
        root.querySelector<HTMLButtonElement>('[data-my-races-tab="season"]')?.click();
        feedback.hidden = true;refreshCompletedFeedbackPrompts();
        const heading = root.querySelector<HTMLElement>('#my-season-title');
        heading?.focus();
      };
    }
    const plannerLink = feedback.querySelector<HTMLAnchorElement>('[data-completion-plan-next]');
    if(plannerLink&&guided)plannerLink.href='?view=planner&guided=1&year='+race.year;
    if (plannerLink) plannerLink.hidden = readSavedRaces(storage).state.races.some(r => r.date >= todayIso && ['planning','registered'].includes(r.status));
    feedback.hidden = false;
    // Never invite while a signed-in change is still pending. Recheck exact
    // current saved status and account boundary after durable acknowledgement.
    if(verifiedEvent&&action.isConnected){const before=getRunnerAccount();void settleRunnerStorage().then(ok=>{const now=getRunnerAccount(),stored=readSavedRaces(getRunnerStorage()).state.races.find(x=>getSavedRaceKey(x)===getSavedRaceKey(race));if(!ok||before.mode!==now.mode||before.context!==now.context||!action.isConnected||feedback.hidden||feedback.dataset.completedRaceKey!==getSavedRaceKey(race)||stored?.status!=='completed'||!sameSavedRaceEdition(stored,race))return;setFeedbackContextSurface(action,verifiedEvent,language,guided?guidedDetailPath(getSavedRaceDetailPath(verifiedEvent,language),race.year,'season'):getSavedRaceDetailPath(verifiedEvent,language),escapeHtml);});}
  };

  const saveRaceStatus = (race: Pick<SavedRace, 'eventId' | 'year' | 'date' | 'title'>, status: SavedRaceStatus, completionDetails?:{completedKm?:number;completedTimeSeconds?:number}) => {
    const key = getSavedRaceKey(race);
    const previousState = readSavedRaces(storage).state;
    const existing = previousState.races.find(savedRace => getSavedRaceKey(savedRace) === key);
    // Never attach an old race record to a newly reused catalogue row.
    if(existing&&!sameSavedRaceEdition(existing,race))return false;
    race = existing ?? race;
    if (existing?.status === status || (status === 'completed' && !isCompletionAllowed(race.date, getTodayIsoInLjubljana()))) return false;
    const year = race.year as PublicYear;
    const completion = status === 'completed'
      ? resolveSavedRaces([{ version: 2, ...race, status }], { [year]: payloads[year] }, todayIso)[0]
      : undefined;
    const published = completion ? getVerifiedCompletedEvent(completion, todayIso)?.distances : undefined;
    const result = setSavedRaceStatusInStorage(storage, status==='completed'&&completionDetails?{...race,...completionDetails}:race, status, published);
    const verified = readSavedRaces(storage);
    if (!result.persistent || !verified.persistent || getSavedRaceStatus(verified.state, race) !== status) return false;
    if (status === 'completed') {
      trackCompletionStamp(storage,previousState.races.some(item=>item.status==='completed'),'my_races',language);
      const previous = new Set(getSeasonAchievements(isRunnerAccount()?trustedSeasonAchievementItems(resolved,year,todayIso):resolved, year, todayIso).filter(item => item.achieved).map(item => item.key));
      // Compare on the same public and snapshot data so loading a race cannot
      // masquerade as an achievement earned by this action.
      const savedRace = verified.state.races.find(item => getSavedRaceKey(item) === key)!;
      const current = resolved.find(item => item.key === key);
      const [edition] = resolveSavedRaces([savedRace], { [year]: payloads[year] }, todayIso);
      const nowCompleted = { ...edition, snapshot: current?.snapshot };
      const verifiedEvent = getVerifiedCompletedEvent(nowCompleted, todayIso);
      if (verifiedEvent) upsertCompletedRaceSnapshot(storage, verifiedEvent);
      const after = [...resolved.filter(item => item.key !== nowCompleted.key), nowCompleted];
      const unlocked = getSeasonAchievements(isRunnerAccount()?trustedSeasonAchievementItems(after,year,todayIso):after, year, todayIso).filter(item => item.achieved && !previous.has(item.key)).map(item => item.key);
      // The confirmation here provides the season action. Other pages can still
      // display FeatureHint after completing a race from their own controls.
      showCompletionFeedback(race, unlocked,verifiedEvent??null);
    } else {
      const feedback = root.querySelector<HTMLElement>('[data-my-races-completion]');
      if (feedback?.dataset.completedRaceKey === getSavedRaceKey(race)){feedback.hidden=true;refreshCompletedFeedbackPrompts();}
    }
    dispatchSavedRacesChanged();
    return true;
  };

  const renderPastRacePickerResults = () => {
    const picker = root.querySelector<HTMLElement>('[data-past-race-picker]');
    const resultsMount = picker?.querySelector<HTMLElement>('[data-past-race-results]');
    if (!picker || !resultsMount || (guided&&resultsMount.querySelector('[data-mg-completed]'))) return;
    if (pastEventsState === 'loading' || pastEventsState === 'idle') { resultsMount.innerHTML = `<p role="status">${escapeHtml(labels.pastLoading)}</p>`; return; }
    if (pastEventsState === 'error') { resultsMount.innerHTML = `<p class="notice warning">${escapeHtml(labels.pastError)}</p>${guided?'<button type="button" class="button button-secondary-light" data-past-retry>'+(language==='en'?'Try again':'Poskusite znova')+'</button>':''}`; resultsMount.querySelector('[data-past-retry]')?.addEventListener('click',()=>void loadPastEvents()); return; }
    const query = picker.querySelector<HTMLInputElement>('[data-past-race-search]')?.value ?? '';
    const q = normalizeFinderSearchText(query.trim());
    if(guided&&!q){resultsMount.innerHTML='<p>'+(language==='en'?'Enter a race name or location.':'Vpišite ime teka ali kraj.')+'</p>';return;}
    const results = pastEvents.map(event=>{const title=normalizeFinderSearchText(event.title),place=normalizeFinderSearchText(event.place),hay=title+' '+place;const tokens=q.split(/\s+/).filter(Boolean);const hit=tokens.every(term=>hay.includes(term)||(guided&&term.length>=4&&hay.split(/\W+/).some(word=>word.startsWith(term.slice(0,-1))&&word.length>=term.length)));return {event,hit,score:title===q?10:title.includes(q)?5:place===q?4:hay.includes(q)?3:1};}).filter(x=>!q||x.hit).sort((a,b)=>b.score-a.score).slice(0,guided?15:30).map(x=>x.event);
    if (!results.length) { resultsMount.innerHTML = `<p>${escapeHtml(labels.pastEmpty)}</p>`; return; }
    resultsMount.innerHTML = results.map((event) => { const eventId = getStableEventId(event); const prior=readSavedRaces(storage).state.races.find(r=>r.year===event.year&&r.eventId===eventId); const mismatch=prior&&!sameSavedRaceEdition(prior,{year:event.year,eventId,date:event.date,title:event.title});const added=prior?.status==='completed'; return `<article class="past-race-result"><div><strong>${escapeHtml(event.title)}</strong><span>${escapeHtml(formatDate(event.date, language))} · ${escapeHtml(event.place)} · ${escapeHtml(formatSeasonRegionLabel(event.region, language))}</span></div><button class="button button-small" type="button" data-add-past-race="${escapeHtml(`${event.year}:${eventId}`)}"${added||mismatch ? ' disabled' : ''}>${mismatch?(language==='en'?'Saved edition differs':'Shranjena izvedba se razlikuje'):added ? (language === 'en' ? 'Already added' : 'Že dodano') : (language === 'en' ? 'I completed this race' : 'Opravil sem ta tek')}</button></article>`; }).join('');
    resultsMount.querySelectorAll<HTMLButtonElement>('[data-add-past-race]').forEach((button) => button.addEventListener('click', () => {
      const event = pastEvents.find(candidate => `${candidate.year}:${getStableEventId(candidate)}` === button.dataset.addPastRace);
      if (!event) return;
      const race = { eventId: getStableEventId(event), year: event.year, date: event.date, title: event.title };
      if(guided){
        const search=picker.querySelector<HTMLInputElement>('[data-past-race-search]');
        const kmChoices=[...new Set(parseRaceDistancesKm(event.distances))];
        resultsMount.innerHTML='<section class="mg-past-details"><h3>'+escapeHtml(event.title)+'</h3><p>'+escapeHtml(formatDate(event.date,language))+'</p><form data-mg-completed><label>'+(language==='en'?'Distance (optional)':'Razdalja (neobvezno)')+'<select name="km"><option value="">'+(language==='en'?'Not specified':'Brez izbire')+'</option>'+kmChoices.map(k=>'<option value="'+k+'"'+(kmChoices.length===1?' selected':'')+'>'+formatMyRaceKm(k,language)+'</option>').join('')+'</select></label><label>'+(language==='en'?'Personal time (optional)':'Osebni čas (neobvezno)')+'<input name="time" placeholder="hh:mm:ss" autocomplete="off"></label><p data-mg-completion-error role="status"></p><div class="mg-dialog-actions"><button type="button" class="button button-secondary-light" data-mg-past-back>'+(language==='en'?'Back':'Nazaj')+'</button><button type="submit" class="button button-primary">'+(language==='en'?'Save completed race':'Shranite opravljen tek')+'</button></div></form></section>';
        resultsMount.querySelector<HTMLSelectElement>('select[name=km]')?.focus();
        resultsMount.querySelector('[data-mg-past-back]')?.addEventListener('click',()=>{resultsMount.replaceChildren();renderPastRacePickerResults();search?.focus();});
        resultsMount.querySelector<HTMLFormElement>('form')?.addEventListener('submit',async e=>{
          e.preventDefault();if(pastSaving)return;const form=e.currentTarget as HTMLFormElement,values=new FormData(form),raw=String(values.get('km')||''),km=raw?Number(raw):undefined,seconds=parseCompletedTime(String(values.get('time')||''));const error=form.querySelector<HTMLElement>('[data-mg-completion-error]')!;
          if(!isCurrentRender()||Number.isNaN(seconds)||km!==undefined&&!kmChoices.includes(km)){error.textContent=language==='en'?'Check the entry.':'Preverite vnos.';return;}
          if(readSavedRaces(storage).state.races.length>=MAX_SAVED_RACES&&!isRaceSaved(readSavedRaces(storage).state,race)){error.textContent=language==='en'?'Saved race limit reached.':'Dosežena je omejitev shranjenih tekov.';return;}
          pastSaving=true;picker.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLButtonElement>('input,select,button').forEach(b=>b.disabled=true);
          const success=saveRaceStatus(race,'completed',{...(km!==undefined?{completedKm:km}:{}),...(seconds!=null?{completedTimeSeconds:seconds}:{})});
          const synced=success&&await settleRunnerStorage();pastSaving=false;if(synced){if(picker instanceof HTMLDialogElement)picker.close();picker.hidden=true;setSeasonYear(event.year as PublicYear);void initMyRacesPage(root);}else {picker.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLButtonElement>('input,select,button').forEach(b=>b.disabled=false);if(error.isConnected)error.textContent=language==='en'?'Save not confirmed. Refresh before retrying.':'Shranjevanje ni potrjeno. Pred ponovitvijo osvežite stran.';}
        });return;
      }
      if (saveRaceStatus(race, 'completed')) {
        if(guided&&picker instanceof HTMLDialogElement){picker.close();picker.hidden=true;root.querySelector('[data-toggle-past-races]')?.setAttribute('aria-expanded','false');}
        void initMyRacesPage(root);
      }
    }));
  };

  const seasonMount = root.querySelector<HTMLElement>('[data-my-season-app]');
  const bindPastRacePicker = (previous?: { query: string; year: string | undefined }) => {
    const picker = root.querySelector<HTMLElement>('[data-past-race-picker]');
    const toggle = root.querySelector<HTMLButtonElement>('[data-toggle-past-races]');
    if (!picker || !toggle) return;
    const search = picker.querySelector<HTMLInputElement>('[data-past-race-search]');
    picker.dataset.pickerYear = guided?pickerYear:selectedYear;
    if(guided){
      picker.setAttribute('aria-label',language==='en'?'Add a completed race':'Dodajte opravljen tek');
      const select=document.createElement('select');select.setAttribute('aria-label',language==='en'?'Race year':'Leto teka');
      select.innerHTML=SUPPORTED_PUBLIC_YEARS.map(y=>'<option value="'+y+'"'+(y===pickerYear?' selected':'')+'>'+y+'</option>').join('');
      picker.prepend(select);select.addEventListener('change',()=>{const year=select.value as PublicYear;if(SUPPORTED_PUBLIC_YEARS.includes(year)&&year!==pickerYear){pickerYearExplicit=true;pickerYear=year;picker.dataset.pickerYear=year;pastEvents=[];pastEventsState='idle';picker.querySelector('[data-past-race-results]')?.replaceChildren();void loadPastEvents();}});
    }
    const open = (userAction: boolean) => {
      picker.hidden = false;
      if(guided&&picker instanceof HTMLDialogElement&&!picker.open)picker.showModal();
      toggle.setAttribute('aria-expanded', 'true');
      if (userAction || guided || requestCache.master.has(selectedYear)) {
        if (pastEventsState === 'error' && !userAction) return;
        void loadPastEvents();
      } else if (pastEventsState === 'idle') {
        pastEventsState = 'error';
      }
      renderPastRacePickerResults();
    };
    if (previous?.year === selectedYear) {
      if (search) search.value = previous.query;
      open(false);
    }
    toggle.addEventListener('click', () => {
      if (picker.hidden) {
        open(true);
        search?.focus();
      } else {
        if(guided&&picker instanceof HTMLDialogElement)picker.close();
        picker.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
    if(guided&&picker instanceof HTMLDialogElement){
      picker.addEventListener('cancel',e=>{if(pastSaving)e.preventDefault();});
      picker.addEventListener('close',()=>{picker.hidden=true;toggle.setAttribute('aria-expanded','false');picker.querySelector('[data-past-race-results]')?.replaceChildren();if(picker.isConnected&&isCurrentRender())void initMyRacesPage(root);});
      picker.querySelector('[data-past-close]')?.addEventListener('click',()=>{if(!pastSaving){picker.hidden=true;toggle.setAttribute('aria-expanded','false');picker.close();}});
    }
    search?.addEventListener('input',()=>{if(pastSaving)return;if(guided)picker.querySelector('[data-past-race-results]')?.replaceChildren();renderPastRacePickerResults();});
  };

  const render = () => {
    if (!isCurrentRender() || (guided&&root.querySelector('dialog[data-past-race-picker][open]'))) return;
    setPendingFeedbackCandidates(requiredYears.every(y=>payloads[y]!==undefined&&!failedMasterYears.has(y))?resolved.filter(x=>x.savedRace.status==='completed').map(x=>getVerifiedCompletedEvent(x,todayIso)).filter((x):x is PublicRaceEvent=>!!x):[]);
    const active = document.activeElement as HTMLElement | null;
    const activeCard = active?.closest<HTMLElement>('[data-key]');
    const activeInPicker = active?.closest('[data-past-race-picker]');
    const picker = seasonMount?.querySelector<HTMLElement>('[data-past-race-picker]:not([hidden])');
    const previousPicker = picker&&(!guided||picker instanceof HTMLDialogElement&&picker.open) ? { query: picker.querySelector<HTMLInputElement>('[data-past-race-search]')?.value ?? '', year: picker.dataset.pickerYear } : undefined;
    const regionDetailsOpen = Boolean(seasonMount?.querySelector('.season-regions-disclosure[open]'));
    const achievementsOpen = Boolean(seasonMount?.querySelector('.mr-other-achievements[open]'));
    const activeDistance = active?.closest<HTMLFormElement>('[data-completed-distance]')?.dataset.distanceKey;
    const activeTime=active?.closest<HTMLFormElement>('[data-completed-time]')?.dataset.timeKey;
    const activeResult=active?.closest<HTMLFormElement>('[data-ms-result]')?.dataset.resultKey;
    const activeRaceDay=active?.closest<HTMLElement>('[data-race-day-panel]')?.dataset.raceDayKey;
    const activeCalendarKey=active?.closest<HTMLSelectElement>('[data-mr-calendar-choice]')?.dataset.calendarRaceKey;
    const watch = buildRaceWatch({ saved, masters: payloads, recent: watchCache.recent, deadlines: watchCache.deadlines, deadlines2027: watchCache.deadlines2027, todayIso, language });
    const viewItems = resolved.map(item => item.event ? { ...item, event: { ...item.event, verifiedDeadlines: watch.deadlines.filter(deadline => deadline.key === item.key) } } : item);
    const availableRegions = toApiRecords(payloads[selectedYear]).map((record, index) => mapPublicRaceEvent(record, selectedYear, index)?.region ?? '').filter(Boolean);
    updateSeasonMount(root, resolved, availableRegions, language, selectedYear, getSeasonFinderRegions(payloads, todayIso), (year) => {
      setSeasonYear(year);
      if(isRunnerAccount()&&year!==selectedYear&&buildSeasonPlus(resolved,year,todayIso).previousMonths)trackRunnerFeature('season_year_compared');
      void initMyRacesPage(root);
    }, todayIso, isRunnerAccount()||guided);
    if(guided&&seasonMount){
      if(todayIso.slice(0,4)>selectedYear)seasonMount.querySelector('.ms-discovery')?.remove();
      if(!resolved.some(i=>i.savedRace.year===selectedYear&&i.savedRace.status==='completed'))seasonMount.querySelector('.ms-nudge [data-ms-open-past]')?.closest('.ms-nudge')?.remove();
      // Preserve production's map/discovery pair; keep it together above result history.
      const mapGrid=seasonMount.querySelector('.ms-map')?.parentElement,history=seasonMount.querySelector('.ms-history');if(mapGrid&&history)history.before(mapGrid);
      seasonMount.querySelector<HTMLButtonElement>('[data-mg-history-prefs]')?.addEventListener('click',e=>{const el=e.currentTarget as HTMLButtonElement;if(isRunnerAccount())root.querySelector('[data-runner-account]')?.dispatchEvent(new CustomEvent('stk:history-preferences',{detail:{surface:el.dataset.historySurface,distance:el.dataset.historyDistance}}));else void readSmartPreferences().then(base=>{if(base?.mode!=='guest')return;const p=base.preferences;const surface=el.dataset.historySurface as RacePreferencesV1['surfaceCategories'][number],distance=el.dataset.historyDistance as RacePreferencesV1['distanceBuckets'][number];void openSmartPreferences(language,el,{initial:{...p,surfaceCategories:surface?[...new Set([...p.surfaceCategories,surface])]:p.surfaceCategories,distanceBuckets:distance?[...new Set([...p.distanceBuckets,distance])]:p.distanceBuckets}});});});
      seasonMount.querySelector<HTMLButtonElement>('[data-mg-profile-prefs]')?.addEventListener('click',e=>{if(isRunnerAccount())root.querySelector('[data-runner-account]')?.dispatchEvent(new Event('stk:open-preferences'));else void openSmartPreferences(language,e.currentTarget as HTMLButtonElement);});
    }
    if(guided&&seasonMount){
      const hero=seasonMount.querySelector('.ms-hero');
      hero?.querySelectorAll('.ms-main-race,.mg-season-prior').forEach(node=>node.remove());
      const mainGoal=renderSavedSeasonGoal(resolved,selectedYear,todayIso,language);
      if(hero&&mainGoal)hero.insertAdjacentHTML('beforeend',mainGoal);
      if(hero&&hero.classList.contains('ms-first-season')&&selectedYear==='2027'){
        const prior=getSeasonSummary(resolved,'2026',todayIso);
        const distances=prior.completed.map(i=>i.savedRace.completedKm??getPublishedCompletionKm(i,todayIso)).filter((v):v is number=>typeof v==='number');
        if(prior.completedCount)hero.insertAdjacentHTML('beforeend','<div class="mg-season-prior"><strong>2026 · '+prior.completedCount+' '+(language==='en'?'completed races':'opravljeni teki')+(distances.length?' · '+formatMyRaceKm(distances.reduce((a,b)=>a+b,0),language)+(distances.length<prior.completedCount?' ('+(language==='en'?'known distances':'znane razdalje')+')':''):'')+'</strong><a href="?view=season&year=2026&guided=1">'+(language==='en'?'View last season':'Poglejte preteklo sezono')+' →</a></div>');
      }
    }
    bindPastRacePicker(previousPicker);
    if((isRunnerAccount()||guided)&&seasonMount){bindSeasonPlus(seasonMount,resolved,selectedYear,getSeasonFinderRegions(payloads,todayIso),language,todayIso,(key,button)=>{void (async()=>{if(!isCurrentRender()||!isRunnerAccount()&&!guided)return;const event=getSeasonFinderRegions(payloads,todayIso).candidates.find(e=>e.year+':'+getStableEventId(e)===key);if(!event)return;const state=readSavedRaces(storage).state;const existing=state.races.find(r=>getSavedRaceKey(r)===key);if(existing||state.races.length>=MAX_SAVED_RACES)return;if(!availablePersonalRecommendations(getSeasonFinderRegions(payloads,todayIso).candidates,state.races,todayIso).some(e=>e.year+':'+getStableEventId(e)===key)){const feedback=button.closest('section')?.querySelector<HTMLElement>('[data-ms-challenge-feedback]');if(feedback)feedback.textContent=language==='en'?'Your plan or the race has changed. Refresh for new suggestions.':'Načrt ali tek se je spremenil. Osvežite predloge.';return;}button.disabled=true;const original=button.textContent;button.textContent=language==='en'?'Saving…':'Shranjujemo …';const ok=saveRaceStatus({eventId:getStableEventId(event),year:event.year,date:event.date,title:event.title},'planning');if(ok&&await settleRunnerStorage()&&getSavedRaceStatus(readSavedRaces(storage).state,{eventId:getStableEventId(event),year:event.year})==='planning'){trackRunnerFeature('season_challenge_accepted');if(isCurrentRender())void initMyRacesPage(root);}else if(button.isConnected){button.textContent=original;button.disabled=false;const feedback=button.closest('section')?.querySelector<HTMLElement>('[data-ms-challenge-feedback]');if(feedback)feedback.textContent=language==='en'?'Plan not confirmed. Refresh before retrying.':'Načrt ni potrjen. Pred ponovitvijo osvežite stran.';}})();});if(guided&&todayIso.slice(0,4)>selectedYear)seasonMount.querySelector('[data-ms-goal-mount]')?.remove();else if(profileEnabled&&isRunnerAccount())bindSeasonGoal(seasonMount,mount,language,selectedYear,resolved,todayIso,isCurrentRender,getSeasonFinderRegions(payloads,todayIso));else seasonMount.querySelector('[data-ms-goal-mount]')?.remove();}
    if(seasonMount)observeRacePlaceThumbnails(seasonMount);
    const achievementsDisclosure = seasonMount?.querySelector<HTMLDetailsElement>('.mr-other-achievements');
    if (achievementsDisclosure && achievementsOpen) achievementsDisclosure.open = true;
    seasonMount?.querySelectorAll<HTMLFormElement>('[data-ms-result]').forEach(form=>form.addEventListener('submit',event=>{event.preventDefault();void (async()=>{
      if(!isCurrentRender()||!isRunnerAccount()&&!guided)return;
      const kmInput=form.elements.namedItem('km') as HTMLInputElement,timeInput=form.elements.namedItem('time') as HTMLInputElement;
      if(!kmInput.reportValidity())return;const km=kmInput.value.trim()?kmInput.valueAsNumber:undefined;const seconds=parseCompletedTime(timeInput.value);const feedback=form.querySelector<HTMLElement>('[data-ms-result-feedback]');
      if(Number.isNaN(seconds)||km!==undefined&&(!Number.isFinite(km)||km<=0||km>1000)){if(feedback)feedback.textContent=language==='en'?'Enter a valid distance and time (hh:mm:ss).':'Vnesite veljavno razdaljo in čas (hh:mm:ss).';return;}
      const current=readSavedRaces(storage),key=form.dataset.resultKey,race=current.state.races.find(r=>getSavedRaceKey(r)===key);
      if(!current.persistent||race?.status!=='completed'||!isCompletionAllowed(race.date,todayIso))return;
      const submit=form.querySelector<HTMLButtonElement>('button');if(submit)submit.disabled=true;
      const result=writeSavedRaces(storage,{version:2,races:current.state.races.map(r=>getSavedRaceKey(r)===key?{...r,completedKm:km,completedTimeSeconds:seconds??undefined}:r)});
      if(result.persistent&&await settleRunnerStorage()){
        const after=readSavedRaces(storage).state.races.find(r=>getSavedRaceKey(r)===key);if(after?.completedKm===km&&after?.completedTimeSeconds===(seconds??undefined)){
          if((race.completedTimeSeconds===undefined&&seconds!==null)||(race.completedKm===undefined&&km!==undefined))trackRunnerFeature('season_result_added');dispatchSavedRacesChanged();if(isCurrentRender())void initMyRacesPage(root);return;
        }
      }
      if(feedback)feedback.textContent=language==='en'?'Result not confirmed. Refresh before retrying.':'Rezultat ni potrjen. Pred ponovitvijo osvežite stran.';if(submit)submit.disabled=false;
    })();}));
    const bindCompletedDistance = (container: HTMLElement | null) => container?.querySelectorAll<HTMLFormElement>('[data-completed-distance]').forEach(form => form.addEventListener('submit', event => {
      event.preventDefault();
      const input = form.elements.namedItem('km') as HTMLInputElement;
      if (!input.reportValidity()) return;
      const km = input.valueAsNumber;
      const current = readSavedRaces(storage);
      const key = form.dataset.distanceKey;
      const race = current.state.races.find(entry => getSavedRaceKey(entry) === key);
      if (!current.persistent || race?.status !== 'completed') return;
      const result = writeSavedRaces(storage, { version: 2, races: current.state.races.map(entry =>
        getSavedRaceKey(entry) === key ? { ...entry, completedKm: Number.isFinite(km) ? km : undefined } : entry) });
      if (!result.persistent) {
        const feedback = form.querySelector('[data-completed-distance-feedback]');
        if (feedback) feedback.textContent = language === 'en' ? 'Distance could not be saved.' : 'Razdalje ni bilo mogoče shraniti.';
        return;
      }
      dispatchSavedRacesChanged();
      void initMyRacesPage(root);
    }));
    const bindCompletedTime = (container: HTMLElement | null) => container?.querySelectorAll<HTMLFormElement>('[data-completed-time]').forEach(form => form.addEventListener('submit', event => {
      event.preventDefault();
      const input=form.elements.namedItem('time') as HTMLInputElement;
      const seconds=parseCompletedTime(input.value);
      const feedback=form.querySelector<HTMLElement>('[data-completed-time-feedback]');
      if(Number.isNaN(seconds)){if(feedback)feedback.textContent=language==='en'?'Enter a valid time (hh:mm:ss).':'Vnesite veljaven čas (hh:mm:ss).';return;}
      const current=readSavedRaces(storage);const key=form.dataset.timeKey;
      const race=current.state.races.find(entry=>getSavedRaceKey(entry)===key);
      if(!current.persistent||race?.status!=='completed'||!isCompletionAllowed(race.date,todayIso))return;
      const result=writeSavedRaces(storage,{version:2,races:current.state.races.map(entry=>getSavedRaceKey(entry)===key?{...entry,completedTimeSeconds:seconds??undefined}:entry)});
      if(!result.persistent){if(feedback)feedback.textContent=language==='en'?'Time could not be saved.':'Časa ni bilo mogoče shraniti.';return;}
      dispatchSavedRacesChanged(); void initMyRacesPage(root);
    }));
    bindCompletedDistance(seasonMount);
    bindCompletedTime(seasonMount);
    if (regionDetailsOpen) {
      const details = seasonMount?.querySelector<HTMLDetailsElement>('.season-regions-disclosure');
      if (details) details.open = true;
    }
    const activeFilter = (mount.dataset.activeStatusFilter && (mount.dataset.activeStatusFilter === 'all' || isSavedRaceStatus(mount.dataset.activeStatusFilter))) ? mount.dataset.activeStatusFilter as MyRacesStatusFilter : 'all';
    const counts = countSavedRaceStatuses(resolved);
    const ambiguousRows = new Map(requiredYears.map(year => [year, findAmbiguousRaceRows(toApiRecords(payloads[year]))]));
    const cardItems=viewItems.map((item):PlanItem=>{
      if(!isRunnerAccount()||!raceDayEditionMatches(item)||ambiguousRows.get(item.event.year as PublicYear)?.has(item.event.row))return item;
      return {...item,thumbnail:renderRacePlaceThumbnail(item.event,language,escapeHtml)};
    });
    const filtered=filterSavedRaceResolutionsByStatus(cardItems,activeFilter);
    const allUpcoming=cardItems.filter(item=>personalUpcomingRace(item,todayIso)).map(item=>item.status==='upcoming'?item:{...item,status:'upcoming' as const});
    const upcoming = filtered.filter(item => personalUpcomingRace(item,todayIso)).map((item): PlanItem => {
      if(item.status!=='upcoming')item={...item,status:'upcoming'};
      const { event, savedRace } = item;
      // A reused Master row must not lend its image to an older saved reference.
      if (!event || savedRace.date !== event.date || savedRace.title !== event.title ||
        ambiguousRows.get(event.year as PublicYear)?.has(event.row)) return item;
      return { ...item, thumbnail: renderRacePlaceThumbnail(event, language, escapeHtml) };
    });
    const exportableUpcoming = getExportableUpcomingRaceEvents(resolved, language,todayIso);
    const exportableRegistered = getExportableUpcomingRaceEvents(filterSavedRaceResolutionsByStatus(resolved, 'registered'), language,todayIso);
    const skipped=allUpcoming.filter(item=>!personalRaceCalendar(item,language).input).length;
    const exportToolbar = renderExportToolbar(upcoming.length > 0 && exportableUpcoming.length > 0, exportableRegistered.length > 0, labels,skipped,language);
    const shareable = resolved
      .filter(item => item.status === 'upcoming' && item.savedRace.status !== 'completed' && item.event &&
        item.savedRace.date === item.event.date && item.savedRace.title === item.event.title &&
        !ambiguousRows.get(item.event.year as PublicYear)?.has(item.event.row))
      .map(item => toSharedRaceSelectionEntry(item.event!))
      .filter((entry): entry is SharedRaceSelectionEntry => Boolean(entry));
    const shareEntries = shareable.slice(0, MAX_SHARED_RACES);
    const en = language === 'en';
    const completed = filtered.filter(item => item.savedRace.status === 'completed');
    const past = filtered.filter(item => item.event && !personalUpcomingRace(item,todayIso) && item.savedRace.status !== 'completed');
    const unresolved = filtered.filter(item => !item.event && item.savedRace.status !== 'completed');
    const section = (items: PlanItem[], name: string, title: string) => items.length
      ? `<section class="my-races-secondary" data-my-races-group="${name}"><h2>${title}</h2>${renderRaceAgenda(items, labels, language, todayIso)}</section>` : '';
    const updateStatusMount = root.querySelector<HTMLElement>('[data-my-races-update-status-mount]');
    if (updateStatusMount) updateStatusMount.innerHTML = pendingRequiredRequests.size ? guided ? `<p class="muted-note" role="status" aria-live="polite" data-my-races-update-status>${escapeHtml(language==='en'?'Checking remaining details. Your saved races are available.':'Preverjamo še podrobnosti. Shranjeni teki so na voljo.')}</p>` : `<p class="muted-note" role="status" aria-live="polite" data-my-races-update-status>${escapeHtml(labels.updating)}</p>` : '';
    const hasRequiredMasterFailure = requiredYears.some((year) => failedMasterYears.has(year));
    const deadlines = getUpcomingSavedRaceDeadlines({ items: upcoming, todayIso, windowDays: Number.MAX_SAFE_INTEGER, limit: 1 });
    const shareToolbar = renderShareToolbar(shareable.length, language);
    const watchLoading = watchKinds.some(kind => watchCache[kind] === undefined) ||
      requiredYears.some(year => pendingRequiredRequests.has(`master:${year}`));
    const openDisclosures = new Set([...mount.querySelectorAll<HTMLDetailsElement>('[data-my-races-disclosure][open]')].map(item => item.dataset.myRacesDisclosure));
    if (statsMount) {statsMount.innerHTML = guided?renderGuidedHeader(resolved,language,todayIso,pendingRequiredRequests):renderOverviewStats(resolved, selectedYear, todayIso, language, pendingRequiredRequests);statsMount.hidden=guided?!statsMount.innerHTML:accountPreviewEnabled&&!isRunnerAccount()&&!saved.length; if(guided)statsMount.querySelectorAll<HTMLButtonElement>('[data-mg-header-filter]').forEach(button=>button.onclick=()=>{const status=button.dataset.mgHeaderFilter;if(status==='completed'){root.querySelector<HTMLButtonElement>('[data-my-races-tab="season"]')?.click();return;}mount.dataset.activeStatusFilter=status||'all';root.querySelector<HTMLButtonElement>('[data-my-races-tab="plan"]')?.click();render();const filters=mount.querySelector<HTMLElement>('.my-races-status-filters');filters?.scrollIntoView({block:'start'});});}
    // Isolated pilot: existing paths, data model and member access stay unchanged.
    const preview=guided||new URLSearchParams(window.location.search).get('plan')==='2';
    const focusReady=preview&&activeFilter==='all'&&!hasRequiredMasterFailure&&!pendingRequiredRequests.size&&allUpcoming.length>0;
    const gapSource=focusReady?prepareGap(cardItems,payloads,additionalRowsByYear,todayIso):null;
    const actionable=focusReady?upcoming.filter(i=>raceDayEditionMatches(i)&&i.savedRace.status!=='registered'):[];
    const due=getUpcomingSavedRaceDeadlines({items:actionable,todayIso,windowDays:14,limit:1});
    const hasChange=focusReady&&upcoming.some(i=>i.event&&!i.ambiguousMasterIdentity&&i.event.title===i.savedRace.title&&i.event.date!==i.savedRace.date);
    const conflict=focusReady?groupPlannedRacesOnSameDay(upcoming)[0]:undefined;
    const hint=!focusReady?'':hasChange?renderNextStepSummary(due,upcoming,labels,language):conflict?
      `<a class="pf-warning" href="#${escapeHtml(getRaceCardId(conflict.races[0].key))}">${en?'Review races on the same day':'Preverite teke na isti dan'} · ${escapeHtml(formatDate(conflict.date,language))} →</a>`:
      renderNextStepSummary(due,[],labels,language);
    const hero=focusReady&&!guided?renderFocusNext(allUpcoming,language,todayIso,Boolean(gapSource&&!hasChange&&!conflict&&!due.length),hint):'';
    if(premiumNext){
      const hasUnresolvedUpcoming=resolved.some(item=>!item.event&&item.savedRace.status!=='completed'&&(!item.savedRace.date||item.savedRace.date>=todayIso));
      const markup=guided?(!allUpcoming.length&&!hasUnresolvedUpcoming&&!pendingRequiredRequests.size&&!hasRequiredMasterFailure?renderPremiumChallenge(language,premiumDiscoveryYear(todayIso),true):gapSource&&!hasChange&&!conflict&&!due.length?'<details class="pg mg-gap" data-plan-gap><summary>'+(en?'Find a race in between':'Poiščite vmesni tek')+'</summary><div data-gap-box></div></details>':''):hero||(isRunnerAccount()?(renderPremiumNext(allUpcoming,language,todayIso)||(!allUpcoming.length&&!hasUnresolvedUpcoming&&!pendingRequiredRequests.size&&!hasRequiredMasterFailure?renderPremiumChallenge(language,premiumDiscoveryYear(todayIso)):'')):'');
      if(premiumNext.dataset.markup!==markup){premiumNext.innerHTML=markup;premiumNext.dataset.markup=markup;}
      premiumNext.hidden=!markup||root.querySelector('[data-my-races-tab="plan"]')?.getAttribute('aria-selected')!=='true';
      observeRacePlaceThumbnails(premiumNext);
      const disclosure=premiumNext.querySelector<HTMLElement>('[data-plan-gap]');
      if(disclosure&&gapSource)bindGap(disclosure,gapSource,language,escapeHtml,(title)=>{
        const feedback=root.querySelector<HTMLElement>('[data-sp-plan-feedback]');
        if(feedback){
          feedback.hidden=false;
          feedback.textContent=(en?'Added to plan · ':'Dodano v načrt · ')+title;
          feedback.tabIndex=-1;
          feedback.focus();
        }
        void initMyRacesPage(root);
      });
      const jump=premiumNext.querySelector<HTMLAnchorElement>('[data-mr-premium-jump]');
      if(jump)jump.onclick=e=>{
        e.preventDefault();
        const findTarget=()=>{
          const candidate=mount.querySelector<HTMLElement>(jump.hash);
          return candidate?.closest<HTMLElement>('article.my-race-card')?.id===jump.dataset.mrCardId?candidate:null;
        };
        let target=findTarget();
        if(!target&&mount.dataset.activeStatusFilter!=='all'){
          mount.dataset.activeStatusFilter='all';render();target=findTarget();
        }
        if(target){target.tabIndex=-1;target.scrollIntoView({block:'start'});target.focus({preventScroll:true});}
      };
    }
    if(seasonOverview){
      const overview=(guided||isRunnerAccount())?renderSeasonOverview(resolved,selectedYear,todayIso,language):'';
      const markup=guided&&overview?(''+overview):hero&&overview?`<details class="pf-season"><summary>${en?'Season progress':'Napredek sezone'} · ${selectedYear}</summary>${overview}</details>`:overview;
      if(seasonOverview.dataset.markup!==markup){seasonOverview.innerHTML=markup;seasonOverview.dataset.markup=markup;}
      seasonOverview.hidden=!markup||root.querySelector('[data-my-races-tab="plan"]')?.getAttribute('aria-selected')!=='true';
      if(isRunnerAccount()){const badge=dashboardBadge(resolved,selectedYear,todayIso,language);stateBadge(accountHost,badge?ACHIEVEMENT_NAMES[language][badge.key]:null);}
    }
    if(recommendationMount){
      const context=getRunnerAccount().context;
      if(guided){
        const mode=getRunnerAccount().mode;
        if(mode==='guest'||mode==='account'&&profileEnabled&&context){
          const ready:Promise<PreferenceContext|null>=mode==='guest'?Promise.resolve({mode:'guest',preferences:readRacePreferences(getGuestStorage()).preferences}):getRecommendationPreferences(mount,context).then(p=>p?{mode:'account',context,profile:p.profile,preferences:p.preferences}:null);
          void ready.then(async base=>{
            if(!base||!isCurrentRender()||getRunnerAccount().mode!==mode||mode==='account'&&getRunnerAccount().context!==context)return;
            const p=base.preferences,account=base.mode==='account',year=premiumDiscoveryYear(todayIso);
            if(account)accountHost?.dispatchEvent(new CustomEvent('stk:runner-display',{detail:{name:base.profile.displayName}}));
            if((p.active||!allUpcoming.length)&&payloads[year]===undefined&&!requestCache.failedMasterYears.has(year)){try{await masterRequest(year);}catch{failedMasterYears.add(year);}}
            if(!isCurrentRender()||getRunnerAccount().mode!==mode||account&&getRunnerAccount().context!==context)return;
            const actions=root.querySelector('[data-guided-actions]');if(!actions)return;
            let wrap=root.querySelector<HTMLElement>('[data-guided-smart]');if(!wrap){wrap=document.createElement('section');wrap.dataset.guidedSmart='true';wrap.className='mg-smart-section';(root.querySelector('[data-guided-rail]')??root.querySelector('[data-my-races-panel="plan"]'))?.append(wrap);}
            // Exactly one next useful suggestion; preference card, transfer, habit, or recommendations.
            let dismiss=smartDismissed.get(mount);if(!dismiss){dismiss=new Set();smartDismissed.set(mount,dismiss);}
            const local=account?readRacePreferences(getGuestStorage()).preferences:null;
            const merged=local?.active?mergeMissingPreferences(p,local):p;
            const transfer=account&&local?.active&&JSON.stringify(merged)!==JSON.stringify(p);
            const habit=suggestRaceHabit(resolved,p,todayIso);
            const habitKey=habit?'habit:'+JSON.stringify(habit):'';
            let habitCooldown=false,guestSkipped=false,sessionSkipped=new Set<string>();try{guestSkipped=mode==='guest'&&localStorage.getItem('stk-guided-pref-dismissed')==='1';habitCooldown=Date.now()-Number(localStorage.getItem('stk-guided-habit-snoozed')||0)<7*86400000;sessionSkipped=new Set((sessionStorage.getItem('stk-guided-smart-dismissed')||'').split(',').filter(Boolean));}catch{}
            // Store only generic UI dismissal flags, not account context or personal history.
            const sessionFlag=(kind:string)=>mode+':'+kind;
            const transferKey='transfer:'+JSON.stringify(merged);
            let card='',kind='';
            if(transfer&&!dismiss.has(transferKey)&&!sessionSkipped.has(sessionFlag('transfer'))){kind='transfer';card='<div><strong>'+(en?'Keep your preferences across devices':'Ohranite želje na vseh napravah')+'</strong><p>'+(en?'Your device has preferences. Review missing choices before adding them to your account.':'Na napravi imate želje. Preglejte dopolnitev; obstoječe želje v računu ostanejo.')+'</p></div><div class="mg-smart-controls"><button class="button button-primary" data-smart-transfer>'+(en?'Review preferences':'Preglejte želje')+'</button><button class="button button-secondary-light" data-smart-dismiss>'+(en?'Not now':'Ne zdaj')+'</button></div>';}
            else if(habit&&!habitCooldown&&!dismiss.has(habitKey)&&!sessionSkipped.has(sessionFlag('habit'))){kind='habit';const category=habit.region??(habit.surface?({road:en?'Road':'Cesta',trail:'Trail',mountain:en?'Mountain':'Gorski teki'}[habit.surface]):({'up-to-5':'≤ 5 km','over-5-to-10':'5–10 km','over-10-to-half':'10–21 km','over-half-to-marathon':'21–42 km',ultra:'Ultra'}[habit.distance!]));card='<div><strong>'+escapeHtml((en?'A preference from your races: ':'Želja iz vaših tekov: ')+category)+'</strong><p>'+escapeHtml(en?habit.count+' of '+habit.total+' '+habit.kind+' races match. Add this preference?':'Ujemanje pri '+habit.count+' od '+habit.total+' '+(habit.kind==='completed'?'opravljenih':'shranjenih')+' tekov. Dodamo to željo?')+'</p></div><div class="mg-smart-controls"><button class="button button-primary" data-smart-habit>'+(en?'Use it':'Upoštevajte')+'</button><button class="button button-secondary-light" data-smart-edit>'+(en?'Adjust':'Prilagodite')+'</button><button class="button button-secondary-light" data-smart-dismiss>'+(en?'Not now':'Ne zdaj')+'</button></div>';}
            else if(!p.active&&!guestSkipped&&!dismiss.has('intro')&&!sessionSkipped.has(sessionFlag('intro'))){kind='intro';card='<div><strong>'+(en?'Make STK yours · 30 seconds':'Prilagodite STK sebi · 30 sekund')+'</strong><p>'+(account?(en?'Choose terrain, distance or region. Your profile remembers your choices.':'Izberite podlago, razdaljo ali regijo. Profil si zapomni vaše želje.'):(en?'Choose terrain, distance or region. See suitable races even without an account.':'Izberite podlago, razdaljo ali regijo. Takoj najdite primerne teke tudi brez računa.'))+'</p></div><div class="mg-smart-controls"><button class="button button-primary" data-smart-edit data-mr-edit-preferences>'+(en?'Show races for me':'Pokažite teke zame')+'</button><button class="button button-small button-secondary-light" data-mg-skip data-smart-dismiss>'+(en?'Skip':'Preskočite')+'</button></div>';}
            const recommendation=p.active?renderSmartRecommendations(p,payloads,saved,language,todayIso,year,account):!allUpcoming.length?renderPremiumRecommendations(null,payloads,saved,language,todayIso,true):'';
            const recommendationMarkup=recommendation;
            const html=(card?'<section class="mg-pref-nudge">'+card+'</section>':'')+recommendationMarkup+(!card&&!p.active?'<button class="button button-small button-secondary-light" data-smart-edit>'+(en?'Set running preferences':'Nastavite tekaške želje')+'</button>':'');
            if(wrap.dataset.markup!==html){wrap.innerHTML=html;wrap.dataset.markup=html;}
            recommendationMount.hidden=true;recommendationMount.replaceChildren();delete recommendationMount.dataset.markup;
            observeRacePlaceThumbnails(wrap);
            wrap.querySelectorAll<HTMLButtonElement>('[data-smart-save-race]').forEach(btn=>btn.onclick=async()=>{if(!isCurrentRender()||getRunnerAccount().mode!==mode||account&&getRunnerAccount().context!==context)return;const y=btn.dataset.smartYear as PublicYear;const events=toApiRecords(payloads[y]),ambiguous=findAmbiguousRaceRows(events);const event=events.map(r=>mapPublicRaceEvent(r,y,0)).find(e=>e&&getStableEventId(e)===btn.dataset.smartSaveRace&&!ambiguous.has(e.row)&&e.date>=todayIso);if(!event)return;const race={eventId:getStableEventId(event),year:y,date:event.date,title:event.title};if(getSavedRaceStatus(readSavedRaces(storage).state,race))return;btn.disabled=true;const original=btn.textContent;btn.textContent=en?'Saving…':'Shranjujemo …';const ok=saveRaceStatus(race,'following');if(ok&&await settleRunnerStorage()&&getSavedRaceStatus(readSavedRaces(storage).state,race)==='following'){btn.textContent=en?'Following':'Spremljam';dispatchSavedRacesChanged();if(isCurrentRender())void initMyRacesPage(root);}else if(btn.isConnected){btn.disabled=false;btn.textContent=original;const feedback=document.createElement('span');feedback.setAttribute('role','status');feedback.textContent=en?'Save not confirmed.':'Shranjevanje ni potrjeno.';btn.after(feedback);}});
            wrap.querySelectorAll<HTMLButtonElement>('[data-smart-edit]').forEach(btn=>btn.onclick=()=>void openSmartPreferences(language,btn,{intro:kind==='intro',initial:kind==='habit'?{...p,surfaceCategories:habit?.surface?[...p.surfaceCategories,habit.surface]:p.surfaceCategories,distanceBuckets:habit?.distance?[...p.distanceBuckets,habit.distance]:p.distanceBuckets,regions:habit?.region?[...p.regions,habit.region]:p.regions}:undefined}));
            const importBtn=wrap.querySelector<HTMLButtonElement>('[data-smart-transfer]');if(importBtn)importBtn.onclick=()=>void openSmartPreferences(language,importBtn,{initial:merged});
            const skip=wrap.querySelector<HTMLButtonElement>('[data-smart-dismiss]');if(skip)skip.onclick=()=>{dismiss!.add(kind==='transfer'?transferKey:kind==='habit'?habitKey:'intro');try{sessionSkipped.add(sessionFlag(kind));sessionStorage.setItem('stk-guided-smart-dismissed',[...sessionSkipped].join(','));}catch{}if(kind==='habit')try{localStorage.setItem('stk-guided-habit-snoozed',String(Date.now()));}catch{}if(kind==='intro'&&!account)try{localStorage.setItem('stk-guided-pref-dismissed','1');}catch{}skip.closest('.mg-pref-nudge')?.remove();wrap!.dataset.markup='';void initMyRacesPage(root);};
            const use=wrap.querySelector<HTMLButtonElement>('[data-smart-habit]');if(use&&habit)use.onclick=async()=>{if(smartPending.has(mount))return;smartPending.add(mount);use.disabled=true;const next={...p,active:true,surfaceCategories:habit.surface?[...p.surfaceCategories,habit.surface]:p.surfaceCategories,distanceBuckets:habit.distance?[...p.distanceBuckets,habit.distance]:p.distanceBuckets,regions:habit.region?[...p.regions,habit.region]:p.regions};const done=await saveSmartPreferences(base,next);smartPending.delete(mount);if(done){dismiss!.add(habitKey);window.dispatchEvent(new Event('stk:preferences-saved'));}else if(use.isConnected){use.disabled=false;const status=document.createElement('p');status.setAttribute('role','status');status.textContent=en?'Save not confirmed. Refresh and retry.':'Shranjevanje ni potrjeno. Osvežite in poskusite znova.';use.parentElement?.append(status);}};
          });
        }else{root.querySelector('[data-guided-smart]')?.remove();recommendationMount.hidden=true;}
      }else if(profileEnabled&&isRunnerAccount()&&context){
        void getRecommendationPreferences(mount,context).then(async p=>{
          if(!isCurrentRender()||!isRunnerAccount()||getRunnerAccount().context!==context)return;
          if(!p){recommendationMount.hidden=true;recommendationMount.replaceChildren();delete recommendationMount.dataset.markup;return;}
          accountHost?.dispatchEvent(new CustomEvent('stk:runner-display',{detail:{name:p.displayName}}));
          if(p.preferences.active||!allUpcoming.length){
            // Reuse the published calendar request/cache, and only load one year
            // on demand when an opted-in runner has no upcoming calendar data.
            const year=premiumDiscoveryYear(todayIso);
            if(payloads[year]===undefined&&!requestCache.failedMasterYears.has(year)){
              try{await masterRequest(year);}catch{failedMasterYears.add(year);}
              if(!isCurrentRender()||!isRunnerAccount()||getRunnerAccount().context!==context)return;
            }
          }
          let html=renderPremiumRecommendations(p.preferences,payloads,saved,language,todayIso);
          if(guided&&!p.preferences.active){
            let skipped=false;try{skipped=localStorage.getItem('stk-guided-pref-dismissed')==='1';}catch{}
            if(!skipped){const nudge=root.querySelector('[data-guided-actions]');const existing=root.querySelector('.mg-pref-nudge');if(nudge&&!existing)nudge.insertAdjacentHTML('afterend','<section class="mg-pref-nudge"><div><strong>'+(en?'Make STK yours':'Prilagodite STK sebi')+'</strong><p>'+(en?'Choose distances, terrain and regions once, for better recommendations.':'Enkrat izberite razdalje, podlago in regije za boljše predloge.')+'</p></div><button type="button" data-mr-edit-preferences class="button button-primary">'+(en?'Set preferences':'Nastavite želje')+'</button><button type="button" data-mg-skip class="button button-small button-secondary-light">'+(en?'Skip':'Preskočite')+'</button></section>');}else root.querySelector('.mg-pref-nudge')?.remove();
          }
          if(guided&&p.preferences.active)root.querySelector('.mg-pref-nudge')?.remove();
          if(recommendationMount.dataset.markup!==html){recommendationMount.innerHTML=html;recommendationMount.dataset.markup=html;}
          recommendationMount.hidden=false;observeRacePlaceThumbnails(recommendationMount);
          root.querySelectorAll<HTMLButtonElement>('[data-mr-edit-preferences]').forEach(edit=>edit.onclick=()=>root.querySelector('[data-runner-account]')?.dispatchEvent(new Event('stk:open-preferences')));
          const skip=root.querySelector<HTMLButtonElement>('[data-mg-skip]');if(skip)skip.onclick=()=>{try{localStorage.setItem('stk-guided-pref-dismissed','1');}catch{}root.querySelector('.mg-pref-nudge')?.remove();};
        });
      }else{recommendationMount.hidden=true;recommendationMount.replaceChildren();delete recommendationMount.dataset.markup;profileRecommendationCache.delete(mount);if(guided)root.querySelector('.mg-pref-nudge')?.remove();}
    }
    if(guided){
      const host=root.querySelector<HTMLElement>('[data-my-races-panel="plan"]');
      if(host){
        host.dataset.guidedPopulated=String(allUpcoming.length>0);
        const dashboard=host.querySelector<HTMLElement>('.mr-dashboard-overview');
        const smart=host.querySelector<HTMLElement>('[data-guided-smart]');
        let rail=host.querySelector<HTMLElement>('[data-guided-rail]');
        if(allUpcoming.length){
          if(!rail){rail=document.createElement('aside');rail.dataset.guidedRail='';rail.className='mg-right-rail';host.append(rail);}
          if(dashboard&&dashboard.parentNode!==rail)rail.prepend(dashboard);
          if(smart&&smart.parentNode!==rail)rail.append(smart);
        }else if(rail){if(dashboard)host.prepend(dashboard);if(smart)host.append(smart);rail.remove();}
      }
      let actions=host?.querySelector<HTMLElement>('[data-guided-actions]');
      if(host&&!actions){
        actions=document.createElement('section');actions.dataset.guidedActions='true';actions.className='mr-guided-actions';actions.setAttribute('aria-label',en?'What would you like to do?':'Kaj želite narediti?');
        actions.innerHTML='<a class="mg-action mg-main" href="'+(en?'/en/find-races/':'/iskalnik-tekov/')+'?year='+selectedYear+'&guided=1&from_plan='+selectedYear+'"><span class="mg-icon">'+renderActionIcon('facts')+'</span><span><strong>'+(en?'Find a race':'Poiščite tek')+'</strong><small>'+(en?'Add a single upcoming race':'Dodajte posamezno prireditev')+'</small></span><i>›</i></a><button type="button" class="mg-action mg-secondary" data-guided-plan><span class="mg-icon">'+renderActionIcon('calendar')+'</span><span><strong>'+(en?'Plan your season':'Načrtujte sezono')+'</strong><small>'+(en?'Get a personalized race plan':'Pridobite predlog več tekov')+'</small></span><i>›</i></button>';
        host.prepend(actions);
        actions.querySelector('[data-guided-plan]')?.addEventListener('click',()=>root.querySelector<HTMLButtonElement>('[data-my-races-tab="planner"]')?.click());
      }
      const slot=premiumNext?.querySelector('[data-guided-action-slot]');
      if(actions&&host){if(slot&&actions.parentNode!==slot)slot.append(actions);else if(!slot&&actions.parentNode!==host)host.prepend(actions);const planner=actions.querySelector<HTMLButtonElement>('[data-guided-plan]');if(planner)planner.hidden=allUpcoming.some(i=>i.savedRace.status==='planning'||i.savedRace.status==='registered');}

    }
    const storageWarning = !initialSaved.persistent ? `<p class="notice warning">${labels.storageError}</p>` : '';
    if (!saved.length) {
      mount.innerHTML = `${guided?'<section class="my-races-empty"><h2>'+(en?'Your races':'Vaši teki')+'</h2><p>'+(en?'Your saved races will appear here.':'Tukaj se bodo prikazali vaši shranjeni teki.')+'</p></section>':renderEmptyPlan(language)}${renderLocalNotice(language)}`;
    } else {
      if (!mount.querySelector('[data-my-races-plan-top]')) {
        mount.innerHTML = `<div data-my-races-plan-top></div>
          ${renderStatusFilters(counts, activeFilter, resolved.length, language)}
          <div class="my-races-plan-content" data-my-races-plan-content></div>`;
        mount.querySelectorAll<HTMLButtonElement>('[data-my-races-status-filter]').forEach(button => button.addEventListener('click', () => {
          mount.dataset.activeStatusFilter = button.dataset.myRacesStatusFilter || 'all';
          void initMyRacesPage(root);
        }));
      }
      mount.querySelectorAll<HTMLButtonElement>('[data-my-races-status-filter]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.myRacesStatusFilter === activeFilter));
        const count = button.querySelector<HTMLElement>('[data-my-races-status-count]')!;
        const status = button.dataset.myRacesStatusFilter as MyRacesStatusFilter;
        count.textContent = String(status === 'all' ? resolved.length : counts[status]);
        if(guided){button.hidden=status!=='all'&&!counts[status]&&status!==activeFilter;count.hidden=true;}
      });
      if(guided){const filters=mount.querySelector<HTMLElement>('.my-races-status-filters');if(filters)filters.hidden=activeFilter==='all'&&SAVED_RACE_STATUSES.filter(k=>counts[k]>0).length<=1;}
      mount.querySelector<HTMLElement>('[data-my-races-plan-top]')!.innerHTML = `
        ${storageWarning}
        ${hasRequiredMasterFailure ? `<p class="notice warning">${labels.apiError}</p>` : ''}
        ${!guided&&(!isRunnerAccount()||allUpcoming.length)?renderPlanStats(resolved, language, todayIso):''}
        ${guided?(hasChange?renderNextStepSummary([],upcoming,labels,language):''):hero?'':renderNextStepSummary(deadlines, upcoming, labels, language)}
`;
      mount.querySelector<HTMLElement>('[data-my-races-plan-content]')!.innerHTML = `
        ${guided&&saved.filter(canBulkRemoveRace).length>1?'<div class="mg-list-tools"><button class="button button-small button-secondary-light" data-guided-manage title="'+(en?'Select several future races to remove':'Označite več prihodnjih tekov za odstranitev')+'" type="button">'+(en?'Edit list':'Uredite seznam')+'</button><details class="mg-context-help"><summary aria-label="'+(en?'List help':'Pomoč za seznam')+'">ⓘ</summary><span>'+(en?'Select several future races to remove. Completed races are protected.':'Izberite več prihodnjih tekov za odstranitev. Opravljeni teki so zaščiteni.')+'</span></details></div>':''}
        ${guided?renderGuidedWatch(watch,saved.length,language,watchLoading,todayIso):''}
        ${!filtered.length ? `<p>${labels.emptyFilter}</p>` : ''}
        ${upcoming.length ? `<section><h2>${labels.upcoming}</h2>
          ${renderSameDayNotes(upcoming.filter(item => !ambiguousRows.get(item.event?.year as PublicYear)?.has(item.event?.row ?? '')), language)}
          ${renderRaceAgenda(upcoming, labels, language, todayIso, true)}</section>` : ''}
        ${past.length ? `<details data-my-races-disclosure="past" class="my-races-secondary mr-past-summary"><summary>${en ? 'Past races' : 'Pretekli teki'} (${past.length}) · ${en ? 'Did you run them?' : 'Ste tekli?'}</summary><div data-my-races-group="past">${renderRaceAgenda(past, labels, language, todayIso)}</div></details>` : ''}
        ${guided&&completed.length&&activeFilter!=='completed'?'<a class="mg-race-detail mg-completed-archive" href="?view=season&year='+selectedYear+'&guided=1">'+(en?'Completed races in My season':'Opravljeni teki v Moji sezoni')+' →</a>':section(completed, 'completed', en ? 'Completed races' : 'Opravljeni teki')}
        ${section(unresolved, 'unresolved', en ? 'Saved races awaiting details' : 'Shranjeni teki brez podrobnosti')}
        ${guided?'':renderRaceWatch(watch,saved.length,language,watchLoading,todayIso)}
        ${exportToolbar || shareToolbar ? `<details data-my-races-disclosure="tools" class="my-races-tools"><summary>${en ? 'Export and share' : 'Izvoz in deljenje'}</summary>${exportToolbar}${shareToolbar}</details>` : ''}
        ${renderLocalNotice(language)}`;
    }
    if(guided){
      const backup=root.querySelector<HTMLElement>('[data-my-races-backup]');
      const tools=mount.querySelector<HTMLElement>('[data-my-races-disclosure="tools"]');
      const backupSummary=backup?.querySelector('details>summary');
      if(backupSummary)backupSummary.textContent=en?'Export and manage data':'Izvoz in upravljanje podatkov';
      if(backup&&tools&&guestBackupAllowed()){
        const details=backup.querySelector('details');
        if(details){details.querySelector('summary')!.textContent=en?'Export and manage data':'Izvoz in upravljanje podatkov';const prior=details.querySelector('[data-guided-export-content]');if(prior)prior.remove();const buttons=document.createElement('div');buttons.dataset.guidedExportContent='';while(tools.lastChild&&tools.lastChild.nodeName!=='SUMMARY')buttons.prepend(tools.lastChild);details.append(buttons);tools.remove();}
      } else if(backup){backup.querySelector('[data-guided-export-content]')?.remove();}
      if(tools)tools.querySelector('summary')!.textContent=en?'Export and manage data':'Izvoz in upravljanje podatkov';
    }
    refreshCompletedFeedbackPrompts();
    mount.querySelectorAll<HTMLDetailsElement>('[data-my-races-disclosure]').forEach(item => {
      item.open = openDisclosures.has(item.dataset.myRacesDisclosure) || item.dataset.myRacesDisclosure === 'past' && activeFilter !== 'all' || guided&&item.dataset.myRacesDisclosure==='completed'&&activeFilter==='completed';
    });
    mount.querySelector('[data-start-past-race]')?.addEventListener('click', () => {
      root.querySelector<HTMLButtonElement>('[data-my-races-tab="season"]')?.click();
      root.querySelector<HTMLButtonElement>('[data-toggle-past-races]')?.click();
    });
    if(guided)mount.querySelector('[data-guided-manage]')?.addEventListener('click',()=>{
      const initial=readSavedRaces(storage);if(!initial.persistent)return;
      const candidates=initial.state.races.filter(canBulkRemoveRace);
      const dialog=document.createElement('dialog');dialog.className='mg-dialog';
      dialog.setAttribute('aria-label',en?'Edit list':'Uredite seznam');
      dialog.innerHTML='<h2>'+(en?'Edit list':'Uredite seznam')+'</h2><p>'+(en?'Completed races and results are protected.':'Opravljeni teki in rezultati so zaščiteni.')+'</p><div class="mg-manage-list">'+candidates.map(r=>'<label class="mg-select-row"><input type="checkbox" value="'+escapeHtml(getSavedRaceKey(r))+'"><span>'+escapeHtml(r.title)+'<small>'+escapeHtml(formatDate(r.date,language))+' · '+escapeHtml(SAVED_RACE_STATUS_LABELS[language][r.status])+'</small></span></label>').join('')+'</div><button type="button" data-mg-all class="button button-small button-secondary-light">'+(en?'Select all displayed':'Označite vse prikazane')+'</button><p role="status" data-mg-status></p><div class="mg-dialog-actions"><button type="button" class="button button-secondary-light" data-mg-cancel>'+(en?'Cancel':'Prekličite')+'</button><button type="button" class="button button-primary" data-mg-remove disabled>'+(en?'Remove selected':'Odstranite izbrane')+'</button></div>';
      document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
      const boxes=[...dialog.querySelectorAll<HTMLInputElement>('input[type=checkbox]')],remove=dialog.querySelector<HTMLButtonElement>('[data-mg-remove]')!,status=dialog.querySelector<HTMLElement>('[data-mg-status]')!;
      const update=()=>{const n=boxes.filter(b=>b.checked).length;remove.disabled=!n;status.textContent=n?(en?'Selected: ':'Izbrano: ')+n:'';};
      boxes.forEach(b=>b.addEventListener('change',update));dialog.querySelector('[data-mg-all]')?.addEventListener('click',()=>{boxes.forEach(b=>b.checked=true);update();});
      dialog.querySelector('[data-mg-cancel]')?.addEventListener('click',()=>dialog.close());
      remove.onclick=async()=>{const keys=new Set(boxes.filter(b=>b.checked).map(b=>b.value));const current=readSavedRaces(storage);const next=current.persistent?removeSelectedUncompleted(current.state.races,keys,candidates):null;
        if(!next||!isCurrentRender()||getRunnerAccount().blocked){status.textContent=en?'List changed. Reopen this panel.':'Seznam se je spremenil. Ponovno odprite okno.';return;}
        if(!confirm((en?'Remove selected races: ':'Odstranim izbrane teke: ')+keys.size+'?'))return;
        remove.disabled=true;const result=writeSavedRaces(storage,{version:2,races:next});const synced=result.persistent&&await settleRunnerStorage();
        const after=readSavedRaces(storage);if(synced&&after.persistent&&after.state.races.every(r=>!keys.has(getSavedRaceKey(r)))){dialog.close();dispatchSavedRacesChanged();void initMyRacesPage(root);}else{status.textContent=en?'Removal not confirmed. Refresh before retrying.':'Odstranitev ni potrjena. Pred ponovitvijo osvežite račun.';}
      };
    });
    bindCompletedDistance(mount);
    bindCompletedTime(mount);
    const persistPersonalDiscipline=async(item:PlanItem,value:string,select:HTMLSelectElement)=>{
      if(!isCurrentRender()||!raceDayEditionMatches(item)||item.savedRace.status==='completed')return false;
      const choice=raceDayChoices(item.event,language).find(c=>c.key===value);
      if(value!=='none'&&!choice)return false;
      const current=readSavedRaces(storage);const savedEntry=current.state.races.find(entry=>getSavedRaceKey(entry)===item.key);
      if(!current.persistent||!savedEntry||savedEntry.status==='completed'||savedEntry.date!==item.savedRace.date||savedEntry.title!==item.savedRace.title)return false;
      select.disabled=true;
      const km=choice?.distance;
      const verifiedKm=typeof km==='number'&&Number.isFinite(km)&&km>0&&km<=1000?km:undefined;
      const result=writeSavedRaces(storage,{version:2,races:current.state.races.map(entry=>getSavedRaceKey(entry)===item.key?{...entry,raceDayChoice:value,...(verifiedKm!==undefined?{plannedKm:verifiedKm}:{})}:entry)});
      if(!result.persistent||isRunnerAccount()&&!await settleRunnerStorage())return false;
      const after=readSavedRaces(storage).state.races.find(r=>getSavedRaceKey(r)===item.key);
      return after?.raceDayChoice===value&&(verifiedKm===undefined||after.plannedKm===verifiedKm);
    };
    const focusChoice=premiumNext?.querySelector<HTMLSelectElement>('[data-focus-choice]');
    if(focusChoice)focusChoice.onchange=async()=>{
      const item=resolved.find(i=>i.key===focusChoice.dataset.focusChoice);
      if(!item||!focusChoice.value)return;
      if(await persistPersonalDiscipline(item,focusChoice.value,focusChoice)){
        dispatchSavedRacesChanged();void initMyRacesPage(root);
        premiumNext?.querySelector<HTMLElement>('[data-mr-premium-jump]')?.focus({preventScroll:true});
      }else{
        focusChoice.disabled=false;focusChoice.value='';
        const feedback=premiumNext?.querySelector('[data-focus-feedback]');
        if(feedback)feedback.textContent=en?'Selection not confirmed. Refresh first.':'Izbira ni potrjena. Najprej osvežite stran.';
      }
    };
    if(guided)mount.querySelectorAll<HTMLSelectElement>('[data-guided-course]').forEach(select=>select.addEventListener('change',()=>{
      const key=select.closest<HTMLElement>('article[data-key]')?.dataset.key,item=resolved.find(x=>x.key===key);
      if(!item||!select.value)return;
      void(async()=>{if(await persistPersonalDiscipline(item,select.value,select)){dispatchSavedRacesChanged();void initMyRacesPage(root);}else if(select.isConnected){select.disabled=false;select.value=personalRaceCalendar(item,language).selected?.key||'';}})();
    }));
    mount.querySelectorAll<HTMLSelectElement>('[data-race-day-choice]').forEach(select=>select.addEventListener('change',()=>{
      const key=select.closest<HTMLElement>('[data-race-day-panel]')?.dataset.raceDayKey;
      const item=resolved.find(x=>x.key===key);
      if(!item||!raceDayEditionMatches(item)||!raceDayEligible(item,todayIso))return;
      void (async()=>{
        if(await persistPersonalDiscipline(item,select.value||'none',select)){dispatchSavedRacesChanged();void initMyRacesPage(root);}
        else if(select.isConnected){select.disabled=false;select.value=selectedRaceDayChoice(item,raceDayChoices(item.event!,language))?.key||'';}
      })();
    }));
    if(typeof window!=='undefined'&&!mount.dataset.raceDayJumped){const hash=window.location.hash;if(hash==='#race-day'||/^#my-race-\d{4}-r\d{6,}$/i.test(hash)){const target=mount.querySelector<HTMLElement>(hash);if(target){mount.dataset.raceDayJumped='true';target.tabIndex=-1;requestAnimationFrame(()=>{target.scrollIntoView({block:'start'});target.focus({preventScroll:true});});}}}
    observeRacePlaceThumbnails(mount);
    mount.closest<HTMLElement>('[data-my-races-panel="plan"]')?.removeAttribute('aria-busy');
    mount.querySelectorAll<HTMLSelectElement>('[data-mr-calendar-choice]').forEach(select => select.addEventListener('change', () => {
      const option=select.selectedOptions[0],value=option?.dataset.choiceKey;
      const item=resolved.find(x=>x.key===select.dataset.calendarRaceKey);
      if(!option||!value||!item)return;
      const menu=select.closest('[data-race-calendar-menu]');
      const anchors=Array.from(menu?.querySelectorAll<HTMLAnchorElement>('[data-mr-calendar-type]')??[]);
      const existingLinks=anchors.map(link=>({link,href:link.getAttribute('href'),hidden:link.hidden,download:link.download}));
      anchors.forEach(link=>{link.removeAttribute('href');link.hidden=true;});
      void (async()=>{
        if(await persistPersonalDiscipline(item,value,select)){
          menu?.querySelectorAll<HTMLAnchorElement>('[data-mr-calendar-type]').forEach(link=>{
            const type=link.dataset.mrCalendarType,href=type?option.dataset[type]:undefined;
            if(href){link.href=href;link.hidden=false;}else{link.removeAttribute('href');link.hidden=true;}
            if(type==='ics'&&option.dataset.filename)link.download=option.dataset.filename;
          });
          dispatchSavedRacesChanged();void initMyRacesPage(root);
        }else if(select.isConnected){
          select.disabled=false;
          const previous=personalRaceCalendar(item,language);
          const old=Array.from(select.options).find(o=>o.dataset.choiceKey===(previous.selected?.key??'none'));
          if(old)select.value=old.value;
          for(const prior of existingLinks){if(prior.href)prior.link.href=prior.href;prior.link.hidden=prior.hidden;prior.link.download=prior.download;}
          const feedback=menu?.querySelector<HTMLElement>('[data-mr-calendar-feedback]');
          if(feedback){feedback.hidden=false;feedback.textContent=language==='en'?'Selection not confirmed. Refresh before retrying.':'Izbira ni potrjena. Pred ponovitvijo osvežite stran.';}
        }
      })();
    }));
    const exportRoot=guided?root:mount;
    const exportStatus = exportRoot.querySelector<HTMLElement>('[data-calendar-export-status]');
    exportRoot.querySelector<HTMLButtonElement>('[data-download-upcoming-races-ics]')?.addEventListener('click', () => downloadUpcomingRacesIcs(exportableUpcoming, labels, language === 'en' ? 'my-races.ics' : 'moji-teki.ics', exportStatus, true));
    exportRoot.querySelector<HTMLButtonElement>('[data-download-registered-races-ics]')?.addEventListener('click', () => downloadUpcomingRacesIcs(exportableRegistered, labels, language === 'en' ? 'registered-races.ics' : 'prijavljeni-teki.ics', exportStatus));
    exportRoot.querySelector<HTMLButtonElement>('[data-share-my-races]')?.addEventListener('click', () => void shareMyRacesSelection(shareEntries, language, exportRoot.querySelector<HTMLElement>('[data-my-races-share-status]')));
    if(guided){
      mount.querySelectorAll<HTMLButtonElement>('[data-guided-plan-race]').forEach(b=>b.onclick=()=>{const select=b.closest('article')?.querySelector<HTMLSelectElement>('[data-my-race-status-select]');if(select){select.value='planning';select.dispatchEvent(new Event('change',{bubbles:true}));}});

    }
    mount.querySelectorAll<HTMLSelectElement>('[data-my-race-status-select]').forEach((select) => select.addEventListener('change', () => {
      const status = select.value;
      const race = { eventId: select.dataset.eventId || '', year: select.dataset.eventYear || '', date: select.dataset.eventDate || '', title: select.dataset.eventTitle || '' };
      const beforeState = readSavedRaces(storage).state;
      const confirmation = savedRaceChangeConfirmation(beforeState, race, isSavedRaceStatus(status) ? status : null, language);
      if (confirmation && !window.confirm(confirmation)) { select.value = getSavedRaceStatus(beforeState, race) || ''; return; }
      if (isSavedRaceStatus(status)) {
        const original=resolved.find(item=>item.key===getSavedRaceKey(race))?.savedRace;
        if (original&&saveRaceStatus(original, status)) void initMyRacesPage(root);
        else select.value = getSavedRaceStatus(readSavedRaces(storage).state, race) || '';
      } else {
        removeSavedRaceFromMyRaces(storage, race, { eventName: race.title, eventDate: race.date, language });
        void initMyRacesPage(root);
      }
    }));
    mount.querySelectorAll<HTMLButtonElement>('[data-mark-completed]').forEach((button) => button.addEventListener('click', () => {
      const item = resolved.find(candidate => candidate.savedRace.eventId === button.dataset.eventId && candidate.savedRace.year === button.dataset.eventYear);
      if (!item?.event) return;
      if (saveRaceStatus(item.savedRace, 'completed')) void initMyRacesPage(root);
    }));
    mount.querySelectorAll<HTMLButtonElement>('[data-remove-saved-race]').forEach((button) => button.addEventListener('click', () => { const confirmation=savedRaceChangeConfirmation(readSavedRaces(storage).state,{eventId:button.dataset.eventId||'',year:button.dataset.eventYear||''},null,language);if(confirmation&&!window.confirm(confirmation))return; removeSavedRaceFromMyRaces(getStorage(), { eventId: button.dataset.eventId || '', year: button.dataset.eventYear || '' }, { eventName: button.dataset.eventTitle || '', eventDate: button.dataset.eventDate || '', language }); initMyRacesPage(root); }));
    let replacement: HTMLElement | null | undefined;
    if(activeCalendarKey){replacement=[...mount.querySelectorAll<HTMLSelectElement>('[data-mr-calendar-choice]')].find(x=>x.dataset.calendarRaceKey===activeCalendarKey);}
    else if(activeRaceDay){replacement=[...mount.querySelectorAll<HTMLElement>('[data-race-day-panel]')].find(x=>x.dataset.raceDayKey===activeRaceDay)?.querySelector('[data-race-day-choice]');}
    else if(activeResult){replacement=[...seasonMount?.querySelectorAll<HTMLFormElement>('[data-ms-result]')??[]].find(form=>form.dataset.resultKey===activeResult)?.parentElement?.querySelector('summary');}
    else if(activeTime){const activeTimeMount=activeCard?mount:seasonMount;replacement=[...activeTimeMount?.querySelectorAll<HTMLFormElement>('[data-completed-time]')??[]].find(form=>form.dataset.timeKey===activeTime)?.parentElement?.querySelector('summary');}
    else if (activeDistance) {
      const activeDistanceMount = activeCard ? mount : seasonMount;
      replacement = [...activeDistanceMount?.querySelectorAll<HTMLFormElement>('[data-completed-distance]') ?? []]
        .find(form => form.dataset.distanceKey === activeDistance)?.parentElement?.querySelector('summary');
    } else if (activeCard && active?.id === 'race-day') {
      const sameCard = [...mount.querySelectorAll<HTMLElement>('article.my-race-card')].find(card => card.id === activeCard.id);
      replacement = sameCard?.querySelector<HTMLElement>('#race-day') ?? sameCard;
      if(replacement)replacement.tabIndex=-1;
    } else if (activeCard) {
      replacement = [...mount.querySelectorAll<HTMLElement>('[data-key]')]
        .find(card => card.dataset.key === activeCard.dataset.key)?.querySelector('[data-my-race-status-select]');
      replacement ??= mount.querySelector<HTMLElement>('[data-my-races-status-filter][aria-pressed="true"], [data-start-past-race]');

    } else if (activeInPicker) {
      replacement = seasonMount?.querySelector('[data-past-race-search]');
    } else if (active?.id === 'my-season-year') {
      replacement = seasonMount?.querySelector('#my-season-year');
    }
    replacement?.focus({ preventScroll: true });
  };

  // First paint is entirely local: saved references, statuses and completed snapshots.
  render();

  async function loadPastEvents() {
    if (pastEventsState === 'loading' || pastEventsState === 'ready') return;
    const year=guided?pickerYear:selectedYear, sequence=++pastLoadSequence;
    const masterWasLoaded = payloads[year] !== undefined;
    pastEventsState = 'loading';
    renderPastRacePickerResults();
    try {
      const payload = await masterRequest(year);
      if (!isCurrentRender()||sequence!==pastLoadSequence) return;
      payloads[year] = payload;
      pastEvents = toApiRecords(payload).map((record) => mapPublicRaceEvent(record, year, 0)).filter((event): event is NonNullable<typeof event> => Boolean(event && isCompletionAllowed(event.date, todayIso)));
      pastEventsState = 'ready';
      if(guided&&!pickerYearExplicit&&year===todayIso.slice(0,4)&&!pastEvents.length){const prior=String(Number(year)-1) as PublicYear;const picker=root.querySelector<HTMLElement>('[data-past-race-picker]');const select=picker?.querySelector<HTMLSelectElement>('select[aria-label]');if(SUPPORTED_PUBLIC_YEARS.includes(prior)&&picker&&!picker.hidden&&select){pickerYear=prior;picker.dataset.pickerYear=prior;select.value=prior;pastEventsState='idle';void loadPastEvents();return;}}
      if (!masterWasLoaded&&!guided) reconcileWhenIdle();
    } catch {
      if (!isCurrentRender()||sequence!==pastLoadSequence) return;
      pastEvents = [];
      pastEventsState = 'error';
    }
    renderPastRacePickerResults();
  }

  let reconciliationQueued = false;
  const reconcileWhenIdle = () => {
    if (!isCurrentRender()) return;
    const active = document.activeElement as HTMLElement | null;
    if (active && ((mount.contains(active) && !active.matches('[data-my-races-status-filter]')) || seasonMount?.contains(active))) {
      if (!reconciliationQueued) {
        reconciliationQueued = true;
        active.addEventListener('blur', () => {
          reconciliationQueued = false;
          window.setTimeout(reconcileWhenIdle, 0);
        }, { once: true });
      }
      return;
    }
    reconciliationQueued = false;
    render();
  };

  const rebuildAndReconcile = () => {
    if (!isCurrentRender()) return;
    resolved = withSnapshots(rebuildProgressiveRaceResolutions(saved, payloads, additionalRowsByYear, todayIso));
    reconcileWhenIdle();
  };

  const watchLoads = saved.length && (typeof document === 'undefined' || document.visibilityState !== 'hidden') ? watchKinds.map(kind => {
    const existing = watchCache.requests.get(kind);
    if (existing) return existing.then(rebuildAndReconcile);
    const path = watchPaths[kind];
    if (!path || watchCache[kind] !== undefined) return Promise.resolve();
    const request = fetch(`${API_BASE}${path}`, { headers: { Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.any([watchCache.controller.signal, AbortSignal.timeout(12000)]) })
      .then(response => { if (!response.ok) throw new Error(String(response.status)); return response.json(); })
      .then(payload => {
        if (payload?.ok !== true) throw new Error('Race Watch response unavailable');
        if (requestCache.watch === watchCache) watchCache[kind] = payload;
      })
      .catch(() => { if (requestCache.watch === watchCache) watchCache[kind] = null; })
      .finally(() => {
        if (watchCache.requests.get(kind) === request) watchCache.requests.delete(kind);
        rebuildAndReconcile();
      });
    watchCache.requests.set(kind, request);
    return request;
  }) : [];

  const seasonPanel=root.querySelector<HTMLElement>('[data-my-races-panel="season"]');
  const discoveryYear=isRunnerAccount()&&seasonPanel&&!seasonPanel.hidden?premiumDiscoveryYear(todayIso):null;
  const extraDiscoveryLoads=discoveryYear&&!requiredYears.includes(discoveryYear)&&payloads[discoveryYear]===undefined&&!requestCache.failedMasterYears.has(discoveryYear)?[masterRequest(discoveryYear).catch(()=>{failedMasterYears.add(discoveryYear);}).finally(rebuildAndReconcile)]:[];
  const masterLoads = requiredYears.flatMap((year) => payloads[year] === undefined ? [masterRequest(year)
    .then(() => { failedMasterYears.delete(year); }, () => { failedMasterYears.add(year); })
    .finally(() => {
      pendingRequiredRequests.delete(`master:${year}`);
      rebuildAndReconcile();
    })] : []);
  const additionalLoads = requiredYears.flatMap((year) => additionalRowsByYear[year] === undefined ? [additionalRequest(year)
    .catch(() => { /* optional enrichment */ })
    .finally(() => pendingRequiredRequests.delete(`additional:${year}`))] : []);

  if (!masterLoads.length && !additionalLoads.length && !watchLoads.length && !extraDiscoveryLoads.length) return;
  if (additionalLoads.length) void Promise.allSettled(additionalLoads).then(rebuildAndReconcile);
  await Promise.allSettled([...masterLoads, ...additionalLoads, ...watchLoads,...extraDiscoveryLoads]);
};

