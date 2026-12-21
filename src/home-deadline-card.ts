type Language = 'sl' | 'en';
export type HomeDeadlineKind = 'early' | 'registration' | 'online';

const copy = {
  sl: { early: 'Ceneje do', registration: 'Prijave do', online: 'Spletne prijave do', raceDay: 'Prijava na dan teka' },
  en: { early: 'Lower fee until', registration: 'Register by', online: 'Online entries until', raceDay: 'Race-day registration' }
};

export function renderHomeDeadlineCard(
  language: Language,
  item: { title: string; href: string; date: string; displayDate: string; kind: HomeDeadlineKind; price: string },
  escape: (value: string) => string
) {
  const { kind } = item;
  const labels = copy[language];
  const icon = kind === 'early'
    ? '<path d="M3 3h7l7 7-7 7-7-7z"/><circle cx="7" cy="7" r=".75"/>'
    : '<circle cx="10" cy="10" r="7"/><path d="M10 6v4l3 2"/>';
  return `<li class="registration-deadlines-item" data-deadline-kind="${kind}">
    <div class="registration-deadlines-when">
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>
      <span>${labels[kind]}</span>
      <time datetime="${escape(item.date)}">${escape(item.displayDate)}</time>
    </div>
    <a class="registration-deadlines-race" href="${escape(item.href)}">${escape(item.title)}</a>
    ${item.price ? `<span class="registration-deadlines-price">${escape(item.price)}</span>` : ''}
    ${kind === 'online' ? `<span class="registration-deadlines-race-day">${labels.raceDay}</span>` : ''}
  </li>`;
}
