// Bounded, edition-specific social preview pilot. Every snapshot field must still match
// the current public event before a preview can be published in page metadata.
export const PILOT_SOCIAL_PREVIEWS = [
  {
    year: '2026', row: '263', date: '2026-11-28', rawTitle: 'Zimski jamatlon',
    place: 'Trbovlje', region: 'Zasavska', imagePath: '/images/social-previews/2026-r000263-v1.jpg'
  },
  {
    year: '2026', row: '266', date: '2026-12-05', rawTitle: '25. Štanjelski tek',
    place: 'Štanjel', region: 'Obalno-kraška', imagePath: '/images/social-previews/2026-r000266-v1.jpg'
  },
  {
    year: '2027', row: '17', date: '2027-05-29', rawTitle: 'Kočevsko Outdoor Festival 2027',
    place: 'Kočevje', region: 'Jugovzhodna', imagePath: '/images/social-previews/2027-r000017-v1.jpg'
  },
  {
    year: '2027', row: '22', date: '2027-03-21', rawTitle: 'Mali kraški maraton 2027',
    place: 'Sežana', region: 'Obalno-kraška', imagePath: '/images/social-previews/2027-r000022-v1.jpg'
  }
];

/**
 * @param {{ year?: string | number, row?: string | number, date?: string,
 *   naziv_prireditve?: string, place?: string, region?: string } | null | undefined} event
 * @returns {string | null}
 */
export function selectRaceSocialPreview(event) {
  if (!event) return null;

  const preview = PILOT_SOCIAL_PREVIEWS.find((item) =>
    String(event.year) === item.year && String(event.row) === item.row &&
    event.date === item.date && event.naziv_prireditve === item.rawTitle &&
    event.place === item.place && event.region === item.region
  );

  return preview?.imagePath ?? null;
}
