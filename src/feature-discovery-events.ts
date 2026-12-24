import { getTodayIsoInLjubljana } from './utils-date.js';
import type { SavedRaceInput } from './utils-saved-races.js';

export const FEATURE_DISCOVERY_HINT_EVENT = 'stk:feature-discovery-hint';
export type FeatureDiscoveryHint = 'saved' | 'completed' | 'preferences' | 'registration-return';

// Exact edition only; no personal identifiers or tracking. The planner verifies
// that the same edition is currently saved and in the Master catalog.
export function racePlannerPath(race: Pick<SavedRaceInput, 'year' | 'eventId' | 'date'>, lang: 'sl' | 'en', today = getTodayIsoInLjubljana()): string | null {
  if (!/^202[67]$/.test(race.year) || !/^r\d{6,}$/i.test(race.eventId) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(race.date) || !race.date.startsWith(race.year + '-') || race.date < today) return null;
  const query = new URLSearchParams({ view: 'planner', plannerFrom: 'saved-race', year: race.year, goal: race.eventId.toLowerCase(), goalDate: race.date });
  return (lang === 'en' ? '/en/my-races/' : '/moji-teki/') + '?' + query;
}

export const dispatchFeatureDiscoveryHint = (kind: FeatureDiscoveryHint, race?: SavedRaceInput) => {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(FEATURE_DISCOVERY_HINT_EVENT, { detail: race ? { kind, race } : kind }));
};
