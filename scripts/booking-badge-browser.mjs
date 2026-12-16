import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = process.env.AMH_PREVIEW_ORIGIN || 'http://127.0.0.1:4204';
const output = 'dist-ssr/qa/book-direct-persistent';
const recordMotion = process.env.AMH_BADGE_RECORD === '1';
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const routes = {
  fr: ['/fr/hebergements/?city=marrakech', 'Refuser les cookies optionnels'],
  en: ['/en/properties/?city=marrakech', 'Reject optional cookies'],
  es: ['/es/propiedades/?city=marrakech', 'Rechazar las cookies opcionales'],
};
const report = [];
const privacy = { fr: ['Personnaliser', 'Fermer'], en: ['Customize', 'Close'], es: ['Personalizar', 'Cerrar'] };
const cases = [
  { width: 1440, height: 900, dpr: 2, size: 128, lang: 'fr', motion: true },
  { width: 1024, height: 768, dpr: 1, size: 128, lang: 'en' },
  { width: 844, height: 390, dpr: 2, size: 90, lang: 'fr', touch: true },
  { width: 430, height: 932, dpr: 2, size: 78, lang: 'es', touch: true },
  { width: 390, height: 844, dpr: 2, size: 78, lang: 'fr', touch: true, motion: true },
  { width: 320, height: 740, dpr: 2, size: 78, lang: 'es', touch: true },
];

async function badgeClearOf(page, selector) {
  await page.waitForFunction((selector) => {
    const badge = document.querySelector('[data-floating-book]');
    const obstacle = document.querySelector(selector);
    if (!badge || !obstacle) return false;
    const b = badge.getBoundingClientRect(), o = obstacle.getBoundingClientRect();
    const s = getComputedStyle(badge);
    return s.visibility === 'visible' && Number(s.opacity) === 1 && b.top >= 0 && b.bottom <= innerHeight && b.width >= 44 &&
      (b.bottom <= o.top || b.top >= o.bottom || b.right <= o.left || b.left >= o.right);
  }, selector);
  await page.locator('[data-floating-book] img').evaluate((image) => image.decode());
}

try {
  for (const { width, height, dpr, size, lang, motion, touch } of cases) {
    const [path, reject] = routes[lang];
    const record = motion && recordMotion;
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr,
      reducedMotion: motion ? 'no-preference' : 'reduce', isMobile: width < 500, hasTouch: Boolean(touch),
      ...(record ? { recordVideo: { dir: output, size: width > 500 ? { width: 1024, height: 640 } : { width, height } } } : {}),
    });
    await context.route('https://www.simplebooking.it/portal/**', (route) => route.fulfill({
      status: 200, contentType: 'text/html', body: '<!doctype html><title>Recorded badge handoff</title>',
    }));
    if (record) await context.tracing.start({ screenshots: true, snapshots: true });
    const page = await context.newPage();
    page.setDefaultTimeout(9000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && /Minified React error|AMH:/.test(message.text())) errors.push(message.text());
    });
    const badge = page.locator('[data-floating-book]');
    const photo = badge.locator('img');
    const footer = page.locator('[data-amh-footer-content]');
    const key = `${lang}-${width}`;
    try {
      assert.equal((await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded' })).status(), 200);
      await page.locator('#cc-main .cm').waitFor();
      await page.waitForFunction(() => {
        const link = document.querySelector('[data-floating-book]');
        const consent = document.getElementById('cc-main');
        return getComputedStyle(consent.querySelector('.cm')).position === 'fixed' &&
          Number(getComputedStyle(link).zIndex) > Number(getComputedStyle(consent).zIndex);
      });
      await badgeClearOf(page, '#cc-main .cm');
      if ([320, 844, 1440].includes(width)) {
        await page.getByRole('button', { name: privacy[lang][0], exact: true }).click();
        const panel = page.locator('#cc-main .pm');
        await panel.waitFor();
        await badgeClearOf(page, '#cc-main .pm');
        if (width === 320) await page.screenshot({ path: `${output}/preferences-${key}.png`, scale: 'css' });
        await panel.getByRole('button', { name: privacy[lang][1], exact: true }).click();
        await panel.waitFor({ state: 'hidden' });
      }
      await page.getByRole('button', { name: reject, exact: true }).click();
      await page.locator('#cc-main .cm').waitFor({ state: 'hidden' });
      await page.locator('#root[data-enhanced="true"]').waitFor();
      // Keep the badge clear of the chips before sampling live motion, and
      // wait for the filtered route's client markup to replace the SSR shell.
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      if (motion && !await badge.isVisible()) await page.evaluate(() => window.scrollTo({ top: 900, behavior: 'instant' }));
      const effects = await badge.evaluate(async (link, enabled) => {
        if (!enabled) return { reduced: link.getAnimations({ subtree: true }).length };
        let lift = 0;
        let halo = 0;
        let turned = false;
        const deadline = performance.now() + 6000;
        while (performance.now() < deadline) {
          const current = document.querySelector('[data-floating-book]');
          const logo = current.querySelector('img');
          const ring = current.querySelector('.amh-fab-ring');
          const transform = getComputedStyle(logo).transform;
          if (transform !== 'none') lift = Math.max(lift, Math.abs(new DOMMatrix(transform).m42));
          turned ||= getComputedStyle(ring).transform !== 'none';
          halo = Math.max(halo, Number(getComputedStyle(current, '::before').opacity));
          if (turned && current.getAnimations({ subtree: true }).length === 0) return { lift, halo, turned, settled: true };
          await new Promise(requestAnimationFrame);
        }
        return { lift, halo, turned, settled: false };
      }, Boolean(motion));
      const image = await photo.evaluate(async (img) => {
        await img.decode();
        return { asset: new URL(img.currentSrc).pathname, width: img.clientWidth, height: img.clientHeight };
      });
      assert.equal(image.width, size);
      assert.equal(image.height, size);
      if (width === 1440) assert.match(image.asset, /badge-256x/);
      if (motion) {
        assert(effects.lift >= (width >= 1024 ? 7 : 2), `Mouvement insuffisant, ${key}: ${JSON.stringify(effects)}`);
        assert(effects.turned && effects.halo > .3 && effects.settled);
      } else assert.equal(effects.reduced, 0);

      // The footer briefly crosses the fixed badge on phones. Its links must
      // win that collision, and the badge must be visible in its bottom row.
      if (width < 768) {
        await footer.evaluate((element) => window.scrollTo({ top: scrollY + element.getBoundingClientRect().bottom - innerHeight + 70, behavior: 'instant' }));
        await badgeClearOf(page, '[data-amh-footer-content]');
        assert(await badge.evaluate((link) => Math.abs(Number.parseFloat(link.style.getPropertyValue('--amh-badge-shift'))) > 1));
      }
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
      await page.waitForFunction(() => {
        const link = document.querySelector('[data-floating-book]');
        const b = link.getBoundingClientRect(), f = document.querySelector('[data-amh-footer-content]').getBoundingClientRect();
        return getComputedStyle(link).visibility === 'visible' && Math.max(f.left - b.right, b.top - f.bottom) >= 20;
      });
      const geometry = await badge.evaluate((link) => {
        const b = link.getBoundingClientRect();
        const f = document.querySelector('[data-amh-footer-content]').getBoundingClientRect();
        return { x: b.left, y: b.top, right: b.right, bottom: b.bottom, footerClearance: Math.max(f.left - b.right, b.top - f.bottom), overflow: document.documentElement.scrollWidth > innerWidth + 1 };
      });
      assert(!geometry.overflow && geometry.x >= 0 && geometry.y >= 0 && geometry.right <= width && geometry.bottom <= height);
      if (width >= 1024) assert.equal(height - geometry.bottom, 92, 'Le badge remonte de 40 px de plus sur ordinateur');
      assert(geometry.footerClearance >= 20, `${key}: le badge chevauche les liens du pied de page`);
      if (motion || width === 320) {
        await page.evaluate(() => Promise.all([...document.querySelectorAll('main img')].filter((img) => {
          const { top, bottom } = img.getBoundingClientRect();
          return bottom > 0 && top < innerHeight;
        }).map((img) => img.decode().catch(() => {}))));
        await page.screenshot({ path: `${output}/footer-${key}.png`, animations: 'disabled', scale: 'css' });
      }

      if (motion && !touch) {
        await badge.hover();
        await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('.amh-fab-photo')).scale) >= 1.06);
        assert.equal((await badge.boundingBox()).width, size, 'Le survol ne déplace pas la zone cliquable');
        await page.mouse.move(width - 4, 4);
        await page.waitForFunction(() => ['none', '1'].includes(getComputedStyle(document.querySelector('.amh-fab-photo')).scale));
      }

      if (motion) {
        const opened = context.waitForEvent('page');
        if (touch) await badge.tap();
        else {
          await badge.focus();
          await page.keyboard.press('Shift+Tab');
          await page.keyboard.press('Tab');
          assert(await badge.evaluate((link) => link === document.activeElement && link.matches(':focus-visible')));
          await page.keyboard.press('Enter');
        }
        const popup = await opened;
        await popup.waitForURL('https://www.simplebooking.it/portal/256?**');
        const destination = new URL(popup.url());
        assert.equal(destination.searchParams.get('lang'), lang.toUpperCase());
        assert.equal(destination.searchParams.get('cur'), 'EUR');
        assert.equal(destination.searchParams.get('guests'), 'A,A');
        await popup.close();
      }

      if (width === 320) {
        await page.locator('[data-catalogue-filter-button]').click();
        const drawer = page.locator('.amh-filters-panel');
        await drawer.waitFor();
        await badgeClearOf(page, '.amh-filters-panel');
        await page.screenshot({ path: `${output}/filtres-${key}.png`, scale: 'css' });
        await page.keyboard.press('Escape');
        await drawer.waitFor({ state: 'hidden' });

        await page.goto(`${origin}/fr/`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Menu', exact: true }).click();
        const menu = page.locator('.amh-menu-panel');
        await menu.waitFor();
        await badgeClearOf(page, '.amh-menu-panel nav');
        await page.screenshot({ path: `${output}/menu-fr-320.png`, scale: 'css' });
        await page.keyboard.press('Escape');
        await menu.waitFor({ state: 'hidden' });

        await page.goto(`${origin}/fr/riad/riad-mazaya/`, { waitUntil: 'domcontentloaded' });
        await page.locator('[data-thumb-strip] [aria-haspopup="dialog"]').click();
        const gallery = page.getByRole('dialog', { name: 'Galerie', exact: true });
        await gallery.waitFor();
        assert(await badge.isVisible());
        assert(await badge.evaluate((link) => Number(getComputedStyle(link).zIndex) >
          Number(getComputedStyle(document.querySelector('[role="dialog"][data-badge-panel]')).zIndex)));
        await gallery.getByRole('button', { name: 'Fermer la galerie', exact: true }).click();
        await gallery.waitFor({ state: 'hidden' });
      }
      assert.deepEqual(errors, []);
      report.push({ lang, width, height, dpr, image, geometry, effects, handoffIntercepted: Boolean(motion) });
      console.log(`✓ ${key} : ${size}px, pied de page libre, ${motion ? `mouvement ${effects.lift.toFixed(1)}px et réservation interceptée` : 'sans animation en mouvement réduit'}.`);
    } finally {
      if (record) await context.tracing.stop({ path: `${output}/${key}.zip` });
      await context.close();
      if (record) await page.video().saveAs(`${output}/${key}.webm`);
    }
  }
} finally {
  await writeFile(`${output}/report.json`, JSON.stringify(report, null, 2) + '\n');
  await browser.close();
}
