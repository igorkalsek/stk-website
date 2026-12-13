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
} & (
  | { kind: 'points'; starts: readonly (StartLabel & { latitude: number; longitude: number })[] }
  | {
      kind: 'roadbook';
      noteSl: string;
      noteEn: string;
      starts: readonly (StartLabel & { page: number })[];
    }
);

type StartLabel = { role: string; labelSl: string; labelEn: string };

export const EDITION_MULTI_START_MAP: readonly EditionMultiStartMapEntry[] = [
  {
    year: '2027',
    masterRow: 22,
    kind: 'points',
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
  },
  {
    year: '2027',
    masterRow: 87,
    kind: 'roadbook',
    expectedDate: '2027-01-09',
    expectedTitle: 'Tek z Burjo 2027',
    expectedPlace: 'Tržaški zaliv (IT/SI)',
    expectedRegion: 'Obalno-kraška',
    // https://www.s1trail.com/en/programma/ — p. 9 marks the start with a star, bib collection with S.
    sourceUrl: 'https://www.s1trail.com/wp-content/uploads/2026/12/roadbook-corsa-della-bora-2027-en.pdf',
    sourceCheckedOn: '2026-12-13',
    noteSl: 'Karti v organizatorjevem vodniku (PDF). Zvezda na strani 9 označuje sobotni štart. Nedeljska štarta sta na strani 13.',
    noteEn: 'Maps in the organiser’s roadbook (PDF). A star on page 9 marks Saturday’s start. Both Sunday start areas are on page 13.',
    starts: [
      {
        role: 'saturday_start',
        page: 9,
        labelSl: 'Sobota (oba ultra teka) · Piazza della Borsa, Trst',
        labelEn: 'Saturday (both ultras) · Piazza della Borsa, Trieste'
      },
      {
        role: 'sunday_start',
        page: 13,
        labelSl: 'Nedelja · Bora Village, PortoPiccolo',
        labelEn: 'Sunday · Bora Village, PortoPiccolo'
      }
    ]
  }
];
