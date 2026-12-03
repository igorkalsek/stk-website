import { resolve } from 'node:path';
import sharp from 'sharp';
import placeAiCatalogue from './data/place-ai-pilot.json';
import placeAiEditionBindings from './data/place-ai-edition-bindings.json';
import { NEARBY_EDITION_BINDINGS } from './data/nearby-geography';
import { NEARBY_EDITION_LOCATIONS } from './finder/nearby-production-index';
import { renderRaceSocialPreview, socialPreviewFileName, SOCIAL_PREVIEW_DIRECTORY } from './render-race-social-preview.mjs';
import { getTodayIsoInLjubljana } from './utils-date';
import { getPublicYearData } from './utils-build-data';
import { findAmbiguousRaceRows, type PublicRaceEvent } from './utils-event-detail';
import { selectRacePlaceAi } from './utils-place-photo';
import { SUPPORTED_PUBLIC_YEARS } from './utils-public-year';

const assetFile = (src: string) => resolve('public', `.${src}`);
type Preview = { file: string; jpeg: Buffer };
const editionKey = ({ year, row }: PublicRaceEvent) => `${year}/${row}`;
let previews: Promise<Map<string, Preview>> | undefined;

async function buildPreviews() {
  const started = performance.now();
  const today = getTodayIsoInLjubljana();
  const yearData = await Promise.all(SUPPORTED_PUBLIC_YEARS.map((year) => getPublicYearData(year)));
  const races = yearData.flatMap(({ events }) => {
    const ambiguous = findAmbiguousRaceRows(events);
    return events.filter((event) => event.date >= today && !ambiguous.has(event.row));
  });

  const result = new Map<string, Preview>();
  const logo = await sharp(assetFile('/stk-logo.jpeg')).resize(105, 70).png().toBuffer();

  // Limit concurrent Sharp jobs and share the rendered bytes between both locales and the static image route.
  const queue = races.values();
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (const event of queue) {
      const match = selectRacePlaceAi({
        year: event.year, row: event.row, date: event.date, rawTitle: event.naziv_prireditve,
        place: event.place, region: event.region
      }, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS, placeAiCatalogue.entries, 'sl', placeAiEditionBindings.entries);

      // Reject malformed dates before Intl formatting (including JS date rollover).
      const date = new Date(`${event.date}T00:00:00Z`);
      if (!match || !event.place || !event.date.startsWith(`${event.year}-`) ||
          Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== event.date) continue;
      try {
        const jpeg = await renderRaceSocialPreview({
          photoFile: assetFile(match.image.src), logo, title: event.title, date: event.date, place: event.place
        });
        result.set(editionKey(event), { file: socialPreviewFileName(jpeg), jpeg });
      } catch (error) {
        console.warn(`[race-social-preview] ${editionKey(event)} uses the STK logo: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }));
  console.info(`[race-social-preview] ${result.size}/${races.length} images in ${Math.round(performance.now() - started)} ms.`);
  return result;
}

export const getRaceSocialPreviews = () => previews ??= buildPreviews();

export async function getRaceSocialPreviewPath(event: PublicRaceEvent) {
  const preview = (await getRaceSocialPreviews()).get(editionKey(event));
  return preview ? `${SOCIAL_PREVIEW_DIRECTORY}${preview.file}` : undefined;
}
