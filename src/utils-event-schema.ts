import type { AdditionalEventData } from './utils-additional.js';
import { safeHttpUrl, type PublicRaceEvent } from './utils-event-detail.js';
import type { OrganizerView } from './utils-race-detail-view.js';
import { getRegistrationFeeBounds } from './utils-registration-fees.js';

type SchemaEvent = PublicRaceEvent & { additionalData?: AdditionalEventData | null };

export const buildEventJsonLd = ({ event, shareUrl, description, country, organizer }: {
  event: SchemaEvent;
  shareUrl: string;
  description: string;
  country: string;
  organizer: OrganizerView | null;
}) => {
  const { registrationMinEur, registrationMaxEur, registrationDescription } = event.additionalData ?? {};
  const feeBounds = getRegistrationFeeBounds(registrationMinEur, registrationMaxEur, registrationDescription);
  const offerPrice = feeBounds.min !== null && feeBounds.min === feeBounds.max ? feeBounds.min : null;

  // The profile view suppresses repeated links for UI clarity. A confirmed
  // organizer's URL still belongs in Google's machine-readable event data.
  const organizerUrl = safeHttpUrl(event.additionalData?.organizerUrl ?? '') || safeHttpUrl(organizer?.url ?? '');

  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    startDate: event.date,
    endDate: event.date,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    eventStatus: 'https://schema.org/EventScheduled',
    ...(event.place ? {
      location: {
        '@type': 'Place',
        name: event.place,
        address: [event.place, event.region, country].filter(Boolean).join(', ')
      }
    } : {}),
    url: shareUrl,
    description,
    ...(organizer?.name ? {
      organizer: {
        '@type': 'Organization',
        name: organizer.name,
        ...(organizerUrl ? { url: organizerUrl } : {})
      }
    } : {}),
    // A known price is not proof that registration is open. Never invent an offer
    // URL from the notice or this STK profile, or advertise unverified InStock.
    ...(offerPrice !== null && event.registrationUrl ? {
      offers: {
        '@type': 'Offer',
        price: offerPrice,
        priceCurrency: 'EUR',
        url: event.registrationUrl
      }
    } : {})
  };
};
