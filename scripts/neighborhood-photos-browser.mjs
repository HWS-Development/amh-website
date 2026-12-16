import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = process.env.AMH_PREVIEW_ORIGIN || 'http://127.0.0.1:4188';
const output = 'dist-ssr/qa/neighborhood-photos';
const sample = ['derb-dabachi-riad-zitoun', 'kasbah', 'souks'];
const locales = [
  { lang: 'fr', width: 1440, height: 900, path: 'quartiers', reject: 'Refuser les cookies optionnels' },
  { lang: 'fr', width: 390, height: 844, path: 'quartiers', reject: 'Refuser les cookies optionnels' },
  { lang: 'en', width: 390, height: 844, path: 'neighborhoods', reject: 'Reject optional cookies' },
  { lang: 'es', width: 320, height: 740, path: 'barrios', reject: 'Rechazar las cookies opcionales' },
];
const map = await fetch(`${origin}/data/route-map.json`).then((response) => response.json());
const { catalogs } = await fetch(`${origin}${map.navigationPath}`).then((response) => response.json());
const assets = new Map(catalogs.neighborhoods.map((row) => [row.id, row.images?.[0]]));
assert.equal(new Set(sample.map((id) => assets.get(id))).size, sample.length, 'Les trois cartes doivent garder des photos distinctes');
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const records = [];

async function inspectCard(page, id) {
  const card = page.locator(`[data-neighborhood-id="${id}"]`);
  const image = card.locator('img');
  assert.equal(await card.count(), 1, id);
  const path = await image.getAttribute('src');
  assert.equal(path, assets.get(id), `${id}: le cliché éditorial est prioritaire sur une photo d’hébergement`);
  assert.match(path, /^\/media\/riads\/[a-f0-9]{20}-\d+x\d+\.webp$/);
  assert.equal(await image.getAttribute('loading'), 'lazy');
  assert((await image.getAttribute('alt')).trim());
  // Scrolling can activate the home collection and replace its static DOM.
  // Scroll synchronously, then resolve the image against the current DOM.
  await card.evaluate((node) => node.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }));
  await page.waitForFunction((key) => {
    const node = document.querySelector(`[data-neighborhood-photo="${key}"]`);
    return node?.complete && node.naturalWidth > 0;
  }, id);
  const photo = await image.evaluate((node) => ({ current: new URL(node.currentSrc).pathname, width: node.naturalWidth, height: node.naturalHeight,
    declared: [Number(node.getAttribute('width')), Number(node.getAttribute('height'))], rendered: Math.round(node.getBoundingClientRect().width) }));
  assert(photo.width > 0 && photo.height > 0 && photo.declared.every((size) => size > 0), id);
  const asset = await fetch(`${origin}${photo.current}`, { method: 'HEAD' });
  assert.equal(asset.status, 200, photo.current);
  assert.equal(asset.headers.get('content-type'), 'image/webp');
  return { id, path, ...photo };
}

try {
  const credits = await fetch(`${origin}/media/credits-quartiers.txt`);
  assert.equal(credits.status, 200);
  assert.match(await credits.text(), /Boris Macek.*CC BY-SA 3\.0/);
  for (const { lang, width, height, path, reject } of locales) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 500, hasTouch: width < 500,
      deviceScaleFactor: width < 500 ? 2 : 1, reducedMotion: 'reduce' });
    try {
      const page = await context.newPage();
      const remotePhotos = [];
      const pageErrors = [];
      page.on('request', (request) => {
        if (request.resourceType() === 'image' && !request.url().startsWith(`${origin}/`) && /^https?:/.test(request.url())) remotePhotos.push(request.url());
      });
      page.on('pageerror', (error) => pageErrors.push(error.message));
      page.on('console', (message) => { if (message.type() === 'error' && /Minified React error|AMH:/.test(message.text())) pageErrors.push(message.text()); });
      const landing = await page.goto(`${origin}/${lang}/`, { waitUntil: 'domcontentloaded' });
      assert.equal(landing.status(), 200);
      const html = await landing.text();
      for (const id of sample) assert(html.includes(`data-neighborhood-photo="${id}"`), `Photo absente du HTML initial : ${lang}/${id}`);
      await page.getByRole('button', { name: reject, exact: true }).click();
      await page.locator('#root[data-enhanced="true"]').waitFor();
      const photos = [];
      for (const id of sample) photos.push(await inspectCard(page, id));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Débordement horizontal');
      const first = page.locator(`[data-neighborhood-id="${sample[0]}"]`);
      await first.scrollIntoViewIfNeeded();
      await first.locator('xpath=../..').screenshot({ path: `${output}/accueil-${lang}-${width}.png`, animations: 'disabled' });
      const directory = await page.goto(`${origin}/${lang}/${path}/`, { waitUntil: 'domcontentloaded' });
      assert.equal(directory.status(), 200);
      for (const id of sample) await inspectCard(page, id);
      assert.deepEqual(remotePhotos, [], 'Le navigateur ne contacte pas les hébergeurs tiers pour afficher ces photos');
      assert.deepEqual(pageErrors, []);
      records.push({ lang, width, height, photos });
      console.log(`Quartiers ${lang.toUpperCase()} ${width} px : les 3 photos d’origine sont visibles sur l’accueil et le catalogue des quartiers.`);
    } finally { await context.close(); }
  }
  const off = await browser.newContext({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false });
  try {
    const page = await off.newPage();
    await page.goto(`${origin}/fr/`, { waitUntil: 'domcontentloaded' });
    for (const id of sample) await inspectCard(page, id);
    console.log('Sans JavaScript : les 3 photos se décodent depuis le HTML initial.');
  } finally { await off.close(); }
  await writeFile(`${output}/report.json`, JSON.stringify({ browser: browser.version(), origin, noJavaScript: 'PASS', records }, null, 2) + '\n');
} finally { await browser.close(); }
