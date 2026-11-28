import { trackStkPageLoadEventOnce } from './lib/stkAnalytics.js';
import { toApiRecords } from './utils-event-detail.js';
import { getSavedRaceDetailPath } from './utils-my-races.js';
import { buildMasterApiPath } from './utils-public-year.js';
import { decodeSharedRaceSelection, resolveSharedRaceSelection } from './utils-shared-race-selection.js';

const API_BASE = 'https://stk-master-api.igor-kalsek.workers.dev';
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char);

const COPY = {
  sl: {
    loading: 'Preverjamo aktualne podatke izbranih tekov …', invalid: 'Ta povezava do izbora tekov ni veljavna.',
    unavailable: 'Izbora trenutno ni mogoče preveriti. Poskusite ponovno pozneje.',
    empty: 'Nobenega od izbranih tekov trenutno ni mogoče zanesljivo prikazati.',
    missing: 'Izbranih tekov ni več mogoče vseh potrditi. Skriti ali spremenjeni teki niso prikazani.',
    details: 'Poglejte tek', summary: 'Javni izbor tekaških prireditev',
    reminder: 'Pred prijavo preverite uradni razpis ali stran organizatorja.',
  },
  en: {
    loading: 'Checking current information for the selected races …', invalid: 'This race selection link is invalid.',
    unavailable: 'The selection cannot be verified right now. Please try again later.',
    empty: 'None of the selected races can currently be shown with confidence.',
    missing: 'Not all races can still be verified. Hidden or changed races are not shown.',
    details: 'View race', summary: 'A public selection of running events',
    reminder: 'Check the official race information or organiser website before registering.',
  }
} as const;

export const initSharedRaceSelection = async (root: Document = document) => {
  const mount = root.querySelector<HTMLElement>('[data-shared-race-selection]');
  if (!mount) return;
  const language = mount.dataset.language === 'en' ? 'en' : 'sl';
  const copy = COPY[language];
  const token = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('s');
  const entries = decodeSharedRaceSelection(token);
  if (!entries) { mount.innerHTML = `<p class="notice warning" role="status">${copy.invalid}</p>`; return; }

  // Header and footer language switches keep the same read-only public selection.
  root.querySelectorAll<HTMLAnchorElement>('a[href="/izbor-tekov/"], a[href="/en/race-selection/"]')
    .forEach((link) => { link.href = `${link.getAttribute('href')}${window.location.hash}`; });

  mount.innerHTML = `<p role="status">${copy.loading}</p>`;
  try {
    const payloads: Record<string, unknown> = {};
    await Promise.all([...new Set(entries.map(entry => entry.year))].map(async year => {
      const response = await fetch(`${API_BASE}${buildMasterApiPath(year)}`, {
        headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12000)
      });
      if (!response.ok) throw new Error(`Master API ${response.status}`);
      const payload: unknown = await response.json();
      if (!Array.isArray(payload) && !toApiRecords(payload).length) throw new Error('Unexpected Master API payload');
      payloads[year] = payload;
    }));
    const { events, unavailable } = resolveSharedRaceSelection(entries, payloads);
    const formattedDate = (date: string) => new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'sl-SI', {
      day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Ljubljana'
    }).format(new Date(`${date}T12:00:00Z`));
    const list = events.map(event => `<li class="shared-race-item"><div><time datetime="${escapeHtml(event.date)}">${escapeHtml(formattedDate(event.date))}</time><h2><a href="${escapeHtml(getSavedRaceDetailPath(event, language))}">${escapeHtml(event.title)}</a></h2><p>${escapeHtml(event.place)}${event.region ? ` · ${escapeHtml(event.region)}` : ''}</p></div><a class="button button-small button-secondary-light" href="${escapeHtml(getSavedRaceDetailPath(event, language))}">${copy.details}</a></li>`).join('');
    mount.innerHTML = `<p class="muted-note">${copy.summary} · ${events.length}</p>${unavailable ? `<p class="notice warning" role="status">${copy.missing} (${unavailable})</p>` : ''}${events.length ? `<ol class="shared-races-list">${list}</ol><p class="muted-note">${copy.reminder}</p>` : `<p class="notice warning" role="status">${copy.empty}</p>`}`;
    // The fragment containing the selection never enters site analytics.
    trackStkPageLoadEventOnce(`shared_selection_open:${language}`, {
      event_type: 'my_races_viewed', action_type: 'shared_selection_open', placement: 'my_races',
      language, results_count: events.length, page_path: window.location.pathname
    });
  } catch {
    mount.innerHTML = `<p class="notice warning" role="status">${copy.unavailable}</p>`;
  }
};
