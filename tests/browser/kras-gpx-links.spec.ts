import { openProfileGroup } from './profile-disclosure-helpers';
import { test, expect } from '@playwright/test';

const tracks = [
  {
    route: 'Kras Trail 29 km',
    target: 'https://drive.google.com/uc?export=download&id=1t7dcbaf6CQisjbidEMZfQmNzxzU5GM1b',
    source: 'https://krastrail.si/razdalje/srednja-razdalja-trail-29-km/'
  },
  {
    route: 'Kras Trail 52 km',
    target: 'https://drive.google.com/uc?export=download&id=10eXZnouTvpFT1Kr-AjYeORiJhrC5IIZ0',
    source: 'https://krastrail.si/razdalje/dolga-razdalja-trail-52-km/'
  }
];

for (const language of ['sl', 'en'] as const) {
  for (const width of [390, 1440]) {
    test(`Kras Trail 2027 GPX links and disclaimer: ${language} ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.route('**/*', route => {
        const request = route.request();
        const url = new URL(request.url());
        if (!['GET', 'HEAD'].includes(request.method())) return route.abort();
        return url.hostname === '127.0.0.1' ? route.continue() : route.abort();
      });
      const prefix = language === 'sl' ? '/tek' : '/en/races';
      await page.goto(`${prefix}/2027/r000012-kras-trail-2027/`);
    await openProfileGroup(page, 'smart-plan');

      const section = page.locator('[data-gpx-section]');
      await expect(section).toBeVisible();
      await expect(section.locator('li')).toHaveCount(2);
      await expect(section.locator('li strong')).toHaveText(tracks.map(track => track.route));
      await expect(section.locator('.gpx-meta')).toContainText(language === 'sl' ? ['GPX-sled z oznako 2027', 'GPX-sled z oznako 2027'] : ['GPX track labelled 2027', 'GPX track labelled 2027']);

      const downloadLinks = section.locator('[data-analytics-link-type="gpx"]');
      await expect(downloadLinks).toHaveCount(2);
      for (let index = 0; index < tracks.length; index++) {
        const link = downloadLinks.nth(index);
        await expect(link).toHaveAttribute('href', tracks[index].target);
        await expect(link).toHaveAttribute('target', '_blank');
        await expect(link).toHaveAttribute('rel', /noopener noreferrer/);
        await expect(link).toHaveAttribute('data-stk-event-id', 'R000012');
        await expect(link).toHaveAttribute('data-stk-event-year', '2027');
        await expect(link).toHaveAttribute('data-stk-event-date', '2027-03-27');
        await expect(link).toHaveAttribute('data-analytics-placement', 'race_detail');
        await expect(link).toHaveText(language === 'sl' ? 'Odpri GPX' : 'Open GPX');
        const source = section.locator('li').nth(index).getByRole('link', { name: `${language === 'sl' ? 'Vir organizatorja' : 'Organizer source'}: ${tracks[index].route}` });
        await expect(source).toHaveAttribute('href', tracks[index].source);
        const box = await link.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }
      await expect(section.locator('.gpx-warning')).toContainText(language === 'sl' ? 'GPX-sledi za trenutno izvedbo niso potrjene' : 'GPX tracks are not confirmed for this edition');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }
}
