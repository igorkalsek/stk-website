import { trackStkEvent } from './lib/stkAnalytics.js';
import type { MinimalStorage } from './utils-saved-races.js';

export const FIRST_STAMP_KEY = 'stkFirstStampRecordedV1';

/** Local boolean only; no identifier, race, time, distance or account is sent. */
export function trackCompletionStamp(
  storage: MinimalStorage | null,
  hadCompletedRace: boolean,
  placement: 'my_races' | 'race_detail',
  language: 'sl' | 'en' | undefined,
  track: typeof trackStkEvent = trackStkEvent,
) {
  if (!storage) return;
  try {
    const seen = storage.getItem(FIRST_STAMP_KEY) === '1';
    if (!seen) {
      storage.setItem(FIRST_STAMP_KEY, '1');
      if (storage.getItem(FIRST_STAMP_KEY) !== '1') return;
    }
    track({ event_type: seen || hadCompletedRace ? 'repeat_stamp_added' : 'first_stamp_added', placement, language });
  } catch {
    // Completion remains saved when the optional analytics marker cannot be written.
  }
}
