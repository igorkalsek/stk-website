import { FinderRecoveryJourney, type FinderPath, type RecoveryStage, RECOVERY_STORAGE, validHandoff, isRacePath } from '../finder/recovery-journey.js';
import {isRunnerAudienceAction,runnerAudienceMode} from '../account/runner-audience-contract.js';
import {isRunnerDetailFeature,type RunnerDetailFeature} from '../account/runner-feature-contract.js';
type StkAnalyticsEventType =
  | 'search_performed'
  | 'no_results_search'
  | 'external_link_clicked'
  | 'calendar_add_clicked'
  | 'vote_clicked'
  | 'tekobot_clicked'
  | 'share_clicked'
  | 'correction_clicked'
  | 'copy_clicked'
  | 'race_saved'
  | 'race_unsaved'
  | 'event_detail_viewed'
  | 'event_card_clicked'
  | 'related_race_clicked'
  | 'my_races_viewed'
  | 'my_stk_viewed'
  | 'season_viewed'
  | 'achievement_viewed'
  | 'region_discovery_clicked'
  | 'run_slovenia_region_clicked'
  | 'my_races_bulk_ics_exported'
  | 'season_plan_generated'
  | 'season_plan_saved'
  | 'first_stamp_added'
  | 'repeat_stamp_added'
  | 'preference_mode_activated'
  | 'personalized_results_used'
  | 'featured_race_impression'
  | 'race_card_impression'
  | 'organizer_action_clicked'
  | 'feature_interaction'
  | 'feature_impression';

export type StkAnalyticsPlacement =
  | 'home_featured'
  | 'home_updates'
  | 'home_this_week'
  | 'home_interest'
  | 'finder_results'
  | 'family_results'
  | 'most_voted_results'
  | 'race_detail'
  | 'related_races'
  | 'my_races'
  | 'home_my_stk'
  | 'run_slovenia_alps_soca'
  | 'run_slovenia_coast_karst_vipava'
  | 'run_slovenia_city_road'
  | 'personalized_results'
  | 'personal_calendar'
  | 'organizer_home'
  | 'organizer_workflow'
  | 'organizer_planner'
  | 'unknown';

type UserAgentGroup = 'mobile' | 'tablet' | 'desktop' | 'unknown';

export type StkAnalyticsPayload = {
  event_type: StkAnalyticsEventType;
  page_path?: string;
  language?: string;
  event_id?: string;
  event_name?: string;
  event_date?: string;
  event_year?: string;
  event_key?: string;
  target_url?: string;
  action_type?: 'razpis' | 'prijava' | 'uradna_stran' | 'trasa' | 'gpx' | 'other' | string;
  search_query?: string;
  filters_json?: string;
  results_count?: number;
  target_domain?: string;
  calendar_type?: 'google' | 'apple' | 'outlook' | 'ics' | 'other' | string;
  referrer?: string;
  user_agent_group?: UserAgentGroup;
  notes?: string;
  placement?: StkAnalyticsPlacement | string;
  // Sent only to dedicated aggregate endpoint; never serialized by the public logger.
  runner_mode?: 'guest'|'account'|'loading'|'unavailable';
};

type StkAnalyticsBody = {
  event_type: StkAnalyticsEventType;
  page_path: string;
  language: string;
  placement: StkAnalyticsPlacement | '' | string;
  event_id?: string;
  event_name?: string;
  event_date?: string;
  event_year?: string;
  event_key?: string;
  target_url?: string;
  action_type?: string;
  search_query?: string;
  filters_json?: string;
  results_count?: number | string;
  target_domain?: string;
  calendar_type?: string;
  referrer?: string;
  user_agent_group?: UserAgentGroup;
  notes?: string;
  release_id?: string;
};

const STK_SITE_EVENTS_ENDPOINT = 'https://script.google.com/macros/s/AKfycbwSm--BvE-xGB9ZMMjyXFZRh9wNeHUEpUeJyM6aJAUEsV-HIoarel4_bN1Tlf8gG-Z3/exec';
const MAX_FIELD_LENGTH = 500;
const MAX_JSON_FIELD_LENGTH = 1000;
const MAX_QUERY_LENGTH = 120;
const STK_ANALYTICS_OPT_OUT_KEY = 'stkAnalyticsOptOut';
const isPracticalAction = (value:unknown):value is 'practical_transfer'|'practical_arrival' => value==='practical_transfer'||value==='practical_arrival';
const isStkAnalyticsDev = () => Boolean((import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV);
const STK_RELEASE_ID = typeof __STK_RELEASE_ID__ === 'string' && /^[0-9a-f]{12}$/.test(__STK_RELEASE_ID__)
  ? __STK_RELEASE_ID__
  : '';

const STK_CANONICAL_HOSTS = new Set(['tekaski-koledar.si', 'www.tekaski-koledar.si']);
const STK_LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);
const STK_PAGES_HOST = 'stk-website.pages.dev';

const isStkPagesHost = (hostname: string) => hostname === STK_PAGES_HOST || hostname.endsWith(`.${STK_PAGES_HOST}`);
const isRecognizedStkHost = (hostname: string) => STK_CANONICAL_HOSTS.has(hostname) || STK_LOCAL_HOSTS.has(hostname) || isStkPagesHost(hostname);

export const isInternalStkNavigationTarget = (href: string, currentHref?: string): boolean => {
  const rawHref = typeof href === 'string' ? href.trim() : '';
  if (!rawHref || /[\u0000-\u001f\s]/.test(rawHref)) return false;

  const browserHref = typeof window !== 'undefined' ? window.location.href : '';
  const baseHref = currentHref || browserHref || 'https://tekaski-koledar.si/';

  try {
    const currentUrl = new URL(baseHref);
    const targetUrl = new URL(rawHref, currentUrl);
    if (targetUrl.protocol !== 'http:' && targetUrl.protocol !== 'https:') return false;

    const currentHost = currentUrl.hostname.toLowerCase();
    const targetHost = targetUrl.hostname.toLowerCase();
    if (targetUrl.origin === currentUrl.origin && isRecognizedStkHost(currentHost)) return true;
    return isRecognizedStkHost(targetHost);
  } catch {
    return false;
  }
};

let hasProcessedAnalyticsToggle = false;

const ALLOWED_EVENT_TYPES = new Set<StkAnalyticsEventType>([
  'search_performed',
  'no_results_search',
  'external_link_clicked',
  'calendar_add_clicked',
  'vote_clicked',
  'tekobot_clicked',
  'share_clicked',
  'correction_clicked',
  'copy_clicked',
  'race_saved',
  'race_unsaved',
  'event_detail_viewed',
  'event_card_clicked',
  'related_race_clicked',
  'my_races_viewed',
  'my_stk_viewed',
  'season_viewed',
  'achievement_viewed',
  'region_discovery_clicked',
  'run_slovenia_region_clicked',
  'my_races_bulk_ics_exported',
  'season_plan_generated',
  'season_plan_saved',
  'first_stamp_added',
  'repeat_stamp_added',
  'preference_mode_activated',
  'personalized_results_used',
  'featured_race_impression',
  'race_card_impression',
  'organizer_action_clicked',
  'feature_interaction',
  'feature_impression'
]);

const ALLOWED_PLACEMENTS = new Set<StkAnalyticsPlacement>([
  'home_featured',
  'home_updates',
  'home_this_week',
  'home_interest',
  'finder_results',
  'family_results',
  'most_voted_results',
  'race_detail',
  'related_races',
  'my_races',
  'home_my_stk',
  'run_slovenia_alps_soca',
  'run_slovenia_coast_karst_vipava',
  'run_slovenia_city_road',
  'personalized_results',
  'personal_calendar',
  'organizer_home',
  'organizer_workflow',
  'organizer_planner',
  'unknown'
]);


const setStkAnalyticsOptOut = () => {
  try {
    window.localStorage?.setItem(STK_ANALYTICS_OPT_OUT_KEY, 'true');
    return true;
  } catch {
    return false;
  }
};

const removeStkAnalyticsOptOut = () => {
  try {
    window.localStorage?.removeItem(STK_ANALYTICS_OPT_OUT_KEY);
    return true;
  } catch {
    return false;
  }
};

const isStkAnalyticsOptedOut = () => {
  try {
    return window.localStorage?.getItem(STK_ANALYTICS_OPT_OUT_KEY) === 'true';
  } catch {
    return false;
  }
};

// The new comparison fails closed when the browser's analytics preference cannot be read.
const canMeasureRunnerAudience = () => {
  try { return !!window.localStorage && window.localStorage.getItem(STK_ANALYTICS_OPT_OUT_KEY) !== 'true'; }
  catch { return false; }
};

let currentRecovery: {origin:FinderPath;journey:FinderRecoveryJourney}|undefined;
const recoveryEnabled = () => typeof window!=='undefined'&&STK_CANONICAL_HOSTS.has(window.location.hostname)&&canMeasureRunnerAudience();
const emitRecovery=(origin:FinderPath,stage:RecoveryStage)=>{
  if(recoveryEnabled())trackStkEvent({event_type:'feature_interaction',page_path:origin,language:origin.startsWith('/en/')?'en':'sl',action_type:'finder_recovery_'+stage});
};
export const createFinderRecoveryJourney=(origin:FinderPath)=>{
  const journey=new FinderRecoveryJourney(stage=>emitRecovery(origin,stage),Date.now,recoveryEnabled);
  currentRecovery={origin,journey};
  return journey;
};
const clearRecoveryHandoff=()=>{try{window.sessionStorage.removeItem(RECOVERY_STORAGE);}catch{}};
const readRecoveryHandoff=()=>{
  try{return recoveryEnabled()?validHandoff(JSON.parse(window.sessionStorage.getItem(RECOVERY_STORAGE)||'null'),window.location.pathname,Date.now()):null;}catch{return null;}
};
const carryRecoveryToProfile=(target:HTMLAnchorElement,event:MouseEvent)=>{
  if(!currentRecovery||!recoveryEnabled()||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||target.target)return;
  try{
    const url=new URL(target.href,window.location.href);
    if(url.origin!==window.location.origin||!isRacePath(url.pathname))return;
    const expires=currentRecovery.journey.take();
    if(expires)window.sessionStorage.setItem(RECOVERY_STORAGE,JSON.stringify({origin:currentRecovery.origin,destination:url.pathname,expires}));
  }catch{}
};
const recordRecoveryOutcome=(payload:StkAnalyticsPayload)=>{
  const stage=payload.event_type==='race_saved'?'saved':
    payload.event_type==='external_link_clicked'&&['prijava','registration_click'].includes(payload.action_type||'')&&payload.target_url&&!isInternalStkNavigationTarget(payload.target_url)?'registration':null;
  if(!stage||!recoveryEnabled())return;
  if(payload.placement==='finder_results'&&currentRecovery&&currentRecovery.journey.take())emitRecovery(currentRecovery.origin,stage);
  else if(payload.placement==='race_detail'){
    const handoff=readRecoveryHandoff();clearRecoveryHandoff();
    if(handoff)emitRecovery(handoff.origin,stage);
  }
};

const cleanStkAnalyticsToggleParam = (url: URL) => {
  try {
    url.searchParams.delete('stk_analytics');
    const cleanUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(window.history.state, document.title, cleanUrl);
  } catch {
    // Analytics controls must fail silently.
  }
};

const processStkAnalyticsToggleParam = () => {
  if (hasProcessedAnalyticsToggle || typeof window === 'undefined') return;
  hasProcessedAnalyticsToggle = true;

  try {
    const url = new URL(window.location.href);
    const toggleValue = url.searchParams.get('stk_analytics');
    if (toggleValue !== 'off' && toggleValue !== 'on') return;

    if (toggleValue === 'off') {
      if (setStkAnalyticsOptOut()) console.info('STK analytics disabled for this browser.');
    } else if (removeStkAnalyticsOptOut()) {
      console.info('STK analytics enabled for this browser.');
    }

    cleanStkAnalyticsToggleParam(url);
  } catch {
    // Analytics controls must fail silently.
  }
};

const normalizePlacement = (value: unknown): StkAnalyticsPlacement | '' => {
  const placement = typeof value === 'string' ? value.trim() : '';
  return ALLOWED_PLACEMENTS.has(placement as StkAnalyticsPlacement) ? placement as StkAnalyticsPlacement : '';
};

const trimText = (value: unknown, maxLength = MAX_FIELD_LENGTH) => {
  if (value === undefined || value === null) return '';
  return String(value).replace(/\s+/g, ' ').trim().slice(0, maxLength);
};

const inferLanguage = () => {
  if (typeof window === 'undefined') return 'sl';
  return window.location.pathname.startsWith('/en/') ? 'en' : 'sl';
};

const getPagePath = () => {
  if (typeof window === 'undefined') return '';
  return `${window.location.pathname}${window.location.search}`.slice(0, MAX_FIELD_LENGTH);
};

const getSiteLevelPagePath = (value: unknown) => {
  const fallbackPath = typeof window === 'undefined' ? '' : window.location.pathname;
  const pagePath = trimText(value || fallbackPath);
  if (!pagePath) return '';

  try {
    const baseHref = typeof window === 'undefined' ? 'https://tekaski-koledar.si/' : window.location.href;
    return new URL(pagePath, baseHref).pathname.slice(0, MAX_FIELD_LENGTH);
  } catch {
    return pagePath.split(/[?#]/, 1)[0].slice(0, MAX_FIELD_LENGTH);
  }
};

const getReferrer = () => {
  if (typeof document === 'undefined' || !document.referrer) return '';
  try {
    const url = new URL(document.referrer);
    return `${url.origin}${url.pathname}`.slice(0, MAX_FIELD_LENGTH);
  } catch {
    return '';
  }
};

const getUserAgentGroup = (): UserAgentGroup => {
  if (typeof navigator === 'undefined') return 'unknown';

  const ua = navigator.userAgent.toLowerCase();
  const maxTouchPoints = navigator.maxTouchPoints || 0;

  if (/ipad|tablet|kindle|silk|playbook/.test(ua)) return 'tablet';
  if (/android/.test(ua) && !/mobile/.test(ua)) return 'tablet';
  if (/mobi|iphone|ipod|android/.test(ua)) return 'mobile';
  if (/macintosh/.test(ua) && maxTouchPoints > 1) return 'tablet';
  if (ua) return 'desktop';

  return 'unknown';
};

export const getStkTargetDomain = (href: string) => {
  if (typeof window === 'undefined') return '';
  try {
    return new URL(href, window.location.href).hostname.replace(/^www\./, '').slice(0, 180);
  } catch {
    return '';
  }
};

const EVENT_SCOPED_EVENT_TYPES = new Set<StkAnalyticsEventType>([
  'race_saved',
  'race_unsaved',
  'event_detail_viewed',
  'event_card_clicked',
  'related_race_clicked',
  'race_card_impression'
]);

const RACE_CARD_IMPRESSION_PLACEMENTS = new Set<StkAnalyticsPlacement>([
  'home_updates',
  'related_races'
]);

const withReleaseContext = <T extends Record<string, unknown>>(body: T): T & { release_id?: string } =>
  STK_RELEASE_ID ? { ...body, release_id: STK_RELEASE_ID } : body;

// Fixed context values only: never store a new referrer, session ID or joined journey.
const RUN_SLOVENIA_PLACEMENTS = {
  '/en/run-slovenia/alps-soca/': 'run_slovenia_alps_soca',
  '/en/run-slovenia/coast-karst-vipava/': 'run_slovenia_coast_karst_vipava',
  '/en/run-slovenia/city-road/': 'run_slovenia_city_road'
} as const;

export const runSloveniaPlacementForPath = (path: string): StkAnalyticsPlacement | '' =>
  Object.hasOwn(RUN_SLOVENIA_PLACEMENTS, path)
    ? RUN_SLOVENIA_PLACEMENTS[path as keyof typeof RUN_SLOVENIA_PLACEMENTS] : '';

export const runSloveniaProfilePlacement = (currentHref: string, previousHref: string, guideHref: string): StkAnalyticsPlacement | '' => {
  try {
    const current = new URL(currentHref);
    const previous = new URL(previousHref);
    const guide = new URL(guideHref, current);
    if (!STK_CANONICAL_HOSTS.has(current.hostname) || previous.origin !== current.origin ||
        guide.origin !== current.origin || previous.pathname !== guide.pathname ||
        !/^\/en\/races\/2027\/[^/]+\/$/.test(current.pathname)) return '';
    return runSloveniaPlacementForPath(previous.pathname);
  } catch { return ''; }
};

const runSloveniaContextForEvent = (payload: StkAnalyticsPayload): StkAnalyticsPlacement | '' => {
  if (typeof window === 'undefined' || typeof document === 'undefined' || payload.event_year !== '2027') return '';
  try { if (!STK_CANONICAL_HOSTS.has(new URL(window.location.href).hostname)) return ''; } catch { return ''; }
  if (payload.event_type === 'event_card_clicked') {
    return runSloveniaPlacementForPath(window.location.pathname);
  }
  if (payload.event_type !== 'event_detail_viewed' &&
      !(payload.event_type === 'external_link_clicked' && ['prijava', 'registration_click'].includes(payload.action_type || '') &&
        payload.target_url && !isInternalStkNavigationTarget(payload.target_url))) return '';
  const guideLink = document.querySelector?.<HTMLAnchorElement>('[data-run-slovenia-profile-guide] a[href]');
  if (!guideLink || !document.referrer) return '';
  return runSloveniaProfilePlacement(window.location.href, document.referrer, guideLink.href);
};

const buildBody = (payload: StkAnalyticsPayload): StkAnalyticsBody => {
  const body = {
    event_type: ALLOWED_EVENT_TYPES.has(payload.event_type) ? payload.event_type : 'external_link_clicked',
    page_path: trimText(payload.page_path || getPagePath()),
    language: trimText(payload.language || inferLanguage(), 12),
    event_id: trimText(payload.event_id, 120),
    event_name: trimText(payload.event_name),
    event_date: trimText(payload.event_date, 40),
    event_year: trimText(payload.event_year, 12),
    event_key: trimText(payload.event_key || (payload.event_year && payload.event_id ? `${payload.event_year}:${payload.event_id}` : ''), 140),
    target_url: trimText(payload.target_url),
    action_type: trimText(payload.action_type, 80),
    search_query: trimText(payload.search_query, MAX_QUERY_LENGTH),
    filters_json: trimText(payload.filters_json, MAX_JSON_FIELD_LENGTH),
    results_count: Number.isFinite(payload.results_count) ? payload.results_count : '',
    target_domain: trimText(payload.target_domain, 180),
    calendar_type: trimText(payload.calendar_type, 80),
    referrer: trimText(payload.referrer || getReferrer()),
    user_agent_group: payload.user_agent_group || getUserAgentGroup(),
    notes: trimText(payload.notes),
    placement: normalizePlacement(payload.placement)
  };

  const runSloveniaPlacement = runSloveniaContextForEvent(payload);
  if (body.event_type === 'run_slovenia_region_clicked') {
    // Landing card clicks are site-level; allow only the three known contexts.
    return withReleaseContext({
      event_type: body.event_type,
      page_path: '/en/',
      language: 'en',
      user_agent_group: body.user_agent_group,
      placement: body.placement
    });
  }
  if (runSloveniaPlacement) {
    // Preserve the ordinary action and edition identity once, while withholding target/referrer URLs.
    return withReleaseContext({
      ...body,
      page_path: getSiteLevelPagePath(payload.page_path),
      placement: runSloveniaPlacement,
      referrer: '',
      target_url: '',
      search_query: '',
      filters_json: '',
      notes: ''
    });
  }

  if (['season_plan_generated','season_plan_saved','first_stamp_added','repeat_stamp_added'].includes(body.event_type)) {
    const isPlan = body.event_type === 'season_plan_saved' || body.event_type === 'season_plan_generated';
    return withReleaseContext({
      event_type: body.event_type,
      page_path: getSiteLevelPagePath(payload.page_path),
      language: body.language,
      user_agent_group: body.user_agent_group,
      placement: isPlan || body.placement !== 'race_detail' ? 'my_races' : 'race_detail',
      ...(isPlan && typeof body.results_count === 'number' && body.results_count > 0 && body.results_count <= 12
        ? { results_count: body.results_count } : {})
    });
  }

  if (body.event_type === 'preference_mode_activated') {
    return withReleaseContext({
      event_type: body.event_type,
      page_path: getSiteLevelPagePath(payload.page_path),
      language: body.language,
      user_agent_group: body.user_agent_group,
      placement: 'personalized_results'
    });
  }

  if (body.event_type === 'featured_race_impression' || body.event_type === 'race_card_impression') {
    return withReleaseContext({
      event_type: body.event_type,
      page_path: getSiteLevelPagePath(payload.page_path || body.page_path),
      language: body.language,
      event_id: body.event_id,
      event_year: body.event_year,
      user_agent_group: body.user_agent_group,
      placement: body.placement
    });
  }

  if (body.event_type === 'feature_interaction' || body.event_type === 'feature_impression') {
    return withReleaseContext({event_type:body.event_type,page_path:getSiteLevelPagePath(payload.page_path),language:body.language,user_agent_group:body.user_agent_group,action_type:body.action_type,placement:'unknown'});
  }
  if (body.event_type === 'organizer_action_clicked') {
    return withReleaseContext({
      event_type: body.event_type,
      page_path: getSiteLevelPagePath(payload.page_path),
      language: body.language,
      user_agent_group: body.user_agent_group,
      action_type: body.action_type,
      placement: body.placement
    });
  }

  return withReleaseContext(body);
};

const sendBody = (body: ReturnType<typeof buildBody>) => {
  // Default off; use exactly one path. Do not retry an ambiguous relay submission.
  const endpoint = (import.meta as ImportMeta & {env?:{PUBLIC_STK_GEO_ANALYTICS_ENABLED?:string}}).env?.PUBLIC_STK_GEO_ANALYTICS_ENABLED === 'true'
      && STK_CANONICAL_HOSTS.has(window.location.hostname)
    ? '/api/site-event'
    : STK_SITE_EVENTS_ENDPOINT;
  const serializedBody = JSON.stringify(body);
  const blob = new Blob([serializedBody], { type: 'text/plain;charset=utf-8' });

  try {
    if (navigator.sendBeacon?.(endpoint, blob)) return;
  } catch {
    // Analytics must never affect user actions.
  }

  window.setTimeout(() => {
    fetch(endpoint, {
      method: 'POST',
      mode: 'no-cors',
      keepalive: true,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: serializedBody
    }).catch(() => {
      // Analytics must fail silently.
    });
  }, 0);
};

export const isPrivateAccountAnalytics = (payload:StkAnalyticsPayload,path:string,accountHint:boolean):boolean => accountHint&&(
 /^\/(?:moji-teki|en\/my-races)(?:\/|$)/.test(path)||
 ['my_races','home_my_stk'].includes(payload.placement||'')||
 ['race_saved','race_unsaved','my_races_viewed','my_stk_viewed','season_viewed','achievement_viewed','my_races_bulk_ics_exported','season_plan_generated','season_plan_saved','first_stamp_added','repeat_stamp_added'].includes(payload.event_type)
);
// Authenticated analytics sends only an allowlisted action category, never an identity,
// race, query, URL or personal history. The server verifies the session independently.
export function accountFeatureKind(p:StkAnalyticsPayload):string|null{
 if(p.event_type==='my_races_viewed'||p.event_type==='my_stk_viewed')return 'my_races';
 if(p.event_type==='season_viewed')return 'season';
 if(p.event_type==='achievement_viewed')return 'achievements';
 if(p.event_type==='season_plan_generated'||p.event_type==='season_plan_saved')return 'planner';
 if(p.event_type==='preference_mode_activated'||p.event_type==='personalized_results_used')return 'preferences';
 if(p.event_type==='search_performed')return 'search';
 if(p.event_type==='event_detail_viewed')return 'profile_view';
 if(p.event_type==='calendar_add_clicked'||p.event_type==='my_races_bulk_ics_exported')return 'calendar';
 if(p.event_type==='feature_interaction'&&p.action_type==='runner_race_day')return 'race_day';
 if(p.event_type==='external_link_clicked'){
  if(p.action_type==='official_results_click')return 'results';
  if(p.action_type==='prijava')return 'registration_link';
  if(p.action_type==='group_community_info'||p.action_type==='group_gathering_info')return 'groups';

 }
 return null;
}
/** Member-only, coarse aggregate events for Moj STK. No public-logger fallback. */
// Opt-out aware. Feedback prompt analytics only send one fixed action code;
 // no account credential, edition, referrer, URL, or user-level event stream.
export const trackFeedbackPrompt = (kind:'impression'|'click')=>{
 if(typeof window==='undefined'||typeof document==='undefined'||!['impression','click'].includes(kind))return;
 processStkAnalyticsToggleParam();
 if(import.meta.env?.PUBLIC_STK_FEEDBACK_TELEMETRY_ENABLED!=='true'||!canMeasureRunnerAudience()||window.location.origin!=='https://tekaski-koledar.si')return;
 try{void fetch('/api/runner-account?action=feedback-telemetry',{method:'POST',credentials:'omit',cache:'no-store',keepalive:true,referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind})}).catch(()=>{});}catch{/* Optional metrics never obstruct navigation. */}
};
export const trackRunnerFeature = (kind:RunnerDetailFeature) => {
  if(typeof window==='undefined'||typeof document==='undefined'||typeof navigator==='undefined'||!isRunnerDetailFeature(kind))return;
  processStkAnalyticsToggleParam();
  if(isStkAnalyticsOptedOut()||import.meta.env?.PUBLIC_STK_RUNNER_PROFILE_ENABLED!=='true'||
      window.location.origin!=='https://tekaski-koledar.si'||
      !document.cookie.split(';').some(v=>v.trim()==='__Host-stk-runner-hint=1'))return;
  try {
    void fetch('/api/runner-account?action=track',{method:'POST',credentials:'same-origin',cache:'no-store',keepalive:true,referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind})}).catch(()=>{});
  }catch{/* Tracking must never interfere with runner actions. */}
};
export const trackStkEvent = (payload: StkAnalyticsPayload) => {
 // In-account edits are counted only after server CAS, as coarse anonymous aggregates.
 // Never forward the personal account context or optimistic edits to the guest event logger.
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  // The account component scrubs a one-time email credential from the fragment.
  // Before that happens, suppress all public telemetry on this page.
  if(window.location.hash?.startsWith('#stk-email-login='))return;

  processStkAnalyticsToggleParam();
  if (isStkAnalyticsOptedOut()) {clearRecoveryHandoff();currentRecovery?.journey.reset();return;}
  // Public practical clicks are one anonymous event in either runner mode. Never
  // derive a race context, persist a URL or enter the account analytics route.
  if(payload.event_type==='feature_interaction'&&isPracticalAction(payload.action_type)){
    if(!canMeasureRunnerAudience()||!STK_CANONICAL_HOSTS.has(window.location.hostname)||!isRacePath(window.location.pathname))return;
    const en=window.location.pathname.startsWith('/en/');
    const practicalBody:StkAnalyticsBody=withReleaseContext({event_type:'feature_interaction',page_path:en?'/en/races/':'/tek/',language:en?'en':'sl',user_agent_group:getUserAgentGroup(),action_type:payload.action_type,placement:'unknown'});
    try{sendBody(practicalBody);}catch{/* Analytics must never affect navigation. */}
    return;
  }
  if(payload.event_type==='feature_interaction'&&payload.action_type?.startsWith('finder_recovery_')&&!recoveryEnabled())return;
  recordRecoveryOutcome(payload);
  if(import.meta.env?.PUBLIC_STK_RUNNER_ACCOUNT_ENABLED==='true'&&import.meta.env?.PUBLIC_STK_RUNNER_PROFILE_ENABLED==='true'&&window.location.origin==='https://tekaski-koledar.si'&&
      canMeasureRunnerAudience()&&payload.placement==='my_races'&&isRunnerAudienceAction(payload.event_type)&&payload.runner_mode!==undefined){
    // Separate aggregate: only a fixed action and mode, no race, URL, identity or personal history.
    void fetch('/api/runner-account?action=audience',{method:'POST',credentials:'same-origin',cache:'no-store',keepalive:true,referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:payload.event_type,mode:runnerAudienceMode(payload.runner_mode)})}).catch(()=>{});
  }
  if(import.meta.env?.PUBLIC_STK_RUNNER_PROFILE_ENABLED==='true'&&window.location.origin==='https://tekaski-koledar.si'&&typeof document!=='undefined'&&document.cookie.split(';').some(v=>v.trim()==='__Host-stk-runner-hint=1')){
    const kind=accountFeatureKind(payload);
    if(kind){void fetch('/api/runner-account?action=track',{method:'POST',credentials:'same-origin',cache:'no-store',keepalive:true,referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind})}).catch(()=>{});return;}
  }
 if((import.meta.env?.PUBLIC_STK_RUNNER_ACCOUNT_ENABLED==='true'||import.meta.env?.PUBLIC_STK_RUNNER_ACCOUNT_STAGING==='true')&&typeof window!=='undefined'&&typeof document!=='undefined'&&isPrivateAccountAnalytics(payload,window.location.pathname,document.cookie.split(';').some(v=>v.trim()==='__Host-stk-runner-hint=1')))return;
  if (isStkAnalyticsOptedOut()) return;
  if (!ALLOWED_EVENT_TYPES.has(payload.event_type)) return;

  const body = buildBody(payload);
  const featureType = body.event_type === 'feature_interaction' || body.event_type === 'feature_impression';
  if (featureType && !STK_CANONICAL_HOSTS.has(window.location.hostname)) return;
  if (body.event_type === 'run_slovenia_region_clicked' &&
      (window.location.pathname !== '/en/' || !STK_CANONICAL_HOSTS.has(new URL(window.location.href).hostname) || !Object.values(RUN_SLOVENIA_PLACEMENTS).includes(body.placement as typeof RUN_SLOVENIA_PLACEMENTS[keyof typeof RUN_SLOVENIA_PLACEMENTS]))) return;
  if (
    body.event_type === 'featured_race_impression' &&
    (!/^R\d{6}$/.test(String(body.event_id || '')) || !/^202[67]$/.test(String(body.event_year || '')) || body.placement !== 'home_featured')
  ) return;
  if (
    body.event_type === 'race_card_impression' &&
    (!/^R\d{6}$/.test(String(body.event_id || '')) || !/^202[67]$/.test(String(body.event_year || '')) || !RACE_CARD_IMPRESSION_PLACEMENTS.has(body.placement as StkAnalyticsPlacement))
  ) return;
  if (EVENT_SCOPED_EVENT_TYPES.has(body.event_type) && (!/^\d{4}$/.test(String(body.event_year || '')) || (!body.event_id && (!body.event_name || !body.event_date)))) return;
  if (body.event_type === 'external_link_clicked' && body.target_url && isInternalStkNavigationTarget(body.target_url)) return;
  if ((body.event_type === 'search_performed' || body.event_type === 'no_results_search') && !body.search_query && !body.filters_json) return;

  try {
    sendBody(body);
    if (isStkAnalyticsDev()) console.debug('[STK analytics]', body);
  } catch {
    // Analytics must fail silently.
  }
};

const getCard = (element: Element) =>
  element.closest<HTMLElement>('[data-stk-event-id], [data-stk-event-name], [data-analytics-event-name], [data-event-row], .event-card, .related-race-card');

const getCardValue = (card: HTMLElement | null, key: string) => card?.dataset[key] ?? '';

const getPlacement = (element: HTMLElement) => normalizePlacement(element.dataset.analyticsPlacement || getCardValue(getCard(element), 'analyticsPlacement')) || 'unknown';

const inferCalendarType = (link: HTMLAnchorElement) => {
  const explicit = link.dataset.analyticsCalendarType;
  if (explicit) return explicit;
  const label = link.textContent?.toLowerCase() ?? '';
  const href = link.href.toLowerCase();
  if (label.includes('google') || href.includes('google.com/calendar')) return 'google';
  if (label.includes('outlook') || href.includes('outlook')) return 'outlook';
  if (label.includes('apple')) return 'apple';
  if (label.includes('ical') || link.hasAttribute('download')) return 'ics';
  return '';
};

const ACTION_TYPE_MAP: Record<string, string> = {
  razpis: 'official_notice_click',
  prijava: 'prijava',
  registration_click: 'prijava',
  uradna_stran: 'official_site_click',
  trasa: 'route_click',
  gpx: 'gpx_click',
  group_run_form: 'google_form_click',
  correction_form: 'google_form_click'
};

const normalizeActionType = (value: string) => ACTION_TYPE_MAP[value] || value;

const ORGANIZER_ACTION_TYPES = new Set([
  'check_2027_dates',
  'confirm_race',
  'find_race',
  'add_race',
  'view_organizer_stats_info'
]);

export const normalizeOrganizerPlacement = (value: unknown): StkAnalyticsPlacement => {
  if (value === 'planner_early' || value === 'planner_final') return 'organizer_planner';
  if (value === 'workflow') return 'organizer_workflow';
  if (value === 'hero' || value === 'main' || value === 'confirmation') return 'organizer_home';
  return 'unknown';
};

const getExplicitLinkType = (link: HTMLAnchorElement) => {
  const explicit = link.dataset.stkAction || link.dataset.analyticsActionType || link.dataset.analyticsLinkType;
  return explicit ? normalizeActionType(explicit) : '';
};

const inferLinkType = (link: HTMLAnchorElement) => {
  const explicit = getExplicitLinkType(link);
  if (explicit) return explicit;
  const label = link.textContent?.toLocaleLowerCase('sl-SI') ?? '';
  const href = link.href.toLocaleLowerCase('sl-SI');
  if (label.includes('prijava') || label.includes('registration')) return 'prijava';
  if (label.includes('razpis') || label.includes('official info')) return 'official_notice_click';
  if (label.includes('uradna') || label.includes('official') || label.includes('organiser') || label.includes('organizer')) return 'official_site_click';
  if (label.includes('gpx') || href.includes('gpx')) return 'gpx_click';
  if (label.includes('trasa') || label.includes('route') || href.includes('strava') || href.includes('map')) return 'route_click';
  return '';
};

const shouldRedactAnalyticsTargetUrl = (element: HTMLElement) => element.dataset.analyticsRedactTargetUrl === 'true';

const getAnalyticsTargetUrl = (element: HTMLElement, targetUrl = '') => {
  if (shouldRedactAnalyticsTargetUrl(element)) {
    try {
      const url = new URL(targetUrl || (element instanceof HTMLAnchorElement ? element.href : ''), window.location.href);
      return `${url.origin}${url.pathname}`;
    } catch {
      return '';
    }
  }
  return targetUrl;
};

const getEventContext = (element: HTMLElement) => {
  const card = getCard(element);
  return {
    event_id: element.dataset.stkEventId || getCardValue(card, 'stkEventId') || getCardValue(card, 'analyticsEventId') || getCardValue(card, 'eventRow'),
    event_name: element.dataset.stkEventName || getCardValue(card, 'stkEventName') || getCardValue(card, 'analyticsEventName') || card?.querySelector('h3')?.textContent || '',
    event_date: element.dataset.stkEventDate || getCardValue(card, 'stkEventDate') || getCardValue(card, 'analyticsEventDate') || card?.querySelector('time')?.getAttribute('datetime') || '',
    event_year: element.dataset.stkEventYear || getCardValue(card, 'stkEventYear') || getCardValue(card, 'analyticsEventYear')
  };
};

const isTekobotHref = (href: string) => {
  try {
    const url = new URL(href, window.location.href);
    if (/^\/(?:en\/)?stk-tekobot\/?$/i.test(url.pathname)) return true;
    return url.hostname === 'chatgpt.com' && /stk-tekobot/i.test(`${url.pathname}${url.search}`);
  } catch {
    return false;
  }
};

let hasInitializedStkAnalyticsClickTracking = false;
const pageLoadTrackedEventsByScope = new WeakMap<object, Set<string>>();
const impressionTrackedEventsByScope = new WeakMap<object, Set<string>>();
const impressionObserversByRoot = new WeakMap<object, IntersectionObserver>();

export const initializeStkAnalyticsClickTracking = () => {
  if (typeof document === 'undefined' || hasInitializedStkAnalyticsClickTracking) return;
  hasInitializedStkAnalyticsClickTracking = true;

  processStkAnalyticsToggleParam();

  if(!readRecoveryHandoff())clearRecoveryHandoff();
  window.addEventListener?.('pagehide',()=>{if(isRacePath(window.location.pathname))clearRecoveryHandoff();currentRecovery?.journey.reset();});

  // Feature-specific actions share the existing capture listener. Record only
  // a fixed action code; do not send demo race URLs, mailto addresses or labels.
  const feature = (action_type:string) => trackStkEvent({event_type:'feature_interaction',action_type});
  const offer = document.querySelector?.<HTMLElement>('#data-partnership .data-partnership-copy');
  if (offer && typeof IntersectionObserver !== 'undefined') {
    const observer = new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting&&entry.intersectionRatio>=0.5)){
        observer.disconnect();
        trackStkPageLoadEventOnce('feature:data_offer',{event_type:'feature_impression',action_type:'data_offer'});
      }
    },{threshold:0.5});
    observer.observe(offer);
  }
  document.addEventListener('change',event=>{
    const scope = event.target;
    if(typeof HTMLSelectElement !== 'undefined' && scope instanceof HTMLSelectElement && scope.matches('[data-partner-scope]') && !scope.disabled &&
       (scope.value==='soca'||scope.value==='region')) feature('demo_'+scope.value);
  });

  document.addEventListener('click', (event) => {
    const clickedElement = event.target instanceof Element ? event.target.closest<HTMLElement>('a[href], button[data-analytics-event-type], button[data-analytics-action-type]') : null;
    if (!clickedElement || clickedElement.hasAttribute?.('data-context-back-link')) return;

    // Explicit practical links must not fall through to generic link inference.
    if(clickedElement instanceof HTMLAnchorElement&&clickedElement.hasAttribute('data-stk-practical-action')){
      const action=clickedElement.dataset.stkPracticalAction;
      if(isPracticalAction(action))feature(action);
      return;
    }

    if (clickedElement.hasAttribute?.('data-run-with-locals') ||
        (/^\/en(?:\/run-slovenia\/(?:alps-soca|coast-karst-vipava|city-road))?\/?$/.test(window.location.pathname) &&
         clickedElement.getAttribute('href') === '/en/group-runs/#group-destinations')) {
      const target = new URL(clickedElement instanceof HTMLAnchorElement ? clickedElement.href : '',window.location.href);
      const destination=target.pathname==='/en/group-runs/'?target.searchParams.get('destination'):null;
      feature(destination==='ljubljana'||destination==='vipava'?'run_with_locals_'+destination:'run_with_locals');
      return;
    }
    if (clickedElement.matches?.('#data-partnership .data-enquiry')) { feature('enquiry'); return; }
    if (clickedElement.matches?.('[data-stk-partner-demo] .data-race-link')) { feature('demo_race'); return; }
    const explicitEventType = clickedElement.dataset.analyticsEventType as StkAnalyticsEventType | undefined;
    const explicitActionType = clickedElement.dataset.analyticsActionType;
    const explicitContext = getEventContext(clickedElement);
    const organizerAction = clickedElement.dataset.organizerAction;
    if (clickedElement instanceof HTMLAnchorElement && organizerAction && ORGANIZER_ACTION_TYPES.has(organizerAction)) {
      trackStkEvent({
        event_type: 'organizer_action_clicked',
        action_type: organizerAction,
        placement: normalizeOrganizerPlacement(clickedElement.dataset.organizerPlacement)
      });
      return;
    }
    if (explicitEventType && ALLOWED_EVENT_TYPES.has(explicitEventType)) {
      const rawTargetUrl = clickedElement instanceof HTMLAnchorElement ? clickedElement.href : clickedElement.dataset.analyticsTargetUrl;
      const targetUrl = getAnalyticsTargetUrl(clickedElement, rawTargetUrl);
      trackStkEvent({
        event_type: explicitEventType,
        ...explicitContext,
        action_type: explicitActionType,
        target_url: targetUrl,
        target_domain: shouldRedactAnalyticsTargetUrl(clickedElement) ? '' : targetUrl ? getStkTargetDomain(targetUrl) : ''
      });
      return;
    }

    const link = clickedElement instanceof HTMLAnchorElement ? clickedElement : null;
    if (!link) return;

    if (link.hasAttribute('data-run-slovenia-home-card') && window.location.pathname === '/en/') {
      const target = new URL(link.href, window.location.href);
      const current = new URL(window.location.href);
      const placement = target.origin === current.origin ? runSloveniaPlacementForPath(target.pathname) : '';
      if (placement) trackStkEvent({ event_type: 'run_slovenia_region_clicked', placement });
      return;
    }

    const placement = getPlacement(link);
    const rawHref = link.getAttribute('href') || '';
    if (/^\/(?:en\/races|tek)\/\d{4}\//.test(rawHref) && !link.target) {
      if(placement==='finder_results')carryRecoveryToProfile(link,event);
      const eventType = placement === 'related_races' ? 'related_race_clicked' : 'event_card_clicked';
      trackStkEvent({ event_type: eventType, ...getEventContext(link), placement });
      return;
    }

    if (isTekobotHref(link.getAttribute('href') ?? '')) {
      trackStkEvent({ event_type: 'tekobot_clicked' });
      return;
    }

    const context = getEventContext(link);
    const explicitLinkType = getExplicitLinkType(link);
    if(import.meta.env?.PUBLIC_STK_RUNNER_PROFILE_ENABLED==='true'&&link.closest('[data-race-day-panel]')&&document.cookie.split(';').some(v=>v.trim()==='__Host-stk-runner-hint=1')&&['map_click','gpx_click','official_notice_click','route_click'].includes(explicitLinkType)){trackStkEvent({event_type:'feature_interaction',action_type:'runner_race_day'});return;}
    if (explicitLinkType === 'group_run_info' && /^\/(?:skupinski-teki|en\/group-runs)\/?$/.test(window.location.pathname)) {
      if(!STK_CANONICAL_HOSTS.has(window.location.hostname)) return;
      trackStkEvent({event_type:'external_link_clicked',action_type:link.classList.contains('group-event-link')?'group_gathering_info':'group_community_info',page_path:getSiteLevelPagePath(window.location.pathname)});
      return;
    }
    if (explicitLinkType) {
      const targetUrl = getAnalyticsTargetUrl(link, link.href);
      trackStkEvent({
        event_type: 'external_link_clicked',
        ...context,
        action_type: explicitLinkType,
        target_url: targetUrl,
        target_domain: shouldRedactAnalyticsTargetUrl(link) ? '' : targetUrl ? getStkTargetDomain(targetUrl) : '',
        placement
      });
      return;
    }

    const calendarType = inferCalendarType(link);
    if (calendarType) {
      const targetUrl = getAnalyticsTargetUrl(link, link.href);
      trackStkEvent({ event_type: 'calendar_add_clicked', ...context, calendar_type: calendarType, action_type: `${calendarType}_calendar_click`, target_url: targetUrl, target_domain: shouldRedactAnalyticsTargetUrl(link) ? '' : getStkTargetDomain(link.href), placement });
      return;
    }

    const isVote = link.dataset.analyticsAction === 'vote' || /glasuj|vote/i.test(link.textContent ?? '');
    if (isVote) {
      trackStkEvent({ event_type: 'vote_clicked', ...context, action_type: 'vote_click', target_url: link.href, target_domain: getStkTargetDomain(link.href), placement });
      return;
    }

    const linkType = inferLinkType(link);
    if (linkType) {
      const targetUrl = getAnalyticsTargetUrl(link, link.href);
      trackStkEvent({
        event_type: 'external_link_clicked',
        ...context,
        action_type: linkType,
        target_url: targetUrl,
        target_domain: shouldRedactAnalyticsTargetUrl(link) ? '' : targetUrl ? getStkTargetDomain(targetUrl) : '',
        placement
      });
    }
  }, { capture: true });
};

const canonicalAnalyticsEventId = (value: unknown) => {
  const match = String(value ?? '').trim().match(/^[rR]?0*(\d{1,6})$/);
  if (!match) return '';
  const numericId = Number(match[1]);
  return Number.isInteger(numericId) && numericId > 0
    ? `R${String(numericId).padStart(6, '0')}`
    : '';
};

export const initializeStkAnalyticsImpressionTracking = (root?: ParentNode) => {
  if (typeof document === 'undefined' || typeof IntersectionObserver === 'undefined') return null;

  const trackingRoot = root ?? document;
  const scope = document.body || document.documentElement || document;
  const elements = Array.from(
    trackingRoot.querySelectorAll<HTMLElement>('[data-analytics-featured-impression="true"], [data-analytics-race-card-impression="true"]')
  );
  if (!elements.length) return null;

  impressionObserversByRoot.get(trackingRoot as object)?.disconnect();

  const trackedEvents = impressionTrackedEventsByScope.get(scope) ?? new Set<string>();
  impressionTrackedEventsByScope.set(scope, trackedEvents);

  const getIdentity = (element: HTMLElement) => {
    const context = getEventContext(element);
    const eventId = canonicalAnalyticsEventId(element.dataset.analyticsEventId || context.event_id);
    const eventYear = String(context.event_year || '').trim();
    const placement = getPlacement(element);
    const eventType: StkAnalyticsEventType = element.dataset.analyticsFeaturedImpression === 'true'
      ? 'featured_race_impression'
      : 'race_card_impression';

    if (!eventId) return null;
    if (!/^202[67]$/.test(eventYear)) return null;
    if (eventType === 'featured_race_impression' && placement !== 'home_featured') return null;
    if (eventType === 'race_card_impression' && !RACE_CARD_IMPRESSION_PLACEMENTS.has(placement)) return null;

    return {
      eventId,
      eventYear,
      eventType,
      placement,
      key: `${eventType}:${placement}:${eventYear}:${eventId}`
    };
  };

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting || entry.intersectionRatio < 0.5) continue;
      if (!(entry.target instanceof HTMLElement)) continue;

      const element = entry.target;
      const identity = getIdentity(element);

      if (!identity || trackedEvents.has(identity.key)) {
        observer.unobserve(element);
        continue;
      }

      trackedEvents.add(identity.key);

      trackStkEvent({
        event_type: identity.eventType,
        event_id: identity.eventId,
        event_year: identity.eventYear,
        placement: identity.placement
      });

      observer.unobserve(element);
    }
  }, { threshold: 0.5 });

  impressionObserversByRoot.set(trackingRoot as object, observer);

  for (const element of elements) {
    const identity = getIdentity(element);
    if (!identity || trackedEvents.has(identity.key)) continue;
    observer.observe(element);
  }

  return observer;
};

export const initializeFeaturedRaceImpressionTracking = (root?: ParentNode) =>
  initializeStkAnalyticsImpressionTracking(root);

export const initializeRaceCardImpressionTracking = (root?: ParentNode) =>
  initializeStkAnalyticsImpressionTracking(root);

export const filtersToAnalyticsJson = (filters: Record<string, string | boolean>) => {
  const selected = Object.fromEntries(
    Object.entries(filters).filter(([, value]) => Boolean(value) && value !== 'date')
  );
  return Object.keys(selected).length ? JSON.stringify(selected) : '';
};


const getCurrentPageLoadScope = (): object | null => {
  if (typeof document !== 'undefined') return document.body || document.documentElement || document;
  return null;
};

export const trackStkPageLoadEventOnce = (key: string, payload: StkAnalyticsPayload, scope: object | null = getCurrentPageLoadScope()) => {
  if (!key || !scope) return;
  const trackedEvents = pageLoadTrackedEventsByScope.get(scope) ?? new Set<string>();
  if (trackedEvents.has(key)) return;
  trackedEvents.add(key);
  pageLoadTrackedEventsByScope.set(scope, trackedEvents);
  trackStkEvent(payload);
};
