import { test, expect, type Page } from '@playwright/test';
import { readFileSync, statSync } from 'node:fs';
import type { PlaceAiEditionBinding } from '../../src/utils-place-photo';

const places = [
  ...['317', '320'].map(row => ({
    year: '2026', slug: `r000${row}-zimska-tekaska-runda-kanjon-kokre`, asset: 'kranj-aerial.webp',
    altSl: 'AI-upodobitev Kranja s pogledom iz zraka; ne prikazuje štarta ali trase teka',
    altEn: 'AI depiction of Kranj from above; not the race start or route', responsive: true
  })),
  { year: '2026', slug: 'r000264-tek-na-kalanov-hrib', asset: 'izlake-aerial.webp', altSl: 'Simbolna upodobitev kraja Izlake, ustvarjena z AI.', altEn: 'AI-generated illustration of Izlake.', responsive: true },
  { year: '2027', slug: 'r000013-tek-stirih-srcnih-moz-2027', asset: 'bohinj-ribcev-laz-aerial.webp', altSl: 'Simbolna upodobitev kraja Bohinj (Ribčev Laz), ustvarjena z AI.', altEn: 'AI-generated illustration of Bohinj (Ribčev Laz).', responsive: true },
  { year: '2026', slug: 'r000266-25-stanjelski-tek', asset: 'stanjel-aerial.webp', altSl: 'AI-upodobitev Štanjela s pogledom iz zraka; ne prikazuje štarta ali trase teka', altEn: 'AI depiction of Štanjel from above; not the race start or route' },
  { year: '2027', slug: 'r000010-8-trail-celje', asset: 'celje-aerial.webp', altSl: 'AI-upodobitev Celja s pogledom iz zraka; ne prikazuje štarta ali trase teka', altEn: 'AI depiction of Celje from above; not the race start or route' },
  { year: '2027', slug: 'r000006-ac-frimobil-16-velikonocni-tek-okrog-smartinskega-jezera', asset: 'celje-aerial.webp', altSl: 'AI-upodobitev Celja s pogledom iz zraka; ne prikazuje štarta ali trase teka', altEn: 'AI depiction of Celje from above; not the race start or route' },
  { year: '2027', slug: 'r000048-22-tek-in-pohod-po-zagorski-dolini', asset: 'zagorje-ob-savi-aerial.webp', altSl: 'AI-upodobitev Zagorja ob Savi s pogledom iz zraka; ne prikazuje štarta ali trase teka', altEn: 'AI depiction of Zagorje ob Savi from above; not the race start or route' },
  { year: '2027', slug: 'r000073-4-drau-drava-run', asset: 'lavamuend-aerial.webp', altSl: 'AI-upodobitev Lavamünda v Avstriji iz zraka, ob sotočju Drave in Labotnice; ne prikazuje štarta ali trase teka', altEn: 'AI aerial depiction of Lavamünd, Austria, near the Drava and Lavant confluence; not the race start or route', responsive: true },
  { year: '2026', slug: 'r000122-23-tek-na-spicasti-vrh', asset: 'zadlog-aerial.webp', altSl: 'AI-upodobitev Zadloškega polja s Špičastega vrha, s polji in okoliškimi gozdovi; ne prikazuje štarta ali trase teka', altEn: 'AI depiction of Zadlog fields viewed from Špičasti vrh, with farmland and surrounding woods; not the race start or route', responsive: true },
  { year: '2026', slug: 'r000194-3-trail-tek-zelene-doline', asset: 'golte-aerial.webp', altSl: 'AI-upodobitev planote Golte iz zraka, s pašniki, gozdovi in jezerom; ne prikazuje štarta ali trase teka', altEn: 'AI aerial depiction of the Golte plateau, with meadows, forests and a lake; not the race start or route', responsive: true },
  { year: '2027', slug: 'r000087-tek-z-burjo-2027', asset: 'trzaski-zaliv-aerial.webp', altSl: 'AI-upodobitev Tržaškega zaliva s Socerba, s slovensko obalo, Miljskim polotokom in Trstom; ne prikazuje štarta ali trase teka', altEn: 'AI depiction of the Gulf of Trieste from Socerb, with the Slovenian coast, Muggia peninsula and Trieste; not the race start or route', responsive: true },
  { year: '2026', slug: 'r000167-16-tek-cez-veliko-gradisce', asset: 'vrhpolje-pri-kozini-aerial.webp', altSl: 'AI-upodobitev vasi Vrhpolje pri Kozini, s polji, hišami in gozdnatim pobočjem; ne prikazuje štarta ali trase teka', altEn: 'AI depiction of Vrhpolje village near Kozina, with fields and houses below a wooded slope; not the race start or route', responsive: true },
  { year: '2026', slug: 'r000003-mozirska-liga-na-mozirsko-koco-25-26', asset: 'golte-zekovec.webp', altSl: 'AI-upodobitev planote Golte v okolici Žekovca, ne same Mozirske koče; ne prikazuje štarta ali trase teka', altEn: 'AI depiction of the Golte plateau near Žekovec, not Mozirska koča itself; not the race start or route', responsive: true }
];

for (const language of ['sl', 'en'] as const) for (const width of [390, 1440]) {
  test(`DEV-061 Krško draft image ${language} ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${language === 'sl' ? '/tek' : '/en/races'}/2026/r000323-krsko-tece-2026/`);
    const image = page.locator('[data-stk-place-ai] img');
    await expect(image).toHaveAttribute('src', '/images/places/ai/krsko-aerial.webp');
    await expect(image).toHaveAttribute('srcset', '/images/places/ai/krsko-aerial-thumb.webp 320w, /images/places/ai/krsko-aerial.webp 960w');
    await expect(image).toHaveAttribute('alt', language === 'sl'
      ? 'Ilustrativna AI-upodobitev starega Krškega ob Savi; ne prikazuje štarta ali trase teka'
      : 'Illustrative AI depiction of Krško old town by the Sava; not the race start or route');
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(page.locator('.event-detail-place-ai-note')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const place of places) for (const lang of ['sl', 'en'] as const) for (const width of [320, 390, 768, 1440]) {
  test(`DEV-061 approved AI card: ${place.slug} ${lang} ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
    await page.route('**/*', route => {
      const req = route.request();
      return new URL(req.url()).hostname === '127.0.0.1' && ['GET', 'HEAD'].includes(req.method())
        ? route.continue() : route.abort();
    });

    await page.goto(`${lang === 'sl' ? '/tek' : '/en/races'}/${place.year}/${place.slug}/`);
    const card = page.locator('[data-stk-place-ai]');
    const img = card.locator('img');
    await expect(card).toHaveCount(1);
    await expect(page.locator('[data-stk-place-photo]')).toHaveCount(0);
    await expect(img).toHaveAttribute('src', `/images/places/ai/${place.asset}`);
    await expect(img).toHaveAttribute('alt', lang === 'sl' ? place.altSl : place.altEn);
    await expect(img).toHaveAttribute('loading', 'eager');
    if ('responsive' in place && place.responsive) {
      await expect(img).toHaveAttribute('srcset', `/images/places/ai/${place.asset.replace('.webp', '-thumb.webp')} 320w, /images/places/ai/${place.asset} 960w`);
      await expect(img).toHaveAttribute('height', '540');
    }
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

    const personalTools = await page.locator('.event-detail-my-race-panel').boundingBox();
    const imageBox = await card.boundingBox();
    const frame = await card.locator('.stk-place-ai-frame').boundingBox();
    expect(personalTools && imageBox && frame).toBeTruthy();
    expect(imageBox!.y + imageBox!.height).toBeLessThanOrEqual(personalTools!.y);
    const hero = (await page.locator('.event-detail-profile-hero').boundingBox())!;
    expect(imageBox!.y).toBeGreaterThanOrEqual(hero.y);
    expect(imageBox!.y + imageBox!.height).toBeLessThanOrEqual(hero.y + hero.height + 1);
    const actions = await page.locator('.event-detail-primary-actions').boundingBox();
    const title = (await page.locator('#event-detail-title').boundingBox())!;
    expect(imageBox!.y).toBeLessThan(title.y);
    expect(title.y + title.height).toBeLessThanOrEqual(imageBox!.y + imageBox!.height);
    expect(title.x).toBeGreaterThanOrEqual(imageBox!.x);
    expect(title.x + title.width).toBeLessThanOrEqual(imageBox!.x + imageBox!.width + 1);
    expect(imageBox!.y + imageBox!.height).toBeLessThanOrEqual(actions!.y);
    const summary = page.locator('.event-detail-main-column > .event-detail-panel');
    if (await summary.count()) {
      const summaryBox = await summary.first().boundingBox();
      expect(imageBox!.y + imageBox!.height).toBeLessThanOrEqual(summaryBox!.y);
    }
    const registration = page.locator('.event-detail-info-card-grid');
    if (await registration.count()) {
      const registrationBox = await registration.boundingBox();
      expect(imageBox!.y + imageBox!.height).toBeLessThanOrEqual(registrationBox!.y);
    }
    expect(frame!.width).toBeCloseTo(imageBox!.width, 0);
    expect(frame!.width).toBeGreaterThan(200);
    expect(frame!.height).toBeCloseTo(imageBox!.height, 0);
    expect(await img.evaluate(el => getComputedStyle(el).objectFit)).toBe("cover");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    await expect(card.locator('figcaption')).toHaveCount(0);
    const notice = page.locator('.event-detail-place-ai-note');
    await expect(notice).toHaveCount(1);
    await expect(notice).toBeVisible();
    await expect(notice).toContainText(lang === 'sl' ? 'AI-ilustracija ·' : 'AI illustration ·');
    await expect(notice.getByRole('link')).toHaveAccessibleName(lang === 'sl' ? 'Viri podob' : 'Credits (in Slovenian)');
    const noticeBox = await notice.boundingBox();
    // The credited image is the editorial cover; attribution remains visible at its bottom.
    expect(noticeBox!.y).toBeGreaterThan(title.y + title.height);
    expect(noticeBox!.x + noticeBox!.width).toBeGreaterThan(imageBox!.x + imageBox!.width - 30);
    expect(parseFloat(await notice.evaluate(el => getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(11);
    expect(noticeBox!.y + noticeBox!.height).toBeLessThanOrEqual(imageBox!.y + imageBox!.height + 1);
  });
}

test('DEV-061 original Master title allows Kranj despite normalized display punctuation', async ({ page }) => {
  await page.goto('/tek/2026/r000261-kztl-2026-27-sv-jost-nad-kranjem-1-krog/');
  await expect(page.locator('[data-stk-place-photo]')).toHaveCount(0);
  await expect(page.locator('[data-stk-place-ai] img')).toHaveAttribute('src', '/images/places/ai/kranj-aerial.webp');
});

for (const base of ['/tek', '/en/races']) for (const width of [390, 1440]) {
  test(`DEV-061 review-only Križe uses the profile fallback on ${base} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${base}/2027/r000035-kriska-gora-trail-2027/`);
    await expect(page.locator('h1')).toContainText('Kriška gora Trail');
    await expect(page.locator('[data-stk-place-ai]')).toHaveCount(0);
    await expect(page.locator('.event-detail-place-ai-note')).toHaveCount(0);
  });
}

for (const lang of ['sl', 'en'] as const) {
  test(`DEV-061 ${lang} image credits open by keyboard on the existing page`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    const base = lang === 'sl' ? '/tek' : '/en/races';
    await page.goto(`${base}/2026/r000264-tek-na-kalanov-hrib/`);
    const creditLink = page.locator('.event-detail-place-ai-note').getByRole('link');
    await creditLink.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/o-projektu-in-zasebnost\/#viri-in-nastanek-podob$/);

    const credits = page.locator('details.image-credits');
    const summary = credits.locator('summary');
    await expect(summary).toBeInViewport();
    await expect(credits.locator('ul')).toBeVisible();
    await expect(credits.getByRole('listitem')).toHaveCount(126);
    const farbanca = credits.getByRole('listitem').filter({ hasText: 'Farbanca (Nazarje)' });
    await expect(farbanca).toContainText('avtor in licenca izvirnika nista potrjena');
    await expect(farbanca.getByRole('link', { name: 'Farbanca (Nazarje)' })).toHaveAttribute(
      'href',
      'https://www.planincapp.si/cilj/702/dom-planincev-na-farbanci-702m/',
    );
    for (const paragraph of ['p:not([lang])', 'p[lang="en"]']) {
      const licence = credits.locator(paragraph).getByRole('link', { name: 'CC BY-SA 4.0', exact: true });
      await expect(licence).toBeVisible();
      await expect(licence).toHaveAttribute('href', 'https://creativecommons.org/licenses/by-sa/4.0/');
    }
    const izlake = credits.getByRole('listitem').filter({ hasText: 'Izlake' });
    await expect(izlake).toContainText('Z.K.');
    await expect(izlake.getByRole('link', { name: 'Izlake' })).toHaveAttribute('href', 'https://commons.wikimedia.org/wiki/File:Izlake_panorama.jpg');
    await expect(izlake.getByRole('link', { name: 'CC BY 3.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/3.0/');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(credits.locator('ul')).toBeHidden();
    await page.keyboard.press('Enter');
    await expect(credits.locator('ul')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(credits.getByRole('link').first()).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(summary).toBeFocused();
    await page.keyboard.press('Space');
    await expect(credits.locator('ul')).toBeHidden();
  });
}

const masterHost = 'https://stk-master-api.igor-kalsek.workers.dev';
const thumbnail = '.race-place-thumbnail';
const notice = '.race-card-place-ai-notice';
const thumbnailWidths: Record<number, number> = { 320: 64, 390: 96, 768: 115.2, 1440: 144 };

async function expectThumbnailSize(image: ReturnType<Page['locator']>, viewportWidth: number) {
  const box = await image.boundingBox();
  expect(box!.width).toBeCloseTo(thumbnailWidths[viewportWidth], 1);
  expect(box!.height).toBeCloseTo(box!.width * 9 / 16, 1);
}

async function expectFinderSquareThumbnail(image: ReturnType<Page['locator']>, viewportWidth: number) {
  const box = (await image.boundingBox())!;
  expect(box.width).toBeCloseTo(Math.min(84, Math.max(56, viewportWidth * .16)), 1);
  expect(box.height).toBeCloseTo(box.width, 1);
  return box;
}
const kranjTitle = 'Zimska tekaška runda – Kanjon Kokre';
const kranjAsset = '/images/places/ai/kranj-aerial-thumb.webp';

const masterRace = (row: number, datum: string, naziv_prireditve: string, kraj: string, regija = 'Gorenjska') => ({
  row, datum, naziv_prireditve, kraj, regija, status_dogodka: 'potrjeno',
  vidno_v_javnem_koledarju: 'DA', tip_podlage: 'trail', razdalje_km: '10'
});
const kranj = masterRace(317, '2026-11-29', kranjTitle, 'Kranj');
const decemberKranj = { ...kranj, row: 320, datum: '2026-12-20' };
const trboje = masterRace(316, '2026-11-22', 'Zimska tekaška runda – Trboje', 'Trboje');
const krvavec = masterRace(312, '2026-11-29', 'KZTL 2026/27 – Krvavec (1. krog)', 'Krvavec');
const celje = masterRace(10, '2027-05-15', '8. Trail Celje', 'Celje – Savinjsko nabrežje', 'Savinjska');

async function mockPhotoApis(page: Page, races2026 = [kranj], races2027 = [celje]) {
  await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
  await page.route(`${masterHost}/**`, route => {
    const url = new URL(route.request().url());
    const data = url.pathname === '/' ? (url.searchParams.get('year') === '2027' ? races2027 : races2026) : [];
    return route.fulfill({ json: { data } });
  });
}

for (const lang of ['sl', 'en'] as const) {
  const finder = lang === 'sl' ? '/iskalnik-tekov/' : '/en/find-races/';
  const plan = lang === 'sl' ? '/moji-teki/' : '/en/my-races/';
  test(`DEV-061 Kranj home and profile ${lang}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-14T09:00:00Z'));
    await mockPhotoApis(page, [decemberKranj]);
    await page.goto(lang === 'sl' ? '/' : '/en/');
    const card = page.locator('[data-analytics-placement="home_this_week"][data-analytics-event-id="r000320"]');
    await expect(card.locator('[data-home-place-ai] img')).toHaveAttribute('src', kranjAsset);
    await expect(card.locator('time')).toHaveAttribute('datetime', decemberKranj.datum);
    await card.getByRole('heading').getByRole('link').click();
    await expect(page).toHaveURL(/\/2026\/r000320-zimska-tekaska-runda-kanjon-kokre\/$/);
    await expect(page.locator('[data-stk-place-ai] img')).toHaveAttribute('src', kranjAsset.replace('-thumb', ''));
    await expect(page.locator('.event-detail-place-ai-note')).toHaveCount(1);
  });

  for (const width of [320, 390, 768, 1440]) {
    for (const year of ['2026', '2027']) {
      test(`DEV-061 Finder ${lang} ${year} ${width}px pages and defers thumbnails`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.clock.setFixedTime(new Date('2026-01-01T12:00:00Z'));
        const fillers = Array.from({ length: 59 }, (_, index) =>
          masterRace(500 + index, `${year}-01-02`, `Test ${index + 1}`, 'Kranj', 'Podravska'));
        const automatic = year === '2026' ? decemberKranj : masterRace(700, '2027-05-15', 'Kanjon Kokre', 'Kranj');
        const masterRequests: string[] = [];
        page.on('request', request => {
          if (request.url().startsWith(masterHost)) masterRequests.push(request.url());
        });
        await mockPhotoApis(page, [...fillers, automatic], [...fillers, automatic]);
        await page.goto(`${finder}?year=${year}`);
        const cards = page.locator('[data-search-results] .search-event-card');
        await expect(cards).toHaveCount(30);
        await expect(cards.locator(thumbnail)).toHaveCount(0);
        const finderNotice = page.locator(notice);
        await expect(finderNotice).toBeHidden();
        const requestsBeforeMore = [...masterRequests];
        const more = page.locator('[data-show-more]');
        await more.focus();
        await page.keyboard.press('Enter');
        await expect(cards).toHaveCount(60);
        const image = cards.last().locator(thumbnail);
        await expect(image).toHaveAttribute('data-place-thumbnail-src', kranjAsset);
        await page.evaluate(() => window.scrollTo(0, 0));
        await image.scrollIntoViewIfNeeded();
        await expect.poll(() => image.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(320);
        // Finder photos and decorative STK marks share the approved square.
        const photoBox = await expectFinderSquareThumbnail(image, width);
        const markBox = (await cards.first().locator('.race-card-mark').boundingBox())!;
        expect(markBox.width).toBeCloseTo(photoBox.width, 1);
        expect(markBox.height).toBeCloseTo(photoBox.height, 1);
        await expect(image).toHaveAttribute('loading', 'lazy');
        await expect(image).toHaveAttribute('decoding', 'async');
        await expect(image).toHaveAttribute('height', '180');
        expect(masterRequests).toEqual(requestsBeforeMore);
        await expect(image).toHaveAttribute('alt', lang === 'sl' ? /upodobitev/i : /depiction/i);
        await expect(finderNotice).toHaveCount(1);
        await expect(finderNotice).toBeVisible();
        await expect(finderNotice).toContainText(lang === 'sl' ? 'AI-upodobitve resničnih krajev' : 'AI depictions of real places');
        await expect(page.locator(`.finder-results-summary [data-result-count] + ${notice}`)).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        if (width === 320) {
          expect(await finderNotice.evaluate(element => {
            const range = document.createRange();
            range.selectNodeContents(element.firstChild!);
            return range.getClientRects().length;
          })).toBeGreaterThan(1);
        }
        await page.locator('[data-filter="search"]').fill('Kanjon Kokre');
        await expect(cards).toHaveCount(1);
        await expect(cards.locator(thumbnail)).toHaveCount(1);
        await page.locator('[data-filter="search"]').fill('zzzzzzzzz');
        await expect(cards).toHaveCount(0);
        await expect(page.locator(notice)).toBeHidden();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      });
    }

    test(`DEV-061 Plan ${lang} ${width}px only illustrates current unambiguous saved editions`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.clock.setFixedTime(new Date('2026-11-23T09:00:00Z'));
      await mockPhotoApis(page, [kranj, decemberKranj, trboje, { ...krvavec, datum: '2026-12-01' }, krvavec]);
      await page.addInitScript(races => localStorage.setItem('stkSavedRacesV2', JSON.stringify({ version: 2, races })), [
        { eventId: 'r000320', year: '2026', date: decemberKranj.datum, title: kranjTitle.replace('–', '-'), status: 'planning' },
        { eventId: 'r000317', year: '2026', date: kranj.datum, title: kranjTitle.replace('–', '-'), status: 'planning' },
        { eventId: 'r000316', year: '2026', date: trboje.datum, title: trboje.naziv_prireditve.replace('–', '-'), status: 'completed' },
        { eventId: 'r000312', year: '2026', date: krvavec.datum, title: krvavec.naziv_prireditve.replace('–', '-'), status: 'planning' },
        { eventId: 'r000010', year: '2027', date: celje.datum, title: 'Stale name from a reused row', status: 'registered' },
        { eventId: 'r999999', year: '2027', date: '2027-08-01', title: 'Unresolved saved race', status: 'following' }
      ].map(race => ({ version: 2, ...race })));
      await page.goto(plan);
      const cards = page.locator('[data-my-races-app] .my-race-card');
      await expect(cards).toHaveCount(6);
      await expect(cards.locator(thumbnail)).toHaveCount(2);
      const image = page.locator('[data-key="2026:r000320"]').locator(thumbnail);
      await expect(image).toHaveAttribute('data-place-thumbnail-src', kranjAsset);
      await expect(page.locator('[data-key="2026:r000317"]').locator(thumbnail)).toHaveAttribute('data-place-thumbnail-src', kranjAsset);
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => image.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(320);
      await expectThumbnailSize(image, width);
      await expect(image).toHaveAttribute('loading', 'lazy');
      const planNotice = page.locator(notice);
      await expect(planNotice).toBeVisible();
      await expect(planNotice).toContainText(lang === 'sl' ? 'AI-upodobitve resničnih krajev' : 'AI depictions of real places');
      await expect(planNotice.getByRole('link')).toHaveAccessibleName(lang === 'sl' ? 'Viri podob' : 'Credits (in Slovenian)');
      expect((await planNotice.boundingBox())!.y).toBeGreaterThan((await cards.last().boundingBox())!.y);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

      await page.locator('[data-my-races-tab="plan"]').focus();
      await page.keyboard.press('ArrowRight');
      const plannerTab = page.locator('[data-my-races-tab="planner"]');
      await expect(plannerTab).toBeFocused();
      await expect(plannerTab).toHaveAttribute('aria-selected', 'true');
      await page.keyboard.press('ArrowRight');
      const seasonTab = page.locator('[data-my-races-tab="season"]');
      await expect(seasonTab).toBeFocused();
      await expect(seasonTab).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator(notice)).toBeHidden();
      await expect(page.locator('[data-my-races-panel="season"]').locator(thumbnail)).toHaveCount(0);
    });
  }
}


test('DEV-061 Finder requests only nearby thumbnails in a full mobile page of eligible cards', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.clock.setFixedTime(new Date('2026-01-01T12:00:00Z'));
  const { entries } = JSON.parse(readFileSync(new URL('../../src/data/place-ai-edition-bindings.json', import.meta.url), 'utf8')) as { entries: PlaceAiEditionBinding[] };
  const rows = entries.filter(binding => binding.year === '2027' && binding.placeId).map(binding =>
    masterRace(binding.masterRow, binding.expectedDate, binding.expectedTitle, binding.expectedPlace, binding.expectedRegion));
  const requested = new Set<string>();
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith('-thumb.webp')) requested.add(path);
  });
  await mockPhotoApis(page, [], rows);
  await page.goto('/iskalnik-tekov/?year=2027');
  const images = page.locator(`[data-search-results] ${thumbnail}`);
  await expect(images).toHaveCount(30);
  await expect(images.last()).not.toHaveAttribute('src');
  await expectFinderSquareThumbnail(images.last(), 390);
  expect(requested.size).toBeLessThanOrEqual(6);
  const bytes = [...requested].reduce((total, path) => total + statSync(new URL(`../../public${path}`, import.meta.url)).size, 0);
  expect(bytes).toBeLessThanOrEqual(135_000);
  await images.last().scrollIntoViewIfNeeded();
  await expect.poll(() => images.last().evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(320);
});
