import type { PublicRaceEvent } from './utils-event-detail';
import { selectRacePlaceAi } from './utils-place-photo';
import { NEARBY_EDITION_BINDINGS } from './data/nearby-geography';
import { NEARBY_EDITION_LOCATIONS } from './finder/nearby-production-index';
import placeAiPilot from './data/place-ai-pilot.json';
import placeAiEditionBindings from './data/place-ai-edition-bindings.json';

export const runSloveniaImage = (event: PublicRaceEvent) => selectRacePlaceAi({
  year: event.year, row: event.row, date: event.date, rawTitle: event.naziv_prireditve,
  place: event.place, region: event.region
}, NEARBY_EDITION_BINDINGS, NEARBY_EDITION_LOCATIONS, placeAiPilot.entries, 'en', placeAiEditionBindings.entries)?.image ?? null;
