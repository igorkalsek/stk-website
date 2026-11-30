import { getTodayIsoInLjubljana } from './utils-date.js';
import { timedFetchJson } from './utils-build-data.js';
import { selectCanonicalHomepageRecentUpdates, type HomepageApiRecord } from './utils-home-events.js';

const RECENT_UPDATES_URL = 'https://stk-master-api.igor-kalsek.workers.dev/recent_updates?days=7&limit=4&years=2026,2027';
const DAY_MS = 86_400_000;

export type HomepageRecentSnapshot = {
  asOfDay: string;
  items: HomepageApiRecord[];
};

/** Optional build-time snapshot. The live client remains the source of fresh updates. */
export const loadHomepageRecentSnapshot = async (
  fetchImpl: typeof fetch = fetch,
  todayIso = getTodayIsoInLjubljana()
): Promise<HomepageRecentSnapshot | null> => {
  try {
    const payload = await timedFetchJson<Record<string, unknown>>(RECENT_UPDATES_URL, {
      label: 'homepage recent updates snapshot',
      timeoutMs: 19_000,
      fetchImpl
    });
    const block = payload.recent_updates_last_days;
    if (!block || typeof block !== 'object' || Array.isArray(block)) return null;
    const period = (block as Record<string, unknown>).period;
    if (!period || typeof period !== 'object' || Array.isArray(period)) return null;
    const window = period as Record<string, unknown>;
    const todayValue = Date.parse(`${todayIso}T00:00:00Z`);
    if (!Number.isFinite(todayValue) || new Date(todayValue).toISOString().slice(0, 10) !== todayIso) return null;
    const expectedFrom = new Date(todayValue - 6 * DAY_MS).toISOString().slice(0, 10);
    if (window.days !== 7 || window.from !== expectedFrom || window.to !== todayIso) return null;

    const selection = selectCanonicalHomepageRecentUpdates(payload, 4);
    if (!selection.canOrderGlobally || selection.items.some(item => {
      const day = item.recent_update_date;
      return typeof day !== 'string' || day < expectedFrom || day > todayIso;
    })) return null;

    return { asOfDay: todayIso, items: selection.items };
  } catch (error) {
    console.warn(`[build-data] recent updates snapshot skipped: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
};

let cachedSnapshot: Promise<HomepageRecentSnapshot | null> | null = null;

/** Share one bounded GET across the Slovene and English static homepages. */
export const getHomepageRecentSnapshot = () => {
  if (!cachedSnapshot) cachedSnapshot = loadHomepageRecentSnapshot();
  return cachedSnapshot;
};
