import { getTodayIsoInLjubljana } from './utils-date.js';

// The 2026 Worker route is a permanent API contract, not the visitor's active year.
export const DEFAULT_PUBLIC_YEAR = '2026' as const;
export const SUPPORTED_PUBLIC_YEARS = ['2026', '2027'] as const;

export type PublicYear = (typeof SUPPORTED_PUBLIC_YEARS)[number];

export const isSupportedPublicYear = (year: string | null | undefined): year is PublicYear =>
  SUPPORTED_PUBLIC_YEARS.includes(year as PublicYear);

export const getCurrentPublicYear = (todayIso = getTodayIsoInLjubljana()): PublicYear =>
  todayIso >= '2027-01-01' ? '2027' : '2026';

export const normalizePublicYear = (year: string | null | undefined, todayIso?: string): PublicYear =>
  isSupportedPublicYear(year) ? year : getCurrentPublicYear(todayIso);

export const getPublicYearFromSearchParams = (searchParams: URLSearchParams, todayIso?: string): PublicYear =>
  normalizePublicYear(searchParams.get('year'), todayIso);

export const buildMasterApiPath = (year: PublicYear): string =>
  year === DEFAULT_PUBLIC_YEAR ? '/' : `/?year=${year}`;

export const isAdditionalDataEnabledForYear = (year: PublicYear): boolean =>
  SUPPORTED_PUBLIC_YEARS.includes(year);

export const isRecentUpdatesEnabledForYear = (year: PublicYear): boolean =>
  year === DEFAULT_PUBLIC_YEAR;
