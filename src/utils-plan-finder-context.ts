import { guidedMyRaces } from './utils-guided-my-races.js';

export function planFinderYear(search: string): string | null {
  const params = new URLSearchParams(search);
  const year = params.get('from_plan');
  return guidedMyRaces(search) && year && /^202[67]$/.test(year) ? year : null;
}

export function planFinderReturn(language: 'sl' | 'en', year: string) {
  return (language === 'en' ? '/en/my-races/' : '/moji-teki/') + '?year=' + year + '&guided=1';
}

export function keepPlanFinderContext(href: string, search: string, origin: string) {
  const year = planFinderYear(search);
  const params=new URLSearchParams(search),season=guidedMyRaces(search)?params.get('from_season'):null;
  const validSeason=season&&/^202[67]$/.test(season)?season:null;
  if (!year&&!validSeason) return href;
  const url = new URL(href, origin);
  if (url.origin !== origin) return href;
  url.searchParams.set('guided', '1');
  if(year)url.searchParams.set('from_plan',year);
  else if(validSeason)url.searchParams.set('from_season',validSeason);
  return url.pathname + url.search + url.hash;
}
