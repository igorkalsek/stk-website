import {currentDiscovery,loadDiscovery,watchDiscovery,eventInDiscovery,feedbackDiscoveryEnabled,feedbackContextLink,refreshCompletedFeedbackPrompts} from '../feedback/discovery.js';
import { raceDayChoices } from '../utils-race-day.js';
import { recommendationDay, automaticCourseDistance, automaticCourseDistances, ageRestrictedCourse, unavailableForAutomaticPlan } from '../utils-race-recommendation.js';
import { planFinderYear, planFinderReturn, keepPlanFinderContext } from '../utils-plan-finder-context.js';
import { preferenceGroupCount, preferenceMatchDistance, unmatchedPreferenceGroups } from '../utils-smart-race-preferences.js';
import { guidedMyRaces } from '../utils-guided-my-races.js';
import { readSmartPreferences, saveSmartPreferences, type PreferenceContext } from '../account/smart-preferences-client.js';
import { findRaceTheme, matchesRaceTheme, themePath, themeMatchingDistances } from '../utils-race-themes.js';
import {runnerCall, publicAccountEnabled,getRunnerAccount} from '../account/runner-storage.js';
import {parseProfilePreferences} from '../account/runner-profile-contract.js';
import { formatEnglishRegion } from '../utils-english';
import { getOfficialResultLinks, renderOfficialResults } from '../utils-official-results.js';
import { dispatchFeatureDiscoveryHint } from '../feature-discovery-events.js';
import { getRegistrationFeeBounds } from '../utils-registration-fees.js';

  import { filtersToAnalyticsJson, trackStkEvent, createFinderRecoveryJourney } from '../lib/stkAnalytics';
  import { attachAdditionalDataByMasterRow, fetchAdditionalEventData, renderAdditionalDataChips, type AdditionalEventData } from '../utils-additional';
  import { buildDisciplineCalendarChoices, type CalendarEventLinkInput, buildGoogleCalendarEventUrl, buildIcsDataUrl, buildIcsFilename, buildOutlookCalendarEventUrl, getRaceCalendarStartTime } from '../utils-calendar';
  import { getStableEventId, mapPublicRaceEvent, normalizeFinderSearchText, normalizeSloveneText, parsePublicDateValue, toApiRecords, type PublicRaceEvent } from '../utils-event-detail';
  import { courseFacts, matchingCourses, type Course } from '../utils-course-facts.js';
  import { matchesRaceDistanceFilter, parseRaceDistancesKm } from '../utils-distance-filter';
  import { hasExplicitFamilyOffer } from '../utils-home-stats';
  import { formatRaceDistances } from '../utils-distance-format';
  import { getRaceFinderResultDescription, getRaceSurfaceCategories, getRacePreferencePanelState, getRacePreferenceReasonLabels, isRacePreferenceActivation, rankRacesForPreferences, readRacePreferences, resetRacePreferences, summarizeRacePreferences, validateRacePreferences, writeRacePreferences, type RacePreferenceMatch, type RacePreferencePanelState, type RacePreferencesV1 } from '../utils-race-preferences';
  import { buildPrimaryActions } from '../utils-race-detail-view';
  import { renderCardBookmark } from '../utils-card-bookmark';
  import { renderActionIcon } from '../utils-action-icons';
  import { initSavedRaceButtons } from '../saved-races-client';
  import { buildMasterApiPath, getPublicYearFromSearchParams, isAdditionalDataEnabledForYear, isSupportedPublicYear, type PublicYear } from '../utils-public-year';
  import { restoreContextBackPosition, restoreFinderContextCount, saveFinderContextCount } from '../utils-context-back';
  import { buildDetailUrlWithFinderReturn, buildFinderUrl, buildFinderUrlForLanguage, buildFinderUrlForYear, clearFinderUrlState, parseFinderUrlState, stateForYear, type FinderUrlState } from '../utils-finder-url-state';
  import { formatActiveFinderFilterCount, formatFinderRecoveryAction, formatFinderRecoveryReplacement, getActiveFinderFilters, getFinderRecoverySuggestions, isActiveFilterKind, removeActiveFinderFilter, type ActiveFilterLabelLookup } from '../utils-finder-active-filters';
import { mountNearbyFinderUi, parseNearbyRadius, type NearbyUiSelection, type NearbyOriginPlace } from './race-finder-nearby-ui';
import { NEARBY_EDITION_LOCATIONS, NEARBY_ORIGINS } from './nearby-production-index';
import { editionKey, prepareNearbyFinderView, suggestNextNearbyRadius, type NearbyEditionLocation } from '../utils-nearby-races';
import { buildPreferenceRegionInputId, buildRaceFinderCalendarEventInput } from './race-finder-locales';
import type { RaceFinderLocale } from './race-finder-types';
import { buildRegistrationDeadlineViews } from '../utils-registration-deadlines';
import { renderCardRaceMark } from '../utils-card-race-mark';
import { findAmbiguousRaceRows, observeRacePlaceThumbnails, renderRacePlaceThumbnail } from '../race-place-thumbnails';

  type ApiRecord = Record<string, unknown>;
  type RaceEvent = PublicRaceEvent & {
    month: string;
    datum: string;
    searchText: string[];
    isPast: boolean;
    additionalData?: AdditionalEventData | null;
  };

  const API_BASE = 'https://stk-master-api.igor-kalsek.workers.dev';
  const initialUrlState = parseFinderUrlState(new URLSearchParams(window.location.search));
export const initializeRaceFinder = (locale: RaceFinderLocale) => {
  const recoveryJourney=createFinderRecoveryJourney(locale.finderPath);
  const activeYear = getPublicYearFromSearchParams(new URLSearchParams(window.location.search));
  const additionalDataEnabled = isAdditionalDataEnabledForYear(activeYear);
  const API_URL = `${API_BASE}${buildMasterApiPath(activeYear)}`;
  const PAGE_SIZE = 30;
  const updateFeedbackModeUi=(feedbackMode:boolean,resultsMode=false)=>{
    document.querySelector('.obzorje-finder')?.toggleAttribute('data-feedback-mode',feedbackMode);
    const title=document.querySelector<HTMLElement>('#search-title'),kicker=document.querySelector<HTMLElement>('.finder-hero-kicker');
    if(title)title.textContent=feedbackMode?(locale.language==='en'?'Find a race you completed':'Poiščite tek, ki ste ga opravili'):resultsMode?(locale.language==='en'?'Races with official results':'Teki z uradnimi rezultati'):(locale.language==='en'?'Find your next race':'Poiščite svoj naslednji tek');
    if(kicker)kicker.textContent=feedbackMode?(locale.language==='en'?'Runner feedback':'Izkušnje tekačev'):(locale.language==='en'?'Race calendar':'Tekaški koledar');
  };
  updateFeedbackModeUi(initialUrlState.feedback===true,initialUrlState.results===true);
  let feedbackList=currentDiscovery();
  let ambiguousRows = new Set<string>();
  const dateFormatter = new Intl.DateTimeFormat(locale.dateLocale, { day: 'numeric', month: 'short', year: 'numeric' });
  
  type AdditionalLoadStatus = 'disabled' | 'loading' | 'ready' | 'failed';
  const state: { activeYear: PublicYear; events: RaceEvent[]; filtered: RaceEvent[]; apiAvailable: boolean; additionalStatus: AdditionalLoadStatus; visibleCount: number; userInteracted: boolean; lastLoggedSearchSignature: string } = {
    activeYear,
    events: [],
    filtered: [],
    apiAvailable: false,
    additionalStatus: additionalDataEnabled ? 'loading' : 'disabled',
    visibleCount: restoreFinderContextCount(PAGE_SIZE),
    userInteracted: false,
    lastLoggedSearchSignature: ''
  };

  const resultsElement = document.querySelector<HTMLElement>('[data-search-results]');
  const resultsTitle = document.querySelector<HTMLElement>('[data-live-results-title]');
  const statusElement = document.querySelector<HTMLElement>('[data-search-status]');
  const seasonPlannerLink = document.querySelector<HTMLAnchorElement>('[data-finder-season-planner]');
  const returnSeason=document.querySelector<HTMLAnchorElement>('[data-finder-return-season]');
  const fromSeason=new URLSearchParams(location.search).get('from_season');
  const fromPlan=planFinderYear(location.search);
  if(fromPlan){
    const hero=document.querySelector<HTMLElement>('.finder-hero');
    if(hero){
      const bar=document.createElement('div');bar.className='container guided-finder-context';bar.dataset.planFinderContext='';
      const back=document.createElement('a');back.className='context-back-link';back.href=planFinderReturn(locale.language,fromPlan);back.textContent=locale.language==='en'?'← Back to My plan':'← Nazaj v Moj načrt';
      const text=document.createElement('p');text.textContent=locale.language==='en'?'To add a race to My races, select the bookmark beside its name.':'Za dodajanje teka v Moje teke kliknite zaznamek ob imenu teka.';
      bar.append(back,text);hero.insertAdjacentElement('afterend',bar);
    }
  }
  if(returnSeason&&fromSeason&&/^202[67]$/.test(fromSeason)){returnSeason.hidden=false;returnSeason.href=(locale.language==='en'?'/en/my-races/':'/moji-teki/')+'?view=season&year='+fromSeason;}
  const countElement = document.querySelector<HTMLElement>('[data-result-count]');
  const formElement = document.querySelector<HTMLFormElement>('[data-search-form]');
  const finderControls = formElement?.querySelector<HTMLElement>('[data-finder-controls]');
  const moreElement = document.querySelector<HTMLElement>('[data-search-more]');
  const showMoreButton = document.querySelector<HTMLButtonElement>('[data-show-more]');
  const searchInput = document.querySelector<HTMLInputElement>('[data-filter="search"]');
  const monthSelect = document.querySelector<HTMLSelectElement>('[data-filter="month"]');
  const regionSelect = document.querySelector<HTMLSelectElement>('[data-filter="region"]');
  const surfaceSelect = document.querySelector<HTMLSelectElement>('[data-filter="surface"]');
  const distanceSelect = document.querySelector<HTMLSelectElement>('[data-filter="distance"]');
  const registrationFeeSelect = document.querySelector<HTMLSelectElement>('[data-filter="registration-fee"]');
  const deadlineSelect = document.querySelector<HTMLSelectElement>('[data-filter="deadline"]');
  const sortSelect = document.querySelector<HTMLSelectElement>('[data-filter="sort"]');
  const pastInput = document.querySelector<HTMLInputElement>('[data-filter="past"]');
  const resultsInput = document.querySelector<HTMLInputElement>('[data-filter="results"]');
  const familyInput = document.querySelector<HTMLInputElement>('[data-filter="family"]');
  const dayOfRegistrationInput = document.querySelector<HTMLInputElement>('[data-filter="day-of-registration"]');
  const routeInput = document.querySelector<HTMLInputElement>('[data-filter="route"]');
  const elevationSelect = document.querySelector<HTMLSelectElement>('[data-filter="elevation"]');
  const copyLinkButton = document.querySelector<HTMLButtonElement>('[data-copy-link]');
  const copyLinkStatus = document.querySelector<HTMLElement>('[data-copy-link-status]');
  const languageSwitchLinks = document.querySelectorAll<HTMLAnchorElement>('[data-language-switch]');
  const yearNoticeElement = document.querySelector<HTMLElement>('[data-year-notice]');
  const yearLinkElements = document.querySelectorAll<HTMLAnchorElement>('[data-year-link]');
  const activeFiltersElement = document.querySelector<HTMLElement>('[data-active-filters]');
  const activeFilterCountElement = document.querySelector<HTMLElement>('[data-active-filters-count]');
  const activeFilterListElement = document.querySelector<HTMLElement>('[data-active-filter-list]');
  const mobileFilterPanel = document.querySelector<HTMLDetailsElement>('[data-mobile-filter-panel]');
  const mobileFilterCountElement = document.querySelector<HTMLElement>('[data-mobile-filter-count]');
  const preferencePanel = document.querySelector<HTMLElement>('[data-race-preferences-panel]');
  const preferenceCompactElement = document.querySelector<HTMLElement>('[data-preferences-compact]');
  const preferenceFormElement = document.querySelector<HTMLElement>('[data-preferences-form]');
  const preferenceFormHeading = document.querySelector<HTMLElement>('[data-preferences-form-heading]');
  const preferenceEmptyTextElement = document.querySelector<HTMLElement>('[data-preferences-empty-text]');
  const preferenceStateTextElement = document.querySelector<HTMLElement>('[data-preferences-state-text]');
  const preferenceSummaryElement = document.querySelector<HTMLElement>('[data-preferences-summary]');
  const preferenceMessageElement = document.querySelector<HTMLElement>('[data-preferences-message]');
  const preferenceRegionList = document.querySelector<HTMLElement>('[data-preference-regions]');
  const savePreferencesButton = document.querySelector<HTMLButtonElement>('[data-save-preferences]');
  const activatePreferencesButton = document.querySelector<HTMLButtonElement>('[data-activate-preferences]');
  const editPreferencesButton = document.querySelector<HTMLButtonElement>('[data-edit-preferences]');
  const cancelPreferencesButton = document.querySelector<HTMLButtonElement>('[data-cancel-preferences]');
  const resetPreferencesButton = document.querySelector<HTMLButtonElement>('[data-reset-preferences]');
  const showAllPreferencesButton = document.querySelector<HTMLButtonElement>('[data-show-all-races]');
  const resetPreferencesFormButton = document.querySelector<HTMLButtonElement>('[data-reset-preferences-form]');
  const preferenceDistanceInputs = [...document.querySelectorAll<HTMLInputElement>('[data-preference-distance]')];
  const preferenceSurfaceInputs = [...document.querySelectorAll<HTMLInputElement>('[data-preference-surface]')];
  const preferenceFamilyInput = document.querySelector<HTMLInputElement>('[data-preference-family]');
  const guidedFinder=guidedMyRaces();
  let smartPreferenceBase:PreferenceContext|null=null;
  let accountPreferenceView=import.meta.env?.PUBLIC_STK_RUNNER_PROFILE_ENABLED==='true'&&publicAccountEnabled&&(new URLSearchParams(window.location.search).get('account_preferences')==='1'||guidedFinder&&getRunnerAccount().mode!=='guest');
  let guidedFinderReady=!guidedFinder||!accountPreferenceView;
  const initialPreferenceRead = (() => { if(accountPreferenceView)return readRacePreferences(null); try { return readRacePreferences(window.localStorage); } catch { return readRacePreferences(null); } })();
  let racePreferences: RacePreferencesV1 = initialPreferenceRead.preferences;
  let preferencesPersistent = initialPreferenceRead.persistent;
  let preferencesEditing = false;
  let previousPreferencePanelState: RacePreferencePanelState = racePreferences.active ? 'active' : 'inactive';
  const preferenceMatches = new Map<string, RacePreferenceMatch>();


  const initializeYearUi = () => {
    yearLinkElements.forEach((link) => {
      const isActive = link.dataset.yearLink === activeYear;
      link.classList.toggle('is-active', isActive);
      if (isActive) link.setAttribute('aria-current', 'page');
    });
    if (yearNoticeElement) yearNoticeElement.hidden = activeYear !== '2027';
    document.querySelectorAll<HTMLElement>('[data-selected-year]').forEach((element) => {
      element.textContent = activeYear;
    });
  };
  const mobileFilterMedia = window.matchMedia('(max-width: 959px)');
  const nearbyShortcut = document.querySelector<HTMLElement>('[data-nearby-shortcut]');
  const nearbyPanel = document.querySelector<HTMLElement>('[data-nearby-panel]');
  const expandNearbyControls = (expanded: boolean) => {
    nearbyPanel?.toggleAttribute('data-nearby-expanded', expanded);
    nearbyShortcut?.setAttribute('aria-expanded', String(expanded));
  };
  nearbyShortcut?.addEventListener('click', (event) => {
    event.preventDefault();
    expandNearbyControls(!nearbyPanel?.hasAttribute('data-nearby-expanded'));
  });
  const getDiscoveryTarget = () => {
    const hash = window.location.hash;
    if (hash !== '#finder-nearby' && hash !== '#finder-preferences') return null;
    const target = document.getElementById(hash.slice(1));
    return target && !target.hidden ? target : null;
  };
  const syncMobileFilterPanel = (isMobile = mobileFilterMedia.matches) => {
    if (mobileFilterPanel) mobileFilterPanel.open = !isMobile || Boolean(getDiscoveryTarget());
  };
  const revealDiscoveryTarget = () => {
    const target = getDiscoveryTarget();
    if (!target) return;
    if (target === nearbyPanel) expandNearbyControls(true);
    if (mobileFilterPanel) mobileFilterPanel.open = true;
    window.requestAnimationFrame(() => {
      target.scrollIntoView({ block: 'start' });
      // The initial API request leaves all finder controls inert. Wait until
      // they become interactive before moving keyboard/screen-reader focus.
      if (!finderControls?.inert) target.focus({ preventScroll: true });
    });
  };
  const advancedFiltersSummary = document.querySelector<HTMLElement>('[data-advanced-filters-summary]');
  const advancedFilters = document.querySelector<HTMLDetailsElement>('[data-more-filters]');
  const advancedDialog = document.querySelector<HTMLDialogElement>('[data-advanced-dialog]');
  // Keep the original inputs in the form so URL hydration, validation, chips and
  // analytics all use the same controls on both layouts.
  const syncAdvancedDialog = () => {
    if (!advancedDialog || !advancedFilters) return;
    if (mobileFilterMedia.matches && advancedFilters.open && mobileFilterPanel?.open) {
      if (!advancedDialog.matches(':modal')) {
        if (advancedDialog.open) advancedDialog.close();
        advancedDialog.showModal();
      }
    } else {
      if (advancedDialog.matches(':modal')) advancedDialog.close();
      if (!advancedDialog.open) advancedDialog.open = true;
    }
  };
  const dismissAdvancedDialog = () => {
    if (advancedFilters) advancedFilters.open = false;
    syncAdvancedDialog();
    advancedFiltersSummary?.focus({ preventScroll: true });
  };
  advancedFilters?.addEventListener('toggle', syncAdvancedDialog);
  mobileFilterPanel?.addEventListener('toggle', syncAdvancedDialog);
  advancedDialog?.addEventListener('cancel', (event) => {
    event.preventDefault();
    dismissAdvancedDialog();
  });
  advancedDialog?.addEventListener('click', (event) => {
    if (event.target === advancedDialog && advancedDialog.matches(':modal')) {
      const box = advancedDialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dismissAdvancedDialog();
    }
  });
  advancedDialog?.querySelectorAll('[data-close-advanced-dialog]').forEach((button) => {
    button.addEventListener('click', dismissAdvancedDialog);
  });
  const quickPickButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-quick-pick]')];
  const selectedQuickPicks = new Set<string>();
  // Build-time release switch; unset means off. No URL or storage can enable it.
  const NEARBY_PUBLIC_ENABLED = __STK_NEARBY_ENABLED__;
  const APPROVED_NEARBY_LOCATIONS: readonly NearbyEditionLocation[] = NEARBY_EDITION_LOCATIONS;
  const NEARBY_ORIGIN_PLACES: readonly NearbyOriginPlace[] = NEARBY_ORIGINS;
  let nearbySelection: NearbyUiSelection | null = null;
  let nearbyUi: ReturnType<typeof mountNearbyFinderUi> = null;
  const nearbyDistances = new Map<string, { distanceKm: number; approximate: boolean; referenceLabel?: string }>();

  let directFinderState: FinderUrlState = stateForYear(initialUrlState, activeYear);


  const toArray = toApiRecords;

  const normalize = normalizeSloveneText;

  const todayStart = () => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  };

  const parseDateValue = (value: string) => {
    if (!value) return Number.NaN;
    return parsePublicDateValue(value);
  };

  const formatDate = (value: string) => {
    const timestamp = parseDateValue(value);
    return Number.isNaN(timestamp) ? value : dateFormatter.format(new Date(timestamp));
  };

  const formatDateBadge = locale.formatDateBadge;

  const formatStartTime = (value: string) => {
    const trimmed = value.trim();
    const match = trimmed.match(/^(\d{1,2}):(\d{2})(.*)$/);
    if (!match) return trimmed;
    return `${match[1].padStart(2, '0')}:${match[2]}${match[3] ?? ''}`;
  };

  const formatSurface = locale.formatSurface;

  const monthLabel = (month: string) => locale.formatMonthLabel(month, activeYear);

  const escapeHtml = (value: string | number) => {
    const characters: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    };

    return String(value).replace(/[&<>"']/g, (character) => characters[character]);
  };


  const hasReliableAdditionalData = (additionalData?: AdditionalEventData | null): additionalData is AdditionalEventData =>
    additionalData?.reliability === 'visoka';

  const getReliableRegistrationFeeBounds = (event: RaceEvent) => {
    const data = event.additionalData;
    return hasReliableAdditionalData(data)
      ? getRegistrationFeeBounds(data.registrationMinEur, data.registrationMaxEur, data.registrationDescription)
      : { min: null, max: null };
  };

  const hasDayOfRegistration = (event: RaceEvent) =>
    hasReliableAdditionalData(event.additionalData) &&
    ['da', 'yes', 'true'].includes(event.additionalData.dayOfRegistration.toLocaleLowerCase('sl-SI').trim());

  const hasRouteData = (event: RaceEvent) =>
    hasReliableAdditionalData(event.additionalData) && Boolean(event.additionalData.routeUrl);

  const matchesRegistrationFeeFilter = (event: RaceEvent, filter: string) => {
    if (!filter) return true;

    const min = getReliableRegistrationFeeBounds(event).min;
    if (min === null) return false;
    if (filter === 'free-option') return min === 0;

    const limit = Number(filter);
    return Number.isFinite(limit) && min <= limit;
  };

  const addDaysToIsoDate = (value: string, days: number) => {
    const timestamp = parseIsoDateSortValue(value);
    if (!Number.isFinite(timestamp)) return '';
    return new Date(timestamp + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  };

  const getUpcomingDeadlineDates = (event: RaceEvent, todayIsoDate = todayIsoDateInLjubljana()) => {
    if (!hasReliableAdditionalData(event.additionalData)) return [];
    return [event.additionalData.registrationDeadline, event.additionalData.earlyRegistrationDeadline]
      .filter((deadline) => /^\d{4}-\d{2}-\d{2}$/.test(deadline) && deadline >= todayIsoDate);
  };

  const hasDeadlineWithinDays = (event: RaceEvent, days: number, todayIsoDate = todayIsoDateInLjubljana()) => {
    const latestIsoDate = addDaysToIsoDate(todayIsoDate, days);
    if (!latestIsoDate) return false;
    return getUpcomingDeadlineDates(event, todayIsoDate).some((deadline) => deadline <= latestIsoDate);
  };

  const hasEarlyRegistrationEndingSoon = (event: RaceEvent, todayIsoDate = todayIsoDateInLjubljana()) => {
    if (!hasReliableAdditionalData(event.additionalData)) return false;
    const deadline = event.additionalData.earlyRegistrationDeadline;
    const latestIsoDate = addDaysToIsoDate(todayIsoDate, 14);
    return /^\d{4}-\d{2}-\d{2}$/.test(deadline) && Boolean(latestIsoDate) && deadline >= todayIsoDate && deadline <= latestIsoDate;
  };

  const matchesDeadlineFilter = (event: RaceEvent, filter: string) => {
    if (!filter) return true;
    if (filter === 'upcoming') return !event.isPast && getUpcomingDeadlineDates(event).length > 0;
    if (filter === 'race-day') return hasDayOfRegistration(event);
    if (filter === 'early-ending') return hasEarlyRegistrationEndingSoon(event);
    if (filter === 'within-7') return hasDeadlineWithinDays(event, 7);
    if (filter === 'within-14') return hasDeadlineWithinDays(event, 14);
    if (filter === 'within-30') return hasDeadlineWithinDays(event, 30);
    return true;
  };

  const hasTrailChallengeName = (event: RaceEvent) => {
    const searchableName = `${event.title} ${event.naziv_prireditve}`
      .toLocaleLowerCase('sl-SI')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return /\b(?:ultra|trails?|vertical|gorski|vzpon|mountain|challenge)\b/i.test(searchableName);
  };

  const isTrailOrMountainSurface = (surface: string) => {
    const normalizedSurface = normalize(surface);
    return normalizedSurface.includes('trail') || normalizedSurface.includes('gorski') || normalizedSurface.includes('mountain');
  };

  // The finder replaces event objects on enrichment. Do not retain facts from an earlier payload.
  const facts = new WeakMap<RaceEvent, Course[]>();
  const coursesFor = (event: RaceEvent) => {
    const cached = facts.get(event);
    if (cached) return cached;
    const rows = courseFacts(event);
    facts.set(event, rows);
    return rows;
  };

  const compareNullableNumber = (a: number | null, b: number | null, direction: 'asc' | 'desc') => {
    if (a === null && b === null) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    return direction === 'asc' ? a - b : b - a;
  };

  const compareByDate = (a: RaceEvent, b: RaceEvent) =>
    a.dateValue - b.dateValue || a.title.localeCompare(b.title, 'sl-SI');

  const todayIsoDateInLjubljana = () => {
    const parts = new Intl.DateTimeFormat('en-CA', {
      day: '2-digit',
      month: '2-digit',
      timeZone: 'Europe/Ljubljana',
      year: 'numeric'
    }).formatToParts(new Date());
    const getPart = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
    return `${getPart('year')}-${getPart('month')}-${getPart('day')}`;
  };

  const parseIsoDateSortValue = (value: string) => {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return Number.NaN;

    const [, year, month, day] = match;
    return Date.UTC(Number(year), Number(month) - 1, Number(day));
  };

  const getNearestRegistrationDeadlineValue = (event: RaceEvent, todayIsoDate: string) => {
    if (event.isPast || !hasReliableAdditionalData(event.additionalData)) return null;

    const deadlineValues = [
      event.additionalData.earlyRegistrationDeadline,
      event.additionalData.registrationDeadline
    ]
      .filter((deadline) => deadline >= todayIsoDate)
      .map(parseIsoDateSortValue)
      .filter(Number.isFinite);

    return deadlineValues.length ? Math.min(...deadlineValues) : null;
  };

  const compareByRegistrationDeadline = (a: RaceEvent, b: RaceEvent, todayIsoDate: string) => {
    const aDeadline = getNearestRegistrationDeadlineValue(a, todayIsoDate);
    const bDeadline = getNearestRegistrationDeadlineValue(b, todayIsoDate);

    return compareNullableNumber(aDeadline, bDeadline, 'asc') || compareByDate(a, b);
  };

  const sortEvents = (events: RaceEvent[], sort: string) => {
    const todayIsoDate = sort === 'registration-deadline' ? todayIsoDateInLjubljana() : '';
    return [...events].sort((a, b) => {
      if (sort === 'registration-min') {
        return compareNullableNumber(getReliableRegistrationFeeBounds(a).min, getReliableRegistrationFeeBounds(b).min, 'asc') || compareByDate(a, b);
      }

      if (sort === 'registration-max') {
        return compareNullableNumber(getReliableRegistrationFeeBounds(a).max, getReliableRegistrationFeeBounds(b).max, 'desc') || compareByDate(a, b);
      }

      if (sort === 'registration-deadline') {
        return compareByRegistrationDeadline(a, b, todayIsoDate);
      }

      return compareByDate(a, b);
    });
  };

  const renderPrimaryActionLink = (action: ReturnType<typeof buildPrimaryActions>[number], primary = true) =>
    `<a class="button button-small ${primary && action.kind === 'registration' ? 'button-primary' : 'button-secondary-light'}" href="${escapeHtml(action.url)}" target="_blank" rel="noopener noreferrer" data-analytics-link-type="${escapeHtml(action.analyticsType)}"><span class="action-icon" aria-hidden="true">${renderActionIcon(action.kind === 'registration' ? 'registration' : 'notice')}</span><span>${escapeHtml(action.label)}</span></a>`;

  type SecondaryMenuAction = { url: string; html: string; priority: number };
  const normalizeSecondaryDestination = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed || trimmed.startsWith('data:')) return trimmed;
    return trimmed.replace(/\/+$/, '');
  };
  const renderCalendarOptions = ({ title, date, startTime, location = '', noticeUrl = '', registrationUrl = '' }: {
    title: string;
    date: string;
    startTime?: string;
    location?: string;
    noticeUrl?: string;
    registrationUrl?: string;
  }, discipline?: CalendarEventLinkInput): SecondaryMenuAction[] => {
    const event = discipline ?? buildRaceFinderCalendarEventInput(locale, { title, date, startTime, location, noticeUrl, registrationUrl });
    const googleUrl = buildGoogleCalendarEventUrl(event);
    const icsUrl = buildIcsDataUrl(event);
    const icsFilename = buildIcsFilename(event);
    const outlookUrl = buildOutlookCalendarEventUrl(event);

    return [
      googleUrl && { url: googleUrl, priority: 5, html: `<a href="${escapeHtml(googleUrl)}" target="_blank" rel="noopener noreferrer" data-analytics-calendar-type="google">Google Calendar</a>` },
      icsUrl && { url: icsUrl, priority: 5, html: `<a href="${escapeHtml(icsUrl)}" download="${escapeHtml(icsFilename)}" data-analytics-calendar-type="ics">Apple / iCal</a>` },
      outlookUrl
        ? { url: outlookUrl, priority: 5, html: `<a href="${escapeHtml(outlookUrl)}" target="_blank" rel="noopener noreferrer" data-analytics-calendar-type="outlook">Outlook</a>` }
        : icsUrl && { url: icsUrl, priority: 5, html: `<a href="${escapeHtml(icsUrl)}" download="${escapeHtml(icsFilename)}" data-analytics-calendar-type="ics">Outlook / .ics</a>` }
    ].filter(Boolean) as SecondaryMenuAction[];
  };

  const setStatus = (message: string) => {
    if (statusElement) statusElement.textContent = message;
  };

  const setCount = (message: string) => {
    if (countElement) countElement.textContent = message;
  };

  const getFilters = () => ({
    theme: directFinderState.theme ?? '',
    feedback: directFinderState.feedback===true,
    search: normalize(searchInput?.value ?? ''),
    month: monthSelect?.value ?? '',
    region: regionSelect?.value ?? '',
    surface: surfaceSelect?.value ?? '',
    distance: distanceSelect?.value ?? 'all',
    registrationFee: registrationFeeSelect?.value ?? '',
    deadlineFilter: deadlineSelect?.value ?? '',
    sort: sortSelect?.value ?? 'date',
    elevation: elevationSelect?.value ?? '',
    past: Boolean(pastInput?.checked),
    results: Boolean(resultsInput?.checked),
    family: Boolean(familyInput?.checked),
    dayOfRegistration: Boolean(dayOfRegistrationInput?.checked),
    route: Boolean(routeInput?.checked),
    quickPick: getActiveQuickPickValues().join(',')
  });

  const additionalSorts = new Set(['registration-min', 'registration-max', 'registration-deadline']);
  const usesAdditionalData = (filters: ReturnType<typeof getFilters>) =>
    Boolean(
      filters.registrationFee ||
      filters.deadlineFilter ||
      filters.elevation ||
      filters.dayOfRegistration ||
      filters.route ||
      additionalSorts.has(filters.sort) ||
      filters.quickPick.split(',').some((quickPick) => ['deadlines-soon', 'budget', 'route', 'trail'].includes(quickPick))
    );


  const updateDirectFinderStateFromControl = (control: EventTarget | null) => {
    directFinderState = { ...directFinderState, year: activeYear, quick: [] };
    if (control === searchInput) directFinderState.q = searchInput?.value ?? '';
    else if (control === monthSelect) directFinderState.month = monthSelect?.value ?? '';
    else if (control === regionSelect) directFinderState.region = regionSelect?.value ?? '';
    else if (control === surfaceSelect) directFinderState.surface = surfaceSelect?.value ?? '';
    else if (control === distanceSelect) directFinderState.distance = distanceSelect?.value ?? 'all';
    else if (control === registrationFeeSelect) directFinderState.fee = registrationFeeSelect?.value ?? '';
    else if (control === deadlineSelect) directFinderState.deadline = deadlineSelect?.value ?? '';
    else if (control === sortSelect) directFinderState.sort = sortSelect?.value === 'my-races' ? 'date' : (sortSelect?.value as FinderUrlState['sort'] ?? 'date');
    else if (control === familyInput) directFinderState.family = Boolean(familyInput?.checked);
    else if (control === dayOfRegistrationInput) directFinderState.raceDay = Boolean(dayOfRegistrationInput?.checked);
    else if (control === routeInput) directFinderState.route = Boolean(routeInput?.checked);
    else if (control === elevationSelect) directFinderState.elevation = elevationSelect?.value ?? '';
  };

  const getFinderUrlStateForUrl = (): FinderUrlState => ({ ...directFinderState, year: activeYear, quick: getActiveQuickPickValues() });

  const canonicalPathForState = (finderState = getFinderUrlStateForUrl()) => {
    const urlYear = new URLSearchParams(window.location.search).get('year');
    const year = isSupportedPublicYear(urlYear) ? finderState.year : undefined;
    let path=buildFinderUrl(locale.finderPath, { ...finderState, year }, window.location.origin);
    const guidedOverride=new URLSearchParams(location.search).get('guided');if(guidedMyRaces()||guidedOverride==='0')path+=(path.includes('?')?'&':'?')+'guided='+(guidedOverride==='0'?'0':'1');
    path=keepPlanFinderContext(path,location.search,location.origin);
    if(fromSeason&&/^202[67]$/.test(fromSeason)){const url=new URL(path,location.origin);url.searchParams.set('from_season',fromSeason);return url.pathname+url.search;}return path;
  };

  const syncUrlFromControls = (finderState = getFinderUrlStateForUrl(), push = false) => {
    const nextPath = canonicalPathForState(finderState);
    if (`${window.location.pathname}${window.location.search}` !== nextPath) {
      if (push) history.pushState(null, '', `${nextPath}${window.location.hash}`);
      else history.replaceState(history.state, '', `${nextPath}${window.location.hash}`);
    }
    updateDerivedFinderLinks(finderState);
    renderActiveFilters(finderState);
    updateFeedbackModeUi(finderState.feedback===true,finderState.results===true);
    window.dispatchEvent(new Event('stk:feedback-finder-state'));
  };

  const updateDerivedFinderLinks = (finderState = getFinderUrlStateForUrl()) => {
    const theme = findRaceTheme(finderState.theme);
    const returnTheme = document.querySelector<HTMLAnchorElement>('[data-finder-return-theme]');
    if (returnTheme) {
      returnTheme.hidden = !theme;
      if (theme) {
        returnTheme.href = themePath(theme,locale.language);
        returnTheme.textContent = locale.language === 'en' ? `← Back to ${theme.labelEn}` : `← Nazaj na ${theme.labelSl}`;
      }
    }
    if(guidedFinder)document.querySelectorAll<HTMLAnchorElement>('a[href]').forEach(a=>{const url=new URL(a.href,location.href);if(url.origin===location.origin&&/\/(moji-teki|my-races)\/$/.test(url.pathname)){url.searchParams.set('guided','1');if(!url.searchParams.has('year'))url.searchParams.set('year',activeYear);a.href=url.href;}});
    if (seasonPlannerLink) {
      const params = new URLSearchParams({ view: 'planner', plannerFrom: 'finder', year: activeYear });
      if(guidedMyRaces())params.set('guided','1');
      for (const key of ['q', 'month', 'region', 'surface', 'distance'] as const) {
        const value = finderState[key];
        if (value && value !== 'all') params.set(key, value);
      }
      if (finderState.family || finderState.quick.includes('kids')) params.set('family', '1');
      if (!params.has('surface') && finderState.quick.includes('trail')) params.set('surface', 'trail');
      seasonPlannerLink.href = (locale.language === 'en' ? '/en/my-races/' : '/moji-teki/') + '?' + params;
    }
    yearLinkElements.forEach((link) => {
      const year = link.dataset.yearLink === '2027' ? '2027' : '2026';
      link.href = buildFinderUrlForYear(locale.finderPath, finderState, year);
      if(guidedMyRaces()){const url=new URL(link.href);url.searchParams.set('guided','1');if(fromSeason&&/^202[67]$/.test(fromSeason))url.searchParams.set('from_season',fromSeason);link.href=keepPlanFinderContext(url.href,location.search,location.origin);}
    });
    languageSwitchLinks.forEach((link) => {
      const targetLanguage = link.getAttribute('hreflang') === 'en' ? 'en' : 'sl';
      link.href = buildFinderUrlForLanguage(finderState, targetLanguage);
      if(guidedMyRaces()){const url=new URL(link.href);url.searchParams.set('guided','1');if(fromSeason&&/^202[67]$/.test(fromSeason))url.searchParams.set('from_season',fromSeason);link.href=keepPlanFinderContext(url.href,location.search,location.origin);}
    });
  };

  const getSelectLabelMap = (select: HTMLSelectElement | null) => Object.fromEntries([...select?.options ?? []].filter((option) => option.value).map((option) => [option.value, option.textContent?.trim() ?? option.value]));

  const getActiveFilterLabelLookup = (): ActiveFilterLabelLookup => ({
    month: getSelectLabelMap(monthSelect),
    region: getSelectLabelMap(regionSelect),
    surface: getSelectLabelMap(surfaceSelect),
    distance: getSelectLabelMap(distanceSelect),
    fee: getSelectLabelMap(registrationFeeSelect),
    deadline: getSelectLabelMap(deadlineSelect),
    sort: getSelectLabelMap(sortSelect),
    elevation: getSelectLabelMap(elevationSelect)
  });

  const renderActiveFilters = (finderState = getFinderUrlStateForUrl()) => {
    const chips = getActiveFinderFilters(stateForYear(finderState, activeYear), locale.language, getActiveFilterLabelLookup());
    if (mobileFilterCountElement) {
      mobileFilterCountElement.hidden = chips.length === 0;
      mobileFilterCountElement.textContent = chips.length ? `(${chips.length})` : '';
    }
    if (!activeFiltersElement || !activeFilterListElement) return;
    activeFiltersElement.hidden = chips.length === 0;
    if (activeFilterCountElement) activeFilterCountElement.textContent = chips.length ? formatActiveFinderFilterCount(chips.length, locale.language) : '';
    activeFilterListElement.innerHTML = chips.map((filter) => `
      <button type="button" class="active-filter-chip" data-remove-filter="${escapeHtml(filter.kind)}" data-remove-filter-value="${escapeHtml(filter.value)}" aria-label="${escapeHtml(filter.ariaLabel)}">
        <span>${escapeHtml(filter.label)}</span>
        <span aria-hidden="true">×</span>
      </button>
    `).join('');
  };

  const FINDER_RECOVERY_LIMIT = 2;

  const applyFinderRecoveryReplacement = (kind: string, value: string) => {
    if (kind !== 'month' && kind !== 'distance' && kind !== 'region') return;
    if (nearbySelection || getFilters().sort === 'my-races') return;
    const finderState = getFinderUrlStateForUrl();
    const available = getActiveFilterLabelLookup();
    if (!available[kind] || !Object.hasOwn(available[kind]!, value)) return;
    const suggestions = getFinderRecoverySuggestions(finderState, locale.language,
      (candidate) => filterFinderEvents(getFiltersForFinderState(candidate), false).length, available, FINDER_RECOVERY_LIMIT);
    if (!suggestions.some((candidate) => candidate.filter.kind === kind && candidate.replacement === value)) return;
    recoveryJourney.select();
    if (searchUrlTimer) window.clearTimeout(searchUrlTimer);
    state.userInteracted = true;
    state.visibleCount = PAGE_SIZE;
    rebuildControlsFromFinderState(stateForYear({ ...finderState, [kind]: value }, activeYear));
    renderResults();
    syncUrlFromControls(getFinderUrlStateForUrl(), true);
    // The chosen button has been replaced by results; give keyboard users a stable destination.
    const resultsTitle = document.getElementById('results-title');
    resultsTitle?.setAttribute('tabindex', '-1');
    resultsTitle?.focus();
  };

  const removeActiveFilterChip = (kind: string, value: string, suggested=false) => {
    if (!isActiveFilterKind(kind)) {
      if (import.meta.env.DEV) console.warn('Invalid active filter chip kind', kind);
      return;
    }
    if (searchUrlTimer) window.clearTimeout(searchUrlTimer);
    state.userInteracted = true;
    state.visibleCount = PAGE_SIZE;
    if(suggested)recoveryJourney.select();
    const nextState = removeActiveFinderFilter(getFinderUrlStateForUrl(), kind, value);
    rebuildControlsFromFinderState(stateForYear(nextState, activeYear));
    renderResults();
    syncUrlFromControls();
  };

  const applyPublicSortState = (finderState: FinderUrlState, preservePersonalSort = true) => {
    if (!sortSelect) return;

    const keepPersonalSort =
      preservePersonalSort &&
      sortSelect.value === 'my-races' &&
      finderState.sort === 'date';

    if (!keepPersonalSort) {
      sortSelect.value = finderState.sort;
    }
  };

  const applyDirectFinderStateToControls = (finderState: FinderUrlState) => {
    if (searchInput) searchInput.value = finderState.q;
    if (monthSelect) monthSelect.value = [...monthSelect.options].some((option) => option.value === finderState.month) ? finderState.month : '';
    if (regionSelect) regionSelect.value = [...regionSelect.options].some((option) => option.value === finderState.region) ? finderState.region : '';
    if (surfaceSelect) surfaceSelect.value = [...surfaceSelect.options].some((option) => option.value === finderState.surface) ? finderState.surface : '';
    if (distanceSelect) distanceSelect.value = finderState.distance;
    if (registrationFeeSelect) registrationFeeSelect.value = finderState.fee;
    if (deadlineSelect) deadlineSelect.value = finderState.deadline;
    applyPublicSortState(finderState,!finderState.feedback);
    if (pastInput) pastInput.checked = finderState.past;
    if (resultsInput) resultsInput.checked = finderState.results;
    if (familyInput) familyInput.checked = finderState.family;
    if (dayOfRegistrationInput) dayOfRegistrationInput.checked = finderState.raceDay;
    if (routeInput) routeInput.checked = finderState.route;
    if (elevationSelect) elevationSelect.value = finderState.elevation;
  };

  const hasOfficialResults = (event: RaceEvent) => event.isPast && !ambiguousRows.has(event.row) && getOfficialResultLinks(event, todayIsoDateInLjubljana()).length > 0;
  const getEventsInScope = (includePast: boolean, resultsOnly = false) => {const scoped=resultsOnly?state.events.filter(hasOfficialResults):includePast?state.events:state.events.filter(event=>!event.isPast);return directFinderState.feedback?scoped.filter(event=>event.isPast&&!ambiguousRows.has(event.row)&&eventInDiscovery(event,feedbackList)):scoped;};

  function pickFirstAvailableSurface(preferredSurfaces: string[], includePast: boolean, resultsOnly = false) {
    const availableSurfaces = new Map([...new Set(getEventsInScope(includePast, resultsOnly).map((event) => event.surface).filter(Boolean))].map((surface) => [normalize(surface), surface]));
    return preferredSurfaces.map((surface) => availableSurfaces.get(surface)).find(Boolean) ?? '';
  }

  const resolveFinderStateWithQuickPicks = (finderState: FinderUrlState): FinderUrlState => {
    const resolved = stateForYear({ ...finderState, quick: [...finderState.quick] }, activeYear);
    for (const quickPick of resolved.quick) {
      if (quickPick === 'deadlines-soon') {
        resolved.deadline = 'within-14';
        resolved.sort = 'registration-deadline';
      } else if (quickPick === 'budget') {
        resolved.fee = '20';
      } else if (quickPick === 'first-race') {
        const beginnerSurface = pickFirstAvailableSurface(['cesta', 'cesta/trail'], resolved.past, resolved.results);
        if (beginnerSurface) resolved.surface = beginnerSurface;
      } else if (quickPick === 'kids') {
        resolved.family = true;
      } else if (quickPick === 'route') {
        resolved.route = true;
      }
    }
    return resolved;
  };

  const rebuildControlsFromFinderState = (finderState: FinderUrlState) => {
    const normalizedState = stateForYear(finderState, activeYear);
    const scopeChanged = normalizedState.past !== directFinderState.past || normalizedState.results !== directFinderState.results || normalizedState.feedback !== directFinderState.feedback;
    const feedbackChanged=normalizedState.feedback!==directFinderState.feedback;
    directFinderState = { ...normalizedState, quick: [] };
    if(feedbackChanged)refreshPreferencePanel();
    if (scopeChanged) populateFilters();
    applyDirectFinderStateToControls(resolveFinderStateWithQuickPicks(normalizedState));
    selectedQuickPicks.clear();
    normalizedState.quick.forEach((quickPick) => selectedQuickPicks.add(quickPick));
    updateQuickPickStates();
  };

  const applyFinderUrlStateToControls = rebuildControlsFromFinderState;

  const restoreFromCurrentUrl = (preserveCount = false) => {
    if (!state.apiAvailable) return;
    state.userInteracted = false;
    state.lastLoggedSearchSignature = '';
    if (searchUrlTimer) window.clearTimeout(searchUrlTimer);
    applyFinderUrlStateToControls(stateForYear(parseFinderUrlState(new URLSearchParams(window.location.search)), activeYear));
    state.visibleCount = preserveCount ? state.visibleCount : restoreFinderContextCount(PAGE_SIZE);
    renderResults();
    syncUrlFromControls();
  };

  const quickPickMatches: Record<string, (filters: any) => boolean> = {
    'deadlines-soon': (filters) => filters.deadlineFilter === 'within-14' && filters.sort === 'registration-deadline',
    budget: (filters) => filters.registrationFee === '20',
    'first-race': (filters) => ['cesta', 'cesta/trail'].includes(normalize(filters.surface)),
    trail: () => true,
    kids: (filters) => filters.family,
    route: (filters) => filters.route
  };

  function getActiveQuickPickValues() {
    const filters = {
      search: normalize(searchInput?.value ?? ''),
      month: monthSelect?.value ?? '',
      region: regionSelect?.value ?? '',
      surface: surfaceSelect?.value ?? '',
      registrationFee: registrationFeeSelect?.value ?? '',
      deadlineFilter: deadlineSelect?.value ?? '',
      sort: sortSelect?.value ?? 'date',
      elevation: elevationSelect?.value ?? '',
      family: Boolean(familyInput?.checked),
      dayOfRegistration: Boolean(dayOfRegistrationInput?.checked),
      route: Boolean(routeInput?.checked)
    };
    return [...selectedQuickPicks].filter((quickPick) => quickPickMatches[quickPick]?.(filters));
  }

  const updateQuickPickStates = () => {
    const activeQuickPicks = new Set(getActiveQuickPickValues());
    for (const quickPick of selectedQuickPicks) {
      if (!activeQuickPicks.has(quickPick)) selectedQuickPicks.delete(quickPick);
    }
    for (const button of quickPickButtons) {
      const isActive = activeQuickPicks.has(button.dataset.quickPick ?? '');
      const label = button.dataset.quickPickLabel ?? button.textContent?.replace(/^✓\s*/, '') ?? '';
      button.dataset.quickPickLabel = label;
      button.textContent = isActive ? `✓ ${label}` : label;
      button.classList.toggle('is-active', isActive);
      button.setAttribute('aria-pressed', String(isActive));
    }
  };

  const toggleQuickPick = (quickPick: string) => {
    const isActive = getActiveQuickPickValues().includes(quickPick);
    if (isActive) {
      selectedQuickPicks.delete(quickPick);
    } else {
      selectedQuickPicks.add(quickPick);
    }
  };

  const getFiltersForFinderState = (finderState: FinderUrlState): ReturnType<typeof getFilters> => {
    const resolved = resolveFinderStateWithQuickPicks(stateForYear(finderState, activeYear));
    return {
      theme: resolved.theme ?? '',
      feedback: resolved.feedback===true,
      search: normalize(resolved.q),
      month: resolved.month,
      region: resolved.region,
      surface: resolved.surface,
      distance: resolved.distance,
      registrationFee: resolved.fee,
      deadlineFilter: resolved.deadline,
      sort: resolved.sort,
      elevation: resolved.elevation,
      past: resolved.past,
      results: resolved.results,
      family: resolved.family,
      dayOfRegistration: resolved.raceDay,
      route: resolved.route,
      quickPick: resolved.quick.join(',')
    };
  };

  const finderCourses = (event: RaceEvent, filters: ReturnType<typeof getFilters>) => {
    const theme = findRaceTheme(filters.theme);
    return matchingCourses(coursesFor(event), {
      elevation: filters.elevation, distance: filters.distance, month: filters.month,
      themeKm: theme ? themeMatchingDistances(event.distances, theme) : [],
      since: filters.past ? '' : todayIsoDateInLjubljana(),
      challenge: filters.quickPick.split(',').includes('trail') && !hasTrailChallengeName(event)
    });
  };

  const matchesFinderEvent = (event: RaceEvent, filters: ReturnType<typeof getFilters>, deferAdditionalSelection: boolean) => {
    if(filters.feedback&&(!event.isPast||ambiguousRows.has(event.row)||!eventInDiscovery(event,feedbackList)))return false;
    const theme = findRaceTheme(filters.theme);
    if (theme && !matchesRaceTheme(event,theme)) return false;
    if (filters.results && !hasOfficialResults(event)) return false;
    if (event.isPast && (!filters.past || filters.deadlineFilter || filters.dayOfRegistration)) return false;
    if (filters.search && !event.searchText.some((text) => text.includes(normalizeFinderSearchText(filters.search)))) return false;
    const challenge = !deferAdditionalSelection && filters.quickPick.split(',').includes('trail');
    if (challenge && !isTrailOrMountainSurface(event.surface)) return false;
    // A partial programme can omit km for some named starts. An event-level theme
    // stays searchable until a date-specific or elevation match is requested.
    const timed = coursesFor(event).some(c => c.day && c.day !== event.date) &&
      (Boolean(filters.month) || !filters.past && event.date < todayIsoDateInLjubljana());
    if (filters.elevation || timed) {
      if (ambiguousRows.has(event.row) || !finderCourses(event, filters).length) return false;
    } else {
      if (filters.month && event.month !== filters.month) return false;
      if (challenge && !hasTrailChallengeName(event) && !matchingCourses(coursesFor(event), { distance: filters.distance, challenge: true }).length) return false;
    }
    if (filters.region && event.region !== filters.region) return false;
    if (filters.surface && event.surface !== filters.surface) return false;
    if (!matchesRaceDistanceFilter(event.distances, filters.distance)) return false;
    if (!deferAdditionalSelection && filters.registrationFee && !matchesRegistrationFeeFilter(event, filters.registrationFee)) return false;
    if (!deferAdditionalSelection && filters.deadlineFilter && !matchesDeadlineFilter(event, filters.deadlineFilter)) return false;
    if (filters.family && !hasExplicitFamilyOffer(event.publicNotes)) return false;
    if (!deferAdditionalSelection && filters.dayOfRegistration && !hasDayOfRegistration(event)) return false;
    if (!deferAdditionalSelection && filters.route && !hasRouteData(event)) return false;
    return true;
  };

  const filterFinderEvents = (filters: ReturnType<typeof getFilters>, deferAdditionalSelection: boolean) =>
    state.events.filter((event) => matchesFinderEvent(event, filters, deferAdditionalSelection));

  let searchAnalyticsTimer: number | undefined;

  const trackSearchResult = (filters: ReturnType<typeof getFilters>, resultsCount: number) => {
    if (!state.userInteracted) return;

    const query = (searchInput?.value ?? '').trim();
    const analyticsFilters = {
      search: filters.search,
      month: filters.month,
      region: filters.region,
      surface: filters.surface,
      distanceFilter: filters.distance === 'all' ? '' : filters.distance,
      priceFilter: filters.registrationFee,
      deadlineFilter: filters.deadlineFilter,
      sortBy: filters.sort,
      familyFriendly: filters.family,
      raceDayRegistration: filters.dayOfRegistration,
      hasRoute: filters.route,
      elevationFilter: filters.elevation,
      quickPicks: filters.quickPick
    };
    const filtersJson = filtersToAnalyticsJson(analyticsFilters);
    const signature = JSON.stringify({ query, filtersJson, resultsCount });
    if (signature === state.lastLoggedSearchSignature) return;

    if (searchAnalyticsTimer) window.clearTimeout(searchAnalyticsTimer);
    searchAnalyticsTimer = window.setTimeout(() => {
      if (signature === state.lastLoggedSearchSignature) return;
      state.lastLoggedSearchSignature = signature;

      const commonPayload = {
        event_type: 'search_performed' as const,
        search_query: query || undefined,
        filters_json: filtersJson,
        results_count: resultsCount,
        language: locale.language
      };
      trackStkEvent(commonPayload);
      if (resultsCount === 0) {
        trackStkEvent({ ...commonPayload, event_type: 'no_results_search' as const, results_count: 0 });
      }
    }, 700);
  };

  const updateAdvancedFiltersSummary = (filters = getFilters()) => {
    if (!advancedFiltersSummary) return;
    const activeCount = [
      Boolean(filters.surface),
      Boolean(filters.registrationFee),
      Boolean(filters.deadlineFilter),
      filters.family,
      filters.dayOfRegistration,
      filters.route,
      Boolean(filters.elevation)
    ].filter(Boolean).length;

    advancedFiltersSummary.textContent = activeCount ? `${locale.advancedFiltersLabel} (${activeCount})` : locale.advancedFiltersLabel;
  };

  const getPublicFinderEvents = (items: ApiRecord[]) => {
    const today = todayStart();

    return items
      .map((item): RaceEvent | null => {
        const event = mapPublicRaceEvent(item, activeYear);
        if (!event) return null;

        return {
          ...event,
          isPast: event.dateValue < today && !courseFacts(event).some(c => c.day && c.day >= todayIsoDateInLjubljana()),
          month: event.date.slice(5, 7),
          datum: event.date,
          searchText: [
            `${event.naziv_prireditve} ${event.place}`,
            event.region,
            ...(locale.language === 'en' ? [formatEnglishRegion(event.region)] : [])
          ].filter(Boolean).map(normalizeFinderSearchText)
        };
      })
      .filter((event): event is RaceEvent => Boolean(event))
      .sort(compareByDate);
  };

  const renderOptions = (select: HTMLSelectElement | null, values: string[], fallbackLabel: string, labelForValue = (value: string) => value) => {
    if (!select) return;
    select.innerHTML = `<option value="">${escapeHtml(fallbackLabel)}</option>${values
      .map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(labelForValue(value))}</option>`)
      .join('')}`;
    select.disabled = values.length === 0;
  };


  const formatSurfaceOption = (value: string) => locale.formatSurface(value);




  const getStorage = () => { if(accountPreferenceView)return null;try { return window.localStorage; } catch { return null; } };
  const preferenceLanguage = locale.language;
  const getPreferenceRegions = () => [...document.querySelectorAll<HTMLInputElement>('[data-preference-region]')].filter((input) => input.checked).map((input) => input.value);
  const collectPreferenceControls = (active = racePreferences.active) => validateRacePreferences({
    version: 1,
    distanceBuckets: preferenceDistanceInputs.filter((input) => input.checked).map((input) => input.dataset.preferenceDistance),
    surfaceCategories: preferenceSurfaceInputs.filter((input) => input.checked).map((input) => input.dataset.preferenceSurface),
    regions: getPreferenceRegions(),
    familyFriendly: Boolean(preferenceFamilyInput?.checked),
    active
  });
  const hasPreferences = () => Boolean(validateRacePreferences(racePreferences)?.distanceBuckets.length || validateRacePreferences(racePreferences)?.surfaceCategories.length || validateRacePreferences(racePreferences)?.regions.length || validateRacePreferences(racePreferences)?.familyFriendly);
  let personalizedResultsLastSignature = '';
  const setPreferenceMessage = (message: string) => { if (preferenceMessageElement) preferenceMessageElement.textContent = message; };
  const updatePreferenceSortOption = () => { const option = sortSelect?.querySelector<HTMLOptionElement>('option[value="my-races"]'); if (option) option.disabled = !!directFinderState.feedback||!hasPreferences(); };
  const syncPreferenceControls = () => {
    preferenceDistanceInputs.forEach((input) => { input.checked = racePreferences.distanceBuckets.includes(input.dataset.preferenceDistance as any); });
    preferenceSurfaceInputs.forEach((input) => { input.checked = racePreferences.surfaceCategories.includes(input.dataset.preferenceSurface as any); });
    if (preferenceFamilyInput) preferenceFamilyInput.checked = racePreferences.familyFriendly;
    document.querySelectorAll<HTMLInputElement>('[data-preference-region]').forEach((input) => { input.checked = racePreferences.regions.includes(input.value); });
  };
  const setPreferenceFormFocusable = (enabled: boolean) => {
    preferenceFormElement?.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement | HTMLTextAreaElement>('input, button, select, textarea').forEach((control) => { control.tabIndex = enabled ? 0 : -1; });
  };
  const setPreferencePanelState = (state: RacePreferencePanelState, focusTarget: 'none' | 'compact' | 'edit' | 'form' = 'none') => {
    const hasSaved = hasPreferences();
    const summary = summarizeRacePreferences(racePreferences, preferenceLanguage);
    preferencePanel?.setAttribute('data-preferences-ready', 'true');
    preferencePanel?.setAttribute('data-preferences-state', state);
    updatePreferenceSortOption();
    if(preferencePanel)preferencePanel.hidden=!!directFinderState.feedback;
    if(sortSelect&&directFinderState.feedback&&sortSelect.value==='my-races')sortSelect.value='date';
    if (sortSelect && !directFinderState.feedback && racePreferences.active && hasSaved) sortSelect.value = 'my-races';
    const showForm = state === 'editing';
    if (preferenceCompactElement) preferenceCompactElement.hidden = showForm;
    if (preferenceFormElement) preferenceFormElement.hidden = !showForm;
    setPreferenceFormFocusable(showForm);
    if (preferenceEmptyTextElement) { preferenceEmptyTextElement.hidden = state !== 'empty' || showForm; preferenceEmptyTextElement.textContent = state === 'empty' && !showForm ? locale.preferenceEmptyText : ''; }
    if (preferenceStateTextElement) { preferenceStateTextElement.hidden = state === 'empty' || showForm; preferenceStateTextElement.textContent = state === 'active' ? String(locale.messages.preferencesActive) : state === 'inactive' ? String(locale.messages.preferencesStored) : ''; }
    if (preferenceSummaryElement) { preferenceSummaryElement.hidden = state === 'empty' || showForm; preferenceSummaryElement.textContent = state === 'empty' || showForm ? '' : summary.visible; preferenceSummaryElement.setAttribute('aria-label', state === 'empty' || showForm ? '' : (summary.accessible || summary.visible)); }
    if (activatePreferencesButton) { activatePreferencesButton.hidden = state !== 'inactive'; activatePreferencesButton.textContent = locale.showRacesForMeLabel; }
    if (editPreferencesButton) { editPreferencesButton.hidden = state === 'editing'; editPreferencesButton.textContent = hasSaved ? locale.editPreferencesShortLabel : locale.setPreferencesLabel; editPreferencesButton.setAttribute('aria-expanded', String(state === 'editing')); }
    if (showAllPreferencesButton) showAllPreferencesButton.hidden = state !== 'active';
    if(guidedFinder&&resultsElement){
      let smartSwitch=document.querySelector<HTMLElement>('[data-smart-finder-switch]');
      if(!smartSwitch){smartSwitch=document.createElement('div');smartSwitch.dataset.smartFinderSwitch='true';smartSwitch.className='smart-finder-switch';smartSwitch.setAttribute('role','group');smartSwitch.setAttribute('aria-label',locale.language==='en'?'Race recommendations':'Priporočila tekov');smartSwitch.innerHTML='<button type="button" data-smart-finder-mode="my-races">'+(locale.language==='en'?'Races for me':'Teki zame')+'</button><button type="button" data-smart-finder-mode="date">'+(locale.language==='en'?'All races':'Vsi teki')+'</button>';resultsElement.before(smartSwitch);
      smartSwitch.querySelectorAll<HTMLButtonElement>('button').forEach(button=>button.addEventListener('click',()=>{if(!sortSelect||!hasPreferences())return;const mode=button.dataset.smartFinderMode;sortSelect.value=mode==='my-races'?'my-races':'date';persistPreferenceActiveState(mode==='my-races');preferencesEditing=false;refreshPreferencePanel();resetVisibleResults();}));}
      smartSwitch.hidden=!hasSaved||!!directFinderState.feedback;
      smartSwitch.querySelectorAll<HTMLButtonElement>('button').forEach(button=>button.setAttribute('aria-pressed',String((racePreferences.active?'my-races':'date')===button.dataset.smartFinderMode)));
    }
    if (resetPreferencesButton) { resetPreferencesButton.hidden = state !== 'inactive'; resetPreferencesButton.textContent = locale.resetLabel; }
    if (cancelPreferencesButton) cancelPreferencesButton.hidden = state !== 'editing';
    if (resetPreferencesFormButton) resetPreferencesFormButton.hidden = state !== 'editing' || !hasSaved;
    if (focusTarget === 'form') preferenceFormHeading?.focus();
    else if (focusTarget === 'edit') editPreferencesButton?.focus();
    else if (focusTarget === 'compact') preferenceCompactElement?.focus();
  };
  const refreshPreferencePanel = (focusTarget: 'none' | 'compact' | 'edit' | 'form' = 'none') => {
    const state = getRacePreferencePanelState({ preferences: racePreferences, editing: preferencesEditing });
    setPreferencePanelState(state, focusTarget);
  };
  const persistRacePreferences = (nextPreferences: RacePreferencesV1) => {
    const previousPreferences = racePreferences;
    const result = writeRacePreferences(getStorage(), nextPreferences);
    racePreferences = result.preferences;
    preferencesPersistent = result.persistent;
    if (isRacePreferenceActivation(previousPreferences, racePreferences)) {
      trackStkEvent({
        event_type: 'preference_mode_activated',
        language: locale.language,
        placement: 'personalized_results'
      });
    }
  };
  const persistPreferenceActiveState = (active: boolean) => {
    const validated = validateRacePreferences({ ...racePreferences, active });
    if (!validated) return;
    if(guidedFinder){racePreferences=validated;}else persistRacePreferences(validated);
  };
  const populatePreferenceRegions = () => {
    if (!preferenceRegionList) return;
    const regions = [...new Set([...state.events.filter(e=>!e.isPast).map((event) => event.region).filter(Boolean), ...racePreferences.regions])].sort((a,b)=>a.localeCompare(b,'sl-SI'));
    preferenceRegionList.innerHTML = regions.map((region, index) => `<label><input id="${buildPreferenceRegionInputId(locale.language, index)}" type="checkbox" value="${escapeHtml(region)}" data-preference-region /> <span>${escapeHtml(region)} </span></label>`).join('');
    syncPreferenceControls();
    refreshPreferencePanel();
  };
  const populateFilters = () => {
    const events = getEventsInScope(directFinderState.past, directFinderState.results);
    const months = [...new Set(events.flatMap(event => [event.month, ...coursesFor(event).flatMap(c => c.day ? [c.day.slice(5, 7)] : [])]))].sort();
    const regions = [...new Set(events.map((event) => event.region).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'sl-SI'));
    const surfaces = [...new Set(events.map((event) => event.surface).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'sl-SI'));

    renderOptions(monthSelect, months, locale.allMonthsLabel, monthLabel);
    renderOptions(regionSelect, regions, locale.allRegionsLabel);
    renderOptions(surfaceSelect, surfaces, locale.allSurfacesLabel, formatSurfaceOption);
  };

  const renderEmptyState = (title: string, message: string, pill = locale.emptyDefaultPill, showClearAction = false) => {
    if (!resultsElement) return;
    resultsElement.innerHTML = `
      <article class="event-card search-empty-card">
        <h3>${escapeHtml(title)}</h3>
        ${message ? `<p>${escapeHtml(message)}</p>` : ''}
        <div class="event-meta">
          <span class="pill">${escapeHtml(pill)}</span>
        </div>
        ${showClearAction ? `<button class="button button-small button-secondary-light empty-clear-button" type="button" data-clear-filters>${escapeHtml(locale.clearFiltersLabel)}</button>` : ''}
      </article>
    `;
  };

  const renderFilterEmptyState = (suggestions: ReturnType<typeof getFinderRecoverySuggestions>) => {
    if (!resultsElement) return;
    const hasSuggestions = suggestions.length > 0;
    const message = hasSuggestions ? locale.messages.recoveryIntro : locale.messages.removeFiltersMessage;
    resultsElement.innerHTML = `
      <article class="event-card search-empty-card">
        <h3>${escapeHtml(String(locale.messages.noFilterMatchesTitle))}</h3>
        <p>${escapeHtml(String(message))}</p>
        <div class="event-meta">
          <span class="pill">${escapeHtml(String(locale.messages.filtersPill))}</span>
        </div>
        ${hasSuggestions ? `
          <div class="empty-recovery-actions" aria-label="${escapeHtml(String(locale.messages.recoveryActionsLabel))}" data-recovery-actions>
            ${suggestions.map((suggestion) => {
              const { filter, resultCount, replacement } = suggestion;
              const action = replacement
                ? `data-replace-recovery-filter="${escapeHtml(filter.kind)}" data-replace-recovery-value="${escapeHtml(replacement)}"`
                : `data-remove-filter="${escapeHtml(filter.kind)}" data-remove-filter-value="${escapeHtml(filter.value)}"`;
              const label = replacement
                ? formatFinderRecoveryReplacement(suggestion, locale.language, locale.formatResultCount(resultCount))
                : formatFinderRecoveryAction(filter, locale.language, locale.formatResultCount(resultCount));
              return `<button class="button button-small button-secondary-light empty-recovery-action" type="button" ${action}>${escapeHtml(label)}</button>`;
            }).join('')}
          </div>
        ` : ''}
        <button class="button button-small button-secondary-light empty-clear-button" type="button" data-clear-filters>${escapeHtml(locale.clearFiltersLabel)}</button>
      </article>
    `;
  };

  const renderNearbyRecoveryActions = (suggestion: ReturnType<typeof suggestNextNearbyRadius>) => {
    const emptyCard = resultsElement?.querySelector('.search-empty-card');
    if (!emptyCard) return;
    const actions = document.createElement('div');
    actions.className = 'event-actions';
    if (suggestion) {
      const widen = document.createElement('button');
      widen.type = 'button';
      widen.className = 'button button-small button-primary';
      widen.dataset.nearbyExpand = String(suggestion.radiusKm);
      widen.textContent = locale.language === 'en'
        ? `Search within ${suggestion.radiusKm} km (${locale.formatResultCount(suggestion.count)})`
        : `Poiščite v radiju ${suggestion.radiusKm} km (${locale.formatResultCount(suggestion.count)})`;
      actions.append(widen);
    }
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'button button-small button-secondary-light';
    clear.dataset.nearbyClearResults = '';
    clear.textContent = locale.language === 'en' ? 'Clear nearby search' : 'Počistite iskanje po bližini';
    actions.append(clear);
    emptyCard.append(actions);
  };


  const renderEvent = (event: RaceEvent, analyticsPlacement: 'finder_results' | 'personalized_results') => {
    const thumbnail = ambiguousRows.has(event.row) ? '' : renderRacePlaceThumbnail(event, locale.language, escapeHtml);
    const preferenceMatch = preferenceMatches.get(event.id);
    const formattedSurface = formatSurface(event.surface);
    const nearby = nearbyDistances.get(editionKey(event) ?? '');
    const nearbyFact = nearby
      ? `<span data-nearby-distance>${nearby.approximate ? '≈ ' : ''}${escapeHtml(new Intl.NumberFormat(locale.dateLocale, { maximumFractionDigits: 1 }).format(nearby.distanceKm))} km ${locale.language === 'en' ? 'straight-line' : 'zračno'} · <span data-nearby-precision>${nearby.approximate ? (locale.language === 'en' ? 'Approximate location' : 'Približna lokacija') : (locale.language === 'en' ? 'Verified start' : 'Potrjen štart')}</span></span>`
      : '';
    const theme = findRaceTheme(directFinderState.theme);
    const filters = getFilters();
    const matches = filters.elevation || (filters.month || !filters.past && event.date < todayIsoDateInLjubljana()) && coursesFor(event).some(c => c.day && c.day !== event.date)
      ? finderCourses(event, filters) : [];
    const first = matches[0];
    // A filter never mutates a bookmark. Only a unique, validated course may
    // change the quick export. Multiple matches keep an explicit event label.
    const options = first?.name && matches.length === 1
      ? buildDisciplineCalendarChoices(event, locale.language).filter(c =>
          c.name === (locale.language === 'en' ? first.englishName || first.name : first.name) &&
          c.input.date === first.day && c.input.startTime === first.time)
      : [];
    const filteredDiscipline = options.length === 1 ? options[0].input : undefined;
    const preferredKm=guidedFinder&&preferenceMatch?preferenceMatchDistance(preferenceMatch,racePreferences):undefined;
    const matchKmSmart=preferredKm!==undefined&&automaticCourseDistance(event,preferredKm)?preferredKm:undefined;
    const smartDay=matchKmSmart!==undefined?recommendationDay(event,matchKmSmart):undefined;
    const smartChoices=!first&&matchKmSmart!==undefined?raceDayChoices(event,locale.language).filter(c=>c.distance===matchKmSmart&&!ageRestrictedCourse(c)):[];
    const discipline=filteredDiscipline??(smartChoices.length===1?smartChoices[0].calendar:undefined);
    const listedDate = discipline?.date || (!first&&smartDay?.day) || event.date;
    const matchedCourse = first && [
      matches.length > 1 ? (locale.language === 'en' ? '1 of ' : '1 od ') + matches.length : '',
      locale.language === 'en' ? first.englishName || first.name : first.name,
      formatRaceDistances(String(first.km), locale.language),
      first.gain !== undefined ? first.gain + ' m+' : '',
      first.day ? formatDate(first.day) : '', first.time
    ].filter(Boolean).join(' · ');
    const matchKm = theme ? themeMatchingDistances(event.distances,theme) : [];
    const matchLabel = matchKm.length ? formatRaceDistances(matchKm.join(';'),locale.language) : '';
    const metaItems = [
      matchedCourse && `<span class="theme-matching-distance" data-course-match>${escapeHtml(matchedCourse)}</span>`,
      !matchedCourse && matchLabel && `<span class="theme-matching-distance" data-theme-matching-distance>${escapeHtml(matchLabel)}</span>`,
      formattedSurface && `<span>${escapeHtml(formattedSurface)}</span>`,
      !matchedCourse && event.distances && formatRaceDistances(event.distances, locale.language) !== matchLabel && `<span>${escapeHtml(formatRaceDistances(event.distances, locale.language))}</span>`,
      !matchedCourse && event.startTime && `<span>${locale.startLabel} ${escapeHtml(formatStartTime(event.startTime))}</span>`,
      nearbyFact
    ].filter(Boolean).join('');


    const preferenceReasonLabels = preferenceMatch ? getRacePreferenceReasonLabels(preferenceMatch.reasonKeys, locale.language) : [];
    const missing=guidedFinder&&preferenceMatch?unmatchedPreferenceGroups(racePreferences,preferenceMatch.reasonKeys,locale.language):[];
    const smartLabel=guidedFinder&&preferenceMatch?(missing.length?(locale.language==='en'?'Alternative: ':'Alternativa: ')+missing.join(', '):(locale.language==='en'?'Matches all preferences':'Ustreza vsem željam')):'';
    const preferenceReasons = preferenceReasonLabels.length ? `<div class="preference-reasons" aria-label="${locale.preferenceReasonsAriaLabel}">${smartLabel?`<span class="pill ${missing.length?'smart-partial-pill':'preference-reason-pill'}">${escapeHtml(smartLabel)}</span>`:''}${matchKmSmart!==undefined?`<span class="pill preference-reason-pill">${escapeHtml((locale.language==='en'?'Preferred course: ':'Ustrezna razdalja: ')+formatRaceDistances(String(matchKmSmart),locale.language)+' · '+(smartDay?.day?formatDate(smartDay.day):(locale.language==='en'?'Discipline date not confirmed':'Datum discipline ni potrjen')))}</span>`:''}${(!guidedFinder||missing.length?preferenceReasonLabels:[]).map((reason) => `<span class="pill preference-reason-pill">${escapeHtml(reason)}</span>`).join('')}</div>` : '';
    const calendarOptions = event.isPast ? [] : renderCalendarOptions({
      title: event.title,
      date: event.date,
      startTime: getRaceCalendarStartTime(event),
      location: event.place,
      noticeUrl: event.noticeUrl,
      registrationUrl: event.registrationUrl
    }, discipline);
    const detailPath = buildDetailUrlWithFinderReturn(
      locale.buildDetailPath(event),
      locale.finderPath,
      getFinderUrlStateForUrl(),
      window.location.origin,
      window.location.search
    );
    const familyLabel = event.kidsRaces ? (locale.language === 'en' ? 'Kids’ races' : 'Otroški teki')
      : event.familyFriendly ? locale.familyFriendlyLabel : '';
    const additionalDataChips = renderAdditionalDataChips(matchedCourse && event.additionalData ? { ...event.additionalData, elevationGain: '' } : event.additionalData, escapeHtml, { eventDate: event.date, eventId: event.id, eventName: event.title, language: locale.language, finderFacts: true, includeRoute: false, includeRegistrationTiming: !event.isPast });
    const routeAction = event.additionalData?.routeUrl
      ? { url: event.additionalData.routeUrl, priority: 3, html: `<a href="${escapeHtml(event.additionalData.routeUrl)}" target="_blank" rel="noopener noreferrer" data-stk-track="external-link" data-stk-action="trasa" data-stk-event-id="${escapeHtml(event.id)}" data-stk-event-name="${escapeHtml(event.title)}" data-stk-event-date="${escapeHtml(event.date)}" data-analytics-link-type="trasa">${locale.routeLabel}</a>` }
      : null;
    // buildPrimaryActions(event, locale.language).map(renderPrimaryActionLink) remains the shared organizer-action renderer.
    const organizerActions = buildPrimaryActions(event, locale.language);
    const registrationActions = event.isPast ? [] : organizerActions.filter((action) => action.kind === 'registration');
    const noticeActions = organizerActions.filter((action) => action.kind !== 'registration');
    // An expired generic deadline does not prove all channels are closed.
    // Retain the official link and existing deadline warning, without promoting it.
    const registrationDeadlinePassed = buildRegistrationDeadlineViews({
      todayIso: todayIsoDateInLjubljana(), eventDate: event.date,
      registrationDeadline: event.additionalData?.registrationDeadline
    }).some((deadline) => deadline.state === 'past');
    const primaryLinks = [
      filters.feedback? feedbackContextLink(event,locale.language,detailPath,escapeHtml,'finder') : `<a class="button button-small button-secondary-light search-detail-cta" href="${escapeHtml(detailPath)}">${locale.detailLabel}</a>`,
      ...registrationActions.map((action) => renderPrimaryActionLink(action, !registrationDeadlinePassed)),
      hasOfficialResults(event) ? renderOfficialResults(event, locale.language, analyticsPlacement, todayIsoDateInLjubljana()) : '',
      !filters.feedback&&filters.results&&hasOfficialResults(event)?feedbackContextLink(event,locale.language,detailPath,escapeHtml,'results'):'',
    ].filter(Boolean).join('');
    if ((first?.name || smartDay) && !discipline) {
      const prefix = locale.language === 'en' ? 'Event · ' : 'Prireditev · ';
      calendarOptions.forEach(o => { o.html = o.html.replace('>', '>' + prefix); });
    }
    const primaryDestinationKeys = new Set(registrationActions.map((action) => normalizeSecondaryDestination(action.url)).filter(Boolean));
    const secondaryActionCandidates: SecondaryMenuAction[] = [
      ...noticeActions.map((action) => ({ url: action.url, priority: 2, html: `<a${event.isPast ? '' : ' class="race-action-notice"'} href="${escapeHtml(action.url)}" target="_blank" rel="noopener noreferrer" data-analytics-link-type="${escapeHtml(action.analyticsType)}"><span class="action-icon">${renderActionIcon('notice')}</span><span>${escapeHtml(action.label)}</span></a>` })),
      routeAction,
      ...calendarOptions
    ].filter(Boolean) as SecondaryMenuAction[];
    const seenSecondaryDestinations = new Set(primaryDestinationKeys);
    const moreOptions = secondaryActionCandidates
      .sort((a, b) => a.priority - b.priority)
      .filter((action) => {
        const key = normalizeSecondaryDestination(action.url);
        if (!key || seenSecondaryDestinations.has(key)) return false;
        seenSecondaryDestinations.add(key);
        return true;
      })
      .map((action) => action.html)
      .join('');
    const bookmark = renderCardBookmark({ eventId: getStableEventId(event), year: activeYear, date: event.date, title: event.title, language: locale.language });
    const secondaryLinks = moreOptions
      ? `<details class="search-event-more-menu"><summary class="button button-small button-secondary-light">${locale.moreMenuLabel}</summary><div class="search-event-more-menu-options">${moreOptions}</div></details>`
      : '';

    return `
      <article class="event-card search-event-card search-event-row" data-analytics-placement="${analyticsPlacement}" data-event-row="${escapeHtml(event.row)}" data-analytics-event-id="${escapeHtml(event.id)}" data-analytics-event-name="${escapeHtml(event.title)}" data-analytics-event-date="${escapeHtml(event.date)}" data-analytics-event-year="${escapeHtml(activeYear)}">
        <div class="search-event-row-main">
        <div class="race-place-heading">
        <div>
        <div class="search-event-date search-event-row-date">
          <time class="event-card-date" datetime="${escapeHtml(listedDate)}" aria-label="${escapeHtml(formatDate(listedDate))}">${escapeHtml(formatDateBadge(listedDate))}</time>
          ${smartDay&&!first&&!smartDay.day?`<span class="pill">${locale.language==='en'?'Event starts':'Začetek prireditve'}</span>`:''}
          ${event.isPast ? `<span class="pill" data-past-race>${locale.pastLabel}</span>` : ''}
          ${familyLabel ? `<span class="pill pill-family search-event-family-badge">${renderActionIcon('family')}<span>${escapeHtml(familyLabel)}</span></span>` : ''}
        </div>
        <div class="race-card-title-row"><h3 class="search-event-title"><a class="search-event-title-link" href="${escapeHtml(detailPath)}">${escapeHtml(event.title)}</a></h3>${bookmark}</div>
        ${[event.place, event.region].filter(Boolean).length ? `<p class="search-event-location">${[event.place, event.region].filter(Boolean).map(escapeHtml).join(' · ')}</p>` : ''}
        </div>
        ${thumbnail || renderCardRaceMark('finder-race-mark')}
        </div>
        ${metaItems ? `<div class="search-event-facts">${metaItems}</div>` : ''}
        ${additionalDataChips}
        ${preferenceReasons}
        </div>
        <div class="search-event-row-actions">
        ${registrationDeadlinePassed && registrationActions.length ? `<p class="card-registration-warning">${locale.language === 'en' ? 'The registration deadline has passed. Check options with the organiser.' : 'Rok prijave je potekel. Preverite možnosti pri organizatorju.'}</p>` : ''}
        ${primaryLinks ? `<div class="search-event-primary-actions">${primaryLinks}</div>` : ''}
        ${secondaryLinks ? `<div class="search-event-secondary-actions">${secondaryLinks}</div>` : ''}
        </div>
      </article>
    `;
  };

  const renderResults = () => {
    if (!state.apiAvailable) return;
    const filters = getFilters();
    updateFeedbackModeUi(filters.feedback===true,filters.results===true);
    if(!filters.feedback&&!guidedFinder&&resultsTitle?.dataset.liveResultsTitle)resultsTitle.textContent=resultsTitle.dataset.liveResultsTitle;
    if(filters.feedback){
      if(resultsTitle)resultsTitle.textContent=locale.language==='en'?'Races for feedback':'Teki za deljenje izkušenj';
      if(!state.events.some(event=>event.isPast&&!ambiguousRows.has(event.row)&&eventInDiscovery(event,feedbackList))){
        recoveryJourney.reset();state.filtered=[];
        setCount(String(locale.messages.zeroCount));setStatus(locale.language==='en'?'No races are currently open for feedback in this year.':'Za to leto trenutno ni odprtih tekov za oddajo izkušenj.');
        renderEmptyState(locale.language==='en'?'Feedback is not available':'Oddaja izkušenj trenutno ni na voljo',locale.language==='en'?'Choose another year or show all past races.':'Izberite drugo leto ali prikažite vse pretekle teke.',activeYear,true);
        if(moreElement)moreElement.hidden=true;return;
      }
    }
    const recoverySignature=JSON.stringify({filters,nearby:nearbySelection});
    if (!nearbySelection || !getEventsInScope(filters.past, filters.results).length) nearbyUi?.updateUnlocated([]);
    const deferAdditionalSelection = additionalDataEnabled && state.additionalStatus !== 'ready' && usesAdditionalData(filters);
    updateAdvancedFiltersSummary(filters);

    if (filters.results && !state.events.some(hasOfficialResults)) {
      recoveryJourney.reset();
      state.filtered = [];
      setStatus(locale.language === 'en' ? 'No verified results for this year yet.' : 'Za to leto še ni preverjenih rezultatov.');
      setCount(String(locale.messages.zeroCount));
      renderEmptyState(locale.language === 'en' ? 'No official results yet' : 'Uradnih rezultatov še ni', locale.language === 'en' ? 'Choose another year or show all races.' : 'Izberite drugo leto ali prikažite vse teke.', activeYear);
      if (moreElement) moreElement.hidden = true;
      return;
    }
    if (!state.events.some((event) => filters.past || !event.isPast)) {
      recoveryJourney.reset();
      setStatus(String(filters.past ? locale.messages.noEventsTitle : locale.messages.noEventsStatus));
      setCount(String(locale.messages.zeroCount));
      renderEmptyState(String(locale.messages.noEventsTitle), filters.past ? '' : String((locale.messages.noEventsMessage as (year: string | number) => string)(activeYear)), activeYear);
      if (moreElement) moreElement.hidden = true;
      return;
    }

    state.filtered = filterFinderEvents(filters, deferAdditionalSelection);
    preferenceMatches.clear();
    let personalizedResultsSignature = '';
    const rankEvents=()=>guidedFinder?state.filtered.filter(event=>filters.past||!unavailableForAutomaticPlan(event)).map(event=>{
      const timed=coursesFor(event).some(c=>c.day&&c.day!==event.date)&&(Boolean(filters.month)||!filters.past&&event.date<todayIsoDateInLjubljana());
      const theme=findRaceTheme(filters.theme),themeKm=theme?themeMatchingDistances(event.distances,theme):[];
      const eligible=filters.elevation||timed?finderCourses(event,filters).map(c=>c.km):parseRaceDistancesKm(event.distances).filter(k=>matchesRaceDistanceFilter(String(k),filters.distance)&&(!themeKm.length||themeKm.includes(k)));
      const recommendable=new Set(automaticCourseDistances(event));
      return {...event,distances:eligible.filter(k=>recommendable.has(k)).join(';')};
    }):state.filtered;
    const personalizedRankingUsed = !filters.feedback && filters.sort === 'my-races' && hasPreferences();
    if (personalizedRankingUsed) {
      const matches = rankRacesForPreferences({ events: rankEvents() as any, preferences: racePreferences });
      const originals=new Map(state.filtered.map(event=>[event.id,event]));
      matches.forEach((match) => preferenceMatches.set(match.event.id, match));
      state.filtered = matches.map((match) => originals.get(match.event.id)!).filter(Boolean);
      personalizedResultsSignature = JSON.stringify({ filters: { ...filters, search: '' }, results: matches.map((match) => match.event.id) });
    } else {
      state.filtered = sortEvents(state.filtered, deferAdditionalSelection && additionalSorts.has(filters.sort) ? 'date' : filters.sort);
    }

    if(guidedFinder&&resultsTitle&&!filters.feedback)resultsTitle.textContent=personalizedRankingUsed?(locale.language==='en'?'Races for you':'Teki po vaših željah'):(locale.language==='en'?'Race selection':'Izbor tekov');
    if(guidedFinder){const credit=document.querySelector<HTMLElement>('.finder-results-summary > .race-card-place-ai-notice');const column=resultsElement?.closest('.finder-results-column');if(credit&&column){credit.classList.add('mg-finder-credit');column.append(credit);}const planner=document.querySelector<HTMLElement>('.finder-results-summary > [data-finder-season-planner]');if(planner){planner.classList.add('mg-finder-plan-link');planner.closest('.finder-results-toolbar')?.append(planner);}}

    const filteredBeforeNearby = state.filtered;
    nearbyDistances.clear();
    if (nearbySelection) {
      const view = prepareNearbyFinderView(
        getEventsInScope(filters.past, filters.results), state.filtered, APPROVED_NEARBY_LOCATIONS,
        nearbySelection.origin, nearbySelection.radiusKm, locale.language
      );
      if (view.status === 'unavailable') {
        nearbyUi?.updateUnlocated([]);
        state.filtered = [];
        nearbyUi?.updateNotice(locale.language === 'en'
          ? 'Nearby search is unavailable.' : 'Iskanje tekov v bližini ni na voljo.');
      } else {
        const missing = new Set(view.coverage.unlocatedEditionKeys);
        nearbyUi?.updateUnlocated(state.filtered.filter(event => missing.has(editionKey(event) ?? '')).map(event => ({
          date: event.date, title: event.title, place: event.place, href: locale.buildDetailPath(event)
        })));
        for (const match of view.matches) {
          const key = editionKey(match.event);
          if (key) nearbyDistances.set(key, { distanceKm: match.distanceKm, approximate: match.approximate, referenceLabel: match.referenceLabel });
        }
        // Nearby is a filter. Preserve the user's date/fee/preference ordering.
        state.filtered = state.filtered.filter(event => nearbyDistances.has(editionKey(event) ?? ''));
        nearbyUi?.updateNotice([
          view.copy.distanceBasis,
          view.copy.approximateNotice,
          view.copy.coverageNotice,
          view.copy.radiusNotice
        ].filter(Boolean).join(' '));
      }
    }

    const count = state.filtered.length;
    const visibleEvents = state.filtered.slice(0, state.visibleCount);
    const visibleCount = visibleEvents.length;

    const completeMatches=guidedFinder&&personalizedRankingUsed?state.filtered.filter(event=>preferenceMatches.get(event.id)?.reasonKeys.length===preferenceGroupCount(racePreferences)).length:0;
    setCount(filters.sort === 'my-races' ? guidedFinder?(locale.language==='en'?completeMatches+' full · '+(count-completeMatches)+' partial matches':completeMatches+' ustreznih · '+(count-completeMatches)+' delnih ujemanj'):String((locale.messages.myRacesCount as (count: string | number) => string)(count)) : count > visibleCount ? locale.formatVisibleResultCount(visibleCount, count) : locale.formatResultCount(count));
    const statusMessage = filters.feedback ? (locale.language==='en'?'Only races currently open for feedback are shown.':'Prikazani so samo teki, za katere lahko trenutno delite izkušnjo.') : filters.results ? (locale.language === 'en' ? 'Races with official results' : 'Teki z uradnimi rezultati') : filters.quickPick
      ? locale.messages.quickPickStatus
      : filters.deadlineFilter
        ? locale.messages.deadlineStatus
        : filters.past ? locale.archiveResultsLabel : guidedFinder&&personalizedRankingUsed ? '' : getRaceFinderResultDescription(filters.sort, preferenceLanguage);
    setStatus(String(
      state.additionalStatus === 'loading'
        ? locale.messages.additionalLoading
        : deferAdditionalSelection && state.additionalStatus === 'failed'
          ? locale.messages.additionalUnavailable
          : statusMessage
    ));
    if (!filters.feedback&&!deferAdditionalSelection && !nearbySelection) trackSearchResult(filters, count);
    if (!deferAdditionalSelection && !nearbySelection && personalizedResultsSignature && personalizedResultsSignature !== personalizedResultsLastSignature) {
      personalizedResultsLastSignature = personalizedResultsSignature;
      const { search, past, ...safePersonalizedFilters } = filters;
      trackStkEvent({
        event_type: 'personalized_results_used',
        filters_json: filtersToAnalyticsJson({ ...safePersonalizedFilters, sortBy: 'my-races' }),
        results_count: count,
        language: locale.language,
        placement: 'personalized_results'
      });
    }

    if(nearbySelection||deferAdditionalSelection||filters.sort==='my-races')recoveryJourney.reset();
    if (!count && nearbySelection) {
      updateQuickPickStates();
      const suggestion = deferAdditionalSelection ? null : suggestNextNearbyRadius(
        getEventsInScope(filters.past, filters.results), filteredBeforeNearby, APPROVED_NEARBY_LOCATIONS,
        nearbySelection.origin, nearbySelection.radiusKm, locale.language
      );
      renderEmptyState(
        locale.language === 'en' ? 'No located races in the selected radius'
          : 'V izbranem radiju ni zadetkov med teki z znano lokacijo',
        locale.language === 'en'
          ? 'Some races may not have a verified location yet.'
          : 'Nekateri teki še nimajo preverjene lokacije.',
        locale.language === 'en' ? 'Nearby races' : 'Teki v bližini'
      );
      renderNearbyRecoveryActions(suggestion);
      if (moreElement) moreElement.hidden = true;
      return;
    }

    if (!count) {
      updateQuickPickStates();
      if(filters.feedback){renderEmptyState(locale.language==='en'?'No matching races':'Ni ustreznih tekov',locale.language==='en'?'Try a different race name or adjust the filters.':'Poskusite z drugim imenom teka ali prilagodite filtre.',activeYear,true);if(moreElement)moreElement.hidden=true;return;}
      if (filters.sort === 'my-races') {
        renderEmptyState(String(locale.messages.noPreferenceMatchesTitle), String(locale.messages.noPreferenceMatchesMessage), String(locale.messages.myRacesPill), false);
        resultsElement?.querySelector('.event-meta')?.insertAdjacentHTML('afterend', `<div class="event-actions"><button class="button button-small button-secondary-light" type="button" data-edit-preferences>${locale.messages.editPreferences}</button><button class="button button-small button-primary" type="button" data-show-all-races>${locale.messages.showAllRaces}</button></div>`);
      } else {
        const recoverySuggestions = deferAdditionalSelection
          ? []
          : getFinderRecoverySuggestions(
              getFinderUrlStateForUrl(),
              locale.language,
              (finderState) => filterFinderEvents(getFiltersForFinderState(finderState), false).length,
              getActiveFilterLabelLookup(),
              FINDER_RECOVERY_LIMIT
            );
        renderFilterEmptyState(recoverySuggestions);
        recoveryJourney.observe(recoverySignature,recoverySuggestions.length>0,0);
      }
      if (moreElement) moreElement.hidden = true;
      return;
    }

    if(!filters.feedback&&!nearbySelection&&!deferAdditionalSelection&&filters.sort!=='my-races')recoveryJourney.observe(recoverySignature,false,count);
    if (resultsElement) {
      const analyticsPlacement = personalizedRankingUsed ? 'personalized_results' : 'finder_results';
      resultsElement.innerHTML = visibleEvents.map((event) => renderEvent(event, analyticsPlacement)).join('');
      observeRacePlaceThumbnails(resultsElement);
      initSavedRaceButtons(resultsElement);
      refreshCompletedFeedbackPrompts();
    }
    if (moreElement) moreElement.hidden = visibleCount >= count;
    updateQuickPickStates();
    restoreContextBackPosition();
  };

  let loadGeneration = 0;

  const applyAdditionalData = async (generation: number, pending: Promise<AdditionalEventData[] | null>) => {
    try {
      const rows = await pending;
      if (generation !== loadGeneration) return;
      if (!rows) {
        state.additionalStatus = 'failed';
        renderResults();
        return;
      }
      state.events = attachAdditionalDataByMasterRow(state.events, rows, activeYear);
      state.additionalStatus = 'ready';
      renderResults();
    } catch (error) {
      if (generation !== loadGeneration) return;
      state.additionalStatus = 'failed';
      console.warn(`${locale.emptyDefaultPill} additional data skipped`, error);
      renderResults();
    }
  };

  const loadEvents = async () => {
    const generation = ++loadGeneration;
    state.additionalStatus = additionalDataEnabled ? 'loading' : 'disabled';
    resultsElement?.querySelectorAll<HTMLElement>('[data-finder-snapshot-year]').forEach((snapshot) => {
      snapshot.hidden = Boolean(initialUrlState.theme) || initialUrlState.results || initialUrlState.feedback || snapshot.dataset.finderSnapshotYear !== activeYear;
    });
    setStatus(String(locale.messages.loading));

    try {
      const discovery=initialUrlState.feedback?loadDiscovery():null;
      const master = fetch(API_URL, { headers: { Accept: 'application/json' } });
      // Observe a fast failure immediately, even if Master subsequently fails.
      const additional = additionalDataEnabled ? fetchAdditionalEventData(activeYear).catch(() => null) : null;
      const response = await master;
      if (!response.ok) throw new Error(`API status ${response.status}`);

      const payload = await response.json();
      if (generation !== loadGeneration) return;
      if(discovery)feedbackList=await discovery;
      if(generation!==loadGeneration)return;
      const records = toArray(payload);
      ambiguousRows = findAmbiguousRaceRows(records);
      state.events = getPublicFinderEvents(records);
      state.apiAvailable = true;
      populateFilters();
      applyFinderUrlStateToControls(stateForYear(initialUrlState, activeYear));
      populatePreferenceRegions();
      if (pastInput) pastInput.disabled = false;
      if (resultsInput) resultsInput.disabled = false;
      renderResults();
      syncUrlFromControls();
      if (!guidedFinder&&!initialUrlState.feedback&&resultsTitle?.dataset.liveResultsTitle) resultsTitle.textContent = resultsTitle.dataset.liveResultsTitle;
      if (finderControls) finderControls.inert = false;
      if (sortSelect) sortSelect.disabled = false;
      revealDiscoveryTarget();

      if (additional) void applyAdditionalData(generation, additional);
    } catch (error) {
      if (generation !== loadGeneration) return;
      console.error(`${locale.emptyDefaultPill} API error`, error);
      state.apiAvailable = false;
      setStatus(String(locale.messages.dataUnavailableStatus));
    }
  };

  const resetVisibleResults = () => {
    state.userInteracted = true;
    state.visibleCount = PAGE_SIZE;
    renderResults();
    syncUrlFromControls();
  };

  const clearFilters = () => {
    formElement?.reset();
    nearbyUi?.clear();
    rebuildControlsFromFinderState(clearFinderUrlState(activeYear));
    syncUrlFromControls(clearFinderUrlState(activeYear));
    resetVisibleResults();
  };

  document.querySelector('[data-clear-advanced-filters]')?.addEventListener('click', () => {
    const current = getFinderUrlStateForUrl();
    const defaults = clearFinderUrlState(activeYear);
    const keptQuickPicks = current.quick.filter((quickPick) => quickPick === 'trail');
    const next = {
      ...current,
      surface: defaults.surface,
      fee: defaults.fee,
      deadline: defaults.deadline,
      family: defaults.family,
      raceDay: defaults.raceDay,
      route: defaults.route,
      elevation: defaults.elevation,
      quick: keptQuickPicks
    };
    rebuildControlsFromFinderState(next);
    resetVisibleResults();
  });

  savePreferencesButton?.addEventListener('click', async () => {
    const next = collectPreferenceControls(true);
    if (!next || (!next.distanceBuckets.length && !next.surfaceCategories.length && !next.regions.length && !next.familyFriendly)) { setPreferenceMessage(String(locale.messages.choosePreference)); return; }
    if(!guidedFinder||!accountPreferenceView)persistRacePreferences(next);else {if(!guidedFinderReady||smartPreferenceBase?.mode!=='account'){setPreferenceMessage(locale.language==='en'?'Profile unavailable.':'Profil ni dosegljiv.');return;}if(savePreferencesButton.disabled)return;savePreferencesButton.disabled=true;const saved=await saveSmartPreferences(smartPreferenceBase,next);savePreferencesButton.disabled=false;if(!saved){setPreferenceMessage(locale.language==='en'?'Save not confirmed. Reload and retry.':'Shranjevanje ni potrjeno. Osvežite in poskusite znova.');return;}racePreferences=saved;preferencesPersistent=true;smartPreferenceBase=await readSmartPreferences();}
    preferencesEditing = false;
    setPreferenceMessage(preferencesPersistent ? String(locale.messages.preferencesSaved) : String(locale.messages.preferencesSessionOnly));
    if (sortSelect) sortSelect.value = 'my-races';
    syncPreferenceControls();
    refreshPreferencePanel('compact');
    resetVisibleResults();
  });
  activatePreferencesButton?.addEventListener('click', () => {
    persistPreferenceActiveState(true);
    preferencesEditing = false;
    if (sortSelect) sortSelect.value = 'my-races';
    refreshPreferencePanel('compact');
    resetVisibleResults();
  });
  editPreferencesButton?.addEventListener('click', () => {
    previousPreferencePanelState = getRacePreferencePanelState({ preferences: racePreferences, editing: false });
    preferencesEditing = true;
    syncPreferenceControls();
    refreshPreferencePanel('form');
  });
  document.querySelector<HTMLAnchorElement>('[data-feature-hint-link]')?.addEventListener('click', event => {
    const link = event.currentTarget as HTMLAnchorElement;
    if (link.getAttribute('href') !== '#finder-preferences') return;
    if (hasPreferences()) return; // do not overwrite existing preferences.
    event.preventDefault();
    const filters = getFinderUrlStateForUrl();
    previousPreferencePanelState = getRacePreferencePanelState({preferences:racePreferences,editing:false});
    preferencesEditing = true;
    syncPreferenceControls();
    preferenceDistanceInputs.forEach(input => { input.checked = input.dataset.preferenceDistance === filters.distance; });
    preferenceSurfaceInputs.forEach(input => { input.checked = getRaceSurfaceCategories(filters.surface).some(category => category === input.dataset.preferenceSurface); });
    document.querySelectorAll<HTMLInputElement>('[data-preference-region]').forEach(input => { input.checked = input.value === filters.region; });
    if (preferenceFamilyInput) preferenceFamilyInput.checked = filters.family;
    const regionDetails=preferenceRegionList?.closest('details'); if(regionDetails && filters.region) regionDetails.open=true;
    if (mobileFilterPanel) mobileFilterPanel.open = true;
    refreshPreferencePanel('form');
    preferencePanel?.scrollIntoView({block:'start'});
  });
  cancelPreferencesButton?.addEventListener('click', () => {
    preferencesEditing = false;
    syncPreferenceControls();
    setPreferencePanelState(previousPreferencePanelState, 'edit');
  });
  const resetPreferenceFeature = async () => {
    const empty=validateRacePreferences({ version: 1, distanceBuckets: [], surfaceCategories: [], regions: [], familyFriendly: false, active: false })!;
    if(guidedFinder&&accountPreferenceView){if(!smartPreferenceBase||smartPreferenceBase.mode!=='account'||!await saveSmartPreferences(smartPreferenceBase,empty)){setPreferenceMessage(locale.language==='en'?'Reset not confirmed.':'Ponastavitev ni potrjena.');return;}smartPreferenceBase=await readSmartPreferences();}else resetRacePreferences(getStorage());
    racePreferences = empty;
    preferencesPersistent = false;
    preferencesEditing = false;
    if (sortSelect?.value === 'my-races') sortSelect.value = 'date';
    syncPreferenceControls();
    refreshPreferencePanel('compact');
    setPreferenceMessage(String(locale.messages.preferencesReset));
    resetVisibleResults();
  };
  resetPreferencesButton?.addEventListener('click', resetPreferenceFeature);
  resetPreferencesFormButton?.addEventListener('click', resetPreferenceFeature);
  sortSelect?.addEventListener('change', () => {
    if (!hasPreferences()) { refreshPreferencePanel(); return; }
    persistPreferenceActiveState(sortSelect.value === 'my-races');
    preferencesEditing = false;
    refreshPreferencePanel();
  });

  let searchUrlTimer: number | undefined;
  searchInput?.addEventListener('input', () => {
    state.userInteracted = true;
    state.visibleCount = PAGE_SIZE;
    updateDirectFinderStateFromControl(searchInput);
    if (searchUrlTimer) window.clearTimeout(searchUrlTimer);
    searchUrlTimer = window.setTimeout(() => {
      renderResults();
      syncUrlFromControls();
    }, 250);
  });
  pastInput?.addEventListener('change', () => {
    if (searchUrlTimer) window.clearTimeout(searchUrlTimer);
    rebuildControlsFromFinderState({ ...getFinderUrlStateForUrl(), past: pastInput.checked, results: pastInput.checked && Boolean(resultsInput?.checked), feedback:pastInput.checked?getFinderUrlStateForUrl().feedback:undefined });
    state.userInteracted = true;
    state.visibleCount = PAGE_SIZE;
    renderResults();
    syncUrlFromControls(getFinderUrlStateForUrl(), true);
  });

  resultsInput?.addEventListener('change', () => {
    if (searchUrlTimer) window.clearTimeout(searchUrlTimer);
    const current = getFinderUrlStateForUrl();
    rebuildControlsFromFinderState({ ...current, past: true, results: resultsInput.checked, ...(resultsInput.checked ? { deadline: '', raceDay: false, quick: current.quick.filter(q => q !== 'deadlines-soon') } : {}) });
    state.userInteracted = true;
    state.visibleCount = PAGE_SIZE;
    renderResults();
    syncUrlFromControls(getFinderUrlStateForUrl(), true);
  });

  formElement?.addEventListener('input', (event) => {
    if (event.target instanceof Element && event.target.closest('[data-nearby-panel]')) return;
    if (event.target === searchInput) return;
    if (event.target === pastInput || event.target === resultsInput) return;
    updateDirectFinderStateFromControl(event.target);
    resetVisibleResults();
  });
  const suggestPreferences = () => {
    const filters = getFinderUrlStateForUrl();
    if (!filters.past && !preferencesEditing && getRacePreferencePanelState({preferences:racePreferences,editing:false}) === 'empty' &&
        (filters.region || filters.surface || (filters.distance && filters.distance !== 'all') || filters.family))
      dispatchFeatureDiscoveryHint('preferences');
  };
  formElement?.addEventListener('change', (event) => {
    if (event.target instanceof Element && event.target.closest('[data-nearby-panel]')) return;
    if (event.target === searchInput) return;
    if (event.target === pastInput || event.target === resultsInput) return;
    updateDirectFinderStateFromControl(event.target);
    resetVisibleResults();
    suggestPreferences();
  });
  formElement?.addEventListener('submit', (event) => {
    event.preventDefault();
    if (searchUrlTimer) window.clearTimeout(searchUrlTimer);
    resetVisibleResults();
  });

  showMoreButton?.addEventListener('click', () => {
    state.visibleCount += PAGE_SIZE;
    renderResults();
  });

  quickPickButtons.forEach((button) => {
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      state.userInteracted = true;
      state.visibleCount = PAGE_SIZE;
      toggleQuickPick(button.dataset.quickPick ?? '');
      rebuildControlsFromFinderState({ ...directFinderState, year: activeYear, quick: [...selectedQuickPicks] });
      renderResults();
      syncUrlFromControls();
      suggestPreferences();
    });
  });

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-clear-filters]') : null;
    if (target) clearFilters();
    const expandNearbyTarget = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-nearby-expand]') : null;
    if (expandNearbyTarget && nearbySelection) {
      const radiusKm = parseNearbyRadius(expandNearbyTarget.dataset.nearbyExpand ?? '');
      if (radiusKm !== null && radiusKm > nearbySelection.radiusKm) {
        state.userInteracted = true;
        state.visibleCount = PAGE_SIZE;
        nearbyUi?.applyRadius(radiusKm);
      }
    }
    const clearNearbyTarget = event.target instanceof Element ? event.target.closest('[data-nearby-clear-results]') : null;
    if (clearNearbyTarget && nearbySelection) nearbyUi?.clear();
    const replacementTarget = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-replace-recovery-filter]') : null;
    if (replacementTarget) applyFinderRecoveryReplacement(replacementTarget.dataset.replaceRecoveryFilter ?? '', replacementTarget.dataset.replaceRecoveryValue ?? '');
    const removeFilterTarget = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-remove-filter]') : null;
    if (removeFilterTarget) removeActiveFilterChip(removeFilterTarget.dataset.removeFilter ?? '', removeFilterTarget.dataset.removeFilterValue ?? '',Boolean(removeFilterTarget.closest('[data-recovery-actions]')));
    const editTarget = event.target instanceof Element ? event.target.closest('[data-edit-preferences]') : null;
    if (editTarget && editTarget !== editPreferencesButton) { previousPreferencePanelState = getRacePreferencePanelState({ preferences: racePreferences, editing: false }); preferencesEditing = true; syncPreferenceControls(); refreshPreferencePanel('form'); }
    const showAllTarget = event.target instanceof Element ? event.target.closest('[data-show-all-races]') : null;
    if (showAllTarget) { if (sortSelect) sortSelect.value = 'date'; persistPreferenceActiveState(false); preferencesEditing = false; refreshPreferencePanel(); resetVisibleResults(); }
  });

  copyLinkButton?.addEventListener('click', async () => {
    const canonicalUrl = new URL(canonicalPathForState(), window.location.origin).toString();
    if (!navigator.clipboard?.writeText) { if (copyLinkStatus) copyLinkStatus.textContent = String(locale.messages.copyFallback); return; }
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      if (copyLinkStatus) copyLinkStatus.textContent = String(locale.messages.copySuccess);
    } catch {
      if (copyLinkStatus) copyLinkStatus.textContent = String(locale.messages.copyFallback);
    }
  });

  window.addEventListener('popstate', () => restoreFromCurrentUrl());
  window.addEventListener('pageshow', (event) => { if (event.persisted) { restoreFromCurrentUrl(true); restoreContextBackPosition(); } });
  document.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('[data-search-results] a[href], [data-finder-season-planner]')) saveFinderContextCount(state.visibleCount);
  }, { capture: true });
  window.addEventListener('hashchange', () => {
    syncMobileFilterPanel();
    revealDiscoveryTarget();
  });
  mobileFilterMedia.addEventListener('change', (event) => {
    if (event.matches && advancedFilters) advancedFilters.open = false;
    syncMobileFilterPanel(event.matches);
    syncAdvancedDialog();
  });

  nearbyUi = mountNearbyFinderUi({
    enabled: NEARBY_PUBLIC_ENABLED,
    locale: locale.language,
    locations: APPROVED_NEARBY_LOCATIONS,
    originPlaces: NEARBY_ORIGIN_PLACES,
    root: document,
    onChange: (selection) => {
      if (searchAnalyticsTimer) window.clearTimeout(searchAnalyticsTimer);
      nearbySelection = selection;
      state.visibleCount = PAGE_SIZE;
      renderResults();
    }
  });

  if (nearbyShortcut) nearbyShortcut.hidden = !nearbyUi;
  finderControls?.toggleAttribute('data-nearby-disclosure', Boolean(nearbyUi));
  syncMobileFilterPanel();
  revealDiscoveryTarget();
  syncAdvancedDialog();
  updateAdvancedFiltersSummary();
  initializeYearUi();
  updateDerivedFinderLinks(initialUrlState);
  syncPreferenceControls();
  refreshPreferencePanel();
  if(feedbackDiscoveryEnabled())watchDiscovery(d=>{const changed=JSON.stringify(feedbackList.items)!==JSON.stringify(d.items);feedbackList=d;if(changed&&state.apiAvailable&&directFinderState.feedback){populateFilters();applyDirectFinderStateToControls(resolveFinderStateWithQuickPicks(getFinderUrlStateForUrl()));renderResults();}});
  if(guidedFinder&&accountPreferenceView){void(async()=>{try{smartPreferenceBase=await readSmartPreferences();if(smartPreferenceBase){accountPreferenceView=smartPreferenceBase.mode==='account';racePreferences=smartPreferenceBase.preferences;preferencesPersistent=true;syncPreferenceControls();refreshPreferencePanel();}}finally{guidedFinderReady=true;void loadEvents();}})();}
  else if(accountPreferenceView){void(async()=>{try{const {r,v}=await runnerCall('profile');const profile=r.ok?parseProfilePreferences(v.profile?.preferences):null;if(profile){racePreferences=profile;preferencesPersistent=true;syncPreferenceControls();refreshPreferencePanel();}}catch{}finally{void loadEvents();}})();}else loadEvents();

};
