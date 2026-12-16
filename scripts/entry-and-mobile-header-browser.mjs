import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, webkit } from 'playwright';

const base = process.env.AMH_PREVIEW_ORIGIN || 'http://127.0.0.1:4204';
const output = 'dist-ssr/qa/entry-and-mobile-header';
await mkdir(output, { recursive: true });
const headline = { fr: 'RÉSERVEZ VOTRE RIAD AU MAROC EN DIRECT', en: 'BOOK YOUR RIAD DIRECT IN MOROCCO', es: 'RESERVA TU RIAD EN MARRUECOS EN DIRECTO' };
const reject = { fr: 'Refuser les cookies optionnels', en: 'Reject optional cookies', es: 'Rechazar las cookies opcionales' };
const entryReport = [], mobileReport = [];

const pageLanguage = (page) => page.evaluate(() => ({
  lang: document.documentElement.lang,
  selector: document.querySelector('header [data-site-locale]')?.dataset.siteLocale,
  heading: document.querySelector('main h1')?.textContent.trim(),
}));
const checkLanguage = async (page, language) => assert.deepEqual(await pageLanguage(page), {
  lang: language, selector: language, heading: headline[language],
});

async function checkEntry(browser) {
  for (const [locale, legacy] of [['fr-FR', 'en'], ['en-US', 'es'], ['es-ES', 'en']]) {
    const response = await fetch(`${base}/?utm_source=qa`, { redirect: 'manual', headers: { 'Accept-Language': locale } });
    assert.equal(response.status, 301);
    assert.equal(response.headers.get('location'), '/fr/?utm_source=qa');
    const context = await browser.newContext({ locale, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    try {
      await context.addInitScript((legacy) => {
        localStorage.setItem('i18nextLng', legacy);
        window.amhLanguageSamples = [];
        new MutationObserver(() => {
          const selector = document.querySelector('header [data-site-locale]')?.dataset.siteLocale;
          const heading = document.querySelector('main h1')?.textContent.trim();
          if (selector && heading) window.amhLanguageSamples.push([document.documentElement.lang, selector, heading]);
        }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['lang', 'data-site-locale'] });
      }, legacy);
      const page = await context.newPage();
      const navigation = await page.goto(`${base}/?utm_source=qa`, { waitUntil: 'domcontentloaded' });
      assert.equal(new URL(page.url()).pathname, '/fr/');
      assert.equal(navigation.headers()['content-language'], 'fr');
      await page.locator('#root[data-enhanced=true]').waitFor();
      await checkLanguage(page, 'fr');
      const revisions = await page.evaluate(() => window.amhLanguageSamples);
      assert(revisions.length > 0);
      assert(revisions.every(([lang, selector, title]) => lang === 'fr' && selector === 'fr' && title === headline.fr), 'Aucune bascule de langue au premier chargement');

      await page.getByRole('button', { name: reject.fr, exact: true }).click();
      const trigger = page.locator('header [data-site-locale]');
      for (const [language, option] of [['en', 'English'], ['es', 'Español']]) {
        await trigger.click();
        await page.getByRole('option', { name: new RegExp(option) }).click();
        await page.waitForURL(`${base}/${language}/?utm_source=qa`);
        await page.locator(`html[lang=${language}]`).waitFor({ state: 'attached' });
        await checkLanguage(page, language);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.locator('#root[data-enhanced=true]').waitFor();
        await checkLanguage(page, language);
      }
      entryReport.push({ browserLocale: locale, legacyStorage: legacy, redirect: '/fr/?utm_source=qa', observedStates: revisions.length, directLocaleAfterReload: 'es' });
    } finally { await context.close(); }
  }

  const plain = await browser.newContext({ locale: 'en-US', javaScriptEnabled: false });
  try {
    const page = await plain.newPage();
    for (const language of Object.keys(headline)) {
      const response = await page.goto(`${base}/${language}/`, { waitUntil: 'domcontentloaded' });
      assert.equal(response.headers()['content-language'], language);
      await checkLanguage(page, language);
    }
  } finally { await plain.close(); }
  console.log('✓ Premier accès : FR sans flash, FR/EN/ES cohérents sans JS et après rechargement.');
}

async function checkMobile(browser, engine, width, height, language) {
  const record = process.env.AMH_HEADER_RECORD === '1' && engine === 'chromium' && width === 390;
  const context = await browser.newContext({ locale: 'en-US', viewport: { width, height }, screen: { width, height }, isMobile: true,
    hasTouch: true, reducedMotion: 'reduce', ...(record ? { recordVideo: { dir: output, size: { width, height } } } : {}) });
  if (record) await context.tracing.start({ screenshots: true, snapshots: true });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const key = `${engine}-${language}-${width}x${height}`;
  try {
    await page.goto(`${base}/${language}/`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: reject[language], exact: true }).click();
    await page.locator('#cc-main .cm').waitFor({ state: 'hidden' });
    await page.locator('#root[data-enhanced=true]').waitFor();
    const fields = page.locator('.hero-booking [data-booking-field]');
    const submit = page.locator('.hero-booking [data-booking-field=submit]');
    assert.equal(await fields.count(), 4);
    assert((await submit.boundingBox()).y < height, 'Réservation visible au premier écran');
    assert.equal(await page.locator('[data-sticky-booking]').count(), 0);
    await page.locator('.hero-discover').tap();
    await page.evaluate(() => {
      const booking = document.querySelector('.hero-booking').getBoundingClientRect();
      window.scrollTo({ top: window.scrollY + booking.bottom + 120, behavior: 'instant' });
    });
    await page.waitForFunction(() => document.querySelector('.hero-booking').getBoundingClientRect().bottom < 0);
    assert.equal(await page.locator('[data-sticky-booking]').count(), 0);
    await page.locator('header[data-shown=true]').getByRole('button', { name: 'Menu', exact: true }).tap();
    const sidebar = page.locator('.amh-menu-panel');
    await sidebar.waitFor();
    assert.equal(await sidebar.locator(`button[data-site-locale="${language}"]`).count(), 1);
    await page.locator('[data-floating-book]').waitFor();
    assert.equal(await sidebar.locator('[data-booking-field]').count(), 0);
    await page.keyboard.press('Escape');
    await sidebar.waitFor({ state: 'hidden' });
    if (width === 390 || width === 844) await page.screenshot({ path: `${output}/scroll-${key}.png`, scale: 'css' });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    assert((await submit.boundingBox()).y < height, 'Le formulaire physique est toujours disponible au retour');
    await page.locator('.hero-booking [data-booking-field=destination]').tap();
    await page.getByRole('button', { name: 'Marrakech', exact: true }).waitFor();
    mobileReport.push({ engine, width, height, language, stickyForm: false, menuMaintained: true, badgeMaintained: true });
    console.log(`✓ ${key} : formulaire dans le hero, menu et badge au défilement.`);
  } finally {
    if (record) await context.tracing.stop({ path: `${output}/${key}.zip` });
    await context.close();
    if (record) await page.video().saveAs(`${output}/${key}.webm`);
  }
}

const chromiumBrowser = await chromium.launch();
try {
  await checkEntry(chromiumBrowser);
  for (const profile of [[320, 740, 'fr'], [390, 844, 'fr'], [430, 932, 'es'], [844, 390, 'en'], [768, 1024, 'en']]) await checkMobile(chromiumBrowser, 'chromium', ...profile);
  const desktop = await chromiumBrowser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await desktop.goto(`${base}/fr/`, { waitUntil: 'domcontentloaded' });
    await desktop.getByRole('button', { name: reject.fr, exact: true }).click();
    await desktop.locator('#root[data-enhanced=true]').waitFor();
    await desktop.evaluate(() => window.scrollTo({ top: 1000, behavior: 'instant' }));
    await desktop.locator('[data-sticky-booking][data-shown=true] [data-booking-field=submit]').waitFor();
    console.log('✓ Bureau : bandeau fixe conservé.');
  } finally { await desktop.context().close(); }
} finally { await chromiumBrowser.close(); }

const webkitBrowser = await webkit.launch();
try { await checkMobile(webkitBrowser, 'webkit', 390, 844, 'fr'); }
finally {
  await webkitBrowser.close();
  await writeFile(`${output}/report.json`, `${JSON.stringify({ entries: entryReport, mobile: mobileReport }, null, 2)}\n`);
}
