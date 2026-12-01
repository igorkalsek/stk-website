import { getTodayIsoInLjubljana } from './utils-date.js';
import type { SavedRace } from './utils-saved-races.js';

export const FEATURE_DISCOVERY_HINT_EVENT = 'stk:feature-discovery-hint';
const SESSION_KEY = 'stk-feature-discovery-hint-shown-v1';
export const FEATURE_HINT_STATE_KEY = 'stk-feature-discovery-hint-preferences-v1';
const DAY = 86_400_000;
const PRIORITY = ['registered', 'completed', 'season', 'backup', 'saved'] as const;
export type FeatureDiscoveryHint = typeof PRIORITY[number];
type FeatureTarget = 'registered' | 'season' | 'backup' | 'saved';
const TARGETS: readonly FeatureTarget[] = ['registered', 'season', 'backup', 'saved'];
const targetFor = (kind: FeatureDiscoveryHint): FeatureTarget => kind === 'completed' ? 'season' : kind;
export type FeatureHintState = {
  lastShown: number;
  dismissed: Partial<Record<FeatureTarget, number>>;
  used: Partial<Record<FeatureTarget, true>>;
};
type HintCopy = Record<FeatureDiscoveryHint, { title: string; message: string; action: string; href: string }>;

export const emptyFeatureHintState = (): FeatureHintState => ({ lastShown: 0, dismissed: {}, used: {} });

export const parseFeatureHintState = (raw: string | null): FeatureHintState | null => {
  if (raw === null) return emptyFeatureHintState();
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object' || !Number.isFinite(value.lastShown) || value.lastShown < 0 ||
        !value.dismissed || typeof value.dismissed !== 'object' || !value.used || typeof value.used !== 'object') return null;
    const result = emptyFeatureHintState();
    result.lastShown = value.lastShown;
    for (const target of TARGETS) {
      if (Number.isFinite(value.dismissed[target]) && value.dismissed[target] >= 0) result.dismissed[target] = value.dismissed[target];
      if (value.used[target] === true) result.used[target] = true;
    }
    return result;
  } catch { return null; }
};

export const selectFeatureDiscoveryHint = (candidates: readonly FeatureDiscoveryHint[], state: FeatureHintState, now: number): FeatureDiscoveryHint | undefined => {
  if (state.lastShown && now - state.lastShown < DAY) return undefined;
  return PRIORITY.find((kind) => {
    const target = targetFor(kind);
    const dismissed = state.dismissed[target];
    return candidates.includes(kind) && !state.used[target] && (dismissed === undefined || now - dismissed >= 30 * DAY);
  });
};

export const getSavedRaceDiscoveryCandidates = (races: readonly SavedRace[], today = getTodayIsoInLjubljana()): FeatureDiscoveryHint[] => {
  const upcoming = races.filter((race) => race.status !== 'completed' && /^\d{4}-\d{2}-\d{2}$/.test(race.date) && race.date >= today);
  return [
    ...(upcoming.length >= 2 ? ['season' as const] : []),
    ...(races.length >= 3 ? ['backup' as const] : []),
    ...(races.length === 1 ? ['saved' as const] : [])
  ];
};

const updateState = (change: (state: FeatureHintState) => void): boolean => {
  try {
    const storage = window.localStorage;
    const state = parseFeatureHintState(storage.getItem(FEATURE_HINT_STATE_KEY));
    if (!state) return false;
    change(state);
    storage.setItem(FEATURE_HINT_STATE_KEY, JSON.stringify(state));
    return true;
  } catch { return false; }
};

export const markFeatureDiscoveryUsed = (kind: FeatureDiscoveryHint) => {
  if (typeof window !== 'undefined') updateState((state) => { state.used[targetFor(kind)] = true; });
};

// Only fixed feature IDs leave the event producer. Never include race data.
export const dispatchFeatureDiscoveryHint = (...kinds: FeatureDiscoveryHint[]) => {
  if (typeof window !== 'undefined' && kinds.length) window.dispatchEvent(new CustomEvent(FEATURE_DISCOVERY_HINT_EVENT, { detail: kinds.length === 1 ? kinds[0] : kinds }));
};

export const initFeatureDiscoveryHint = () => {
  const hint = document.querySelector<HTMLElement>('[data-feature-action-hint]');
  if (!hint || hint.dataset.featureHintReady === 'true') return;
  const title = hint.querySelector<HTMLElement>('[data-feature-hint-title]');
  const message = hint.querySelector<HTMLElement>('[data-feature-hint-message]');
  const link = hint.querySelector<HTMLAnchorElement>('[data-feature-hint-link]');
  if (!title || !message || !link) return;
  let copy: HintCopy;
  try { copy = JSON.parse(hint.dataset.featureHintCopy || ''); } catch { return; }
  hint.dataset.featureHintReady = 'true';
  let active: FeatureDiscoveryHint | undefined;
  let shownThisPage = false;
  const isMyRaces = /^\/(?:moji-teki|en\/my-races)\/?$/.test(location.pathname);
  if (isMyRaces) markFeatureDiscoveryUsed('saved');
  const editing = () => {
    const element = document.activeElement;
    return Boolean(element?.matches('input:not([type="checkbox"]):not([type="radio"]), textarea, [contenteditable="true"], select:not([data-race-status-control]):not([data-my-race-status-select])'));
  };
  window.addEventListener(FEATURE_DISCOVERY_HINT_EVENT, (event) => {
    if (shownThisPage || editing() || !hint.hidden) return;
    const raw = (event as CustomEvent<unknown>).detail;
    const candidates = (Array.isArray(raw) ? raw : [raw]).filter((kind): kind is FeatureDiscoveryHint => PRIORITY.includes(kind as FeatureDiscoveryHint));
    if (!candidates.length) return;
    let selected: FeatureDiscoveryHint | undefined;
    try {
      if (sessionStorage.getItem(SESSION_KEY) === '1') return;
      const state = parseFeatureHintState(localStorage.getItem(FEATURE_HINT_STATE_KEY));
      if (!state) return;
      selected = selectFeatureDiscoveryHint(candidates, state, Date.now());
      if (!selected || !copy[selected]) return;
      // Fail closed when preferences or the session limit cannot be persisted.
      sessionStorage.setItem(SESSION_KEY, '1');
      if (!updateState((next) => { next.lastShown = Date.now(); })) return;
    } catch { return; }
    active = selected;
    shownThisPage = true;
    title.textContent = copy[selected].title;
    message.textContent = copy[selected].message;
    link.textContent = copy[selected].action;
    link.href = copy[selected].href;
    hint.hidden = false;
  });
  const close = () => { hint.hidden = true; active = undefined; };
  hint.querySelector('[data-feature-hint-dismiss]')?.addEventListener('click', () => {
    if (active) updateState((state) => { state.dismissed[targetFor(active!)] = Date.now(); });
    close();
  });
  link.addEventListener('click', () => { if (active) markFeatureDiscoveryUsed(active); close(); });
  document.addEventListener('focusin', () => { if (!hint.hidden && editing()) close(); });
};
