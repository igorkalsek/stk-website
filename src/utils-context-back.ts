import { themeForPath } from './utils-race-themes.js';
/** Context-aware in-tab navigation. The only persisted data is a short-lived,
 * tab-local pending click and the browser's own history entry. No analytics,
 * account, URL tracking parameter, or network request is introduced here. */
const PENDING = 'stk:context-back:pending:v1';
const POSITION = 'stkBackPosition';
const CONTEXT = 'stkBackContext';
const FINDER_VISIBLE = 'stkFinderVisibleCount';
const MAX_PENDING_MS = 60_000;
type Lang = 'sl' | 'en';
type Context = { source: string; target: string; timestamp: number };
type Position = { path: string; targetPath: string; occurrence: number; top: number; y: number };
const routes = new Set([
  '/', '/en/', '/iskalnik-tekov/', '/en/find-races/', '/moji-teki/', '/en/my-races/',
  '/druzinam-prijazni-teki/', '/en/family-friendly-races/', '/skupinski-teki/', '/en/group-runs/',
  '/osebni-koledar/', '/en/personal-calendar/', '/izbor-tekov/', '/en/race-selection/',
  '/dodaj-ali-popravi-tek/', '/en/add-or-correct-race/', '/za-organizatorje/', '/en/for-organizers/',
  '/za-organizatorje/termini-2027/', '/en/for-organizers/2027-race-dates/',
  '/o-projektu-in-zasebnost/', '/o-projektu/', '/zasebnost/', '/pogoji-uporabe/', '/en/terms-of-use/'
]);
const guides: Record<string, string> = {
  '/en/run-slovenia/alps-soca/': 'Alps & Soča Valley',
  '/en/run-slovenia/coast-karst-vipava/': 'Coast, Karst & Vipava',
  '/en/run-slovenia/city-road/': 'City & Road Races'
};
const detailRoute = /^\/(?:tek|en\/races)\/20[0-9]{2}\/[^/]+\/$/;
const finderRoute = /^(?:\/iskalnik-tekov\/|\/en\/find-races\/)$/;
const myRacesRoute = /^(?:\/moji-teki\/|\/en\/my-races\/)$/;
const relative = (url: URL) => `${url.pathname}${url.search}${url.hash}`;
const withoutHash = (url: URL) => `${url.pathname}${url.search}`;

/** Fail closed: only STK's known public pages may become a contextual return. */
export const parseContextPage = (raw: string, origin: string): URL | null => {
  try {
    if (!raw || raw.startsWith('//') || raw.includes('\\')) return null;
    const url = new URL(raw, origin);
    if (url.origin !== origin || url.username || url.password) return null;
    if (!themeForPath(url.pathname,url.pathname.startsWith('/en/')?'en':'sl') && !routes.has(url.pathname) && !guides[url.pathname] && !detailRoute.test(url.pathname)) return null;
    return url;
  } catch { return null; }
};

export const contextBackLabel = (source: URL, target: URL, lang: Lang): string => {
  const en = lang === 'en';
  const path = source.pathname;
  const theme=themeForPath(path,lang);
  if(theme) return en ? `Back to ${theme.labelEn}` : `Nazaj na ${theme.labelSl}`;
  if (guides[path]) return `${en ? 'Back to' : 'Nazaj na'} ${guides[path]}`;
  if (finderRoute.test(path)) return en ? 'Back to results' : 'Nazaj na rezultate';
  if (myRacesRoute.test(path)) {
    const view = source.searchParams.get('view');
    if (view === 'planner') return en ? 'Back to planner' : 'Nazaj na načrtovalnik';
    if (view === 'season') return en ? 'Back to My season' : 'Nazaj na mojo sezono';
    return en ? 'Back to My races' : 'Nazaj na moje teke';
  }
  if (path === '/' || path === '/en/') {
    if (guides[target.pathname]) return en ? 'Back to Run Slovenia' : 'Nazaj na Run Slovenia';
    return en ? 'Back to home' : 'Nazaj na naslovnico';
  }
  if (detailRoute.test(path)) return en ? 'Back to previous race' : 'Nazaj na prejšnji tek';
  if (path === '/druzinam-prijazni-teki/' || path === '/en/family-friendly-races/') return en ? 'Back to family-friendly races' : 'Nazaj na družinam prijazne teke';
  if (path === '/skupinski-teki/' || path === '/en/group-runs/') return en ? 'Back to group runs' : 'Nazaj na skupinske teke';
  if (path === '/za-organizatorje/' || path === '/en/for-organizers/') return en ? 'Back to organisers' : 'Nazaj za organizatorje';
  if (path === '/izbor-tekov/' || path === '/en/race-selection/') return en ? 'Back to race selection' : 'Nazaj na izbor tekov';
  return en ? 'Back' : 'Nazaj';
};

const readState = (): Record<string, any> => window.history.state && typeof window.history.state === 'object' ? window.history.state : {};
const replaceState = (patch: Record<string, unknown>) => {
  try { window.history.replaceState({ ...readState(), ...patch }, '', window.location.href); } catch { /* use normal links */ }
};
const ordinaryClick = (event: MouseEvent) => event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
const matchingLinks = (target: string) => Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')).filter(link => {
  if (!link.getClientRects().length) return false;
  const url = parseContextPage(link.href, location.origin);
  return url?.pathname === target;
});
const browserReturning = () => Boolean(readState()[POSITION]) || (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'back_forward';
let restore = browserReturningSafe();
function browserReturningSafe() { return typeof window !== 'undefined' && browserReturning(); }
let restoreTimer: number | undefined;
let restoreDeadline = 0;

/** Finder hydrates more rows asynchronously. Save its visible list size on the
 * current history entry at departure, not in an address or persistent storage. */
export const saveFinderContextCount = (count: number) => {
  if (Number.isInteger(count) && count > 0) replaceState({ [FINDER_VISIBLE]: count });
};
export const restoreFinderContextCount = (fallback: number): number => {
  const count = readState()[FINDER_VISIBLE];
  return restore && Number.isInteger(count) && count >= fallback && count <= 3000 ? count : fallback;
};

/** Reapply when an async list has rendered. If the user has scrolled since a
 * previous application, stop: navigation must never fight user input. */
export const restoreContextBackPosition = () => {
  if (!restore || (restoreDeadline && Date.now() > restoreDeadline)) return;
  const position = readState()[POSITION] as Position | undefined;
  if (!position || position.path !== withoutHash(new URL(location.href)) || !Number.isFinite(position.y)) return;
  if (restoreTimer !== undefined) window.clearTimeout(restoreTimer);
  restoreTimer = window.setTimeout(() => {
    if (!restore) return;
    const link = matchingLinks(position.targetPath)[position.occurrence];
    // Dynamic finder results are not restored until the original link is rendered.
    if (finderRoute.test(location.pathname) && !link) return;
    const y = link && Number.isFinite(position.top) ? window.scrollY + link.getBoundingClientRect().top - position.top : position.y;
    window.scrollTo({ top: Math.max(0, y), behavior: 'instant' });
    if (link && document.activeElement === document.body) link.focus({ preventScroll: true });
  }, 50);
};

function getContext(): Context | null {
  const current = new URL(location.href);
  const saved = readState()[CONTEXT] as Context | undefined;
  if (saved && saved.target === current.pathname && parseContextPage(saved.source, location.origin)) return saved;
  try {
    const pending = JSON.parse(sessionStorage.getItem(PENDING) || 'null') as Context | null;
    sessionStorage.removeItem(PENDING);
    if (!pending || pending.target !== current.pathname || Date.now() - pending.timestamp > MAX_PENDING_MS || Date.now() < pending.timestamp) return null;
    const source = parseContextPage(pending.source, location.origin);
    const referrer = parseContextPage(document.referrer, location.origin);
    if (!source || !referrer || withoutHash(source) !== withoutHash(referrer) || source.pathname === current.pathname) return null;
    replaceState({ [CONTEXT]: pending });
    return pending;
  } catch { return null; }
}

export const initializeContextBack = () => {
  const lang = document.documentElement.lang === 'en' ? 'en' : 'sl';
  const current = new URL(location.href);
  const context = getContext();
  const nativeSource = context ? parseContextPage(context.source, location.origin) : null;
  // New tabs or blocked session storage cannot traverse the prior tab's history.
  // A verified, same-origin referrer can still provide the correct actual page.
  const referrer = parseContextPage(document.referrer, location.origin);
  const sameLanguage = (path: string) => path.startsWith('/en/') === current.pathname.startsWith('/en/');
  const source = nativeSource ?? (referrer && referrer.pathname !== current.pathname && sameLanguage(referrer.pathname) && !finderRoute.test(referrer.pathname) ? referrer : null);
  const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-context-back-link]'));
  if (source) {
    const nativeBack = Boolean(nativeSource && context && history.length > 1);
    const label = contextBackLabel(source, current, lang);
    links.forEach(link => {
      const fallback = new URL(source.href);
      if (!nativeBack && guides[current.pathname] && (fallback.pathname === '/en/' || fallback.pathname === '/')) fallback.hash = 'run-guide-title';
      if (!nativeBack && guides[fallback.pathname] && detailRoute.test(current.pathname)) {
        const race = current.pathname.match(/\/(r[0-9]{6})-/i)?.[1];
        if (race) fallback.hash = `run-race-${race.toLowerCase()}`;
      }
      link.href = relative(fallback);
      (link.querySelector('[data-context-back-label]') ?? link).textContent = label;
      link.dataset.contextBackActive = 'true';
      if (nativeBack) link.addEventListener('click', event => {
        if (!ordinaryClick(event) || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        window.history.back();
      });
    });
  }
  // The planner is a sub-view of My races, not an additional top-level page.
  const syncPlanner = () => {
    document.querySelectorAll<HTMLElement>('[data-context-back-planner]').forEach(nav => {
      nav.hidden = new URLSearchParams(location.search).get('view') !== 'planner';
    });
  };
  syncPlanner();
  document.addEventListener('stk:my-races-tab-changed', syncPlanner);
  window.addEventListener('popstate', syncPlanner);
  document.addEventListener('click', event => {
    if (!ordinaryClick(event) || event.defaultPrevented) return;
    const element = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!element || element.hasAttribute('download') || element.hasAttribute('hreflang') || element.hasAttribute('data-language-switch') || element.hasAttribute('data-context-back-link') || (element.target && element.target !== '_self')) return;
    const from = parseContextPage(location.href, location.origin);
    const to = parseContextPage(element.href, location.origin);
    if (!from || !to || from.pathname === to.pathname) return;
    const occurrence = matchingLinks(to.pathname).indexOf(element);
    replaceState({ [POSITION]: { path: withoutHash(from), targetPath: to.pathname, occurrence: Math.max(0, occurrence), top: element.getBoundingClientRect().top, y: window.scrollY } satisfies Position });
    try { sessionStorage.setItem(PENDING, JSON.stringify({ source: relative(from), target: to.pathname, timestamp: Date.now() } satisfies Context)); } catch { /* original fallback still works */ }
  });
  const stop = () => {
    if (!restore) return;
    restore = false;
    // Do not jump to a previously opened card on a later manual reload.
    if (readState()[POSITION]) replaceState({ [POSITION]: null });
  };
  for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.addEventListener(event, stop, { passive: true });
  const startRestore = () => {
    const deadline = Date.now() + 30_000;
    restoreDeadline = deadline;
    restoreContextBackPosition();
    // Lists built on demand can render after pageshow; Finder also invokes the
    // same helper when its own public data has arrived.
    for (const delay of [200, 600, 1500, 4000, 8000]) window.setTimeout(restoreContextBackPosition, delay);
    window.setTimeout(() => { if (restoreDeadline === deadline) stop(); }, 30_000);
  };
  if (restore) startRestore();
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    restore = true;
    startRestore();
  });
};
