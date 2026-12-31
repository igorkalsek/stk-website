import { appendStart, planGap, signature, type GapResult } from './plan-gap.js';
import { getRunnerAccount, getRunnerStorage, settleRunnerStorage } from './account/runner-storage.js';
import { getTodayIsoInLjubljana } from './utils-date.js';
import {
  mapPublicRaceEvent,
  toApiRecords,
  findAmbiguousRaceRows,
  type PublicRaceEvent,
} from './utils-event-detail.js';
import {
  attachAdditionalDataByMasterRow,
  fetchAdditionalEventData,
  type AdditionalEventData,
} from './utils-additional.js';
import { fetchPublicMaster } from './utils-public-master.js';
import { resolveSavedRaces, getSavedRaceDetailPath, type SavedRaceResolution } from './utils-my-races.js';
import { seasonDays } from './utils-season-planner.js';
import { dispatchSavedRacesChanged } from './saved-races-events.js';
import type { PublicYear } from './utils-public-year.js';

function pool(payload: unknown, additional: AdditionalEventData[], year: PublicYear) {
  const records = toApiRecords(payload);
  const duplicates = findAmbiguousRaceRows(records);
  const clean = records
    .map((r) => mapPublicRaceEvent(r, year))
    .filter((e): e is PublicRaceEvent => !!e && !duplicates.has(e.row));
  return attachAdditionalDataByMasterRow(clean, additional, year);
}

export function prepareGap(
  items: SavedRaceResolution[],
  payloads: Record<string, unknown>,
  adds: Partial<Record<PublicYear, AdditionalEventData[]>>,
  today: string,
) {
  const goal = items.find(
    (i) => i.savedRace.seasonGoal && i.savedRace.status !== 'completed' && i.savedRace.date > today,
  );
  if (!goal) return null;
  const year = goal.savedRace.year as PublicYear;
  const data = adds[year];
  if (
    !data ||
    items.some((i) => i.savedRace.year !== year && ['planning', 'registered'].includes(i.savedRace.status))
  )
    return null;
  const events = pool(payloads[year], data, year);
  const initial = planGap(items, events, today);
  return initial?.picks.length ? { year, initial, events, items, today } : null;
}

export function bindGap(
  root: HTMLElement,
  source: NonNullable<ReturnType<typeof prepareGap>>,
  lang: 'sl' | 'en',
  esc: (s: string) => string,
  refresh: (title: string) => void,
) {
  const { items, events, today, year, initial } = source;
  const saved = items.map((i) => i.savedRace);
  const en = lang === 'en';
  const date = (d: string) =>
    new Intl.DateTimeFormat(en ? 'en-GB' : 'sl-SI', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
      new Date(d),
    );
  const num = (n: number) => new Intl.NumberFormat(en ? 'en-GB' : 'sl-SI', { maximumFractionDigits: 3 }).format(n);
  const storage = getRunnerStorage(),
    context = getRunnerAccount().context;
  let gap = 28,
    skip: string[] = [],
    kids = false,
    index = 0,
    busy = false;
  const box = root.querySelector<HTMLElement>('[data-gap-box]')!;
  const calculate = () => planGap(items, events, today, gap, skip, kids);
  function paint(result: GapResult | null, focus = '') {
    const group = result?.picks[index],
      c = group?.[0],
      from = initial.from,
      to = initial.to;
    const line = (s: typeof from, label: string, active = false) =>
      `<li class="${active ? 'pg-middle' : ''}"><span><small>${label} · ${date(s.day)}</small><b>${esc(s.event.title)}</b>${s.event.place ? `<small>${esc(s.event.place)}</small>` : ''}</span><strong>${num(s.km)} km</strong><strong>${s.gain} m+</strong></li>`;
    box.innerHTML = `<div class="pg-filters"><label>${en ? 'Minimum gap between races' : 'Najmanjši razmik med teki'} <select data-gap-days>${[14, 28, 42].map((n) => `<option value="${n}" ${gap === n ? 'selected' : ''}>${n} ${en ? 'days' : 'dni'}</option>`).join('')}</select></label>
    <label><input data-gap-kids type="checkbox" ${kids ? 'checked' : ''}> ${en ? 'Events with kids’ races' : 'Prireditve z otroškimi teki'}</label></div>
    ${skip.length ? `<button data-restore>${en ? 'Reset dates' : 'Ponastavite termine'} · ${skip.map(date).join(', ')}</button>` : ''}
    ${
      c && group && result
        ? `<h3><a href="${esc(getSavedRaceDetailPath(c.event, lang))}">${esc(c.event.title)} ↗</a></h3>
      <ol>${line(from, en ? 'Start' : 'Izhodišče')}${line(c, en ? 'Option' : 'Predlog', true)}${line(to, en ? 'Goal' : 'Glavni tek')}</ol>
      <p>${en ? `After ${seasonDays(from.day, c.day)} days, with ${seasonDays(c.day, to.day)} days to your goal. Both distance and climb fall between your races.` : `Po ${seasonDays(from.day, c.day)} dneh, še ${seasonDays(c.day, to.day)} dni do cilja. Razdalja in vzpon sta med obema tekoma.`}</p>
      ${group.length > 1 ? `<label class="pg-wave">${en ? 'Choose your start' : 'Izberite štart'}<select data-wave><option value="">${en ? 'Choose a wave' : 'Izberite val'}</option>${group.map((s, i) => `<option value="${i}">${s.time} · ${esc((en && s.en) || s.name)}</option>`).join('')}</select></label>` : `<p><b>${c.time}</b> · ${esc((en && c.en) || c.name)}</p>`}
      <div class="pg-actions"><button data-add ${group.length > 1 ? 'disabled' : ''}>${en ? 'Add to plan' : 'Dodajte v načrt'}</button>
      ${result.picks.length > 1 ? `<button data-next>${en ? 'Another course' : 'Druga proga'} · ${index + 1}/${result.picks.length}</button>` : ''}
      <button data-skip>${en ? 'Skip this date' : 'Takrat ne morem'}</button></div>
      <small>${en ? 'Planning only. Check availability with the organiser.' : 'Shranitev ni prijava. Prosta mesta preverite pri organizatorju.'}</small>`
        : `<p role="status">${en ? 'No verified course fits these conditions. Your plan stays as it is.' : 'Ni preverjene proge za te pogoje. Načrt ostaja enak.'}</p>`
    }
      <p role="status" data-gap-feedback></p>`;
    const el = (s: string) => box.querySelector<HTMLElement>(s);
    const change = (selector: string, fn: () => void) => {
      const b = el(selector);
      if (b)
        b.onclick = () => {
          if (busy) return;
          fn();
          paint(calculate(), selector);
        };
    };
    el('[data-gap-days]')!.onchange = (e) => {
      gap = Number((e.target as HTMLSelectElement).value);
      index = 0;
      paint(calculate(), '[data-gap-days]');
    };
    el('[data-gap-kids]')!.onchange = () => {
      kids = !kids;
      index = 0;
      paint(calculate(), '[data-gap-kids]');
    };
    change('[data-restore]', () => {
      skip = [];
      index = 0;
    });
    if (focus) (el(focus) || el('[data-gap-days]'))?.focus({ preventScroll: true });
    if (!c || !group || !result) return;
    change('[data-next]', () => {
      index = (index + 1) % result.picks.length;
    });
    change('[data-skip]', () => {
      skip.push(c.day);
      index = 0;
    });
    const add = el('[data-add]') as HTMLButtonElement;
    const wave = el('[data-wave]') as HTMLSelectElement | null;
    if (wave)
      wave.onchange = () => {
        add.disabled = wave.value === '';
      };
    add.onclick = async () => {
      if (busy || wave?.value === '') return;
      const selected = group[Number(wave?.value ?? 0)];
      if (!selected) return;
      busy = true;
      const feedback = el('[data-gap-feedback]')!;
      feedback.textContent = en ? 'Checking the current programme…' : 'Preverjam aktualni program …';
      box.querySelectorAll('button,select,input').forEach((x) => x.setAttribute('disabled', ''));
      try {
        const [payload, additional] = await Promise.all([fetchPublicMaster(year), fetchAdditionalEventData(year)]);
        const current = planGap(
          resolveSavedRaces(saved, { [year]: payload }, today),
          pool(payload, additional, year),
          today,
          gap,
          skip,
          kids,
        );
        const chosen = current?.picks.flat().find((s) => signature(s) === signature(selected));
        if (
          !root.isConnected ||
          !current ||
          !chosen ||
          signature(current.from) !== signature(from) ||
          signature(current.to) !== signature(to) ||
          getTodayIsoInLjubljana() !== today ||
          getRunnerAccount().context !== context ||
          storage !== getRunnerStorage() ||
          getRunnerAccount().dirty ||
          getRunnerAccount().blocked ||
          !appendStart(storage, saved, chosen) ||
          !(await settleRunnerStorage())
        )
          throw Error();
        dispatchSavedRacesChanged();
        refresh(chosen.event.title);
      } catch {
        feedback.textContent = en
          ? 'Save unconfirmed. Refresh and check your plan.'
          : 'Shranitev ni potrjena. Osvežite stran in preverite načrt.';
      }
    };
  }
  root.ontoggle = () => {
    if (root.hasAttribute('open') && !box.childElementCount) paint(initial);
  };
  if (root.hasAttribute('open')) paint(initial);
}
