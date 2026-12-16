import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = process.env.AMH_PREVIEW_ORIGIN || 'http://127.0.0.1:4188';
const output = 'dist-ssr/qa/media-browser';
await mkdir(output, { recursive: true });
const map = await fetch(`${origin}/data/route-map.json`).then((response) => response.json());
const browser = await chromium.launch();
const records = [];
const profiles = [
  { lang: 'fr', width: 1440, height: 900, reject: 'Refuser les cookies optionnels' },
  { lang: 'en', width: 390, height: 844, reject: 'Reject optional cookies' },
  { lang: 'es', width: 320, height: 740, reject: 'Rechazar las cookies opcionales' },
];

async function inspect(image) {
  await image.evaluate((node) => node.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }));
  const photo = await image.evaluate(async (node) => {
    const deadline = performance.now() + 6000;
    while (performance.now() < deadline) {
      const selected = node.currentSrc;
      if (selected && node.complete && node.naturalWidth > 0) {
        try {
          await node.decode();
          if (selected === node.currentSrc) return { source: new URL(selected).pathname, width: node.naturalWidth, height: node.naturalHeight };
        } catch (error) {
          // A responsive candidate can change during native lazy loading.
          if (selected === node.currentSrc && node.complete) throw new Error(`${location.pathname}: ${selected} (${error.name})`);
        }
      }
      await new Promise((done) => requestAnimationFrame(done));
    }
    throw new Error(`${location.pathname}: aucune image décodée (${node.currentSrc || node.src})`);
  });
  assert.match(photo.source, /^\/media\/(?:riads|perf|vendor-local)\/.*\.(?:webp|avif)$/, 'Les photos doivent se décoder depuis un vrai fichier local');
  if (photo.source.endsWith('.avif')) {
    assert(await image.evaluate((node) => /\.webp\b/.test(node.srcset) ||
      node.closest('picture')?.querySelector('source:not([type])[srcset*=".webp"]')), 'Un WebP doit rester disponible si AVIF est absent');
  }
  assert(photo.width > 0 && photo.height > 0);
  return photo;
}

try {
  for (const { lang, width, height, reject } of profiles) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: width < 500 ? 2 : 1, hasTouch: width < 500,
      isMobile: width < 500, reducedMotion: 'reduce' });
    // Google Maps is a separate integration. No map tiles or analytics are
    // needed to exercise the site's own media from a cold browser context.
    await context.route('**/*', (route) => {
      const url = route.request().url();
      return url.startsWith(`${origin}/`) || !/^https?:/.test(url) ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    const errors = [];
    const galleryRequests = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error' && /Minified React error|AMH:/.test(message.text())) errors.push(message.text()); });
    page.on('response', (response) => {
      if (response.url().startsWith(`${origin}/`) && response.status() >= 400 && response.request().resourceType() === 'image') errors.push(response.url());
    });
    page.on('request', (request) => {
      if (/\/(?:unavailable|1789adea4810de4d2e090b0d)\.svg/.test(request.url()) || request.resourceType() === 'image' && /^https?:/.test(request.url()) && !request.url().startsWith(`${origin}/`)) errors.push(request.url());
      if (/RiadGallery.*\.js$/.test(request.url())) galleryRequests.push(request.url());
    });
    try {
      await page.goto(`${origin}/${lang}/`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: reject, exact: true }).click();
      const goto = async (path) => {
        const response = await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded' });
        assert.equal(response.status(), 200, path);
        await page.locator('#root[data-enhanced="true"]').waitFor();
      };
      for (const [path, route] of Object.entries(map.routes).filter(([, route]) => route.locale === lang && ['destination', 'experience'].includes(route.kind))) {
        await goto(path);
        const hero = await inspect(page.locator('main img[fetchpriority="high"]').first());
        const below = page.locator('main img[loading="lazy"][src$=".webp"]');
        const extra = [];
        for (const image of await below.all()) extra.push(await inspect(image));
        if (route.kind === 'experience' || /marrakech|essaouira|ouarzazate/.test(path)) assert(extra.length > 0, path);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Débordement ${path}`);
        if (/caleche|calash|carriage|ouarzazate/.test(path)) {
          await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
          await page.screenshot({ path: `${output}/${path.split('/').filter(Boolean).join('-')}-${width}.png`, animations: 'disabled' });
        }
        records.push({ lang, width, path, hero, galleryImages: extra.length });
      }
      const maps = map.variations['/fr/riad/riad-mazaya/'];
      await goto(maps[lang]);
      const riad = await inspect(page.locator('[data-perf-property-hero] img'));
      const open = page.locator('[data-thumb-strip] [aria-haspopup="dialog"]');
      assert(!galleryRequests.length, 'La galerie de la fiche ne doit pas charger au premier rendu');
      await open.click();
      const gallery = page.getByRole('dialog');
      await gallery.waitFor();
      await inspect(gallery.locator('.swiper-slide-active img'));
      const next = gallery.locator('.swiper-button-next');
      await next.click();
      await inspect(gallery.locator('.swiper-slide-active img'));
      await page.keyboard.press('Escape');
      await gallery.waitFor({ state: 'hidden' });
      records.push({ lang, width, path: maps[lang], hero: riad, gallery: 'opened, advanced, dismissed' });
      const withoutPhoto = Object.keys(map.routes).find((path) => map.routes[path].locale === lang && path.endsWith('/palais-amani/'));
      await goto(withoutPhoto);
      assert.match(await page.locator('main h1').innerText(), /^Palais Amani$/i);
      assert(await page.locator('[data-property-no-photo="62121"]').isVisible());
      assert.equal(await page.locator('main img').count(), 0, 'Pas de logo ni de photo trompeuse dans une fiche sans photo fournie');
      assert.deepEqual(errors, []);
      console.log(`Médias ${lang.toUpperCase()} ${width} px : guides, expériences, galerie Mazaya et fiche sans photo contrôlés.`);
    } finally { await context.close(); }
  }
  await writeFile(`${output}/report.json`, JSON.stringify({ origin, browser: browser.version(), records }, null, 2) + '\n');
} finally { await browser.close(); }
