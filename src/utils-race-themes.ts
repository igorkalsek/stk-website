import { getRaceSurfaceCategories } from './utils-race-preferences.js';
import { parseRaceDistancesKm } from './utils-distance-filter.js';
import type { PublicRaceEvent } from './utils-event-detail.js';

export const THEME_YEAR = '2027' as const;
export const RACE_THEMES = [
  { key: 'calendar', sl: 'koledar-2027', en: 'calendar-2027', labelSl: 'Koledar 2027', labelEn: '2027 calendar', titleSl: 'Tekaški koledar 2027', titleEn: 'Running races in Slovenia 2027', introSl: 'Od zimskih tekov do jesenskih maratonov. Odkrijte potrjene tekaške prireditve po vsej Sloveniji in si sestavite svojo sezono.', introEn: 'From winter races to autumn marathons. Discover confirmed running events across Slovenia and plan your own race season.', heroPlace: 'Q437', guide: 'city-road', icon: 'calendar' },
  { key: 'trail', sl: 'trail-teki', en: 'trail-races', labelSl: 'Trail', labelEn: 'Trail', titleSl: 'Trail teki v Sloveniji 2027', titleEn: 'Trail running races in Slovenia 2027', introSl: 'Od gozdnih stez do alpskih razgledov. Poiščite svoj naslednji trail izziv med potrjenimi dogodki, primerjajte razdalje in preverite razpise.', introEn: 'From forest paths to Alpine views. Find your next trail challenge, compare race distances and check official race information.', heroPlace: 'Q2201568', guide: 'alps-soca', icon: 'trail' },
  { key: 'mountain', sl: 'gorski-teki', en: 'mountain-races', labelSl: 'Gorski teki', labelEn: 'Mountain', titleSl: 'Gorski teki v Sloveniji 2027', titleEn: 'Mountain running races in Slovenia 2027', introSl: 'Za ljubitelje vzponov, grebenov in gorskih izzivov. Oglejte si potrjene gorske teke in preverite značilnosti izbrane proge.', introEn: 'For runners who love climbs, ridges and mountain challenges. Discover confirmed mountain races and check the details of each course.', heroPlace: 'Q12793311', guide: 'alps-soca', icon: 'mountain' },
  { key: 'road', sl: 'cestni-teki', en: 'road-races', labelSl: 'Cestni teki', labelEn: 'Road', titleSl: 'Cestni teki v Sloveniji 2027', titleEn: 'Road running races in Slovenia 2027', introSl: 'Mestni teki, hitre desetke in maratoni. Izberite potrjeno cestno tekmo, ki ustreza vašemu tempu in tekaškim ciljem.', introEn: 'City runs, fast 10Ks and marathons. Choose a confirmed road race that fits your pace and running goals.', heroPlace: 'Q437', guide: 'city-road', icon: 'road' },
  { key: '10k', sl: 'teki-na-10-km', en: '10k-races', labelSl: '10 km', labelEn: '10K', titleSl: 'Teki na 10 km v Sloveniji 2027', titleEn: '10K races in Slovenia 2027', introSl: 'Prva desetka ali nov osebni cilj? Odkrijte dogodke z objavljeno razdaljo 10 km, na cesti ali v naravi.', introEn: 'Your first 10K or a new personal goal? Explore events with a listed 10 km race, on the road or out in nature.', heroPlace: 'Q3434276', guide: 'city-road', icon: '10K' },
  { key: 'half', sl: 'polmaratoni', en: 'half-marathons', labelSl: 'Polmaratoni', labelEn: 'Half marathon', titleSl: 'Polmaratoni v Sloveniji 2027', titleEn: 'Half marathons in Slovenia 2027', introSl: 'Od obale do mestnih ulic. Izberite cestni tek na polmaratonski razdalji (21–21,1 km) in preverite uradne podatke o progi.', introEn: 'From the coast to city streets. Find road races at half-marathon distance (21–21.1 km) and verify official course details.', heroPlace: 'Q15877', guide: 'coast-karst-vipava', icon: '21K' }
] as const;
export type RaceTheme = typeof RACE_THEMES[number];
export type ThemeLanguage = 'sl' | 'en';
export const themePath = (theme: RaceTheme, lang: ThemeLanguage) => lang === 'sl' ? `/teki/${theme.sl}/` : `/en/running-races/${theme.en}/`;
export const findRaceTheme = (key: string | null | undefined) => RACE_THEMES.find(theme => theme.key === key);
export const themeForPath = (path: string, lang: ThemeLanguage) => RACE_THEMES.find(theme => themePath(theme,lang) === path);
export const themeFinderPath = (theme: RaceTheme, lang: ThemeLanguage) => `${lang === 'en' ? '/en/find-races/' : '/iskalnik-tekov/'}?year=${THEME_YEAR}&theme=${theme.key}`;
export function themeMatchingDistances(value: string, theme: RaceTheme): number[] {
  const distances = parseRaceDistancesKm(value);
  return [...new Set(theme.key === '10k' ? distances.filter(km => km === 10) : theme.key === 'half' ? distances.filter(km => km >= 21 && km <= 21.1) : [])];
}
export const themeSitemapPaths = () => RACE_THEMES.flatMap(theme => [themePath(theme,'sl'),themePath(theme,'en')]);
export function matchesRaceTheme(event: Pick<PublicRaceEvent,'year'|'surface'|'distances'>, theme: RaceTheme) {
  if (event.year !== THEME_YEAR) return false;
  if (theme.key === 'calendar') return true;
  const surfaces = getRaceSurfaceCategories(event.surface);
  if (theme.key === 'trail' || theme.key === 'mountain' || theme.key === 'road') return surfaces.includes(theme.key);
  const distances = themeMatchingDistances(event.distances,theme);
  if (theme.key === '10k') return distances.length > 0;
  // The Master can round a road half marathon to 21 or 21.1 km. Trail 21 km is not presumed a half marathon.
  return surfaces.includes('road') && distances.length > 0;
}
export function selectRaceTheme<T extends Pick<PublicRaceEvent,'year'|'surface'|'distances'|'date'|'title'>>(events: readonly T[], theme: RaceTheme, today: string): T[] {
  return events.filter(event=>event.date >= today && matchesRaceTheme(event,theme)).sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title,'sl-SI'));
}
