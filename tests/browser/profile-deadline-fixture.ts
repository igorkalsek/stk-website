import { expect, type Page } from '@playwright/test';

/** Keep UI timing/layout regressions independent from a changing real calendar. */
export async function syntheticNewYearEarlyDeadline(page: Page, language: 'sl' | 'en') {
    // The real catalogue changes over time (including early deadlines). Test
    // the same real profile UI with a synthetic New Year boundary, not a
    // stale assertion that this organizer still advertises 31 December.
    await page.route('**/r000044-najnaj21-2027/', async route => {
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      const html = await response.text();
      const early = html.match(/(<span class="registration-deadline-absolute">)[^<]*(<\/span>\s*<span[^>]*data-deadline-kind="early" data-deadline-date=")(\d{4}-\d{2}-\d{2})(")/);
      expect(early, 'Current profile contains a real early-deadline component').not.toBeNull();
      const previous = early![3], next = new Date(Date.parse(previous + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
      const synthetic = html.replace(early![0], early![1] + (language === 'sl' ? '31. december 2026' : '31 December 2026') + early![2] + '2026-12-31' + early![4])
        .split(previous.replace(/-/g, '')).join('20261231').split(next.replace(/-/g, '')).join('20270101')
        .split(previous).join('2026-12-31').split(next).join('2027-01-01');
      await route.fulfill({ response, body: synthetic });
    });

}
