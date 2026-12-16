import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.AMH_PREVIEW_ORIGIN || 'http://127.0.0.1:4173';
const label = process.env.AMH_QA_LABEL;
if (label && !/^[a-z0-9-]+$/i.test(label)) throw new Error('Invalid AMH_QA_LABEL');
const output = `dist-ssr/qa/catalog-photos${label ? `/${label}` : ''}`;
const names = ['Riad Golden Baibah', 'Riad Dar Ti Janat', 'Riad La Temperance'];
const browser = await chromium.launch();
const records = [];
await mkdir(output, { recursive: true });

try {
  for (const [locale, width, height, scale] of [['fr', 1440, 900, 1], ['en', 390, 844, 2], ['es', 390, 844, 2]]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: width < 600, isMobile: width < 600, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const remote = [];
    const missing = [];
    const pageErrors = [];
    page.on('request', (request) => {
      if (/^https:\/\/cdn(?:-prod)?\.centra\.global\//.test(request.url())) remote.push(request.url());
    });
    page.on('response', (response) => { if (response.url().startsWith(`${base}/media/riads/`) && response.status() >= 400) missing.push(response.url()); });
    page.on('pageerror', (error) => pageErrors.push(error.message));
    const response = await page.goto(`${base}/${locale}/#discover`, { waitUntil: 'domcontentloaded' });
    assert.equal(response.status(), 200);
    const html = await response.text();
    assert(/srcset="\/media\/riads\//i.test(html), 'Responsive images must be present in initial HTML');
    await page.locator('#root[data-enhanced="true"]').waitFor();
    const rejection = { fr: 'Refuser les cookies optionnels', en: 'Reject optional cookies', es: 'Rechazar las cookies opcionales' }[locale];
    await page.getByRole('button', { name: rejection, exact: true }).click();

    const photos = [];
    for (const name of names) {
      const image = page.locator('#discover').getByAltText(name, { exact: true }).first();
      await image.scrollIntoViewIfNeeded();
      const handle = await image.elementHandle();
      await page.waitForFunction((node) => node.complete && node.naturalWidth > 0 && node.currentSrc.includes('/media/riads/'), handle);
      const meta = await image.evaluate((node) => ({ src: node.currentSrc, cover: node.getAttribute('src'), srcset: node.srcset, cssWidth: Math.round(node.getBoundingClientRect().width), loading: node.loading, intrinsic: [node.getAttribute('width'), node.getAttribute('height')] }));
      assert(meta.src.startsWith(`${base}/media/riads/`), name);
      assert(meta.srcset.includes('480w') && meta.intrinsic.every(Boolean), name);
      assert.equal(meta.loading, 'lazy');
      photos.push({ name, ...meta, src: new URL(meta.src).pathname });
    }

    const first = page.locator('#discover').getByAltText(names[0], { exact: true }).first();
    await first.scrollIntoViewIfNeeded();
    await page.waitForFunction((node) => {
      if (!node.complete || !node.naturalWidth) return false;
      for (let element = node; element && element !== document.body; element = element.parentElement) {
        if (Number(getComputedStyle(element).opacity) < 0.95) return false;
      }
      return true;
    }, await first.elementHandle());
    await page.screenshot({ path: `${output}/collection-${locale}-${width}.png`, animations: 'disabled' });
    const link = first.locator('xpath=..');
    const destination = await link.getAttribute('href');
    assert.match(destination, /riad-golden-baibah\/$/);
    await link.click();
    await page.waitForURL(`**${destination}`);
    await page.getByRole('heading', { name: /Riad Golden Baibah/i, level: 1 }).waitFor();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    const firstHero = page.locator('main img[fetchpriority="high"]').first();
    await firstHero.waitFor();
    await page.waitForFunction((node) => node.complete && node.naturalWidth > 0, await firstHero.elementHandle());
    assert.match(await firstHero.getAttribute('src'), /^\/media\/riads\//);
    assert.equal(await firstHero.getAttribute('loading'), 'eager');
    await page.screenshot({ path: `${output}/fiche-${locale}-${width}.png`, animations: 'disabled' });
    if (process.env.AMH_PHOTOS_COVERS_ONLY !== '1') {
      const distinct = await page.locator('main img[loading="lazy"][src^="/media/riads/"]').evaluateAll((images) => new Set(images.map((image) => image.getAttribute('src'))).size);
      assert(distinct >= 3, 'The published gallery should contain distinct local images');
    }
    assert.deepEqual([remote, missing, pageErrors], [[], [], []]);
    const hero = await firstHero.evaluate((image) => new URL(image.currentSrc).pathname);
    await context.close();
    records.push({ locale, width, height, scale, photos, destination, hero });
  }

  const off = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const page = await off.newPage();
  await page.goto(`${base}${records[0].destination}`, { waitUntil: 'load' });
  const image = page.locator('main img[fetchpriority="high"]').first();
  assert.match(await image.getAttribute('src'), /^\/media\/riads\//);
  assert(await image.evaluate((node) => node.complete && node.naturalWidth > 0));
  await off.close();
  await writeFile(`${output}/report.json`, JSON.stringify({ browser: browser.version(), noJavaScript: 'PASS', records }, null, 2) + '\n');
  console.log(`Photos : 3 couvertures décodées en desktop et mobile, fiche visible sans JavaScript ; 0 image Centra appelée par le navigateur.`);
} finally { await browser.close(); }
