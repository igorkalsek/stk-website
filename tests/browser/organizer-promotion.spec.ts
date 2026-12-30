import { expect, test } from '@playwright/test';

const locales = {
  sl: {
    routes: ['/za-organizatorje/', '/za-organizatorje/termini-2027/', '/dodaj-ali-popravi-tek/'],
    finder: '/iskalnik-tekov/',
    labels: ['Naziv teka:', 'Leto:', 'Povezava do STK profila:', 'Povezava do javne objave, strani ali razpisa:', 'Sporočilo:']
  },
  en: {
    routes: ['/en/for-organizers/', '/en/for-organizers/2027-race-dates/', '/en/add-or-correct-race/'],
    finder: '/en/find-races/',
    labels: ['Race name:', 'Year:', 'Link to your STK profile:', 'Link to the public post, page or race information:', 'Message:']
  }
};

for (const [lang, { routes, finder, labels }] of Object.entries(locales)) {
  for (const width of [320, 390, 768, 960, 1440]) {
    test(`organiser workflow and promotion ${lang} ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.route('https://script.google.com/**', route => route.fulfill({ status: 204 }));
      const dimensions: number[][][] = [];
      for (const [index, path] of routes.entries()) {
        await page.goto(path);
        await page.evaluate(() => document.fonts.ready);
        if (index === 0) { await expect(page.locator('.organizer-action-grid .organizer-task')).toHaveCount(3); dimensions.push([]); continue; }
        const workflow = page.locator('.organizer-workflow');
        await expect(workflow.locator('li')).toHaveCount(3);
        await expect(workflow.locator('[aria-current="step"]')).toHaveCount(index ? 1 : 0);
        const workflowLinks = workflow.locator('a[data-organizer-action][data-organizer-placement="workflow"]');
        const stepLinks = [routes[1], routes[2], routes[0] + '#promotion'].filter((_, step) => step !== index - 1);
        await expect(workflowLinks).toHaveCount(stepLinks.length);
        for (const [step, href] of stepLinks.entries()) await expect(workflowLinks.nth(step)).toHaveAttribute('href', href);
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
      // Planner and form keep their shared layout. The overview intentionally
      // uses different labels and its own visual treatment for the same links.
      expect(dimensions[2]).toEqual(dimensions[1]);

      await page.goto(routes[0] + '#promotion');
      const profile = page.locator('.organizer-hero-benefits');
      await expect(profile.getByRole('link')).toHaveCount(0);
      await expect(profile.locator('li svg')).toHaveCount(3);
      const hero = page.locator('.organizer-hero-actions');
      const primary = hero.getByRole('link', { name: lang === 'en' ? 'Add a new race' : 'Dodajte nov tek' });
      await expect(primary).toHaveAttribute('href', `${routes[2]}?mode=new`);
      await expect(primary).toHaveAttribute('data-organizer-action', 'add_race');
      await expect(primary).toHaveAttribute('data-organizer-placement', 'hero');
      await expect(hero.locator(`a[href="${finder}"]`)).toHaveCount(1);
      for (const link of await hero.locator('a:visible').all()) {
        const height = await link.evaluate(node => node.getBoundingClientRect().height);
        expect(height).toBeGreaterThanOrEqual(44);
      }
      if (width === 390) {
        const position = await primary.evaluate(node => node.getBoundingClientRect().bottom + scrollY);
        expect(position).toBeLessThan(1200);
      }
      const canonical = page.locator('link[rel=canonical]');
      const alternate = page.locator(`link[rel=alternate][hreflang="${lang === 'sl' ? 'en' : 'sl'}"]`);
      expect(new URL((await canonical.getAttribute('href'))!).pathname).toBe(routes[0]);
      expect(new URL((await alternate.getAttribute('href'))!).pathname).toBe(locales[lang === 'sl' ? 'en' : 'sl'].routes[0]);
      const confirmation = page.locator('[aria-labelledby="organizer-confirmation-title"]');
      const interest = confirmation.locator('#organizer-interest');
      await expect(interest).not.toHaveAttribute('open');
      await expect(interest.locator('a')).toHaveAttribute('href', /^mailto:/);
      await interest.locator('summary').click();
      await expect(interest.locator('a')).toBeVisible();
      await expect(interest).toContainText(lang === 'en' ? '30-day overview' : '30-dnevni pregled');
      await interest.locator('summary').click();
      await expect(interest).not.toHaveAttribute('open');
      await expect(page.locator('.organizer-image-credit a')).toHaveAttribute('href', /viri-in-nastanek-podob/);
      const confirmationLink = confirmation.getByRole('link', { name: lang === 'en' ? 'Find your race' : 'Poiščite svoj tek' });
      await expect(confirmationLink).toHaveAttribute('href', finder);
      const section = page.locator('#promotion');
      const details = page.locator('.organizer-promo-details');
      const summary = details.locator('summary');
      await expect(details).not.toHaveAttribute('open');
      const reach = page.getByRole('region', { name: lang === 'en'
        ? 'Reach across STK Aug–Nov 2026' : 'Doseg celotnega STK avgust–november 2026' });
      const figures = reach.locator('.organizer-promo-metrics li');
      await expect(figures.locator('strong')).toHaveText(lang === 'en'
        ? ['120,000+', '20,000+', '6,000+'] : ['120.000+', '20.000+', '6.000+']);
      for (const figure of await figures.all()) {
        await expect(figure).toBeVisible();
        await expect(figure.locator('svg')).toHaveAttribute('aria-hidden', 'true');
      }
      // Capture all geometry together: the hash navigation can still be scrolling.
      const { boxes, optionsTop } = await page.locator('.organizer-page').evaluate(root => ({
        boxes: [...root.querySelectorAll('.organizer-promo-metrics li')].map(node => {
          const { top, right, bottom, left } = node.getBoundingClientRect();
          return { top, right, bottom, left };
        }),
        optionsTop: root.querySelector('.organizer-promo-options')!.getBoundingClientRect().top
      }));
      expect(boxes).toHaveLength(3);
      expect(boxes.every(box => box.bottom <= optionsTop)).toBe(true);
      expect(new Set(boxes.map(box => Math.round(box.top))).size).toBe(1);
      expect(boxes[0].right).toBeLessThan(boxes[1].left);
      expect(boxes[1].right).toBeLessThan(boxes[2].left);
      expect(boxes[2].right).toBeLessThanOrEqual(width);
      await expect(details.getByText('Google Search Console, Buffer', { exact: false })).toBeHidden();
      await summary.focus();
      await page.keyboard.press('Enter');
      await expect(details).toHaveAttribute('open', '');
      await expect(details.getByText('Google Search Console, Buffer', { exact: false })).toBeVisible();
      await expect(details.getByText(lang === 'en' ? 'do not predict the reach' : 'Ne napovedujejo dosega', { exact: false })).toBeVisible();
      await page.keyboard.press('Space');
      await expect(details).not.toHaveAttribute('open');
      await expect(figures.first()).toBeVisible();
      const collaboration = section.locator('.organizer-promo-collaboration a.button-primary');
      await collaboration.focus();
      await expect(collaboration).toBeFocused();
      await expect(collaboration).toHaveText(lang === 'en' ? 'Send your link' : 'Pošljite povezavo');
      await expect(section.locator('.organizer-partner-steps li')).toHaveCount(3);
      await expect(section.locator('.organizer-coming-soon')).toHaveText(lang === 'en' ? 'IN THE WORKS' : 'V PRIPRAVI');
      const email = new URL((await collaboration.getAttribute('href'))!);
      expect(email.pathname).toBe('tekaski.koledar@gmail.com');
      expect(email.searchParams.get('subject')).toBe('STK – Skupaj za več teka');
      expect(email.searchParams.get('body')?.trimEnd().split('\r\n')).toEqual(labels);
      const sponsor = section.locator('.organizer-promo-option:not(.organizer-promo-collaboration) a');
      const example = section.locator('.organizer-share-example');
      const exampleSummary = example.locator('summary');
      await expect(example).not.toHaveAttribute('open');
      await page.keyboard.press('Tab');
      await expect(exampleSummary).toBeFocused();
      await expect(exampleSummary).toHaveText(lang === 'en' ? 'See an example' : 'Poglejte primer');
      await page.keyboard.press('Enter');
      await expect(example).toHaveAttribute('open', '');
      await expect(example.locator('li')).toHaveCount(3);
      await expect(example.locator('li strong')).toHaveText(lang === 'en'
        ? ['Copy the STK profile link.', 'Share it publicly.', 'Send us the link to what you published.']
        : ['Kopirajte povezavo do profila na STK.', 'Povezavo delite javno.', 'Pošljite nam povezavo do objave.']);
      await expect(example).toContainText(lang === 'en' ? 'Copy profile link' : 'Kopirajte povezavo do profila');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.keyboard.press('Space');
      await expect(example).not.toHaveAttribute('open');
      await page.keyboard.press('Tab');
      await expect(sponsor).toBeFocused();
      const enquiry = new URL((await sponsor.getAttribute('href'))!);
      expect(enquiry.protocol).toBe('mailto:');
      expect(enquiry.pathname).toBe(email.pathname);
      expect(enquiry.searchParams.get('subject')).toBe(lang === 'en'
        ? 'STK – sponsored feature enquiry' : 'STK – zanimanje za sponzorirano izpostavitev');
      expect(enquiry.searchParams.get('body')).toContain(lang === 'en' ? 'Link to race:' : 'Povezava do teka:');
      for (const link of [collaboration, sponsor]) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await sponsor.evaluate(link => getComputedStyle(link).outlineStyle)).toBe('solid');

      const contrasts = await page.locator('.organizer-page').evaluate(root => {
        const rgba = (color: string) => color.match(/[\d.]+/g)!.map(Number);
        const luminance = (channels: number[]) => channels.slice(0, 3).map(n => {
          const value = n / 255;
          return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
        }).reduce((sum, channel, i) => sum + channel * [.2126, .7152, .0722][i], 0);
        const selectors = [
          '.organizer-profile-card :is(h2, p, .eyebrow, li)', '.organizer-task :is(h3, p, a)',
          '#promotion :is(h2, h3, p, summary, a, .organizer-promo-option-meta)',
          '.organizer-promo-metrics :is(strong, span)'
        ];
        return [...root.querySelectorAll(selectors.join(', '))].map(element => {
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

      await page.goto(routes[0]);
      await confirmationLink.focus();
      await expect(confirmationLink).toHaveCSS('outline-color', 'rgb(16, 64, 80)');
      const workflowPromotion = page.locator('.organizer-partner-link');
      for (const [link, destination, action, placement] of [
        [workflowPromotion, routes[0] + '#promotion', 'view_organizer_stats_info', 'organizer_home'],
        [primary, `${routes[2]}?mode=new`, 'add_race', 'organizer_home'],
        [confirmationLink, finder, 'find_race', 'organizer_home']
      ] as const) {
        await page.goto(routes[0]);
        const [request] = await Promise.all([
          page.waitForRequest(request => request.url().startsWith('https://script.google.com/') &&
            request.method() === 'POST' && request.postDataJSON()?.event_type === 'organizer_action_clicked'),
          link.press('Enter')
        ]);
        expect(request.postDataJSON()).toMatchObject({
          event_type: 'organizer_action_clicked', action_type: action, placement, page_path: routes[0], language: lang
        });
        await expect(page).toHaveURL(url => url.pathname + url.search + url.hash === destination);
      }
    });
  }
}

for (const [lang, { routes }] of Object.entries(locales)) {
  for (const width of [390, 1440]) {
    test(`planner attributes direct actions without form or filter data ${lang} ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.route('**/*', route => {
        if (route.request().method() === 'POST') return route.fulfill({ status: 204 });
        return new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort();
      });
      for (const action of ['find_race', 'confirm_race']) {
        await page.goto(routes[1] + '?q=private#test');
        const placement = action === 'find_race' ? 'planner_early' : 'planner_final';
        const link = page.locator(`[data-organizer-placement="${placement}"][data-organizer-action="${action}"]`);
        const [request] = await Promise.all([
          page.waitForRequest(r => r.url().startsWith('https://script.google.com/') &&
            r.method() === 'POST' && r.postDataJSON()?.event_type === 'organizer_action_clicked'),
          link.click()
        ]);
        expect(request.postDataJSON()).toMatchObject({
          action_type: action, placement: 'organizer_planner', page_path: routes[1], language: lang
        });
        expect(request.postData()).not.toContain('private');
      }
    });
  }
}
