type CardBookmark = {
  eventId: string;
  year: string | number;
  date: string;
  title: string;
  language: 'sl' | 'en';
};

const escapeAttribute = (value: string | number) => String(value).replace(/[&<>'"]/g, (char) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char] ?? char
);

export function renderCardBookmark({ eventId, year, date, title, language }: CardBookmark): string {
  const label = language === 'en' ? 'Save race' : 'Shrani tek';
  return `<button class="race-card-bookmark saved-race-button" type="button" data-saved-race-button data-saved-race-icon-only="true" data-event-id="${escapeAttribute(eventId)}" data-event-year="${escapeAttribute(year)}" data-event-date="${escapeAttribute(date)}" data-event-title="${escapeAttribute(title)}" data-language="${language}" aria-pressed="false" aria-label="${label}" title="${label}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"><path d="M6 4h12v16l-6-4-6 4V4Z"/></svg></button>`;
}
