export const FEATURE_DISCOVERY_HINT_EVENT = 'stk:feature-discovery-hint';
export type FeatureDiscoveryHint = 'saved' | 'completed';

// Trigger only after a verified, persisted user action. No race or personal data is shared.
export const dispatchFeatureDiscoveryHint = (kind: FeatureDiscoveryHint) => {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(FEATURE_DISCOVERY_HINT_EVENT, { detail: kind }));
};
