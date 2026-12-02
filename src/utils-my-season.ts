import type { SavedRaceResolution } from './utils-my-races.js';
import { getVerifiedCompletionDate } from './utils-completed-snapshots.js';
import { DEFAULT_PUBLIC_YEAR, type PublicYear } from './utils-public-year.js';
import { formatEnglishRegion, formatEnglishSurface } from './utils-english.js';
import { isCompletionAllowed } from './utils-date.js';

export type AchievementKey = 'debut' | 'five' | 'ten' | 'nomad' | 'all-terrain' | 'phoenix';
export type BasicSurface = 'road' | 'trail' | 'mountain';
export type SeasonAchievement = { achieved: boolean; current: number; target: number } & (
  { key: Exclude<AchievementKey, 'phoenix'> } | { key: 'phoenix'; months: Set<number> }
);
export type SeasonRegionProgress = { key: string; label: string; visited: boolean; completedEventCount: number };

export const ACHIEVEMENT_ORDER: AchievementKey[] = ['debut', 'five', 'all-terrain', 'ten', 'nomad', 'phoenix'];
const normalize = (value: string) => value.trim().toLocaleLowerCase('sl-SI').replace(/\s+/g, ' ');
const SURFACES: Record<string, BasicSurface> = {
  cesta: 'road', asfalt: 'road', 'cesta/asfalt': 'road', road: 'road',
  trail: 'trail', 'trail tek': 'trail',
  gorski: 'mountain', 'gorski tek': 'mountain', mountain: 'mountain'
};

/** Combined and unknown values intentionally return null: one event can prove only one category. */
export const normalizeBasicSurface = (value: string): BasicSurface | null => SURFACES[normalize(value)] ?? null;
export const normalizeRegionKey = (value: string) => normalize(value);
export const CANONICAL_SEASON_REGION_KEYS = new Set([
  'pomurska', 'podravska', 'koroška', 'savinjska', 'zasavska', 'posavska',
  'jugovzhodna', 'primorsko-notranjska', 'osrednjeslovenska', 'gorenjska',
  'goriška', 'obalno-kraška'
]);
const SEASON_REGION_ALIASES: Record<string, string> = { 'jugovzhodna slovenija': 'jugovzhodna' };
export const normalizeCanonicalSeasonRegionKey = (value: string) => {
  const key = normalizeRegionKey(value);
  const canonical = SEASON_REGION_ALIASES[key] ?? key;
  return CANONICAL_SEASON_REGION_KEYS.has(canonical) ? canonical : null;
};
export const formatSeasonRegionLabel = (value: string, language: 'sl' | 'en') => language === 'en' ? formatEnglishRegion(value) : value;
export const formatSeasonSurfaceLabel = (value: string, language: 'sl' | 'en') => language === 'en' ? formatEnglishSurface(value) : value;

export const getCompletedRaces = (items: SavedRaceResolution[], year: PublicYear = DEFAULT_PUBLIC_YEAR, todayIso?: string) => {
  const seen = new Set<string>();
  return items.filter((item) => {
    const date = item.event?.date || item.snapshot?.date || item.savedRace.date;
    if (item.savedRace.year !== year || item.savedRace.status !== 'completed' || !isCompletionAllowed(date, todayIso) || seen.has(item.key)) return false;
    seen.add(item.key);
    return true;
  });
};

export const getNextSavedRace = (items: SavedRaceResolution[]) => items.find((item) =>
  item.status === 'upcoming' && item.savedRace.status !== 'completed' && Boolean(item.event)
) ?? null;

export const getSeasonSummary = (items: SavedRaceResolution[], year: PublicYear = DEFAULT_PUBLIC_YEAR, todayIso?: string) => {
  const completed = getCompletedRaces(items, year, todayIso);
  const regions = new Set(completed.map((item) => normalizeCanonicalSeasonRegionKey(item.event?.region ?? item.snapshot?.region ?? '')).filter((value): value is string => Boolean(value)));
  const surfaces = new Set(completed.map((item) => normalizeBasicSurface(item.event?.surface ?? item.snapshot?.surface ?? '')).filter((value): value is BasicSurface => Boolean(value)));
  return { completed, completedCount: completed.length, distinctEventCount: completed.length, regionCount: regions.size, surfaceCount: surfaces.size, regions, surfaces };
};

export const getSeasonRegionProgress = (items: SavedRaceResolution[], availableRegionLabels: string[], year: PublicYear = DEFAULT_PUBLIC_YEAR, todayIso?: string): SeasonRegionProgress[] => {
  const counts = new Map<string, number>();
  const completed = getCompletedRaces(items, year, todayIso);
  completed.forEach((item) => {
    const key = normalizeRegionKey(item.event?.region ?? item.snapshot?.region ?? '');
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  const labels = new Map<string, string>();
  availableRegionLabels.forEach((label) => { const key = normalizeRegionKey(label); if (key && !labels.has(key)) labels.set(key, label.trim()); });
  completed.forEach((item) => { const label = item.event?.region ?? item.snapshot?.region ?? ''; const key = normalizeRegionKey(label); if (key && !labels.has(key)) labels.set(key, label.trim()); });
  return [...labels].map(([key, label]) => ({ key, label, visited: counts.has(key), completedEventCount: counts.get(key) ?? 0 }))
    .sort((a, b) => a.label.localeCompare(b.label, 'sl-SI'));
};

export const getSeasonAchievements = (items: SavedRaceResolution[], year: PublicYear = DEFAULT_PUBLIC_YEAR, todayIso?: string): SeasonAchievement[] => {
  const { completed, distinctEventCount, regionCount, surfaces } = getSeasonSummary(items, year, todayIso);
  const months = new Set<number>();
  for (const item of completed) {
    const date = getVerifiedCompletionDate(item, todayIso);
    if (date) months.add(Number(date.slice(5, 7)));
  }
  const terrainCount = (['road', 'trail', 'mountain'] as BasicSurface[]).filter((surface) => surfaces.has(surface)).length;
  return [
    { key: 'debut', achieved: distinctEventCount >= 1, current: Math.min(distinctEventCount, 1), target: 1 },
    { key: 'five', achieved: distinctEventCount >= 5, current: Math.min(distinctEventCount, 5), target: 5 },
    { key: 'ten', achieved: distinctEventCount >= 10, current: Math.min(distinctEventCount, 10), target: 10 },
    { key: 'nomad', achieved: regionCount >= 6, current: Math.min(regionCount, 6), target: 6 },
    { key: 'all-terrain', achieved: terrainCount >= 3, current: terrainCount, target: 3 },
    { key: 'phoenix', achieved: months.size >= 10, current: Math.min(months.size, 10), target: 10, months }
  ];
};

export const getNextAchievement = (items: SavedRaceResolution[], year: PublicYear = DEFAULT_PUBLIC_YEAR, todayIso?: string) => {
  const achievements = getSeasonAchievements(items, year, todayIso);
  return ACHIEVEMENT_ORDER.map((key) => achievements.find((item) => item.key === key)!).find((item) => !item.achieved) ?? null;
};

type SloveneCountKind = 'completed-race' | 'region' | 'achievement' | 'distinct-event';
const FORMS: Record<SloveneCountKind, [string, string, string, string]> = {
  'completed-race': ['opravljen tek', 'opravljena teka', 'opravljeni teki', 'opravljenih tekov'],
  region: ['regija', 'regiji', 'regije', 'regij'], achievement: ['dosežek', 'dosežka', 'dosežki', 'dosežkov'],
  'distinct-event': ['različna prireditev', 'različni prireditvi', 'različne prireditve', 'različnih prireditev']
};
export const formatSloveneCount = (count: number, kind: SloveneCountKind) => {
  const mod100 = Math.abs(count) % 100;
  const mod10 = mod100 % 10;
  const form = mod100 >= 11 && mod100 <= 14 ? 3 : mod10 === 1 ? 0 : mod10 === 2 ? 1 : (mod10 === 3 || mod10 === 4) ? 2 : 3;
  return `${count} ${FORMS[kind][form]}`;
};
