import { buildRegistrationDeadlineViews, formatRegistrationDeadlineRelative, formatRegistrationDeadlineRelativeCompact, getRegistrationDeadlineCssState } from './utils-registration-deadlines.js';
import { getVerifiedProfileDeadline } from './profile-deadline-v2.js';
import { getTodayIsoInLjubljana, millisecondsToNextLjubljanaDay } from './utils-date.js';

export const initRegistrationDeadlineCountdowns = (root: ParentNode = document) => {
  const deadlines = [...root.querySelectorAll<HTMLElement>('[data-registration-deadline]')].map(element => {
    const detail = element.closest<HTMLElement>('.registration-deadline-detail');
    const label = detail?.querySelector('[data-registration-deadline-label]') ?? detail?.querySelector('dt');
    return { element, detail, label, labelText: label?.textContent };
  });
  if (!deadlines.length) return;

  let payload: unknown;
  const render = () => {
    const todayIso = getTodayIsoInLjubljana();
    for (const { element, detail, label, labelText } of deadlines) {
      const { deadlineKind: kind, deadlineDate, deadlineEdition, eventDate } = element.dataset;
      if ((kind !== 'early' && kind !== 'registration') || !deadlineDate) continue;
      const [view] = buildRegistrationDeadlineViews({
        todayIso, eventDate,
        registrationDeadline: kind === 'registration' ? deadlineDate : undefined,
        earlyRegistrationDeadline: kind === 'early' ? deadlineDate : undefined
      });
      if (!view) continue;
      const language = element.dataset.language === 'en' ? 'en' : 'sl';
      const verified = getVerifiedProfileDeadline(payload, deadlineEdition || '', deadlineDate, todayIso, language);
      const format = element.dataset.deadlineCompact === 'true' ? formatRegistrationDeadlineRelativeCompact : formatRegistrationDeadlineRelative;
      element.textContent = verified?.relative ?? format(view, language);
      element.dataset.registrationDeadlineInitialized = 'true';
      for (const target of [element, detail]) {
        target?.classList.remove('deadline-future', 'deadline-soon', 'deadline-today', 'deadline-past');
        target?.classList.add(getRegistrationDeadlineCssState(view));
      }
      const menu = detail?.querySelector<HTMLDetailsElement>('[data-registration-deadline-calendar]');
      if (menu) {
        menu.hidden = view.state === 'past';
        if (menu.hidden) menu.open = false;
      }
      if (!deadlineEdition) continue;
      if (label) label.textContent = verified?.label ?? labelText ?? '';
      element.parentElement?.querySelector('[data-deadline-v2-source]')?.remove();
      if (verified) {
        element.dataset.deadlineV2Id = verified.deadlineId;
        const link = document.createElement('a');
        link.href = verified.source;
        link.textContent = language === 'sl' ? 'Uradno dokazilo' : 'Official source';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.dataset.deadlineV2Source = 'true';
        element.after(link);
      } else {
        delete element.dataset.deadlineV2Id;
      }
    }
  };

  // All deadlines follow Ljubljana time, even without the optional v2 response.
  render();
  const scheduleMidnight = () => {
    window.setTimeout(() => { render(); scheduleMidnight(); }, millisecondsToNextLjubljanaDay());
  };
  scheduleMidnight();
  document.addEventListener('visibilitychange', render);
  window.addEventListener('pageshow', render);

  const pilot = deadlines.find(({ element }) => element.dataset.deadlineEdition);
  const eventDate = pilot?.element.dataset.eventDate;
  const today = getTodayIsoInLjubljana();
  if (!eventDate || eventDate < today || !eventDate.startsWith('2026-')) return;
  void loadVerifiedDeadlines(today, eventDate).then(response => {
    if (response) {
      payload = response;
      render();
    }
  });
};

const loadVerifiedDeadlines = async (today: string, eventDate: string): Promise<unknown> => {
  try {
    const query = new URLSearchParams({ contract: '2', year: '2026', from: today, to: eventDate, limit: '100' });
    const response = await fetch(`https://stk-master-api.igor-kalsek.workers.dev/deadlines?${query}`, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
    if (!response.ok) return;
    return await response.json();
  } catch { return; }
};
