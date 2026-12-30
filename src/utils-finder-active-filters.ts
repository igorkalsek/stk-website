import { findRaceTheme } from './utils-race-themes.js';
import { FINDER_QUICK_ORDER, sanitizeFinderUrlState, type FinderUrlState } from './utils-finder-url-state.js';
import { DISTANCE_FILTER_VALUES } from './utils-distance-filter.js';

export type FinderLanguage = 'sl' | 'en';
export const ACTIVE_FILTER_KINDS = ['theme', 'q', 'month', 'region', 'surface', 'distance', 'fee', 'deadline', 'family', 'raceDay', 'route', 'elevation', 'sort', 'quick'] as const;
export type ActiveFilterKind = typeof ACTIVE_FILTER_KINDS[number];
export const isActiveFilterKind = (value: string): value is ActiveFilterKind => (ACTIVE_FILTER_KINDS as readonly string[]).includes(value);

export interface ActiveFilterChip {
  kind: ActiveFilterKind;
  value: string;
  label: string;
  ariaLabel: string;
}

export interface FinderRecoverySuggestion {
  filter: ActiveFilterChip;
  resultCount: number;
  replacement?: string;
  replacementLabel?: string;
}

export type ActiveFilterLabelLookup = Partial<Record<Exclude<ActiveFilterKind, 'q' | 'family' | 'raceDay' | 'route' | 'quick'>, Record<string, string>>>;

const SEARCH_LABELS = { sl: 'Iskanje', en: 'Search' } as const;
const REMOVE_LABELS = { sl: 'Odstranite filter', en: 'Remove filter' } as const;
const BOOLEAN_LABELS = {
  sl: { family: 'Družinam prijazno', raceDay: 'Prijava na dan dogodka', route: 'Ima traso / zemljevid' },
  en: { family: 'Family-friendly', raceDay: 'Race-day registration', route: 'Has route / map' }
} as const;
const KIND_LABELS = {
  sl: { theme: 'Tema', q: 'Iskanje', month: 'Mesec', region: 'Regija', surface: 'Podlaga', distance: 'Razdalja', fee: 'Startnina', deadline: 'Rok prijave', family: 'Družinam prijazno', raceDay: 'Prijava na dan dogodka', route: 'Trasa', elevation: 'Višinski metri', sort: 'Razvrščanje', quick: 'Hitri izbor' },
  en: { theme: 'Theme', q: 'Search', month: 'Month', region: 'Region', surface: 'Surface', distance: 'Distance', fee: 'Entry fee', deadline: 'Registration deadline', family: 'Family-friendly', raceDay: 'Race-day registration', route: 'Route', elevation: 'Elevation gain', sort: 'Sort', quick: 'Quick pick' }
} as const;
const QUICK_LABELS = {
  sl: { 'deadlines-soon': 'Roki se iztekajo', budget: 'Startnina do 20 €', 'first-race': 'Za prvi tek', trail: 'Trail izzivi', kids: 'Z otroki', route: 'S traso' },
  en: { 'deadlines-soon': 'Deadlines soon', budget: 'Entry fee up to €20', 'first-race': 'First race', trail: 'Trail challenges', kids: 'With kids', route: 'With route' }
} as const;
const MONTH_LABELS = {
  sl: ['Januar', 'Februar', 'Marec', 'April', 'Maj', 'Junij', 'Julij', 'Avgust', 'September', 'Oktober', 'November', 'December'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
} as const;

const fallbackLabel = (language: FinderLanguage, kind: ActiveFilterKind, value: string, lookup: ActiveFilterLabelLookup) => {
  if (lookup[kind as keyof ActiveFilterLabelLookup]?.[value]) return lookup[kind as keyof ActiveFilterLabelLookup]?.[value] ?? value;
  if (kind === 'month') return MONTH_LABELS[language][Number(value) - 1] ?? value;
  if (kind === 'quick') return QUICK_LABELS[language][value as keyof typeof QUICK_LABELS.sl] ?? value;
  return value;
};

const chip = (language: FinderLanguage, kind: ActiveFilterKind, value: string, label: string): ActiveFilterChip => ({
  kind,
  value,
  label,
  ariaLabel: `${REMOVE_LABELS[language]} ${KIND_LABELS[language][kind]}: ${label}`
});

export const getActiveFinderFilters = (input: Partial<FinderUrlState>, language: FinderLanguage, lookup: ActiveFilterLabelLookup = {}): ActiveFilterChip[] => {
  const state = sanitizeFinderUrlState(input);
  const chips: ActiveFilterChip[] = [];
  const theme = findRaceTheme(state.theme);
  if (theme) chips.push(chip(language,'theme',theme.key,language === 'en' ? theme.labelEn : theme.labelSl));
  if (state.q) chips.push(chip(language, 'q', state.q, `${SEARCH_LABELS[language]}: ${state.q}`));
  for (const kind of ['month', 'region', 'surface', 'distance', 'fee', 'deadline'] as const) {
    const value = state[kind];
    if (value && !(kind === 'distance' && value === 'all')) chips.push(chip(language, kind, value, fallbackLabel(language, kind, value, lookup)));
  }
  if (state.family) chips.push(chip(language, 'family', '1', BOOLEAN_LABELS[language].family));
  if (state.raceDay) chips.push(chip(language, 'raceDay', '1', BOOLEAN_LABELS[language].raceDay));
  if (state.route) chips.push(chip(language, 'route', '1', BOOLEAN_LABELS[language].route));
  if (state.elevation) chips.push(chip(language, 'elevation', state.elevation, fallbackLabel(language, 'elevation', state.elevation, lookup)));
  if (state.sort && state.sort !== 'date') chips.push(chip(language, 'sort', state.sort, fallbackLabel(language, 'sort', state.sort, lookup)));
  for (const quick of FINDER_QUICK_ORDER) if (state.quick.includes(quick)) chips.push(chip(language, 'quick', quick, fallbackLabel(language, 'quick', quick, lookup)));
  return chips;
};

export const removeActiveFinderFilter = (input: Partial<FinderUrlState>, kind: ActiveFilterKind, value = ''): FinderUrlState => {
  const state = sanitizeFinderUrlState(input);
  if (kind === 'theme') delete state.theme;
  else if (kind === 'q') state.q = '';
  else if (kind === 'distance') state.distance = 'all';
  else if (kind === 'family' || kind === 'raceDay' || kind === 'route') state[kind] = false;
  else if (kind === 'sort') state.sort = 'date';
  else if (kind === 'quick') state.quick = state.quick.filter((quick) => quick !== value);
  else state[kind] = '';
  return sanitizeFinderUrlState(state);
};

// Try a nearby existing option before dropping a constraint altogether.
const nearbyRecoveryValues = (filter: ActiveFilterChip, lookup: ActiveFilterLabelLookup, selectedMonth: string): string[] => {
  // A named region is a useful alternative for the same month, not a claim of proximity.
  if (filter.kind === 'region') {
    return selectedMonth ? Object.keys(lookup.region ?? {}).filter((value) => value && value !== filter.value) : [];
  }
  if (filter.kind !== 'month' && filter.kind !== 'distance') return [];
  const values: readonly string[] = filter.kind === 'month'
    ? Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))
    : DISTANCE_FILTER_VALUES.slice(1);
  const i = values.indexOf(filter.value);
  if (i < 0) return [];
  const available = lookup[filter.kind] ?? {};
  return [values[i + 1], values[i - 1]].filter((value): value is string => Boolean(value && Object.hasOwn(available, value)));
};

export const getFinderRecoverySuggestions = (
  input: Partial<FinderUrlState>,
  language: FinderLanguage,
  countResults: (state: FinderUrlState) => number,
  lookup: ActiveFilterLabelLookup = {},
  limit = 3
): FinderRecoverySuggestion[] => getActiveFinderFilters(input, language, lookup)
  .filter((filter) => filter.kind !== 'sort')
  .map((filter, order) => {
    const narrow = nearbyRecoveryValues(filter, lookup, sanitizeFinderUrlState(input).month)
      .map((replacement) => ({
        replacement,
        replacementLabel: fallbackLabel(language, filter.kind, replacement, lookup),
        resultCount: countResults(sanitizeFinderUrlState({ ...input, [filter.kind]: replacement }))
      }))
      .filter((candidate) => candidate.resultCount > 0)
      .sort((a, b) => b.resultCount - a.resultCount)[0];
    const suggestion: Omit<FinderRecoverySuggestion, 'filter'> = narrow ?? {
      resultCount: countResults(removeActiveFinderFilter(input, filter.kind, filter.value))
    };
    return { filter, order, ...suggestion };
  })
  .filter((suggestion) => suggestion.resultCount > 0)
  // A typed race/place/region is intentional. Keep it when another one-filter
  // relaxation restores results, even if removing the text would produce more.
  // Within those tiers preserve the existing replacement/count ordering.
  .sort((a, b) => Number(a.filter.kind === 'q') - Number(b.filter.kind === 'q') || Number(Boolean(b.replacement)) - Number(Boolean(a.replacement)) || b.resultCount - a.resultCount || a.order - b.order)
  .slice(0, Math.min(3, Math.max(0, limit)))
  .map(({ order: _order, ...suggestion }) => suggestion);

export const formatFinderRecoveryReplacement = (suggestion: FinderRecoverySuggestion, language: FinderLanguage, resultCountLabel: string) =>
  language === 'en'
    ? `Try ${KIND_LABELS.en[suggestion.filter.kind]}: ${suggestion.replacementLabel} · ${resultCountLabel}`
    : `Poskusite – ${KIND_LABELS.sl[suggestion.filter.kind]}: ${suggestion.replacementLabel} · ${resultCountLabel}`;

export const formatFinderRecoveryAction = (
  filter: ActiveFilterChip,
  language: FinderLanguage,
  resultCountLabel: string
) => {
  if (filter.kind === 'q') {
    return language === 'en'
      ? `Remove search \"${filter.value}\" · ${resultCountLabel}`
      : `Odstranite iskanje \"${filter.value}\" · ${resultCountLabel}`;
  }
  if (filter.kind === 'quick') {
    return language === 'en'
      ? `Remove \"${filter.label}\" · ${resultCountLabel}`
      : `Odstranite \"${filter.label}\" · ${resultCountLabel}`;
  }
  if (filter.kind === 'family' || filter.kind === 'raceDay' || filter.kind === 'route') {
    return language === 'en'
      ? `Remove ${filter.label} · ${resultCountLabel}`
      : `Odstranite ${filter.label} · ${resultCountLabel}`;
  }
  return language === 'en'
    ? `Remove ${KIND_LABELS.en[filter.kind]}: ${filter.label} · ${resultCountLabel}`
    : `Odstranite ${KIND_LABELS.sl[filter.kind]}: ${filter.label} · ${resultCountLabel}`;
};

export const formatActiveFinderFilterCount = (count: number, language: FinderLanguage) => {
  if (language === 'en') return `${count} ${count === 1 ? 'filter' : 'filters'}`;
  if (count === 1) return '1 filter';
  if (count === 2) return '2 filtra';
  if (count === 3 || count === 4) return `${count} filtri`;
  return `${count} filtrov`;
};
