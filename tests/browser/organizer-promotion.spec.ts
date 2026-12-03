import { expect, test } from '@playwright/test';

const locales = {
  sl: {
    routes: ['/za-organizatorje/', '/za-organizatorje/termini-2027/', '/dodaj-ali-popravi-tek/'],
    labels: ['Naziv teka:', 'Leto:', 'Povezava do STK profila:', 'Sporočilo:']
  },
  en: {
    routes: ['/en/for-organizers/', '/en/for-organizers/2027-race-dates/', '/en/add-or-correct-race/'],
    labels: ['Race name:', 'Year:', 'Link to your STK profile:', 'Message:']
  }
};

for (const [lang, { routes, labels }] of Object.entries(locales)) {
  for (const width of [390, 768, 1440]) {
    test(`organiser workflow and promotion ${lang} ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.route('https://script.google.com/**', route => route.fulfill({ status: 204 }));
      const dimensions: number[][][] = [];
      for (const [index, path] of routes.entries()) {
        await page.goto(path);
        await page.evaluate(() => document.fonts.ready);
        const workflow = page.locator('.organizer-workflow');
        await expect(workflow.locator('li')).toHaveCount(3);
        await expect(workflow.locator('[aria-current="step"]')).toHaveCount(index ? 1 : 0);
        await expect(workflow.locator('a[data-organizer-action][data-organizer-placement="workflow"]')).toHaveCount(index ? 2 : 3);
        if (index) {
          const active = workflow.locator('li').nth(index - 1).locator('[aria-current="step"]');
          await expect(active).toBeVisible();
          await expect(active).not.toHaveAttribute('href');
          await expect(active).not.toHaveAttribute('data-organizer-action');
        }
        dimensions.push(await workflow.locator('li').evaluateAll(cards => cards.map(card => {
          const { width, height } = card.getBoundingClientRect();
          return [width, height];
        })));
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
      expect(dimensions[1]).toEqual(dimensions[0]);
      expect(dimensions[2]).toEqual(dimensions[0]);

      await page.goto(routes[0] + '#promotion');
      const section = page.locator('#promotion');
      if (width === 390) {
        const overlap = await section.locator('.organizer-promo-metrics li').evaluateAll(metrics =>
          metrics.some(metric => metric.querySelector('strong')!.getBoundingClientRect().right >
            metric.querySelector('span')!.getBoundingClientRect().left));
        expect(overlap).toBe(false);
      }
      const details = section.locator('details');
      const summary = details.locator('summary');
      await expect(details).not.toHaveAttribute('open');
      await expect(details.getByText('Google Search Console, Buffer', { exact: false })).toBeHidden();
      await summary.focus();
      await page.keyboard.press('Enter');
      await expect(details).toHaveAttribute('open', '');
      await expect(details.getByText('Google Search Console, Buffer', { exact: false })).toBeVisible();
      await page.keyboard.press('Space');
      await expect(details).not.toHaveAttribute('open');
      await page.keyboard.press('Tab');
      const collaboration = section.locator('.organizer-promo-collaboration a');
      await expect(collaboration).toBeFocused();
      await expect(collaboration).toHaveText(lang === 'en' ? "Let's collaborate" : 'Zanima me sodelovanje');
      await expect(section.locator('.organizer-promo-collaboration p')).toContainText(lang === 'en'
        ? 'Participating organisers may receive a free homepage feature for up to seven days.'
        : 'Sodelujočim organizatorjem lahko ponudimo tudi brezplačno izpostavitev na naslovnici do 7 dni.');
      await expect(section.locator('.organizer-coming-soon')).toHaveText(lang === 'en' ? 'IN PLANNING' : 'V PRIPRAVI');
      const email = new URL((await collaboration.getAttribute('href'))!);
      expect(email.pathname).toBe('tekaski.koledar@gmail.com');
      expect(email.searchParams.get('subject')).toBe('STK – Skupaj za več teka');
      expect(email.searchParams.get('body')?.trimEnd().split('\r\n')).toEqual(labels);
      const sponsor = section.locator('.organizer-promo-option:not(.organizer-promo-collaboration) a');
      await page.keyboard.press('Tab');
      await expect(sponsor).toBeFocused();
      await expect(sponsor).toHaveAttribute('href', /^mailto:tekaski\.koledar@gmail\.com\?subject=/);
      for (const link of [collaboration, sponsor]) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await sponsor.evaluate(link => getComputedStyle(link).outlineStyle)).toBe('solid');

      const contrasts = await section.evaluate(root => {
        const rgba = (color: string) => color.match(/[\d.]+/g)!.map(Number);
        const luminance = (channels: number[]) => channels.slice(0, 3).map(n => {
          const value = n / 255;
          return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
        }).reduce((sum, channel, i) => sum + channel * [.2126, .7152, .0722][i], 0);
        return [...root.querySelectorAll('h2, h3, summary, .organizer-promo-metrics span, .organizer-promo-option p, .organizer-promo-option a')].map(element => {
          const layers: number[][] = [];
          for (let node: Element | null = element; node && node !== root; node = node.parentElement) {
            layers.unshift(rgba(getComputedStyle(node).backgroundColor));
          }
          const bg = layers.reduce((base, [r, g, b, alpha = 1]) =>
            [r, g, b].map((value, i) => value * alpha + base[i] * (1 - alpha)), [255, 255, 255]);
          const values = [luminance(bg), luminance(rgba(getComputedStyle(element).color))];
          return (Math.max(...values) + .05) / (Math.min(...values) + .05);
        });
      });
      for (const ratio of contrasts) expect(ratio).toBeGreaterThanOrEqual(4.5);
    });
  }
}
