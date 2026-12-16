import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { todayInMorocco } from '../src/lib/simpleBooking.js';

const origin = process.env.AMH_PREVIEW_ORIGIN || 'http://127.0.0.1:4173';
const label = process.env.AMH_QA_LABEL;
if (label && !/^[a-z0-9-]+$/i.test(label)) throw new Error('Invalid AMH_QA_LABEL');
const output = `dist-ssr/qa/mobile-journeys${label ? `/${label}` : ''}`;
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const records = [];
const languageFixtures = [
  { lang: 'fr', destination: 'Marrakech', placeId: '252', reject: 'Refuser les cookies optionnels', adults: 3 },
  { lang: 'en', destination: 'Essaouira', placeId: '251', reject: 'Reject optional cookies', adults: 1 },
  { lang: 'es', destination: 'Marrakech', placeId: '252', reject: 'Rechazar las cookies opcionales', adults: 3, extraRoom: true },
];
try {
  for (const fixture of languageFixtures) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce', recordVideo: { dir: output } });
    await context.tracing.start({ screenshots: true, snapshots: true });
    const page = await context.newPage();
    const requests = [];
    const errors = [];
    let releaseSnapshot;
    const holdSnapshot = new Promise((resolve) => { releaseSnapshot = resolve; });
    if (fixture.lang === 'es') await page.route('**/data/site-*.json', async (route) => { await holdSnapshot; await route.continue(); });
    let stepName = 'navigation';
    page.on('request', (request) => requests.push(request.url()));
    page.on('pageerror', (error) => errors.push(`${stepName}: ${error.message}`));
    page.on('console', (message) => { if (/Minified React error|AMH:/.test(message.text()) && message.type() === 'error') errors.push(`${stepName}: ${message.text()}`); });
    await page.route('https://www.simplebooking.it/portal/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Recorded test handoff</title>' }));
    try {
      await page.goto(`${origin}/${fixture.lang}/`, { waitUntil: 'domcontentloaded' });
      if (fixture.lang !== 'es') await page.locator('#root[data-enhanced="true"]').waitFor();
      stepName = 'refus consentement';
      await page.getByRole('button', { name: fixture.reject, exact: true }).tap();
      const hero = page.locator('.amh-home-hero');
      const picture = await hero.locator('picture.is-active img').evaluate((element) => ({ src: element.currentSrc, width: element.getBoundingClientRect().width }));
      assert.match(picture.src, /-portrait-/);
      assert(!requests.some((url) => /\/data\/catalog-/.test(url)), 'Catalogue complet chargé avant la visite de la collection');
      assert(!requests.some((url) => /hero-marrakech-(?!portrait)/.test(url)), 'Image desktop chargée par erreur sur un téléphone en portrait');

      stepName = 'choix destination';
      if (fixture.lang === 'es') assert.equal(await page.locator('#root').getAttribute('data-enhanced'), null);
      await hero.locator('[data-booking-field="destination"]').tap();
      releaseSnapshot();
      await page.getByRole('button', { name: fixture.destination, exact: true }).tap();
      stepName = 'choix dates';
      await hero.locator('[data-booking-field="dates"]').tap();
      const picker = page.locator('.rdp');
      await picker.waitFor();
      await picker.locator('button[name="next-month"]').tap();
      const today = new Date(`${todayInMorocco()}T00:00:00Z`);
      const day = (value) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, value)).toISOString().slice(0, 10);
      await picker.locator('button[name="day"]').filter({ hasText: /^12$/ }).tap();
      await picker.locator('button[name="day"]').filter({ hasText: /^15$/ }).tap();
      await page.keyboard.press('Escape');
      stepName = 'choix voyageurs';
      await hero.locator('[data-booking-field="guests"]').tap();
      const step = fixture.adults > 2 ? 'increment' : 'decrement';
      await page.getByRole('button', { name: step, exact: true }).first().tap();
      if (fixture.extraRoom) {
        await page.getByRole('button', { name: 'Añadir una habitación', exact: true }).tap();
        const secondRoom = page.locator('[data-radix-popper-content-wrapper]:visible section').last();
        await secondRoom.getByRole('button', { name: 'increment', exact: true }).last().tap();
        await secondRoom.getByRole('combobox', { name: 'Edad del niño 1' }).selectOption('4');
      }
      await page.keyboard.press('Escape');
      if (fixture.extraRoom) {
        stepName = 'changement de langue avec sélection';
        const labels = () => hero.locator('[data-booking-field]:not([data-booking-field="submit"])').allTextContents();
        const before = await labels();
        for (const [language, option] of [['en', 'English'], ['es', 'Español']]) {
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
          await page.getByRole('button', { name: 'Menu', exact: true }).filter({ visible: true }).first().tap();
          const sidebar = page.locator('div.fixed.z-\\[200\\]');
          await sidebar.getByRole('button', { name: /^(es|en)$/i }).tap();
          await sidebar.getByRole('option', { name: option, exact: false }).tap();
          await page.waitForURL(`${origin}/${language}/`);
          await page.locator(`html[lang="${language}"]`).waitFor({ state: 'attached' });
        }
        assert.deepEqual(await labels(), before, 'Destination, dates et répartition visibles après aller-retour de langue');
      }
      await page.screenshot({ path: `${output}/booking-${fixture.lang}-390.png`, animations: 'disabled' });

      const badge = new URL(await page.locator('[data-floating-book]').getAttribute('href'));
      const handoff = page.waitForRequest((request) => request.url().startsWith('https://www.simplebooking.it/portal/256'));
      stepName = 'transfert moteur';
      await hero.locator('[data-booking-field="submit"]').tap();
      const emitted = new URL((await handoff).url());
      assert.equal(emitted.searchParams.get('placeId'), fixture.placeId);
      assert.equal(emitted.searchParams.get('lang'), fixture.lang.toUpperCase());
      assert.equal(emitted.searchParams.get('in'), day(12));
      assert.equal(emitted.searchParams.get('out'), day(15));
      assert.equal(emitted.searchParams.get('cur'), 'EUR');
      assert.equal(emitted.searchParams.get('guests'), Array(fixture.adults).fill('A').join(',') + (fixture.extraRoom ? '|A,4' : ''));
      for (const key of ['placeId', 'lang', 'in', 'out', 'cur', 'guests']) assert.equal(badge.searchParams.get(key), emitted.searchParams.get(key));
      assert(!requests.some((url) => /googletagmanager\.com|google-analytics\.com|doubleclick\.net|googleadservices\.com/.test(url)));
      assert.deepEqual(errors, []);
      records.push({ ...fixture, checkin: day(12), checkout: day(15), guests: emitted.searchParams.get('guests'), firstTapBeforeHydration: fixture.lang === 'es', localeRoundTrip: Boolean(fixture.extraRoom), hero: picture.src, browser: browser.version() });
      console.log(`✓ ${fixture.lang.toUpperCase()} 390×844 : première photo portrait, sélection tactile, dates et occupation transférées.`);
    } finally {
      releaseSnapshot();
      await context.tracing.stop({ path: `${output}/booking-${fixture.lang}.zip` });
      await context.close();
    }
  }
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  try {
    const requests = [];
    page.on('request', (request) => requests.push(request.url()));
    await page.goto(`${origin}/fr/riad/riad-mazaya/`, { waitUntil: 'domcontentloaded' });
    await page.locator('#root[data-enhanced="true"]').waitFor();
    await page.getByRole('button', { name: languageFixtures[0].reject, exact: true }).tap();
    assert(!requests.some((url) => /\/data\/catalog-|google\.com\/maps|RiadGallery/.test(url)), 'Une fiche n’a pas besoin du catalogue global, de la carte ou de la galerie interactive au début');
    const gallery = page.locator('[data-thumb-strip]').getByRole('button', { name: /^galerie\s*:/i });
    await gallery.scrollIntoViewIfNeeded();
    await gallery.tap();
    const dialog = page.getByRole('dialog', { name: 'Galerie', exact: true });
    await dialog.waitFor();
    assert(requests.some((url) => /RiadGallery/.test(url)));
    await dialog.getByRole('button', { name: 'Fermer la galerie' }).tap();
    await dialog.waitFor({ state: 'hidden' });
    console.log('✓ Fiche Mazaya : galerie chargée à l’ouverture, sans catalogue global ni Google Maps au démarrage.');
    records.push({ route: '/fr/riad/riad-mazaya/', gallery: true });
  } finally { await context.close(); }
} finally {
  await browser.close();
  await writeFile(`${output}/report.json`, JSON.stringify(records, null, 2) + '\n');
}
