import { openProfileGroup } from './profile-disclosure-helpers';
import { expect, test, type Page } from '@playwright/test';
import { buildGoogleFormsSubmissionEntries } from '../../src/proposal-form/proposal-form-controller';
import { googleProposalFormContract } from '../../src/proposal-form/proposal-form-contract';

const contract = googleProposalFormContract;
const correctionQuery = 'event=Dolgi%20%C5%A0marnogorski%20tek&year=2027&date=2027-05-01&place=Ljubljana&region=Osrednjeslovenska&source=https%3A%2F%2Fexample.com%2Fzelo-dolg-url%2Frazpis&returnUrl=%2Ftek%2F2027%2Fdolgi-tek%2F&lang=sl';
const fullContextQuery = 'event=Dolgi%20%C5%A0marnogorski%20tek&year=2027&date=2027-05-01&place=Ljubljana&region=Osrednjeslovenska&eventKey=R000012&context=detail&source=detail&returnUrl=%2Ftek%2F2027%2Fdolgi-tek%2F&startTime=10%3A00&distances=10%20km%3B%2021%20km&noticeUrl=https%3A%2F%2Fexample.com%2Frazpis&surface=asfalt&cup=Pokal%20STK&elevationGain=650';
const completeContextQuery = `${fullContextQuery}&registrationMinEur=20&registrationMaxEur=25&registrationDescription=Razli%C4%8Dne%20razdalje&registrationDeadline=2027-04-20&earlyRegistrationDeadline=2027-04-01&dayOfRegistration=Da&registrationUrl=https%3A%2F%2Fexample.com%2Fprijava&routeUrl=https%3A%2F%2Fexample.com%2Ftrasa&otherDetails=Dru%C5%BEinam%20prijazno&organizator_naziv=%C5%A0D%20Objavljeno&organizator_url=https%3A%2F%2Fexample.com%2Forg`;
const zagorjeContextQuery = 'event=21.%20Tek%20in%20pohod%20po%20Zagorski%20dolini&year=2026&date=2026-08-01&place=Zagorje%20ob%20Savi&region=Zasavska&startTime=18%3A00&distances=0%2C2%20km%20%C2%B7%200%2C3%20km%20%C2%B7%200%2C5%20km%20%C2%B7%201%20km%20%C2%B7%204%2C6%20km%20%C2%B7%207%2C5%20km%20%C2%B7%2010%2C3%20km&surface=Cesta&registrationMinEur=15&registrationMaxEur=25&registrationDescription=Otro%C5%A1ki%20teki&registrationDeadline=2026-08-01&earlyRegistrationDeadline=2026-07-27&dayOfRegistration=DA';

type InterceptedForm = { getPayloads: () => URLSearchParams[]; getPayload: () => URLSearchParams | undefined; getSubmissions: () => number; getUrls: () => string[]; getDirectPosts: () => number };
type InterceptOptions = { responseMode?: 'fulfill' | 'hang' };
const normalizeLineEndings = (value: string | null | undefined) => value?.replace(/\r\n?/g, '\n') ?? null;

async function interceptForm(page: Page, options: InterceptOptions = {}): Promise<InterceptedForm> {
  const urls: string[] = [];
  const posts: URLSearchParams[] = [];
  await page.route('https://docs.google.com/forms/**', async () => { throw new Error('Google Forms bypass'); });
  await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js**', async route => {
    await route.fulfill({ contentType: 'application/javascript', body: `let callback; window.turnstile = { render: (node, options) => { callback = options.callback; window.__syntheticChallengeOptions = options; callback('synthetic-token'); return 0; }, reset: () => callback('synthetic-retry-token') };` });
  });
  await page.route('**/api/proposals', async route => {
    urls.push(route.request().url());
    posts.push(new URLSearchParams(buildGoogleFormsSubmissionEntries(route.request().postDataJSON().proposal) as [string, string][]));
    if (options.responseMode === 'hang') return new Promise(() => undefined);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, status: 'ACCEPTED', receipt: '00000000-0000-4000-8000-000000000001' }) });
  });
  return {
    getPayloads: () => posts,
    getPayload: () => posts.at(-1),
    getSubmissions: () => posts.length,
    getUrls: () => urls,
    getDirectPosts: () => 0
  };
}


async function mockRacePickerApi(page: Page, fail = false) {
  const row2026 = { row: '12', datum: '2026-07-19', naziv_prireditve: '20. Gorski tek na Bevkov vrh – trail 2026', kraj: 'Gorenje Jazne', regija: 'Goriška', status_dogodka: 'Potrjeno', vidno_v_javnem_koledarju: 'DA', tip_podlage: 'trail', razdalje_km: '10.5', cas_zacetka: '10:00', povezava_razpis: 'https://example.com/razpis', povezava_prijava: 'https://example.com/prijava', pokal: 'Pokal STK' };
  const row2027 = { ...row2026, datum: '2027-07-19', naziv_prireditve: 'Prihodnji tek 2027' };
  const additional = (year: string) => ({ leto: year, master_sheet: year, master_row: '12', event_key: `${year}|${year}-07-19|${year === '2027' ? 'prihodnji tek 2027' : row2026.naziv_prireditve.toLocaleLowerCase('sl-SI')}|gorenje jazne`, datum: `${year}-07-19`, naziv_prireditve: year === '2027' ? 'Prihodnji tek 2027' : row2026.naziv_prireditve, kraj: 'Gorenje Jazne', zanesljivost: 'visoka', prijavnina_min_eur: year === '2027' ? '27' : '16', rok_prijave: `${year}-07-01`, organizator_url: 'ftp://example.com/organizer' });
  await page.route('https://stk-master-api.igor-kalsek.workers.dev/**', async (route) => {
    if (fail) return route.abort();
    const url = new URL(route.request().url());
    const year = url.searchParams.get('year') === '2027' ? '2027' : '2026';
    const body = url.pathname === '/additional' ? { additional: [additional(year)] } : [year === '2027' ? row2027 : row2026];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
}

async function assertNoConsoleErrors(page: Page, errors: string[]) {
  await page.waitForTimeout(50);
  expect(errors).toEqual([]);
}

function collectConsoleErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  return errors;
}

async function waitForProposalRuntime(page: Page) {
  await expect(page.locator('[data-proposal-form]')).toHaveAttribute('data-proposal-runtime-ready', 'true');
}

async function enterSlovenianManualCorrectionMode(page: Page) {
  await page.getByRole('radio', { name: 'Popravek ali dopolnitev obstoječega teka' }).check();
  await page.getByTestId('race-picker-manual').click();
  await expect(page.locator('#proposal-date')).toBeVisible();
}

for (const [path, name, review] of [
  ['/dodaj-ali-popravi-tek/', 'Nov tek', 'Predloge preverimo pred objavo.'],
  ['/en/add-or-correct-race/', 'New race', 'We check proposals before publication.']
]) {
  for (const width of [320, 390, 1440]) {
    test(`first proposal choice is visible without scrolling: ${path} at ${width}px`, async ({ page }) => {
      const height = width === 320 ? 568 : 844;
      await page.setViewportSize({ width, height });
      await page.addInitScript(() => localStorage.setItem('stkAnalyticsOptOut', 'true'));
      await page.goto(path);
      await waitForProposalRuntime(page);
      const firstChoice = page.locator('.proposal-choice').filter({ has: page.getByRole('radio', { name, exact: true }) });
      await expect(firstChoice).toBeInViewport({ ratio: 1 });
      await expect(page.getByText(review, { exact: true })).toBeVisible();
      const bounds = await firstChoice.boundingBox();
      expect(bounds!.height).toBeGreaterThanOrEqual(44);
      const workflowFollowsForm = await page.locator('[data-proposal-form]').evaluate(el =>
        Boolean(el.compareDocumentPosition(document.querySelector('.organizer-workflow')!) & Node.DOCUMENT_POSITION_FOLLOWING));
      expect(workflowFollowsForm).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }
}

test.describe('native proposal form', () => {
  test('current workflow step preserves proposal query context and entered data', async ({ page }) => {
    await mockRacePickerApi(page);
    await page.goto(`/dodaj-ali-popravi-tek/?${correctionQuery}`);
    await waitForProposalRuntime(page);
    const originalUrl = page.url();
    const currentStep = page.locator('.organizer-workflow [aria-current="step"]');
    await expect(currentStep).toHaveText(/Pošljite podatke o teku/);
    await expect(currentStep).not.toHaveAttribute('href');
    await expect(currentStep).toHaveAttribute('aria-current', 'step');
    await page.locator('#proposal-description').fill('Podatek, ki se ne sme izgubiti.');
    await currentStep.click();
    await expect(page).toHaveURL(originalUrl);
    await expect(page.locator('#proposal-description')).toHaveValue('Podatek, ki se ne sme izgubiti.');
  });

  test('SL organizer confirmation loads runtime data and posts claim without Google Forms', async ({ page }) => {
    const errors = collectConsoleErrors(page); const intercepted = await interceptForm(page); await mockRacePickerApi(page);
    let claimBody: Record<string, unknown> | null = null;
    await page.route('**/api/organizer-claim', async (route) => { claimBody = route.request().postDataJSON(); await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, status: 'ACCEPTED' }) }); });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/dodaj-ali-popravi-tek/?mode=confirm&${completeContextQuery}`); await waitForProposalRuntime(page);
    await expect(page.getByRole('heading', { name: 'Objavljeni podatki o teku' })).toBeVisible();
    const summary = page.getByRole('region', { name: 'Objavljeni podatki o teku' }).locator('.confirmation-summary');
    await expect(summary).toContainText('Prihodnji tek 2027'); await expect(summary).toContainText('27');
    await expect(summary.getByText('ftp://example.com/organizer', { exact: true })).toBeVisible();
    await expect(summary.locator('a[href="ftp://example.com/organizer"]')).toHaveCount(0);
    await page.locator('#confirmation-organization').fill('ŠD Test'); await page.locator('#confirmation-contact').fill('Ana Test'); await page.locator('#confirmation-email').fill('org@example.com');
    await page.getByRole('button', { name: 'Potrdite podatke' }).click(); expect(intercepted.getSubmissions()).toBe(0);
    await expect(page.getByRole('alert')).toContainText('Potrjujem, da nastopam');
    await page.locator('#confirmation-statement').check(); await page.getByRole('button', { name: 'Potrdite podatke' }).click();
    await expect(page.getByRole('alert')).toContainText('Zahteva je prejeta'); expect(intercepted.getSubmissions()).toBe(0);
    expect(claimBody).toEqual({ year: '2027', event_id: 'R000012', organizer_name: 'ŠD Test', contact_name: 'Ana Test', organizer_email: 'org@example.com', declaration: true, displayed_snapshot_hash: expect.stringMatching(/^[a-f0-9]{64}$/) });
    expect(page.url()).not.toContain('org%40example.com'); expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
    await assertNoConsoleErrors(page, errors);
  });

  test('EN confirmation handles SNAPSHOT_CHANGED, reloads and preserves correction link', async ({ page }) => {
    const errors = collectConsoleErrors(page); const intercepted = await interceptForm(page); await mockRacePickerApi(page); let claims = 0;
    await page.route('**/api/organizer-claim', async (route) => { claims += 1; await route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ ok: false, status: 'SNAPSHOT_CHANGED' }) }); });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/en/add-or-correct-race/?mode=confirm&${completeContextQuery.replace('lang=sl', 'lang=en').replace('/tek/2027/', '/en/races/2027/')}`); await waitForProposalRuntime(page);
    await expect(page.getByRole('heading', { name: 'Published race information' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'The information is not correct – open the correction form' })).not.toHaveAttribute('href', /mode=confirm/);
    await page.locator('#confirmation-organization').fill('Test Club'); await page.locator('#confirmation-email').fill('org@example.com'); await page.locator('#confirmation-statement').check();
    await page.getByRole('button', { name: 'Confirm information' }).click(); await expect(page.getByRole('alert')).toContainText('information has changed');
    await expect(page.locator('#confirmation-statement')).not.toBeChecked();
    await expect(page.getByRole('button', { name: 'Confirm information', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm information', exact: true })).toBeEnabled();
    expect(claims).toBe(1); expect(intercepted.getSubmissions()).toBe(0);
    await page.waitForTimeout(50);
    expect(errors.filter((error) => !(error.includes('Failed to load resource') && /\b409\b/.test(error)))).toEqual([]);
  });

  test('confirmation without race context explains next steps and cannot post', async ({ page }) => {
    const intercepted = await interceptForm(page); let claims = 0;
    await page.route('**/api/organizer-claim', async (route) => { claims += 1; await route.abort(); });
    await page.goto('/dodaj-ali-popravi-tek/?mode=confirm'); await waitForProposalRuntime(page);
    await expect(page.getByRole('heading', { name: 'Podatki o teku manjkajo' })).toBeVisible();
    await expect.poll(() => page.locator('.confirmation-mode').locator('input,textarea').evaluateAll((controls: HTMLInputElement[]) => controls.every((control) => control.disabled))).toBe(true);
    await expect(page.getByRole('button', { name: 'Potrdite podatke' })).toHaveCount(0); expect(intercepted.getSubmissions()).toBe(0); expect(claims).toBe(0);
  });

  test('stalled confirmation runtime fetch aborts and remains fail closed', async ({ page }) => {
    const errors = collectConsoleErrors(page); const form = await interceptForm(page);
    await page.addInitScript(() => {
      const nativeSetTimeout = window.setTimeout;
      window.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => timeout === 10_000 ? nativeSetTimeout(handler, 0, ...args) : nativeSetTimeout(handler, timeout, ...args)) as typeof window.setTimeout;
    });
    let claims = 0;
    await page.route('https://stk-master-api.igor-kalsek.workers.dev/**', async (route) => { await new Promise((resolve) => setTimeout(resolve, 100)); await route.abort(); });
    await page.route('**/api/organizer-claim', async (route) => { claims += 1; await route.abort(); });
    await page.goto(`/dodaj-ali-popravi-tek/?mode=confirm&${completeContextQuery}`); await waitForProposalRuntime(page);
    await expect(page.getByRole('alert')).toContainText('Aktualnih podatkov teka ni bilo mogoče varno naložiti.');
    await expect(page.getByRole('button', { name: 'Potrdite podatke' })).toHaveCount(0);
    await expect.poll(() => page.locator('.confirmation-mode').locator('input,textarea').evaluateAll((controls: HTMLInputElement[]) => controls.every((control) => control.disabled))).toBe(true);
    expect(claims).toBe(0); expect(form.getSubmissions()).toBe(0); await assertNoConsoleErrors(page, errors);
  });
  test('SL new race URL helpers, hidden links, exact payload, mobile and no console errors', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    const form = await interceptForm(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dodaj-ali-popravi-tek/');
    await waitForProposalRuntime(page);

    await expect(page.getByText('Predloge preverimo pred objavo.')).toBeVisible();
    await expect(page.getByText('Če je razpis že objavljen, dodajte povezavo.', { exact: false })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Kaj želite sporočiti?' })).toBeVisible();
    await expect(page.getByText('Predlog bo poslan v pregled. Ostali boste na tej strani.')).toHaveCount(0);
    await expect(page.locator('#proposal-email-helper')).toContainText('Uporabi se le za morebitna vprašanja o predlogu in se ne objavi.');
    await expect(page.getByRole('textbox', { name: 'Uradni vir (neobvezno)', exact: true })).toBeVisible();
    await expect(page.locator('#proposal-source')).not.toHaveAttribute('required', '');
    await expect(page.getByRole('textbox', { name: /Povezava do razpisa/ })).toHaveCount(0);

    await page.getByRole('radio', { name: 'Nov tek' }).check();
    await expect(page.getByRole('textbox', { name: 'Opis teka in dodatne informacije', exact: true })).toBeVisible();
    await expect(page.locator('#proposal-description')).toHaveAttribute('placeholder', 'Npr. razdalje, čas starta, vrsta podlage, prijavnina in povezava za prijavo.');
    await expect(page.getByText('Po želji dodajte podatke o izvedbi, prijavi, ceni in trasi.')).toBeVisible();
    await expect(page.getByRole('group', { name: 'Dodatni podatki o teku' })).toBeVisible();
    await expect(page.getByText('Navedite manjkajoči ali pravilen podatek.')).toHaveCount(0);
    await expect(page.getByText('Kaj želite popraviti ali dopolniti?')).toHaveCount(0);
    await expect(page.locator('[data-change-options-details]')).toBeHidden();
    await expect(page.locator('input[name="proposal-change-category"]:visible')).toHaveCount(0);
    await expect(page.getByTestId('additional-correction-intent')).toBeHidden();
    await expect(page.locator('[data-change-summary]')).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Podatki o izvedbi' })).toBeVisible();
    for (const testId of ['basic-correction-start-time', 'basic-correction-distances', 'basic-correction-surface', 'basic-correction-registration-url', 'basic-correction-cup', 'additional-entry-fee-min', 'additional-entry-fee-max', 'additional-entry-fee-description', 'additional-registration-deadline', 'additional-cheaper-registration', 'additional-race-day-registration', 'additional-elevation', 'additional-route-url', 'additional-other', 'basic-correction-organizer-name', 'basic-correction-organizer-url']) {
      await expect(page.getByTestId(testId)).toBeVisible();
      await expect(page.getByTestId(testId)).toBeEnabled();
    }
    for (const testId of ['basic-correction-date', 'basic-correction-title', 'basic-correction-place', 'basic-correction-region', 'basic-correction-notice-url']) await expect(page.getByTestId(testId)).toBeHidden();
    await expect(page.getByRole('textbox', { name: 'Kraj', exact: true })).toHaveAttribute('required', '');
    await expect(page.locator('#proposal-date')).toHaveAttribute('required', '');
    await page.locator('#proposal-source').fill('organizator.si/razpis');
    await page.locator('#proposal-source').blur();
    await expect(page.locator('#proposal-source')).toHaveValue('https://organizator.si/razpis');
    await page.locator('#proposal-source').fill('https://tekaski-koledar.si/dodaj-ali-popravi-tek/');
    await page.locator('#proposal-source').blur();
    await expect(page.getByText('To je povezava na Slovenski Tekaški Koledar')).toBeVisible();
    await page.locator('#proposal-source').fill('notaurl://bad');
    await page.getByRole('button', { name: 'Pošlji predlog' }).click();
    await expect(page.locator('#proposal-source-error')).toBeVisible();
    await expect(page.locator('#proposal-source')).toHaveAttribute('aria-invalid', 'true');
    await page.locator('#proposal-source').fill('https://example.com/razpis/2026?zelo=dolg-url');
    await expect(page.locator('#proposal-source-error')).toBeHidden();
    await expect(page.locator('#proposal-source')).not.toHaveAttribute('aria-invalid', 'true');

    const emailValidity = async (value: string) => page.locator('#proposal-email').evaluate((input: HTMLInputElement, nextValue) => { input.value = nextValue as string; return { valid: input.checkValidity(), patternMismatch: input.validity.patternMismatch, valueMissing: input.validity.valueMissing }; }, value);
    await expect.poll(async () => (await emailValidity('test@example.com')).valid).toBe(true);
    await expect.poll(async () => (await emailValidity('review@example.com')).valid).toBe(true);
    await expect.poll(async () => (await emailValidity('igor@gmail')).patternMismatch).toBe(true);
    await expect.poll(async () => (await emailValidity('test@')).valid).toBe(false);
    await expect.poll(async () => (await emailValidity('')).valueMissing).toBe(true);

    await page.locator('#proposal-date').fill('2026-09-12');
    await page.getByRole('textbox', { name: 'Naziv prireditve' }).fill('Štajerski ultra tek z zelo zelo dolgim nazivom');
    await page.getByRole('textbox', { name: 'Kraj', exact: true }).fill('Maribor');
    await page.getByRole('combobox', { name: 'Regija' }).selectOption('Podravska');
    await page.getByRole('textbox', { name: 'Opis teka in dodatne informacije', exact: true }).fill('Razdalje 10 km in 21 km, start ob 10.00.');
    await page.getByTestId('basic-correction-start-time').fill('10:00');
    await page.getByTestId('basic-correction-distances').fill('10 km; 21 km');
    await page.getByTestId('basic-correction-surface').selectOption('asfalt');
    await page.getByTestId('basic-correction-registration-url').fill('https://example.com/prijava');
    await page.getByTestId('basic-correction-cup').fill('Pokal STK');
    await page.getByTestId('basic-correction-organizer-name').fill('ŠD Objavljeno');
    await page.getByTestId('basic-correction-organizer-url').fill('https://example.com/organizator');
    await page.getByTestId('additional-entry-fee-min').fill('15');
    await page.getByTestId('additional-entry-fee-max').fill('25');
    await page.getByTestId('additional-entry-fee-description').fill('Cena je odvisna od razdalje.');
    await page.getByTestId('additional-registration-deadline').fill('2026-08-01');
    await page.getByTestId('additional-cheaper-registration').fill('2026-07-27');
    await page.getByTestId('additional-race-day-registration').selectOption('Da');
    await page.getByTestId('additional-elevation').fill('450');
    await page.getByTestId('additional-route-url').fill('https://example.com/trasa');
    await page.getByTestId('additional-other').fill('Otroški teki');
    await page.getByRole('combobox', { name: 'Ali ste organizator?' }).selectOption('Ne');
    await page.getByRole('combobox', { name: 'Ali je za izbrano leto že objavljen uradni razpis ali uradna objava?' }).selectOption('Da');
    await page.getByRole('textbox', { name: 'Kontaktni e-naslov' }).fill('test@example.com');
    await page.getByRole('button', { name: 'Pošlji predlog' }).click();

    await expect.poll(() => form.getSubmissions()).toBe(1);
    const payload = form.getPayload();
    expect(payload?.get(contract.fields.proposalType)).toBe('Nov tek (dodajanje nove prireditve)');
    expect(payload?.get(contract.fields.date)).toBe('2026-09-12');
    expect(payload?.get(contract.fields.title)).toBe('Štajerski ultra tek z zelo zelo dolgim nazivom');
    expect(payload?.get(contract.fields.place)).toBe('Maribor');
    expect(payload?.get(contract.fields.region)).toBe('Podravska');
    expect(payload?.get(contract.fields.officialSource)).toBe('https://example.com/razpis/2026?zelo=dolg-url');
    const expectedDescription = 'Razdalje 10 km in 21 km, start ob 10.00.\n\nČas začetka: 10:00\nRazdalje: 10 km; 21 km\nVrsta podlage: asfalt\nPrijavna povezava: https://example.com/prijava\nPokal ali serija: Pokal STK\nUradni naziv organizatorja: ŠD Objavljeno\nUradna spletna stran organizatorja: https://example.com/organizator\nNajnižja prijavnina: 15\nNajvišja prijavnina: 25\nOpis prijavnine: Cena je odvisna od razdalje.\nRok prijave: 2026-08-01\nRok cenejše prijave: 2026-07-27\nPrijave na dan dogodka: Da\nVišinski metri: 450\nTrasa, zemljevid ali GPX: https://example.com/trasa\nDrugi dodatni podatki: Otroški teki';
    expect(normalizeLineEndings(payload?.get(contract.fields.description))).toBe(expectedDescription);
    expect(payload?.getAll(contract.fields.additionalData)).toEqual(['Prijavnina / startnina', 'Rok prijave', 'Cenejša prijava / sprememba cene', 'Prijave na dan dogodka', 'Trasa / zemljevid / GPX', 'Višinski metri', 'Drugo']);
    expect(payload?.get(contract.fields.organizer)).toBe('Ne');
    expect(payload?.get(contract.fields.officialAnnouncement2026)).toBe('Da');
    expect(payload?.get(contract.fields.email)).toBe('test@example.com');
    expect(form.getUrls().at(-1)).toContain('/api/proposals');
    expect(payload?.get(contract.fields.dateYear)).toBe('2026');
    expect(payload?.get(contract.fields.dateMonth)).toBe('9');
    expect(payload?.get(contract.fields.dateDay)).toBe('12');
    expect(page.url()).not.toContain('docs.google.com');
    await assertNoConsoleErrors(page, errors);
  });



  test('new race with empty date blocks submission before protected POST', async ({ page }) => {
    const form = await interceptForm(page);
    await page.goto('/dodaj-ali-popravi-tek/?mode=new');
    await waitForProposalRuntime(page);
    await expect.poll(() => page.locator('.confirmation-mode').locator('input,textarea').evaluateAll((controls: HTMLInputElement[]) => controls.every((control) => control.disabled))).toBe(true);
    await page.getByRole('textbox', { name: 'Naziv prireditve' }).fill('dfdfg');
    await page.getByRole('textbox', { name: 'Kraj', exact: true }).fill('Maribor');
    await page.getByRole('combobox', { name: 'Regija' }).selectOption('Podravska');
    await page.locator('#proposal-source').fill('https://example.com/razpis');
    await page.getByRole('textbox', { name: 'Opis teka in dodatne informacije', exact: true }).fill('Razdalje 5 km.');
    await page.getByRole('combobox', { name: 'Ali ste organizator?' }).selectOption('Ne');
    await page.getByRole('combobox', { name: 'Ali je za izbrano leto že objavljen uradni razpis ali uradna objava?' }).selectOption('Ne vem');
    await page.getByRole('textbox', { name: 'Kontaktni e-naslov' }).fill('test@example.com');
    await page.getByRole('button', { name: 'Pošlji predlog' }).click();

    await expect.poll(() => form.getSubmissions()).toBe(0);
    await expect(page).toHaveURL(/dodaj-ali-popravi-tek/);
    await expect(page.locator('#proposal-date')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#proposal-date')).toBeFocused();
    await expect(page.getByRole('button', { name: 'Pošlji predlog' })).toBeEnabled();
  });

  test('valid new race posts protected proposal once preserving identity and stays on STK page', async ({ page }) => {
    const form = await interceptForm(page);
    await page.goto('/dodaj-ali-popravi-tek/?mode=new');
    await waitForProposalRuntime(page);
    await page.locator('#proposal-date').fill('2026-09-12');
    await page.getByRole('textbox', { name: 'Naziv prireditve' }).fill('Štajerski ultra tek');
    await page.getByRole('textbox', { name: 'Kraj', exact: true }).fill('Maribor');
    await page.getByRole('combobox', { name: 'Regija' }).selectOption('Podravska');
    await page.locator('#proposal-source').fill('https://example.com/razpis');
    await page.getByRole('textbox', { name: 'Opis teka in dodatne informacije', exact: true }).fill('Razdalje 10 km in 21 km.');
    await page.getByRole('combobox', { name: 'Ali ste organizator?' }).selectOption('Ne');
    await page.getByRole('combobox', { name: 'Ali je za izbrano leto že objavljen uradni razpis ali uradna objava?' }).selectOption('Da');
    await page.getByRole('textbox', { name: 'Kontaktni e-naslov' }).fill('test@example.com');
    await page.getByRole('button', { name: 'Pošlji predlog' }).click();

    await expect.poll(() => form.getSubmissions()).toBe(1);
    const payload = form.getPayload();
    expect(payload?.get(contract.fields.proposalType)).toBe('Nov tek (dodajanje nove prireditve)');
    expect(payload?.get(contract.fields.date)).toBe('2026-09-12');
    expect(payload?.get(contract.fields.dateYear)).toBe('2026');
    expect(payload?.get(contract.fields.dateMonth)).toBe('9');
    expect(payload?.get(contract.fields.dateDay)).toBe('12');
    expect(payload?.get(contract.fields.title)).toBe('Štajerski ultra tek');
    expect(payload?.get(contract.fields.place)).toBe('Maribor');
    expect(payload?.get(contract.fields.region)).toBe('Podravska');
    expect(payload?.get(contract.fields.officialSource)).toBe('https://example.com/razpis');
    expect(payload?.get(contract.fields.description)).toBe('Razdalje 10 km in 21 km.');
    expect(payload?.get(contract.fields.organizer)).toBe('Ne');
    expect(payload?.get(contract.fields.officialAnnouncement2026)).toBe('Da');
    expect(payload?.get(contract.fields.email)).toBe('test@example.com');
    await expect(page.getByRole('alert')).toContainText('Predlog je bil sprejet v pregled. Hvala za pomoč pri dopolnjevanju koledarja.');
    await expect(page).toHaveURL(/dodaj-ali-popravi-tek/);
  });



  test('no iframe can imply success and double click sends one protected POST', async ({ page }) => {
    const form = await interceptForm(page);
    await page.goto('/dodaj-ali-popravi-tek/?mode=new');
    await waitForProposalRuntime(page);
    await expect(page.locator('[data-submit-target], [data-correction-form-link]')).toHaveCount(0);
    await expect(page.getByText('Predlog je bil sprejet v pregled. Hvala za pomoč pri dopolnjevanju koledarja.')).toHaveCount(0);
    await page.locator('#proposal-date').fill('2026-09-12');
    await page.getByRole('textbox', { name: 'Naziv prireditve' }).fill('Enkratni tek');
    await page.getByRole('textbox', { name: 'Kraj', exact: true }).fill('Maribor');
    await page.getByRole('combobox', { name: 'Regija' }).selectOption('Podravska');
    await page.locator('#proposal-source').fill('https://example.com/razpis');
    await page.getByRole('textbox', { name: 'Opis teka in dodatne informacije', exact: true }).fill('Opis za enkratno oddajo.');
    await page.getByRole('combobox', { name: 'Ali ste organizator?' }).selectOption('Ne');
    await page.getByRole('combobox', { name: 'Ali je za izbrano leto že objavljen uradni razpis ali uradna objava?' }).selectOption('Da');
    await page.getByRole('textbox', { name: 'Kontaktni e-naslov' }).fill('once@example.com');
    await expect(page.locator('[data-correction-form-link]')).toHaveCount(0);
    await page.locator('[data-proposal-form]').evaluate((formElement: HTMLFormElement) => {
      formElement.requestSubmit();
      formElement.requestSubmit();
    });
    await expect.poll(() => form.getSubmissions()).toBe(1);
    expect(page.url()).not.toContain('docs.google.com');
  });

  test('invalid strict date does not create date parts or POST', async ({ page }) => {
    const form = await interceptForm(page);
    await page.goto('/dodaj-ali-popravi-tek/?mode=new');
    await waitForProposalRuntime(page);
    await page.locator('#proposal-date').evaluate((input: HTMLInputElement) => { input.value = '2026-02-31'; });
    await page.getByRole('textbox', { name: 'Naziv prireditve' }).fill('Neveljaven datum');
    await page.getByRole('textbox', { name: 'Kraj', exact: true }).fill('Kranj');
    await page.getByRole('combobox', { name: 'Regija' }).selectOption('Gorenjska');
    await page.getByRole('textbox', { name: 'Opis teka in dodatne informacije', exact: true }).fill('Opis.');
    await page.getByRole('combobox', { name: 'Ali ste organizator?' }).selectOption('Ne');
    await page.getByRole('combobox', { name: 'Ali je za izbrano leto že objavljen uradni razpis ali uradna objava?' }).selectOption('Da');
    await page.getByRole('textbox', { name: 'Kontaktni e-naslov' }).fill('date@example.com');
    await page.getByRole('button', { name: 'Pošlji predlog' }).click();
    await expect.poll(() => form.getSubmissions()).toBe(0);
    await expect(page.locator('[data-date-part="year"]')).toBeDisabled();
  });

  test('new race can submit with empty optional official source and EN label parity', async ({ page }) => {
    const form = await interceptForm(page);
    await page.goto('/dodaj-ali-popravi-tek/?mode=new');
    await waitForProposalRuntime(page);
    await expect(page.locator('#proposal-source')).not.toHaveAttribute('required', '');
    await expect(page.getByRole('textbox', { name: 'Uradni vir (neobvezno)', exact: true })).toBeVisible();
    await page.locator('#proposal-date').fill('2026-11-15');
    await page.getByRole('textbox', { name: 'Naziv prireditve' }).fill('Tek brez vira');
    await page.getByRole('textbox', { name: 'Kraj', exact: true }).fill('Celje');
    await page.getByRole('combobox', { name: 'Regija' }).selectOption('Savinjska');
    await page.getByRole('textbox', { name: 'Opis teka in dodatne informacije', exact: true }).fill('Opis teka brez uradnega vira.');
    await page.getByRole('combobox', { name: 'Ali ste organizator?' }).selectOption('Ne');
    await page.getByRole('combobox', { name: 'Ali je za izbrano leto že objavljen uradni razpis ali uradna objava?' }).selectOption('Ne');
    await page.getByRole('textbox', { name: 'Kontaktni e-naslov' }).fill('test@example.com');
    await page.getByRole('button', { name: 'Pošlji predlog' }).click();

    await expect.poll(() => form.getSubmissions()).toBe(1);
    expect(form.getPayload()?.get(contract.fields.officialSource)).toBe('');

    await page.goto('/en/add-or-correct-race/?mode=new');
    await waitForProposalRuntime(page);
    await expect(page.getByRole('group', { name: 'Additional race details' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Race description and additional information', exact: true })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Official source (optional)', exact: true })).toBeVisible();
    await expect(page.locator('#proposal-source')).not.toHaveAttribute('required', '');
  });

  test('native form has only a same-origin protected action and no fallback', async ({ page }) => {
    const form = await interceptForm(page);
    await page.goto('/dodaj-ali-popravi-tek/?mode=new');
    await waitForProposalRuntime(page);
    await expect(page.locator('[data-submit-target]')).toHaveCount(0);
    await expect(page.locator('[data-proposal-form]')).not.toHaveAttribute('target');
    await expect(page.locator('[data-proposal-form]')).toHaveAttribute('action', '/api/proposals');
    await page.getByRole('button', { name: 'Pošlji predlog' }).click();
    await expect.poll(() => form.getSubmissions()).toBe(0);
    expect(form.getDirectPosts()).toBe(0);
  });

  test('EN prefilled correction keeps safe return URL, accessible names and reset cancel on desktop', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    const form = await interceptForm(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/en/add-or-correct-race/?${correctionQuery.replace('lang=sl','lang=en')}`);
    await waitForProposalRuntime(page);

    await expect(page.getByText('We check proposals before publication.')).toBeVisible();
    await expect(page.getByText('If the official notice is available, link to it instead of copying its details.', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to race page' })).toHaveAttribute('href', '/tek/2027/dolgi-tek/');
    await expect(page.locator('#proposal-source')).toBeHidden();
    await expect(page.getByTestId('basic-correction-notice-url')).toBeVisible();
    await expect(page.getByTestId('basic-correction-notice-url')).toHaveValue('https://example.com/zelo-dolg-url/razpis');
    await expect(page.getByTestId('basic-correction-notice-url')).toHaveAttribute('data-original-value', 'https://example.com/zelo-dolg-url/razpis');
    await expect(page.locator('[data-context-existing-radio]')).toBeChecked();
    await expect(page.locator('#proposal-date')).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Enter changes' })).toBeVisible();
    await expect(page.locator('[data-published-details]')).toHaveCount(0);
    const context = page.getByRole('region', { name: 'Dolgi Šmarnogorski tek' });
    await expect(context).toContainText('01/05/2027 · Ljubljana · Osrednjeslovenska');
    await expect(page.getByTestId('structured-basic-section')).toBeVisible();
    await expect(page.locator('label:has(input[name="proposal-change-category"][value="basic-title-place"])')).toBeHidden();
    await expect(page.getByTestId('basic-correction-place')).toHaveValue('Ljubljana');
    await expect(page.getByTestId('basic-correction-place')).toHaveAttribute('data-original-value', 'Ljubljana');
    await page.getByTestId('basic-correction-place').fill('Ljubljana Center');
    await expect(page.getByTestId('basic-correction-place')).toHaveAttribute('data-changed', 'true');
    const placeCard = page.locator('[data-basic-card="place"]');
    await expect(placeCard.getByText('Changed', { exact: true })).toBeVisible();
    await placeCard.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('basic-correction-place')).toHaveValue('Ljubljana');
    await page.getByTestId('basic-correction-place').fill('Ljubljana Center');
    await page.getByRole('combobox', { name: 'Are you the organizer?' }).selectOption('No');
    await page.getByRole('combobox', { name: 'Has the official announcement for the selected year already been published?' }).selectOption('I do not know');
    await page.getByRole('textbox', { name: 'Contact email' }).fill('review@example.com');
    page.once('dialog', async (dialog) => { expect(dialog.message()).toBe('Clear your changes and restore the selected race details?'); await dialog.dismiss(); });
    await expect(page.getByRole('button', { name: 'Clear entered changes' })).toBeVisible();
    await page.getByRole('button', { name: 'Clear entered changes' }).click();
    await expect(page.getByTestId('basic-correction-place')).toHaveValue('Ljubljana Center');
    await page.getByRole('button', { name: 'Submit change' }).click();

    await expect.poll(() => form.getPayload()?.get(contract.fields.proposalType)).toBe('Popravek obstoječega vnosa v koledarju');
    expect(form.getPayload()?.get(contract.fields.date)).toBe('2027-05-01');
    expect(form.getPayload()?.get(contract.fields.place)).toBe('Ljubljana');
    expect(form.getPayload()?.get(contract.fields.description)).toContain('Current: Ljubljana');
    expect(form.getPayload()?.get(contract.fields.description)).toContain('Proposed: Ljubljana Center');
    expect(form.getUrls().at(-1)).toContain('/api/proposals');
    await assertNoConsoleErrors(page, errors);
  });


  test('existing correction starts with race picker, supports search, keyboard selection, manual fallback and API failure', async ({ page }) => {
    await mockRacePickerApi(page);
    await page.goto('/dodaj-ali-popravi-tek/');
    await waitForProposalRuntime(page);
    await page.getByRole('radio', { name: 'Popravek ali dopolnitev obstoječega teka' }).check();
    await expect(page.getByTestId('race-picker')).toBeVisible();
    await expect(page.locator('#proposal-date')).toBeHidden();
    await page.getByTestId('race-picker-search').fill('Bevkov');
    await expect(page.getByRole('option', { name: /20\. Gorski tek na Bevkov vrh/ })).toBeVisible();
    await page.getByTestId('race-picker-search').fill('Gorenje Jazne');
    await expect(page.getByRole('option')).toHaveCount(2);
    await page.getByTestId('race-picker-search').fill('Bevkov');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/event=20\.\+Gorski\+tek\+na\+Bevkov\+vrh/);
    await expect(page).toHaveURL(/year=2026/);
    await expect(page.getByTestId('race-picker')).toBeHidden();
    await expect(page.locator('[data-correction-context]')).toBeVisible();
    await expect(page.getByTestId('structured-additional-section')).toBeVisible();

    await page.goto('/dodaj-ali-popravi-tek/');
    await waitForProposalRuntime(page);
    await page.getByRole('radio', { name: 'Popravek ali dopolnitev obstoječega teka' }).check();
    await page.getByTestId('race-picker-manual').click();
    await expect(page.locator('#proposal-date')).toBeVisible();
    await page.getByTestId('race-picker-back').click();
    await expect(page.locator('#proposal-date')).toBeHidden();

    await page.goto('/en/add-or-correct-race/');
    await waitForProposalRuntime(page);
    await page.getByRole('radio', { name: 'Correct or add details to an existing race' }).check();
    await expect(page.getByTestId('race-picker')).toBeVisible();
    await expect(page.getByLabel('Search by race name or place')).toBeVisible();
  });

  test('race picker prefills additional data from the selected 2027 dataset', async ({ page }) => {
    await mockRacePickerApi(page);
    await page.goto('/dodaj-ali-popravi-tek/');
    await waitForProposalRuntime(page);
    await page.getByRole('radio', { name: 'Popravek ali dopolnitev obstoječega teka' }).check();
    await page.getByTestId('race-picker-search').fill('Prihodnji tek 2027');
    await page.getByRole('option', { name: /Prihodnji tek 2027/ }).click();

    await expect(page).toHaveURL(/year=2027/);
    await expect(page).toHaveURL(/registrationMinEur=27/);
    await expect(page).not.toHaveURL(/registrationMinEur=16/);
    await expect(page.getByTestId('additional-entry-fee-min')).toHaveValue('27');
    await expect(page.getByTestId('additional-registration-deadline')).toHaveValue('2027-07-01');
  });

  test('race picker loading failure still allows manual correction entry', async ({ page }) => {
    await mockRacePickerApi(page, true);
    await page.goto('/dodaj-ali-popravi-tek/');
    await waitForProposalRuntime(page);
    await page.getByRole('radio', { name: 'Popravek ali dopolnitev obstoječega teka' }).check();
    await expect(page.getByTestId('race-picker')).toBeVisible();
    await page.getByTestId('race-picker-manual').click();
    await expect(page.locator('#proposal-date')).toBeVisible();
  });

  test('combined existing change requires race identity, maps categories, and posts exact payload', async ({ page }) => {
    const form = await interceptForm(page);
    await page.goto('/dodaj-ali-popravi-tek/');
    await waitForProposalRuntime(page);
    await page.getByRole('radio', { name: 'Popravek ali dopolnitev obstoječega teka' }).check();
    await expect(page.getByTestId('race-picker')).toBeVisible();
    await page.getByTestId('race-picker-manual').click();
    await expect(page.getByText('Kaj želite popraviti ali dopolniti?')).toBeVisible();
    await expect(page.getByTestId('structured-additional-section')).toBeVisible();
    await expect(page.getByText('Izberite osnovni popravek ali spodaj vnesite dodatne podatke v ločena polja.')).toBeVisible();
    await expect(page.locator('#proposal-date')).toBeVisible();
    await expect(page.locator('#proposal-date')).toHaveAttribute('required', '');
    await expect(page.getByRole('textbox', { name: 'Naziv prireditve' })).toHaveAttribute('required', '');
    await expect(page.getByRole('textbox', { name: 'Kraj', exact: true })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Kraj', exact: true })).toHaveAttribute('required', '');
    await expect(page.getByRole('combobox', { name: 'Regija' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Ali ste organizator?' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Ali je za izbrano leto že objavljen uradni razpis ali uradna objava?' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Uradni vir (neobvezno)', exact: true })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Kontaktni e-naslov' })).toHaveAttribute('required', '');
    await expect(page.locator('input[name="proposal-change-category"][value="Popravek napačnega dodatnega podatka"]')).toHaveCount(0);
    await expect(page.getByTestId('additional-correction-intent')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Vnesite manjkajoče ali pravilne podatke' })).toHaveAttribute('placeholder', 'Navedite manjkajoči ali pravilen podatek.');
    const additionalBox = await page.locator('[data-additional-section]').boundingBox();
    const descriptionBox = await page.getByRole('textbox', { name: 'Vnesite manjkajoče ali pravilne podatke' }).boundingBox();
    expect(additionalBox && descriptionBox && additionalBox.y < descriptionBox.y).toBeTruthy();
    await expect(page.getByRole('checkbox', { name: 'Datum ali ura', exact: true })).toBeVisible();
    await page.getByRole('checkbox', { name: 'Datum ali ura', exact: true }).check();

    await page.getByRole('textbox', { name: 'Vnesite manjkajoče ali pravilne podatke' }).fill('Datum naj bo 13. 9. 2026.');
    await page.getByTestId('additional-entry-fee-min').fill('20');
    await page.getByTestId('additional-entry-fee-max').fill('25');
    await page.getByTestId('additional-entry-fee-description').fill('Cena je odvisna od razdalje.');
    await page.getByRole('textbox', { name: 'Kontaktni e-naslov' }).fill('igor@gmail');
    await page.getByRole('button', { name: 'Pošlji predlog' }).click();
    await expect(page.getByRole('alert')).toContainText('Datum');
    await expect(page.getByRole('alert')).toContainText('Naziv prireditve');
    await page.locator('#proposal-date').fill('2026-09-12');
    await page.getByRole('textbox', { name: 'Naziv prireditve' }).fill('Tek z dodatnimi podatki');
    await page.getByRole('textbox', { name: 'Kraj', exact: true }).fill('Kranj');
    await page.getByRole('combobox', { name: 'Regija' }).selectOption('Gorenjska');
    await page.getByRole('combobox', { name: 'Ali ste organizator?' }).selectOption('Ne');
    await page.getByRole('combobox', { name: 'Ali je za izbrano leto že objavljen uradni razpis ali uradna objava?' }).selectOption('Ne vem');
    await page.locator('#proposal-source').fill('https://example.com/vir');
    await page.getByRole('button', { name: 'Pošlji predlog' }).click();
    await expect(page.getByTestId('additional-correction-intent')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('alert')).toContainText('Vrsta dopolnitve');
    await page.getByTestId('additional-correction-intent').selectOption('correcting');
    await expect(page.getByTestId('additional-correction-intent')).not.toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('alert')).toContainText('Kontaktni e-naslov');
    await page.getByRole('textbox', { name: 'Kontaktni e-naslov' }).fill('test@example.com');
    await expect(page.getByRole('alert')).toBeHidden();
    await page.getByRole('button', { name: 'Pošlji predlog' }).click();

    await expect.poll(() => form.getSubmissions()).toBe(1);
    const payload = form.getPayload();
    expect(payload?.get(contract.fields.proposalType)).toBe('Popravek obstoječega vnosa v koledarju');
    expect(payload?.get(contract.fields.date)).toBe('2026-09-12');
    expect(payload?.get(contract.fields.title)).toBe('Tek z dodatnimi podatki');
    const description = normalizeLineEndings(payload?.get(contract.fields.description));
    expect(description).toContain('Izbrane vrste sprememb: Datum ali ura');
    expect(description).toContain('Datum naj bo 13. 9. 2026.');
    expect(description).toContain('Najnižja prijavnina: 20');
    expect(description).toContain('Najvišja prijavnina: 25');
    expect(description).toContain('Opis prijavnine: Cena je odvisna od razdalje.');
    expect(payload?.getAll(contract.fields.additionalData)).toEqual(['Prijavnina / startnina', 'Popravek napačnega dodatnega podatka']);
    expect(payload?.get(contract.fields.place)).toBe('Kranj');
    expect(payload?.get(contract.fields.region)).toBe('Gorenjska');
    expect(payload?.get(contract.fields.organizer)).toBe('Ne');
    expect(payload?.get(contract.fields.officialAnnouncement2026)).toBe('Ne vem');
  });


  test('protected POST preserves canonical business values', async ({ page }) => {
    const form = await interceptForm(page);
    await page.goto('/dodaj-ali-popravi-tek/');
    await waitForProposalRuntime(page);
    await enterSlovenianManualCorrectionMode(page);
    await page.locator('#proposal-date').fill('2026-09-12');
    await page.getByRole('textbox', { name: 'Naziv prireditve' }).fill('Tek za pariteto');
    await page.getByRole('textbox', { name: 'Kraj', exact: true }).fill('Kranj');
    await page.getByRole('combobox', { name: 'Regija' }).selectOption('Gorenjska');
    await page.locator('#proposal-source').fill('https://example.com/vir');
    await page.getByTestId('additional-entry-fee-min').fill('20');
    await page.getByTestId('additional-route-url').fill('ftp://example.com/trasa');
    await page.getByRole('button', { name: 'Pošlji predlog' }).click();
    await expect(page.locator('#proposal-route-error')).toBeVisible();
    await expect.poll(() => form.getSubmissions()).toBe(0);
    await page.getByTestId('additional-route-url').fill('https://example.com/trasa');
    await expect(page.locator('#proposal-route-error')).toBeHidden();
    await page.getByTestId('additional-correction-intent').selectOption('correcting');
    await page.getByRole('combobox', { name: 'Ali ste organizator?' }).selectOption('Ne');
    await page.getByRole('combobox', { name: 'Ali je za izbrano leto že objavljen uradni razpis ali uradna objava?' }).selectOption('Ne vem');
    await page.getByRole('textbox', { name: 'Kontaktni e-naslov' }).fill('parity@example.com');
    await page.getByRole('button', { name: 'Pošlji predlog' }).click();
    await expect.poll(() => form.getSubmissions()).toBe(1);
    const payload = form.getPayload();
    expect(payload?.get(contract.fields.title)).toBe('Tek za pariteto');
    expect(payload?.get(contract.fields.description)).toContain('20');

  });

  test('reset clears structured additional fields', async ({ page }) => {
    await page.goto('/dodaj-ali-popravi-tek/');
    await waitForProposalRuntime(page);
    await enterSlovenianManualCorrectionMode(page);
    await page.getByTestId('additional-entry-fee-min').fill('20');
    await page.getByTestId('additional-entry-fee-max').fill('25');
    await page.getByTestId('additional-entry-fee-description').fill('Različne razdalje');
    await page.getByTestId('additional-registration-deadline').fill('2026-08-10');
    await page.getByTestId('additional-race-day-registration').selectOption('Da');
    await page.getByTestId('additional-elevation').fill('650');
    await page.getByTestId('additional-route-url').fill('https://example.com/trasa');
    await page.getByTestId('additional-other').fill('Drugo besedilo');
    await page.getByTestId('additional-correction-intent').selectOption('missing');
    await page.getByRole('button', { name: 'Počisti obrazec' }).click();
    await expect(page.getByTestId('additional-entry-fee-min')).toHaveValue('');
    await expect(page.getByTestId('additional-entry-fee-max')).toHaveValue('');
    await expect(page.getByTestId('additional-entry-fee-description')).toHaveValue('');
    await expect(page.getByTestId('additional-registration-deadline')).toHaveValue('');
    await expect(page.getByTestId('additional-race-day-registration')).toHaveValue('');
    await expect(page.getByTestId('additional-elevation')).toHaveValue('');
    await expect(page.getByTestId('additional-route-url')).toHaveValue('');
    await expect(page.getByTestId('additional-other')).toHaveValue('');
    await expect(page.getByTestId('additional-correction-intent')).toHaveValue('');
  });

  test('Other shows only relevant fields and posts exact payload without hidden blockers', async ({ page }) => {
    const form = await interceptForm(page);
    await page.goto('/dodaj-ali-popravi-tek/');
    await waitForProposalRuntime(page);
    await page.getByRole('link', { name: 'Drugo vprašanje ali sporočilo' }).click();
    await waitForProposalRuntime(page);
    for (const selector of ['#proposal-date', '#proposal-title', '#proposal-place', '#proposal-region', '[data-additional-section]', '[data-field-row="announcement"]']) await expect(page.locator(selector)).toBeHidden();
    await expect(page.getByRole('combobox', { name: 'Ali ste organizator?' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Uradni vir (neobvezno)', exact: true })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Opis oziroma podrobnosti' })).toHaveAttribute('required', '');
    await expect(page.locator('#proposal-description')).toHaveAttribute('placeholder', 'Napišite sporočilo ali pojasnite predlog.');
    await expect(page.getByRole('textbox', { name: 'Kontaktni e-naslov' })).toHaveAttribute('required', '');
    await page.locator('#proposal-source').fill('https://example.com/drugo');
    await page.getByRole('combobox', { name: 'Ali ste organizator?' }).selectOption('Ne');
    await page.getByRole('textbox', { name: 'Opis oziroma podrobnosti' }).fill('Splošno vprašanje o koledarju.');
    await page.getByRole('textbox', { name: 'Kontaktni e-naslov' }).fill('other@example.com');
    await page.getByRole('button', { name: 'Pošlji predlog' }).click();
    await expect.poll(() => form.getSubmissions()).toBe(1);
    const payload = form.getPayload();
    expect(payload?.get(contract.fields.proposalType)).toBe('Drugo');
    expect(payload?.get(contract.fields.description)).toBe('Splošno vprašanje o koledarju.');
    expect(payload?.get(contract.fields.email)).toBe('other@example.com');
    expect(payload?.get(contract.fields.date)).toBe('2026-01-01');
    expect(payload?.get(contract.fields.title)).toBe('Drugo');
    expect(payload?.get(contract.fields.place)).toBe('Ni navedeno');
    expect(payload?.get(contract.fields.region)).toBe(contract.values.regions.at(-1));
    expect(payload?.get(contract.fields.organizer)).toBe('Ne');
    expect(payload?.get(contract.fields.officialAnnouncement2026)).toBe('Ne vem');
  });


  test('selected race prefill does not create a false initial diff', async ({ page }) => {
    await page.goto(`/dodaj-ali-popravi-tek/?${zagorjeContextQuery}`);
    await waitForProposalRuntime(page);
    await expect(page.getByTestId('basic-correction-date')).toHaveValue('2026-08-01');
    await expect(page.getByTestId('basic-correction-title')).toHaveValue('21. Tek in pohod po Zagorski dolini');
    await expect(page.getByTestId('basic-correction-place')).toHaveValue('Zagorje ob Savi');
    await expect(page.getByTestId('basic-correction-region')).toHaveValue('Zasavska');
    await expect(page.getByTestId('basic-correction-start-time')).toHaveValue('18:00');
    await expect(page.getByTestId('basic-correction-distances')).toHaveValue('0,2 km · 0,3 km · 0,5 km · 1 km · 4,6 km · 7,5 km · 10,3 km');
    const surface = page.getByTestId('basic-correction-surface');
    await expect(surface).toHaveValue('cesta');
    await expect(surface.locator('option[value="cesta"]')).toHaveCount(1);
    await expect(surface.locator('option').filter({ hasText: /^Cesta$/ })).toHaveCount(1);
    await expect(surface.locator('option[value="Cesta"]')).toHaveCount(0);
    await expect(page.getByTestId('additional-entry-fee-min')).toHaveValue('15');
    await expect(page.getByTestId('additional-entry-fee-max')).toHaveValue('25');
    await expect(page.getByTestId('additional-entry-fee-description')).toHaveValue('Otroški teki');
    await expect(page.getByTestId('additional-registration-deadline')).toHaveValue('2026-08-01');
    await expect(page.getByTestId('additional-cheaper-registration')).toHaveValue('2026-07-27');
    await expect(page.getByTestId('additional-race-day-registration')).toHaveValue('Da');
    await expect(page.locator('[data-changed="true"]')).toHaveCount(0);
    await expect(page.locator('[data-change-summary] .change-chip')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Pošlji predlog' })).toBeVisible();

    const startTimeCard = page.locator('[data-basic-card="startTime"]');
    await page.getByTestId('basic-correction-start-time').fill('19:00');
    await expect(page.locator('[data-changed="true"]')).toHaveCount(1);
    await expect(page.locator('[data-change-summary] .change-chip')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Pošlji spremembo' })).toBeVisible();
    await startTimeCard.getByRole('button', { name: 'Razveljavi' }).click();
    await expect(page.getByTestId('basic-correction-start-time')).toHaveValue('18:00');
    await expect(page.locator('[data-changed="true"]')).toHaveCount(0);
    await expect(page.locator('[data-change-summary] .change-chip')).toHaveCount(0);
  });

  test('context mode hides complete identity and uses compact structured correction fields', async ({ page }) => {
    const form = await interceptForm(page);
    await page.goto(`/dodaj-ali-popravi-tek/?${completeContextQuery}`);
    await waitForProposalRuntime(page);

    await expect(page.locator('.proposal-type-fieldset')).toBeHidden();
    await expect(page.locator('[data-context-existing-radio]')).toBeChecked();
    await expect(page.locator('[data-correction-context]')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Trenutno objavljeni podatki' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Popravi|Dopolni|Dopolnite manjkajoče podatke/ })).toHaveCount(0);
    await expect(page.getByText('Dolgi Šmarnogorski tek').first()).toBeVisible();
    await expect(page.getByText('1. 5. 2027 · Ljubljana · Osrednjeslovenska')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Vnesite spremembe' })).toBeVisible();
    const correctionInstruction = page.getByText('Spremenite samo podatke, ki jih želite popraviti. Če obstoječo vrednost izbrišete, predlagate odstranitev tega podatka.', { exact: true });
    await expect(correctionInstruction).toBeVisible();
    await expect(correctionInstruction).toHaveCount(1);

    for (const selector of ['#proposal-date', '#proposal-title', '#proposal-place', '#proposal-region']) {
      await expect(page.locator(selector)).toBeHidden();
      await expect(page.locator(selector)).toBeEnabled();
    }
    await expect(page.locator('#proposal-date')).toHaveValue('2027-05-01');
    await expect(page.locator('#proposal-title')).toHaveValue('Dolgi Šmarnogorski tek');
    await expect(page.locator('#proposal-place')).toHaveValue('Ljubljana');
    await expect(page.locator('#proposal-region')).toHaveValue('Osrednjeslovenska');
    const descriptionInput = page.locator('#proposal-description');
    const descriptionRequiredMark = page.locator('[data-field-row="description"] [data-required-mark]');
    await expect(descriptionInput).toHaveValue('');
    await expect(descriptionRequiredMark).toBeVisible();
    await expect(descriptionInput).toHaveAttribute('required', '');
    await expect(page.getByText('Če ne spremenite nobenega zgornjega polja, tukaj opišite predlog. Sicer je pojasnilo neobvezno.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Dodajte nov tek' })).toHaveAttribute('href', '/dodaj-ali-popravi-tek/?mode=new');

    await expect(page.getByTestId('structured-basic-section')).toBeVisible();
    await expect(page.getByTestId('basic-correction-date')).toHaveValue('2027-05-01');
    await expect(page.getByTestId('basic-correction-title')).toHaveValue('Dolgi Šmarnogorski tek');
    await expect(page.getByTestId('basic-correction-notice-url')).toHaveValue('https://example.com/razpis');
    await expect(page.getByTestId('basic-correction-date')).toHaveAttribute('data-original-value', '2027-05-01');
    await expect(page.getByTestId('basic-correction-date')).not.toHaveAttribute('data-changed', 'true');

    await expect(page.getByTestId('structured-additional-section')).not.toHaveAttribute('open', '');
    await expect(page.getByTestId('structured-additional-section').locator('summary')).toHaveText('Prijava, cena in trasa');
    await expect(page.getByTestId('additional-entry-fee-min')).toHaveValue('20');
    await expect(page.getByTestId('additional-entry-fee-max')).toHaveValue('25');
    const feeDescription = page.getByTestId('additional-entry-fee-description');
    expect(await feeDescription.evaluate((field) => field.tagName)).toBe('TEXTAREA');
    await expect(feeDescription).toHaveAttribute('rows', '3');
    await expect(page.getByTestId('additional-entry-fee-description')).toHaveValue('Različne razdalje');
    await expect(page.getByTestId('additional-registration-deadline')).toHaveValue('2027-04-20');
    await expect(page.getByTestId('additional-route-url')).toHaveValue('https://example.com/trasa');
    await expect(page.getByTestId('additional-entry-fee-min')).toHaveAttribute('data-original-value', '20');
    await expect(page.getByTestId('additional-correction-intent')).toBeHidden();
    await page.getByTestId('basic-correction-date').fill('2027-05-02');
    await expect(descriptionRequiredMark).toBeHidden();
    await expect(descriptionInput).not.toHaveAttribute('required', '');
    await expect(page.getByTestId('basic-correction-date')).toHaveAttribute('data-changed', 'true');
    const dateCard = page.locator('[data-basic-card="date"]');
    await expect(dateCard.getByText('Spremenjeno', { exact: true })).toBeVisible();
    await expect(page.locator('[data-change-summary]')).toContainText('Spremenjeni podatki (1)');
    await expect(page.getByRole('button', { name: 'Pošlji spremembo' })).toBeVisible();
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Počisti vnesene spremembe' }).click();
    await expect(page.getByTestId('basic-correction-date')).toHaveValue('2027-05-01');
    await expect(page.getByTestId('basic-correction-date')).not.toHaveAttribute('data-changed', 'true');
    await expect(dateCard).not.toHaveAttribute('data-changed');
    await expect(dateCard.getByText('Spremenjeno', { exact: true })).toBeHidden();
    await expect(dateCard.getByRole('button', { name: 'Razveljavi' })).toBeHidden();
    await expect(descriptionRequiredMark).toBeVisible();
    await expect(descriptionInput).toHaveAttribute('required', '');
    await expect(page.getByRole('button', { name: 'Pošlji predlog' })).toBeVisible();

    await expect(page.locator('[data-change-options-details]')).toBeHidden();
    await expect(page.locator('[data-context-other-option]')).toBeHidden();
    await expect(page.getByTestId('additional-correction-intent')).toBeHidden();

    await page.getByRole('button', { name: 'Pošlji predlog' }).click();
    await expect(page.getByRole('alert')).toContainText('Vnesite vsaj en popravek ali dopolnitev');
    await expect.poll(() => form.getSubmissions()).toBe(0);

    await descriptionInput.fill('Obstoječe besedilo ostane.');
    await page.getByTestId('basic-correction-date').fill('2027-05-02');
    await expect(descriptionRequiredMark).toBeHidden();
    await expect(descriptionInput).not.toHaveAttribute('required', '');
    const additionalDetails = page.getByTestId('structured-additional-section');
    await additionalDetails.locator('summary').click();
    await expect(additionalDetails).toHaveAttribute('open', '');
    await expect(page.getByTestId('additional-entry-fee-min')).toBeVisible();
    await page.getByTestId('additional-entry-fee-min').fill('25');
    await page.getByTestId('additional-route-url').fill('');
    await expect(page.getByTestId('additional-route-url')).toHaveAttribute('data-changed', 'true');
    await expect(page.getByTestId('structured-additional-section')).toHaveAttribute('open', '');
    const submitChangesButton = page.getByRole('button', { name: 'Pošlji 3 spremembe' });
    await expect(submitChangesButton).toBeVisible();
    await submitChangesButton.click();
    await expect(page.getByRole('alert')).not.toContainText('Vnesite vsaj en popravek ali dopolnitev');
    await expect(page.getByRole('alert')).toContainText('Ali ste organizator?');
    await expect(page.getByRole('alert')).toContainText('Kontaktni e-naslov');
    await expect.poll(() => form.getSubmissions()).toBe(0);

    await page.getByRole('combobox', { name: 'Ali ste organizator?' }).selectOption('Ne');
    await page.getByRole('combobox', { name: 'Ali je za izbrano leto že objavljen uradni razpis ali uradna objava?' }).selectOption('Da');
    await page.getByRole('textbox', { name: 'Kontaktni e-naslov' }).fill('context@example.com');
    await submitChangesButton.click();

    await expect.poll(() => form.getSubmissions()).toBe(1);
    const payload = form.getPayload();
    expect(payload?.get(contract.fields.proposalType)).toBe('Popravek obstoječega vnosa v koledarju');
    expect(payload?.get(contract.fields.date)).toBe('2027-05-01');
    expect(payload?.get(contract.fields.title)).toBe('Dolgi Šmarnogorski tek');
    expect(payload?.get(contract.fields.place)).toBe('Ljubljana');
    expect(payload?.get(contract.fields.region)).toBe('Osrednjeslovenska');
    const description = String(payload?.get(contract.fields.description) ?? '');
    expect(description).toContain('Trenutno: 2027-05-01');
    expect(description).toContain('Predlagano: 2027-05-02');
    expect(description).toContain('Obstoječe besedilo ostane.');
    expect(description).toContain('Najnižja prijavnina');
    expect(description).toContain('Trenutno: 20');
    expect(description).toContain('Predlagano: 25');
    expect(description).toContain('Trenutno: https://example.com/trasa');
    expect(description).toContain('Predlagano: ODSTRANI PODATEK');
    expect(payload?.getAll(contract.fields.additionalData)).toEqual(['Prijavnina / startnina', 'Trasa / zemljevid / GPX', 'Popravek napačnega dodatnega podatka']);
  });

  test('context changes preselect ignores invalid and keeps chips unique', async ({ page }) => {
    await page.goto(`/dodaj-ali-popravi-tek/?${fullContextQuery}&changes=basic-date-time,NEVELJAVNO,basic-date-time`);
    await waitForProposalRuntime(page);
    await expect(page.locator('[data-published-details]')).toHaveCount(0);
    await expect(page.getByTestId('basic-correction-date')).toBeVisible();
    await expect(page.getByTestId('basic-correction-date')).toHaveValue('2027-05-01');
    await expect(page.locator('input[name="proposal-change-category"][value="basic-date-time"]')).not.toBeChecked();
    await expect(page.locator('input[name="proposal-change-category"][value="Višinski metri"]')).toHaveCount(0);
    await expect(page.locator('[data-change-summary] .change-chip')).toHaveCount(0);
  });

  test('context generic entry is compact and does not show legacy basic groups', async ({ page }) => {
    await page.goto(`/dodaj-ali-popravi-tek/?${fullContextQuery}`);
    await waitForProposalRuntime(page);
    await expect(page.locator('[data-published-details]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Dopolnite manjkajoče podatke' })).toHaveCount(0);
    await expect(page.locator('input[name="proposal-change-category"]:checked')).toHaveCount(0);
    await expect(page.getByTestId('basic-correction-notice-url')).toHaveValue('https://example.com/razpis');
    await expect(page.locator('[data-change-options-details]')).toBeHidden();
    await expect(page.locator('[data-context-other-option]')).toBeHidden();
    await expect(page.locator('input[name="proposal-change-category"]:visible')).toHaveCount(0);
  });

  test('general mode query parameter can preselect new or other without race context', async ({ page }) => {
    await page.goto('/dodaj-ali-popravi-tek/?mode=new');
    await waitForProposalRuntime(page);
    await expect(page.getByRole('radio', { name: 'Nov tek' })).toBeChecked();
    await expect(page.getByRole('textbox', { name: 'Opis teka in dodatne informacije', exact: true })).toBeVisible();
    await expect(page.locator('#proposal-description')).toHaveAttribute('placeholder', 'Npr. razdalje, čas starta, vrsta podlage, prijavnina in povezava za prijavo.');
    await expect(page.getByText('Navedite manjkajoči ali pravilen podatek.')).toHaveCount(0);
    await page.goto('/dodaj-ali-popravi-tek/?mode=other');
    await waitForProposalRuntime(page);
    await expect(page.locator('[data-context-other-radio]')).toBeChecked();
    await expect(page.locator('input[name="proposal-type-ui"]')).toHaveCount(4);
    await expect(page.getByRole('combobox', { name: 'Ali ste organizator?' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Kontaktni e-naslov' })).toBeVisible();
    for (const selector of ['#proposal-date', '#proposal-title', '#proposal-place', '#proposal-region', '[data-additional-section]', '[data-field-row="announcement"]']) await expect(page.locator(selector)).toBeHidden();
    await expect(page.locator('#proposal-description')).toHaveAttribute('placeholder', 'Napišite sporočilo ali pojasnite predlog.');
  });

  test('selected context omits old missing-details action when no conservative missing category exists', async ({ page }) => {
    await page.goto(`/dodaj-ali-popravi-tek/?${completeContextQuery}`);
    await waitForProposalRuntime(page);
    await expect(page.locator('[data-published-details]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Dopolnite manjkajoče podatke' })).toHaveCount(0);
  });


  test('timeout keeps entered values and enables retry', async ({ page }) => {
    await page.addInitScript(() => {
      const nativeSetTimeout = window.setTimeout;
      window.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
        if (timeout === 20_000) return nativeSetTimeout(handler, 0, ...args);
        return nativeSetTimeout(handler, timeout, ...args);
      }) as typeof window.setTimeout;
    });
    const form = await interceptForm(page, { responseMode: 'hang' });
    await page.goto('/dodaj-ali-popravi-tek/?mode=new');
    await waitForProposalRuntime(page);
    await page.locator('#proposal-date').fill('2026-09-12');
    await page.getByRole('textbox', { name: 'Naziv prireditve' }).fill('Tek po timeoutu');
    await page.getByRole('textbox', { name: 'Kraj', exact: true }).fill('Maribor');
    await page.getByRole('combobox', { name: 'Regija' }).selectOption('Podravska');
    await page.getByRole('textbox', { name: 'Opis teka in dodatne informacije', exact: true }).fill('Opis ostane.');
    await page.getByRole('combobox', { name: 'Ali ste organizator?' }).selectOption('Ne');
    await page.getByRole('combobox', { name: 'Ali je za izbrano leto že objavljen uradni razpis ali uradna objava?' }).selectOption('Da');
    await page.getByRole('textbox', { name: 'Kontaktni e-naslov' }).fill('timeout@example.com');
    await page.getByRole('button', { name: 'Pošlji predlog' }).click();
    await expect.poll(() => form.getSubmissions()).toBe(1);
    await expect(page.getByRole('alert')).toContainText('Predloga trenutno ni bilo mogoče poslati.');
    await expect(page.getByRole('button', { name: 'Pošlji predlog' })).toBeEnabled();
    await expect(page.getByRole('textbox', { name: 'Naziv prireditve' })).toHaveValue('Tek po timeoutu');
    await expect(page.getByRole('textbox', { name: 'Opis teka in dodatne informacije', exact: true })).toHaveValue('Opis ostane.');
    await expect(page.getByRole('textbox', { name: 'Kontaktni e-naslov' })).toHaveValue('timeout@example.com');
  });

  test('confirmation timeout restores the localized confirmation button label', async ({ page }) => {
    const form = await interceptForm(page); await mockRacePickerApi(page); let claims = 0;
    await page.route('**/api/organizer-claim', async (route) => { claims += 1; await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ ok: false, status: 'UNAVAILABLE' }) }); });
    await page.goto(`/dodaj-ali-popravi-tek/?mode=confirm&${completeContextQuery}`); await waitForProposalRuntime(page);
    await page.locator('#confirmation-organization').fill('ŠD Test'); await page.locator('#confirmation-email').fill('org@example.com'); await page.locator('#confirmation-statement').check();
    await page.getByRole('button', { name: 'Potrdite podatke' }).click();
    await expect(page.getByRole('alert')).toContainText('Potrditev je začasno nedosegljiva.');
    await expect(page.getByRole('button', { name: 'Potrdite podatke', exact: true })).toBeEnabled();
    expect(claims).toBe(1); expect(form.getSubmissions()).toBe(0);
    expect(page.url()).not.toContain('org%40example.com'); expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  });

  test('stalled organizer claim aborts once and restores safe retry UX', async ({ page }) => {
    const form = await interceptForm(page); await mockRacePickerApi(page); let claims = 0;
    await page.route('**/api/organizer-claim', async (route) => { claims += 1; await new Promise((resolve) => setTimeout(resolve, 100)); await route.abort(); });
    await page.goto(`/dodaj-ali-popravi-tek/?mode=confirm&${completeContextQuery}`); await waitForProposalRuntime(page);
    await page.evaluate(() => { const nativeSetTimeout = window.setTimeout; window.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => timeout === 10_000 ? nativeSetTimeout(handler, 25, ...args) : nativeSetTimeout(handler, timeout, ...args)) as typeof window.setTimeout; });
    await page.locator('#confirmation-organization').fill('ŠD Test'); await page.locator('#confirmation-email').fill('org@example.com'); await page.locator('#confirmation-statement').check();
    await page.getByRole('button', { name: 'Potrdite podatke' }).click();
    await expect(page.getByRole('alert')).toContainText('Potrditev je začasno nedosegljiva.');
    await expect(page.getByRole('button', { name: 'Potrdite podatke', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Potrdite podatke', exact: true })).toBeEnabled();
    expect(claims).toBe(1); expect(form.getSubmissions()).toBe(0);
    await page.waitForTimeout(150); expect(claims).toBe(1);
    await expect(page.locator('#confirmation-organization')).toHaveValue('ŠD Test'); await expect(page.locator('#confirmation-email')).toHaveValue('org@example.com');
    expect(page.url()).not.toContain('org%40example.com'); expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  });

  test('proposal has no Google Forms fallback or private data in outbound URLs', async ({ page }) => {
    await interceptForm(page);
    await page.goto('/dodaj-ali-popravi-tek/?mode=new');
    await waitForProposalRuntime(page);
    await expect(page.locator('a[href*="docs.google.com/forms"], form[action*="docs.google.com/forms"], [data-correction-form-link], [data-submit-target]')).toHaveCount(0);
  });

  for (const lang of ['sl', 'en']) {
    test(`${lang} protected challenge errors preserve fields, reset token and retry same request safely`, async ({ page }) => {
      await interceptForm(page);
      const requests: any[] = [];
      await page.route('**/api/proposals', async route => {
        requests.push(route.request().postDataJSON());
        await route.fulfill({ status: requests.length === 1 ? 400 : 200, contentType: 'application/json', body: JSON.stringify(requests.length === 1 ? { ok: false, status: 'CHALLENGE_FAILED' } : { ok: true, status: 'DUPLICATE', receipt: '00000000-0000-4000-8000-000000000001' }) });
      });
      await page.goto(lang === 'en' ? '/en/add-or-correct-race/?mode=new' : '/dodaj-ali-popravi-tek/?mode=new');
      await waitForProposalRuntime(page);
      for (const [selector,value] of [['#proposal-date','2027-05-15'],['#proposal-title','Sintetični tek'],['#proposal-place','Kranj'],['#proposal-description','Sintetični opis.'],['#proposal-email','synthetic@example.com']]) await page.locator(selector).fill(value);
      await page.locator('#proposal-region').selectOption('Gorenjska'); await page.locator('#proposal-organizer').selectOption('Ne'); await page.locator('#proposal-announcement').selectOption('Ne vem');
      await page.locator('[data-submit-button]').click();
      await expect(page.getByRole('alert')).toContainText(lang === 'en' ? 'Spam verification failed' : 'Preverjanje proti spamu ni uspelo');
      await expect(page.locator('#proposal-title')).toHaveValue('Sintetični tek'); await expect(page.locator('[data-submit-button]')).toBeEnabled();
      await page.locator('[data-submit-button]').click();
      await expect(page.getByRole('alert')).toContainText(lang === 'en' ? 'received for review' : 'sprejet v pregled');
      expect(requests.length).toBe(2); expect(requests[0].requestId).toBe(requests[1].requestId); expect(requests[0].turnstileToken).not.toBe(requests[1].turnstileToken);
    });
  }
  for (const width of [390, 768, 1440]) {
    test(`protected form stays keyboard accessible without horizontal overflow at ${width}px`, async ({ page }, testInfo) => {
      const errors = collectConsoleErrors(page); await interceptForm(page); await page.setViewportSize({ width, height: 900 });
      await page.goto('/dodaj-ali-popravi-tek/?mode=new'); await waitForProposalRuntime(page);
      await page.locator('#proposal-title').focus(); await page.keyboard.type('Sintetični tek'); await page.keyboard.press('Tab'); await expect(page.locator('#proposal-place')).toBeFocused();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`dev023-form-${width}.png`), fullPage: true });
      await assertNoConsoleErrors(page, errors);
    });
  }

  test('temporary Turnstile script failure can reload and retry without losing the proposal', async ({ page }) => {
    const submitted = await interceptForm(page); let scriptRequests = 0;
    await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js**', async route => {
      scriptRequests += 1;
      if (scriptRequests === 1) return route.abort();
      await route.fulfill({ contentType: 'application/javascript', body: `window.turnstile = { render: (_node, options) => { options.callback('recovered-token'); return 0; }, reset: () => {} };` });
    });
    await page.goto('/dodaj-ali-popravi-tek/?mode=new'); await waitForProposalRuntime(page);
    await expect(page.getByRole('alert')).toContainText('Preverjanje proti spamu ni uspelo');
    for (const [selector,value] of [['#proposal-date','2027-05-15'],['#proposal-title','Ohranjen sintetični tek'],['#proposal-place','Kranj'],['#proposal-description','Sintetični opis.'],['#proposal-email','synthetic@example.com']]) await page.locator(selector).fill(value);
    await page.locator('#proposal-region').selectOption('Gorenjska'); await page.locator('#proposal-organizer').selectOption('Ne'); await page.locator('#proposal-announcement').selectOption('Ne vem');
    await page.locator('[data-submit-button]').click();
    await expect.poll(() => scriptRequests).toBe(2); await page.waitForFunction(() => !!(window as any).turnstile);
    await expect(page.locator('#proposal-title')).toHaveValue('Ohranjen sintetični tek'); expect(submitted.getSubmissions()).toBe(0);
    await page.locator('[data-submit-button]').click(); await expect(page.getByRole('alert')).toContainText('sprejet v pregled'); expect(submitted.getSubmissions()).toBe(1);
  });

  test('stalled challenge script has a bounded deadline and preserves editable fields', async ({ page }) => {
    const form = await interceptForm(page);
    await page.addInitScript(() => { const nativeSetTimeout = window.setTimeout; window.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => nativeSetTimeout(handler, timeout === 8_000 ? 20 : timeout, ...args)) as typeof window.setTimeout; });
    await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js**', async () => new Promise(() => {}));
    await page.goto('/dodaj-ali-popravi-tek/?mode=new', { waitUntil: 'domcontentloaded' }); await waitForProposalRuntime(page);
    await expect(page.getByRole('alert')).toContainText('Preverjanje proti spamu ni uspelo');
    await expect(page.locator('[data-submit-button]')).toBeEnabled();
    await page.locator('#proposal-title').fill('Ohranjen osnutek'); await expect(page.locator('#proposal-title')).toHaveValue('Ohranjen osnutek'); expect(form.getSubmissions()).toBe(0);
  });
});

for (const lang of ['sl', 'en'] as const) {
  for (const width of [390, 1440]) {
    test(`new race and correction entry points: ${lang} ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.route('**/*', route => {
        const request = route.request();
        return new URL(request.url()).hostname === '127.0.0.1' && ['GET', 'HEAD'].includes(request.method())
          ? route.continue() : route.abort();
      });
      const en = lang === 'en';
      const organiser = en ? '/en/for-organizers/' : '/za-organizatorje/';
      const form = en ? '/en/add-or-correct-race/' : '/dodaj-ali-popravi-tek/';
      const finder = en ? '/en/find-races/' : '/iskalnik-tekov/';
      const race = `${en ? '/en/races' : '/tek'}/2027/r000018-hrastnik-trail-2027/`;
      await page.goto(organiser);
      const hero = page.locator('.organizer-hero-actions');
      await expect(hero.getByRole('link', { name: en ? 'Find your race' : 'Poiščite svoj tek' })).toHaveAttribute('href', finder);
      for (const [label, subject, bodyHint] of [
        [en ? 'Add a race by email' : 'Dodajte tek po e-pošti', en ? 'STK – New race' : 'STK – Nov tek', en ? 'Link to the official race information:' : 'Povezava do uradnega razpisa:'],
        [en ? 'Email a correction' : 'Pošljite popravek po e-pošti', en ? 'STK – Race information correction' : 'STK – Popravek podatkov o teku', en ? 'What has changed:' : 'Kaj se je spremenilo:'],
      ]) {
        const action = hero.getByRole('link', { name: label, exact: true });
        await expect(action).toBeVisible();
        const mail = new URL((await action.getAttribute('href'))!);
        expect(mail.protocol).toBe('mailto:');
        expect(mail.pathname).toBe('tekaski.koledar@gmail.com');
        expect(mail.searchParams.get('subject')).toBe(subject);
        expect(mail.searchParams.get('body')).toContain(bodyHint);
        expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      await expect(hero.getByRole('link', {name: en ? 'Email a correction' : 'Pošljite popravek po e-pošti'})).toHaveAttribute('href', /^mailto:/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await hero.getByRole('link', { name: en ? 'Add a new race' : 'Dodajte nov tek' }).click();
      await expect(page).toHaveURL(url => url.pathname === form && url.searchParams.get('mode') === 'new');
      await waitForProposalRuntime(page);
      await expect(page.locator('input[data-proposal-type-ui][value=new]')).toBeChecked();
      await page.goto(race);
      await openProfileGroup(page, 'smart-more');
      await page.locator('.event-detail-organizer-tools > details > summary').press('Enter');
      const panel = page.locator('.event-detail-organizer-panel').filter({ has: page.getByRole('heading', { name: en ? 'For organizers' : 'Za organizatorje', exact: true }) });
      const email = panel.getByRole('link', { name: en ? 'Email a correction' : 'Popravek po e-pošti' });
      await expect(email).toBeVisible();
      const url = new URL((await email.getAttribute('href'))!);
      expect(url.protocol).toBe('mailto:');
      expect(url.pathname).toBe('tekaski.koledar@gmail.com');
      expect(url.searchParams.get('body')).toContain('Hrastnik Trail');
      expect(url.searchParams.get('body')).toContain('https://tekaski-koledar.si' + race);
      expect(url.searchParams.get('body')).toContain(en ? 'Edition year: 2027' : 'Leto izvedbe: 2027');
      expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await panel.getByRole('link', { name: en ? 'Suggest a correction' : 'Predlagajte popravek' }).click();
      await expect(page).toHaveURL(url => url.pathname === form && url.searchParams.get('year') === '2027'
        && url.searchParams.get('eventKey')?.toLowerCase() === 'r000018');
      await waitForProposalRuntime(page);
      await expect(page.locator('[data-correction-context]')).toBeVisible();
    });
  }
}

for (const language of ['sl', 'en'] as const) {
  test(`organizer can review and correct the submitted email without duplicating a request: ${language}`, async ({ page }) => {
    const english = language === 'en';
    const path = english ? '/en/add-or-correct-race/' : '/dodaj-ali-popravi-tek/';
    const submit = page.getByRole('button', { name: english ? 'Confirm information' : 'Potrdite podatke', exact: true });
    const recovery = page.locator('[data-confirmation-email-recovery]');
    const email = page.locator('#confirmation-email');
    const edit = page.getByRole('button', { name: english ? 'Correct email address' : 'Popravite e-naslov' });
    const sender = 'office@example.com';
    const corrected = 'office@example21.com';
    const claims: Array<Record<string, unknown>> = [];
    await page.setViewportSize({ width: english ? 1440 : 320, height: 900 });
    const intercepted = await interceptForm(page);
    await mockRacePickerApi(page);
    await page.route('**/api/organizer-claim', async route => {
      claims.push(route.request().postDataJSON());
      await route.fulfill({ json: { ok: true, status: 'ACCEPTED' } });
    });
    const context = english ? completeContextQuery.replace('lang=sl', 'lang=en').replace('/tek/2027/', '/en/races/2027/') : completeContextQuery;
    await page.goto(`${path}?mode=confirm&${context}`);
    const url = page.url();
    await waitForProposalRuntime(page);
    await expect(email).toBeEnabled();
    await expect(email).toHaveAccessibleDescription(english ? /confirmation link to this address/ : /Potrditveno povezavo bomo poslali na ta naslov/);
    await page.locator('#confirmation-organization').fill('Test Club');
    await page.locator('#confirmation-contact').fill('Ana Test');
    await page.locator('#confirmation-statement').check();
    await email.fill(sender);
    await submit.click();
    await expect(recovery).toContainText(sender);
    await expect(page.getByRole('alert')).toContainText(english ? 'has not been verified yet' : 'E-naslov še ni potrjen');
    await expect(email).toBeDisabled();
    await expect(submit).toHaveCount(0);
    await page.keyboard.press('Tab');
    await expect(edit).toBeFocused();
    expect((await edit.boundingBox())!.height).toBeGreaterThanOrEqual(43.999);
    await page.keyboard.press('Enter');
    await expect(email).toBeFocused();
    await expect(email).toHaveValue(sender);
    await expect(recovery).toBeHidden();
    await expect(page.locator('#confirmation-contact')).toHaveValue('Ana Test');
    await email.fill(sender.toUpperCase());
    await submit.click();
    await expect(page.getByRole('alert')).toContainText(english ? 'already been submitted' : 'že oddali');
    expect(claims).toHaveLength(1);
    await email.fill(corrected);
    await submit.click();
    await expect(recovery).toContainText(corrected);
    expect(claims.map(x => x.organizer_email)).toEqual([sender, corrected]);
    expect(claims[0]).toEqual({ ...claims[1], organizer_email: sender });
    expect(intercepted.getSubmissions()).toBe(0);
    await expect(page).toHaveURL(url);
    expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
    const geometry = await page.evaluate(() => {
      const range = document.createRange();
      const overflowing = Array.from(document.querySelectorAll<HTMLElement>('body *')).filter(el => {
        if (!el.getClientRects().length) return false;
        range.selectNodeContents(el);
        return (el.getBoundingClientRect().right > innerWidth + 0.1) ||
          (el.childElementCount === 0 && range.getBoundingClientRect().right > innerWidth + 0.1) ||
          (el.childElementCount === 0 && el.scrollWidth > el.clientWidth + 1 && el.getBoundingClientRect().left + el.scrollWidth > innerWidth + 0.1);
      }).slice(0, 12).map(el => String(el.id || el.className || el.tagName));
      return { width: document.documentElement.scrollWidth, overflowing };
    });
    expect(geometry.width, geometry.overflowing.join(', ')).toBeLessThanOrEqual(english ? 1440 : 320);
  });
}
