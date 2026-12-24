import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-22T12:00:00Z'));
  await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
});

const api = 'https://stk-master-api.igor-kalsek.workers.dev';
const race = (overrides = {}) => ({ datum: '2027-02-10', naziv_prireditve: 'Tek', status_dogodka: 'potrjeno', vidno_v_javnem_koledarju: 'DA', ...overrides });

for (const lang of ['sl', 'en']) {
  for (const width of [320, 390, 641, 768, 1440, 1920]) {
    test(`${lang} yearly stats preserve 2026, links and accessible layout at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      let yearRequests = 0;
      let statsRequests = 0;
      let groupRequests = 0;
      await page.route(`${api}/**`, async (route) => {
        const url = new URL(route.request().url());
        if (url.pathname === '/' && url.searchParams.get('year') === '2027') {
          yearRequests++;
          // Keep the Master read pending until both homepage modules have started.
          await page.waitForLoadState('domcontentloaded');
          return route.fulfill({ json: { data: [race({ opombe_javne: 'Družinska prijava s popustom' }), race({ naziv_prireditve: 'Otroški tek', razdalje_km: '1' }), race({ opombe_javne: 'Otroški teki 200 m' }), race({ opombe_javne: 'Brezplačna prijava. Tek samo za polnoletne osebe (18+).' }), race({ status_dogodka: 'neuradno', opombe_javne: 'Družinam prijazno' }), race({ vidno_v_javnem_koledarju: 'NE' })] } });
        }
        if (url.pathname === '/stats') { statsRequests++; return route.fulfill({ json: { stats: { confirmed_public_events_total: 281, family_friendly_total: 138 } } }); }
        if (url.pathname === '/group-runs') { groupRequests++; return route.fulfill({ json: { row_count: 22 } }); }
        return route.fulfill({ json: { data: [] } });
      });
      await page.route('**/api/interest-preview*', (route) => route.fulfill({ json: { ok: true, type: 'interest_preview', items: [] } }));
      await page.goto(lang === 'sl' ? '/' : '/en/');
      const strip = page.locator('.home-stats-strip');
      const current = strip.locator('[data-home-stat-panel="2026"]');
      const future = strip.locator('[data-home-stat-panel="2027"]');
      const year26 = strip.getByRole('button', { name: '2026', exact: true });
      const year27 = strip.getByRole('button', { name: '2027', exact: true });
      await expect(current.locator('[data-stat]')).toHaveText(['281', '138']);
      await expect(page.locator('[data-my-stk-global-stats] [data-stat]')).toHaveText(['281', '138', '22']);
      await expect(future.locator('[data-year-stat]')).toHaveText(['4', '2']);
      await expect(strip.locator('.home-hero-metric svg')).toHaveCount(4);
      await expect(current).toBeHidden();
      await expect(future).toBeVisible();
      await expect(year27).toHaveAttribute('aria-pressed', 'true');
      await expect(future).toContainText(lang === 'sl' ? 'Družinam prijazni teki' : 'Family-friendly races');
      await expect(strip.locator('[data-stat="group_runs_total"]')).toHaveCount(0);
      const finder = lang === 'sl' ? '/iskalnik-tekov/' : '/en/find-races/';
      const family = lang === 'sl' ? '/druzinam-prijazni-teki/' : '/en/family-friendly-races/';
      const groups = lang === 'sl' ? '/skupinski-teki/' : '/en/group-runs/';
      await expect(page.locator(`.feature-discovery a[href="${groups}"]`)).toBeVisible();
      for (const [year, panel] of [['2026', current], ['2027', future]] as const) {
        expect(await panel.locator('.home-hero-metric').evaluateAll(links => links.map(link => link.getAttribute('href')))).toEqual([
          `${finder}?year=${year}`, `${family}?year=${year}`
        ]);
      }
      // Count initial reads before keyboard focus can legitimately refresh DEV-037.
      expect([yearRequests, statsRequests, groupRequests]).toEqual([1, 1, 1]);
      await year26.focus();
      await page.keyboard.press('Space');
      await expect(current).toBeVisible();
      await expect(future).toBeHidden();
      await expect(year26).toHaveAttribute('aria-pressed', 'true');
      await year27.click();
      await expect(future).toBeVisible();
      await expect(current).toBeHidden();
      await expect(year27).toHaveAttribute('aria-pressed', 'true');

      const link = future.locator('.home-hero-metric-confirmed');
      await year27.focus();
      await page.keyboard.press('Tab');
      await expect(link).toBeFocused();
      expect(await link.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none');
      const hero = page.locator('.home-hero-main .panorama img[fetchpriority="high"]');
      await expect(hero).toBeVisible();
      await expect(hero).toHaveAttribute('fetchpriority', 'high');
      const note = page.locator('.home-place-ai-note');
      await expect(note).toHaveCount(1);
      const overlaps = await strip.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        const parts = [...element.querySelectorAll('button, article:not([hidden]) a')];
        const problems: string[] = [];
        for (const [index, part] of parts.entries()) {
          const rect = part.getBoundingClientRect();
          if (rect.left < bounds.left || rect.right > bounds.right || rect.top < bounds.top || rect.bottom > bounds.bottom) problems.push('outside strip');
          if (rect.width < 44 || rect.height < 44) problems.push('tap target < 44px');
          for (const other of parts.slice(index + 1)) {
            const b = other.getBoundingClientRect();
            if (rect.left < b.right - 0.5 && b.left < rect.right - 0.5 && rect.top < b.bottom - 0.5 && b.top < rect.bottom - 0.5) problems.push('inner overlap');
          }
        }
        const shell = element.parentElement!.getBoundingClientRect();
        if (Math.abs(bounds.x - shell.x) > 2 || Math.abs(bounds.right - shell.right) > 2 || Math.abs(bounds.bottom - shell.bottom) > 2) problems.push('strip not attached to hero');
        if (document.querySelector('.home-place-ai-note')!.getBoundingClientRect().top < bounds.bottom) problems.push('note precedes strip');
        return problems;
      });
      expect(overlaps).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({ path: `/tmp/stk-home-${lang}-${width}.png`, fullPage: false });
    });
  }
  for (const state of ['empty', 'missing', 'http-error', 'network-error', 'invalid-json', 'current-unavailable']) {
    test(`${lang} yearly stats show neutral values for ${state}`, async ({ page }) => {
      await page.route(`${api}/**`, (route) => {
        const url = new URL(route.request().url());
        if (url.pathname === '/' && url.searchParams.get('year') === '2027') {
          if (state === 'http-error') return route.fulfill({ status: 503, body: '' });
          if (state === 'network-error') return route.abort();
          if (state === 'invalid-json') return route.fulfill({ body: '{', contentType: 'application/json' });
          return route.fulfill({ json: state === 'empty' ? { data: [] } : state === 'current-unavailable' ? { data: [race()] } : {} });
        }
        if (state === 'current-unavailable') return route.fulfill({ status: 503 });
        if (url.pathname === '/stats') return route.fulfill({ json: { stats: { confirmed_public_events_total: 281, family_friendly_total: 138 } } });
        if (url.pathname === '/group-runs') return route.fulfill({ json: { row_count: 22 } });
        return route.fulfill({ json: { data: [] } });
      });
      await page.goto(lang === 'sl' ? '/' : '/en/');
      const missing = lang === 'sl' ? 'Ni podatka' : 'Not available';
      await expect(page.locator('[data-year-stat]')).toHaveText(state === 'current-unavailable' ? ['1', '0'] : [missing, missing]);
      await expect(page.locator('.home-stats-strip [data-stat]')).toHaveText(state === 'current-unavailable' ? Array(2).fill(lang === 'sl' ? 'Ni podatka' : 'No data') : ['281', '138']);
    });
  }
}
