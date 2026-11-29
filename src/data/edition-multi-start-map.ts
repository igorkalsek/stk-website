/**
 * Small, edition-bound profile-link pilot. These points come from the
 * organiser's venue map, not the DEV-056 nearby-distance index or a GPX file.
 * Never carry them into another edition without fresh source verification.
 */
export type EditionMultiStartMapEntry = {
  year: string;
  masterRow: number;
  expectedDate: string;
  expectedTitle: string;
  expectedPlace: string;
  expectedRegion: string;
  sourceUrl: string;
  sourceCheckedOn: string;
  starts: readonly {
    role: string;
    latitude: number;
    longitude: number;
    labelSl: string;
    labelEn: string;
  }[];
};

export const EDITION_MULTI_START_MAP: readonly EditionMultiStartMapEntry[] = [
  {
    year: '2027',
    masterRow: 22,
    expectedDate: '2027-03-21',
    expectedTitle: 'Mali kraški maraton 2027',
    expectedPlace: 'Sežana',
    expectedRegion: 'Obalno-kraška',
    sourceUrl: 'https://www.kraskimaraton.si/prizorisce/',
    sourceCheckedOn: '2026-11-28',
    starts: [
      {
        role: 'adult_start',
        latitude: 45.7061058,
        longitude: 13.8700391,
        labelSl: 'Štart odraslih tekov',
        labelEn: 'Adult races start'
      },
      {
        role: 'youth_start',
        latitude: 45.7060532,
        longitude: 13.8694383,
        labelSl: 'Štart otroških tekov',
        labelEn: "Children's races start"
      }
    ]
  }
];
