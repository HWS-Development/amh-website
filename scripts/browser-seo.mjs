import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { chromium, webkit } from 'playwright';

const port = process.env.AMH_QA_PORT || '4181';
const base = `http://127.0.0.1:${port}`;
const label = process.env.AMH_QA_LABEL;
if (label && !/^[a-z0-9-]+$/i.test(label)) throw new Error('Invalid AMH_QA_LABEL');
const artefacts = `dist-ssr/qa${label ? `/browser-${label}` : ''}`;
await mkdir(artefacts, { recursive: true });
const server = spawn(process.execPath, ['tools/preview.mjs', '--port', port], { stdio: 'inherit' });
const records = [];
const report = { version: null, tested: records, failures: [] };
const profile = 'riad/riad-mazaya/';
const copy = {
  fr: { reject: 'Refuser les cookies optionnels', prefs: 'Gestion des cookies', save: 'Enregistrer mes choix' },
  en: { reject: 'Reject optional cookies', prefs: 'Cookie settings', save: 'Save my choices' },
  es: { reject: 'Rechazar las cookies opcionales', prefs: 'Gestionar cookies', save: 'Guardar mis preferencias' },
};
const measure = /googletagmanager\.com\/gtag\/js|google-analytics\.com|doubleclick\.net|googleadservices\.com/;
const visible = (page, selector) => page.locator(`${selector}:visible`).first();
async function withScenario(name, run) {
  try { const data = await run(); records.push({ name, ...data }); console.log(`✓ ${name}`); }
  catch (error) { report.failures.push({ name, error: error.message }); console.error(`✗ ${name}: ${error.message}`); }
}

async function visit(browser, size, locale, callback, mode = {}) {
  const touch = size.width <= 850;
  const context = await browser.newContext({ viewport: size, screen: size, hasTouch: touch, isMobile: touch && size.width < 500,
    locale: `${locale}-${locale.toUpperCase()}`, reducedMotion: mode.motion ? 'no-preference' : 'reduce', javaScriptEnabled: mode.js !== false,
    ...(mode.video ? { recordVideo: { dir: artefacts, size: { width: 850, height: 600 } } } : {}),
  });
  const requests = [];
  await context.route(measure, (route) => { requests.push(route.request().url()); return route.fulfill({ contentType: 'application/javascript', body: '// Test: prevent sending any actual optional analytics.' }); });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (msg) => { if (msg.type() === 'error' && /Minified React error|AMH:|maximum update depth/.test(msg.text())) errors.push(msg.text()); });
  const resources = [];
  page.on('response', (response) => { if (response.url().startsWith(base) && response.status() >= 400 && response.request().resourceType() !== 'document') resources.push(`${response.status()} ${response.url()}`); });
  if (mode.video) await context.tracing.start({ screenshots: true, snapshots: true });
  const goto = async (path) => {
    const response = await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded', timeout: 20000 });
    assert.equal(response.status(), 200, path);
    if (mode.js !== false) await page.locator('#root[data-enhanced="true"]').waitFor();
    else assert.equal(await page.locator('#root').getAttribute('data-enhanced'), null);
  };
  try {
    const result = await callback({ page, context, goto, requests });
    if (!mode.allowErrors) assert.deepEqual(errors, [], 'Aucune exception de l’application, ni erreur d’hydratation');
    assert.deepEqual(resources, [], 'Aucune ressource locale manquante');
    return result;
  } finally {
    if (mode.video) await context.tracing.stop({ path: `${artefacts}/${mode.video}.zip` });
    await context.close();
  }
}

const reject = (page, locale) => page.getByRole('button', { name: copy[locale].reject, exact: true }).click();

let browser;
try {
  for (let i = 0; i < 70; i++) {
    if (await fetch(`${base}/robots.txt`).then((response) => response.ok).catch(() => false)) break;
    await pause(100);
    if (i === 69) throw new Error('Preview could not start');
  }
  browser = await chromium.launch();
  report.version = browser.version();

  await withScenario('HTTP : texte robots, XML, canonique, migration et 404 localisée', async () => {
    for (const [path, type] of [['/robots.txt', 'text/plain'], ['/sitemap.xml', 'application/xml'], ['/llms.txt', 'text/plain']]) {
      const response = await fetch(base + path); assert.equal(response.status, 200); assert(response.headers.get('content-type').startsWith(type));
    }
    const old = await fetch(`${base}/riad/riad-mazaya?lng=en&utm_source=journal`, { redirect: 'manual' });
    assert.equal(old.status, 301);
    assert.equal(old.headers.get('location'), '/en/riad/riad-mazaya/?utm_source=journal');
    const missing = await fetch(`${base}/es/riad/unknown-seo-test/`);
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get('content-language'), 'es');
    assert.match(await missing.text(), /Página no encontrada/);
    assert.equal((await fetch(`${base}/fr/hebergements/?page=2`)).headers.get('x-robots-tag'), 'noindex,follow');
    const oldCatalogue = await fetch(`${base}/fr/riads/?page=2&utm_source=journal`, { redirect: 'manual' });
    assert.equal(oldCatalogue.status, 301);
    assert.equal(oldCatalogue.headers.get('location'), '/fr/hebergements/?page=2&utm_source=journal');
    for (const [oldPath, target] of [['/fr/proprietes/', '/fr/hebergements/'], ['/en/stays/', '/en/properties/'], ['/es/alojamientos/', '/es/propiedades/']]) {
      const previous = await fetch(`${base}${oldPath}`, { redirect: 'manual' });
      assert.equal(previous.status, 301);
      assert.equal(previous.headers.get('location'), target);
    }
  });

  for (const lang of ['fr', 'en', 'es']) await withScenario(`Sans JS ${lang} : fiche, liens et photos locales`, async () => visit(browser, { width: 390, height: 844 }, lang, async ({ page, goto }) => {
    await goto(`/${lang}/${profile}`);
    assert.equal(await page.locator('html').getAttribute('lang'), lang);
    assert.match(await page.locator('h1').innerText(), /Riad Mazaya/i);
    assert(await page.locator('a[data-riad-contact="reserver"]').isVisible());
    assert.match(await page.locator('link[rel="canonical"]').getAttribute('href'), new RegExp(`/${lang}/${profile}$`));
    assert(await page.locator('main p').count() >= 2);
    const cover = page.locator('[data-perf-property-hero] img');
    await cover.evaluate((image) => image.decode());
    assert.match(await cover.evaluate((image) => image.currentSrc), /\/media\/riads\/.*\.(?:webp|avif)$/);
    assert.match(await page.locator('[data-perf-property-hero] source:not([type])').getAttribute('srcset'), /\.webp\b/);
    await page.screenshot({ path: `${artefacts}/no-js-${lang}-390.png`, animations: 'disabled', timeout: 12000 });
  }, { js: false }));

  await withScenario('Réservation FR à 320 px : champs incomplets, message visible et aucun transfert', async () => visit(browser, { width: 320, height: 740 }, 'fr', async ({ page, goto, context }) => {
    let transfers = 0;
    await context.route('https://www.simplebooking.it/**', (route) => { transfers++; return route.abort(); });
    await goto('/fr/');
    await reject(page, 'fr');
    await page.locator('.amh-home-hero [data-booking-field="submit"]').tap();
    await page.getByText('Dates Manquantes', { exact: true }).waitFor();
    assert.equal(transfers, 0);
    await page.screenshot({ path: `${artefacts}/booking-missing-dates-fr-320.png`, animations: 'disabled' });
  }));

  await withScenario('Sans JS ES : guide de Marrakech et première couverture du catalogue', async () => visit(browser, { width: 390, height: 844 }, 'es', async ({ page, goto }) => {
    await goto('/es/destinos/marrakech/');
    const guide = page.locator('[data-perf-destination-hero] img');
    await guide.evaluate((image) => image.decode());
    assert.match(await guide.evaluate((image) => image.currentSrc), /hero-marrakech-portrait-/);
    assert.equal(await page.locator('main h1').innerText(), 'Marrakech');
    await page.screenshot({ path: `${artefacts}/guide-es-390-no-js.png` });
    await goto('/es/propiedades/');
    const cover = page.locator('main article img[srcset]').first();
    assert.equal(await cover.getAttribute('fetchpriority'), 'high');
    assert.equal(await cover.getAttribute('loading'), 'eager');
    assert.equal(await page.locator('main article img[fetchpriority="high"]').count(), 1);
    await cover.scrollIntoViewIfNeeded();
    await cover.evaluate((image) => image.decode());
    assert.equal(await cover.evaluate((image) => image.checkVisibility({ opacityProperty: true, visibilityProperty: true })), true);
    assert(await page.locator('main article a[href^="/es/"]').count() > 0);
    await page.screenshot({ path: `${artefacts}/catalogue-es-390-no-js.png` });
  }, { js: false }));

  await withScenario('Sans JS FR : la pagination du catalogue sert de nouvelles fiches et conserve sa canonique', async () => visit(browser, { width: 390, height: 844 }, 'fr', async ({ page, goto }) => {
    await goto('/fr/hebergements/');
    const propertyHeadings = page.locator('[data-result-city]').getByRole('heading', { level: 2 });
    const first = await propertyHeadings.allTextContents();
    const next = page.getByRole('link', { name: 'Suivant', exact: true });
    assert.equal(await next.getAttribute('href'), '/fr/hebergements/?page=2');
    const nextPage = await page.goto(`${base}/fr/hebergements/?page=2`, { waitUntil: 'domcontentloaded' });
    assert.equal(nextPage.status(), 200);
    assert.equal(nextPage.headers()['x-robots-tag'], 'noindex,follow');
    const second = await propertyHeadings.allTextContents();
    assert(second.length > 0 && second.every((name) => !first.includes(name)), 'Le HTML de la deuxième page doit fournir de nouvelles fiches');
    assert.match(await page.locator('link[rel="canonical"]').getAttribute('href'), /\/fr\/hebergements\/$/);
  }, { js: false }));

  const catalogue = {
    fr: { slug: 'hebergements', title: 'Tous les hébergements', cta: 'Réserver à proximité', remove: 'Retirer le filtre de la ville' },
    en: { slug: 'properties', title: 'All Properties', cta: 'Book nearby', remove: 'Remove city filter' },
    es: { slug: 'propiedades', title: 'Todas las propiedades', cta: 'Reservar cerca', remove: 'Quitar el filtro de ciudad' },
  };
  for (const [lang, { slug, title, cta, remove }] of Object.entries(catalogue)) for (const width of [320, 1440]) {
    await withScenario(`Catalogue ${lang} ${width}px : CTA expériences, URL et titre localisés, sans crédits visibles`, async () => visit(browser, { width, height: 900 }, lang, async ({ page, goto }) => {
      await goto(`/${lang}/#experiences`);
      await reject(page, lang);
      // The hash can show the prerendered collection while its interactive
      // replacement is still loading. Wait before measuring/screenshotting it.
      await page.locator('#discover [data-carousel-next]:enabled').first().waitFor();
      const button = page.getByRole('link', { name: new RegExp(`^${cta}$`, 'i') }).and(page.locator('[data-experience-catalogue="marrakech-caleche"]'));
      const path = `/${lang}/${slug}/`;
      for (const [experience, city] of [['marrakech-caleche', 'marrakech'], ['essaouira-velo', 'essaouira'], ['ouarzazate-kasbah-oasis', 'ouarzazate']]) {
        assert.equal(await page.locator(`[data-experience-catalogue="${experience}"]`).getAttribute('href'), `${path}?city=${city}`);
      }
      assert.equal(await page.locator('body a[href="/media/credits-quartiers.txt"]').count(), 0);
      if (lang === 'fr') {
        await button.scrollIntoViewIfNeeded();
        await button.screenshot({ path: `${artefacts}/experiences-cta-fr-${width}.png`, animations: 'disabled' });
      }
      await button.click();
      await page.waitForURL(`${base}${path}?city=marrakech`);
      const h1 = page.getByRole('heading', { level: 1, name: title, exact: true });
      await h1.waitFor();
      const city = page.locator('[data-catalogue-city="marrakech"]');
      await city.waitFor();
      const resultCities = await page.locator('[data-result-city]').evaluateAll((items) => items.map((item) => item.dataset.resultCity));
      assert(resultCities.length > 0 && resultCities.every((value) => value === 'marrakech'), 'La sélection doit filtrer les résultats, pas seulement afficher un badge');
      assert.match(await page.locator('link[rel="canonical"]').getAttribute('href'), new RegExp(`${path}$`));
      assert.match(await page.locator('meta[name="robots"]').getAttribute('content'), /^noindex,follow/);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await h1.locator('xpath=../../..').screenshot({ path: `${artefacts}/catalogue-${lang}-${width}.png`, animations: 'disabled' });
      if (lang === 'fr' && width === 1440) {
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
        await visible(page, 'button[aria-haspopup="listbox"]').click();
        await page.getByRole('option', { name: /English/ }).click();
        await page.waitForURL(`${base}/en/properties/?city=marrakech`);
        await page.getByRole('heading', { level: 1, name: 'All Properties', exact: true }).waitFor();
        await city.waitFor();
      }
      if (lang === 'en' && width === 320) {
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.locator('#root[data-enhanced="true"]').waitFor();
        await city.waitFor();
        await page.getByRole('button', { name: remove, exact: true }).tap();
        await page.waitForURL(`${base}${path}`);
        await city.waitFor({ state: 'hidden' });
      }
    }));
  }

  for (const [lang, width] of [['fr', 1440], ['en', 390], ['es', 320]]) {
    await withScenario(`Cookies ${lang} ${width}px : lien à droite de HWS et boutons assortis à la réservation`, async () => visit(browser, { width, height: 844 }, lang, async ({ page, goto, requests }) => {
      await goto(`/${lang}/`);
      await reject(page, lang);
      const legal = page.locator('[data-legal-links]');
      const link = legal.getByRole('link', { name: copy[lang].prefs, exact: true });
      assert.equal(await page.locator('[data-hws-cookie-footer]:visible').count(), 0, 'Le bandeau de pied de page généré ne doit pas être doublé');
      await legal.scrollIntoViewIfNeeded();
      const alignment = await legal.evaluate((row) => {
        const entry = row.querySelector('[data-amh-cookie-settings]');
        const hws = row.querySelector('a[href="https://www.hospitalitywebservices.com/"]');
        const text = (anchor) => {
          const range = document.createRange();
          range.selectNodeContents(anchor);
          return range.getBoundingClientRect();
        };
        return { offsetRight: row.getBoundingClientRect().right - entry.getBoundingClientRect().right,
          dy: Math.abs(text(hws).bottom - text(entry).bottom), hit: entry.getBoundingClientRect().height };
      });
      assert(alignment.offsetRight <= 1 && alignment.dy <= 2 && alignment.hit >= 44, JSON.stringify(alignment));
      await legal.screenshot({ path: `${artefacts}/cookie-footer-${lang}-${width}.png`, animations: 'disabled' });
      await link.focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.documentElement.classList.contains('show--preferences'));
      const panel = page.locator('#cc-main .pm');
      const colors = await panel.evaluate((dialog) => ({
        booking: getComputedStyle(document.querySelector('.hero-booking [data-booking-field=submit]')).backgroundColor,
        buttons: [...dialog.querySelectorAll('.pm__footer .pm__btn')].map((button) => getComputedStyle(button).backgroundColor),
      }));
      assert.equal(colors.buttons.length, 3);
      assert(colors.buttons.every((background) => background === colors.booking), JSON.stringify(colors));
      assert.equal(await panel.locator('input[type="checkbox"]:not(:disabled):checked').count(), 0);
      await panel.screenshot({ path: `${artefacts}/cookie-preferences-${lang}-${width}.png`, animations: 'disabled' });
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.documentElement.classList.contains('show--preferences'));
      assert.equal(requests.length, 0);
      return { alignment, colors };
    }));
  }

  const matrix = [[320, 740], [390, 844], [430, 932], [844, 390], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]];
  for (const lang of ['fr', 'en', 'es']) for (const [width, height] of matrix) {
    await withScenario(`${lang} ${width}×${height} : accueil, fiche, contact`, async () => visit(browser, { width, height }, lang, async ({ page, goto, requests }) => {
      await goto(`/${lang}/`);
      await reject(page, lang);
      await page.evaluate(() => { window.scrollTo(0, 0); return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))); });
      assert.equal(requests.length, 0);
      const bounds = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth, hero: document.querySelector('.hero-content')?.getBoundingClientRect().height,
        band: document.querySelector('.amh-booking-band')?.getBoundingClientRect().height }));
      assert(bounds.scroll <= bounds.width + 1, 'Pas de débordement horizontal');
      const box = await visible(page, 'main [data-booking-field="submit"]').boundingBox();
      assert(box?.width >= 44 && box?.height >= 44 && box.y + box.height <= height + 1, 'CTA réservation visible au premier écran et ≥44px');
      if (width >= 1024 && height >= 650) { assert(Math.abs(bounds.hero - height * 0.9) <= 1); assert(Math.abs(bounds.band - height * 0.1) <= 1); }
      const sample = width === 390 || width === 1440;
      if (sample) await page.screenshot({ path: `${artefacts}/home-${lang}-${width}.png`, animations: 'disabled' });
      await goto(`/${lang}/${profile}`);
      assert.match(await page.locator('h1').innerText(), /Mazaya/i);
      const link = await page.locator('a[data-riad-contact="reserver"]').getAttribute('href');
      assert.equal(new URL(link).searchParams.get('lang'), lang.toUpperCase());
      if (sample) await page.screenshot({ path: `${artefacts}/riad-${lang}-${width}.png`, animations: 'disabled' });
      await goto(lang === 'es' ? '/es/contacto/' : `/${lang}/contact/`);
      assert(await page.locator('main a[href^="tel:+212"]').isVisible());
      await page.locator('main [data-map-frame]').scrollIntoViewIfNeeded();
      await page.locator('main iframe').waitFor({ state: 'attached' });
      assert.equal(await page.locator('main iframe').getAttribute('loading'), 'lazy');
      const map = await page.locator('main iframe').getAttribute('src');
      assert.match(decodeURIComponent(map), /38 Rue Tariq Bnou Ziad/);
      assert(await page.locator('footer a[href="https://www.hospitalitywebservices.com/"]').count() === 1);
      if (sample) await page.screenshot({ path: `${artefacts}/contact-${lang}-${width}.png`, animations: 'disabled' });
      return { hero: bounds.hero, bookingBand: bounds.band, cta: { width: box.width, height: box.height } };
    }));
  }

  await withScenario('Consentement propre, refus/reload, analytics seul, retrait, app FR→EN', async () => visit(browser, { width: 1440, height: 900 }, 'fr', async ({ page, context, goto, requests }) => {
    await goto(`/fr/${profile}`);
    assert.equal(await page.locator('#root #cc-main').count(), 0);
    assert.equal(requests.length, 0);
    await reject(page, 'fr');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#root[data-enhanced="true"]').waitFor();
    assert.equal(await page.locator('#cc-main .cm:visible').count(), 0);
    await page.locator('footer [data-amh-cookie-settings]').click();
    const panel = page.locator('#cc-main .pm');
    await panel.waitFor();
    await panel.locator('input[type="checkbox"]').nth(1).check();
    await Promise.all([page.waitForRequest((request) => request.url().includes('googletagmanager.com/gtag/js?id=G-BS4V21E0H6')),
      panel.getByRole('button', { name: copy.fr.save, exact: true }).click()]);
    await page.waitForFunction(() => window.hwsConsent.allowed('analytics') && !window.hwsConsent.allowed('marketing'));
    assert(requests.some((url) => url.includes('G-BS4V21E0H6')));
    assert(!requests.some((url) => url.includes('AW-18514629947')));
    await page.evaluate(() => window.scrollTo(0, 0));
    const picked = visible(page, 'button[aria-haspopup="listbox"]');
    await picked.click();
    await page.getByRole('option', { name: /English/ }).click();
    await page.waitForURL(`**/en/${profile}`);
    await page.locator('html[lang="en"]').waitFor({ state: 'attached' });
    assert.equal(await page.locator('link[rel="canonical"]').count(), 1);
    assert.match(await page.locator('link[rel="canonical"]').getAttribute('href'), /\/en\/riad\/riad-mazaya\/$/);
    await page.locator('footer [data-amh-cookie-settings]').click();
    await panel.getByRole('button', { name: copy.en.reject, exact: true }).click();
    await page.waitForFunction(() => window.hwsConsent && !window.hwsConsent.allowed('analytics'));
    assert((await context.cookies()).some((cookie) => cookie.name === 'hws_consent' || cookie.name.includes('consent') || cookie.name === 'cc_cookie'));
  }, { motion: true, video: 'consent-locale-desktop' }));

  await withScenario('Parcours tactile FR : menu, ville et fiche, 200 % zoom', async () => visit(browser, { width: 390, height: 844 }, 'fr', async ({ page, goto }) => {
    await goto('/fr/');
    await reject(page, 'fr');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('button', { name: 'Menu', exact: true }).filter({ visible: true }).first().tap();
    await visible(page, 'main + footer a[href="/fr/hebergements/"]').count();
    const drawer = page.locator('div.fixed.z-\\[200\\] nav').first();
    await drawer.getByRole('button', { name: /Destinations/i }).tap();
    await drawer.getByRole('link', { name: 'Marrakech', exact: true }).tap();
    await page.waitForURL('**/fr/destinations/marrakech/');
    await page.locator('main h1').waitFor();
    await goto('/fr/hebergements/marrakech/');
    assert.match(await page.locator('main h1').innerText(), /Riads à Marrakech/);
    const entry = page.locator('main a[href^="/fr/riad/"]').first();
    const href = await entry.getAttribute('href');
    await entry.tap();
    await page.waitForURL(`**${href}`);
    await page.locator('a[data-riad-contact="reserver"]').waitFor({ state: 'attached' });
    await page.evaluate(() => { document.body.style.zoom = '2'; });
    const zoom = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: document.documentElement.clientWidth }));
    return { zoom, route: href };
  }, { video: 'journey-fr-mobile' }));

  await withScenario('ES : carrousel activable au premier tap et galerie au clavier', async () => visit(browser, { width: 390, height: 844 }, 'es', async ({ page, goto }) => {
    await goto('/es/riad/riad-mazaya/');
    await reject(page, 'es');
    const next = page.getByRole('button', { name: 'Foto siguiente', exact: true });
    const hit = await next.boundingBox();
    assert(hit?.width >= 44 && hit?.height >= 44);
    await next.tap();
    const second = page.getByRole('img', { name: 'Riad Mazaya 2', exact: true });
    await second.waitFor();
    assert(await second.evaluate((image) => image.complete && image.naturalWidth > 0));
    await page.getByRole('button', { name: 'Foto anterior', exact: true }).tap();
    await page.getByRole('img', { name: 'Riad Mazaya 1', exact: true }).waitFor();
    const open = page.locator('[data-thumb-strip] [aria-haspopup="dialog"]');
    await open.focus();
    await page.keyboard.press('Enter');
    const gallery = page.getByRole('dialog');
    await gallery.waitFor();
    await page.keyboard.press('Escape');
    await gallery.waitFor({ state: 'hidden' });
  }, { motion: true, video: 'journey-es-photo-mobile' }));

  if (process.env.AMH_TEST_WEBKIT === '1') await withScenario('WebKit émulé : détail, contact et géométrie mobile', async () => {
    const engine = await webkit.launch();
    try { return await visit(engine, { width: 390, height: 844 }, 'fr', async ({ page, goto }) => {
      await goto(`/fr/${profile}`);
      await reject(page, 'fr');
      assert(await page.locator('a[data-riad-contact="reserver"]').isVisible());
      await goto('/fr/contact/');
      assert(await page.locator('main h1').isVisible());
      return { webkit: engine.version() };
    }); } finally { await engine.close(); }
  });
} finally {
  if (browser) await browser.close();
  server.kill();
  await writeFile(`${artefacts}/browser-report.json`, JSON.stringify(report, null, 2) + '\n');
}
assert.equal(report.failures.length, 0, `${report.failures.length} échec(s) navigateur ; voir ${artefacts}/browser-report.json`);
