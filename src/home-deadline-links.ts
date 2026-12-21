type Language = 'sl' | 'en';

/** The finder is scoped to one edition year. Show every represented season. */
export function renderHomeDeadlineLinks(container: HTMLElement, eventYears: string[], language: Language) {
  const links = [...new Set(eventYears.filter(year => year === '2026' || year === '2027'))].map(year => {
    const link = document.createElement('a');
    link.className = 'registration-deadlines-cta';
    const finder = language === 'sl' ? '/iskalnik-tekov/' : '/en/find-races/';
    link.href = `${finder}?year=${year}&deadline=upcoming&sort=registration-deadline`;
    link.textContent = language === 'sl'
      ? `Vsi prijavni roki · ${year}`
      : `All registration deadlines · ${year}`;
    return link;
  });
  container.replaceChildren(...links);
}
