import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, webkit } from 'playwright';

const origin = process.env.AMH_PREVIEW_ORIGIN || 'http://127.0.0.1:4204';
const output = 'dist-ssr/qa/home-mobile-carousel';
await mkdir(output, { recursive: true });
const reject = { fr: 'Refuser les cookies optionnels', en: 'Reject optional cookies', es: 'Rechazar las cookies opcionales' };
const labels = { fr: ['Précédent', 'Suivant'], en: ['Previous', 'Next'], es: ['Anterior', 'Siguiente'] };
const profiles = [
  [320, 740, 'fr', 1], [377, 672, 'fr', 1], [390, 844, 'fr', 1], [390, 844, 'en', 1], [390, 844, 'es', 1],
  [430, 932, 'en', 1], [844, 390, 'fr', 1], [844, 390, 'es', 1], [768, 1024, 'es', 2],
  [1024, 768, 'fr', 3], [1440, 900, 'fr', 3],
];
const report = [];
const geometry = (frame, selector) => frame.evaluate((element, selector) => {
  const clip = element.querySelector('[data-carousel-viewport]').getBoundingClientRect();
  const cards = [...element.querySelectorAll(selector)].flatMap((card) => {
    const { left, right } = card.getBoundingClientRect();
    const overlap = Math.min(clip.right, right) - Math.max(clip.left, left);
    return overlap > 2 ? [{ name: card.querySelector('h3').textContent, width: Math.round(overlap), card: Math.round(right - left) }] : [];
  });
  return { cards, left: Math.round(clip.left), right: Math.round(innerWidth - clip.right), width: Math.round(clip.width) };
}, selector);
const waitForCard = (page, parent, selector, name, match) => page.waitForFunction(({ parent, selector, name, match }) => {
  const deck = document.querySelector(parent);
  if (!deck) return null;
  const clip = deck.querySelector('[data-carousel-viewport]').getBoundingClientRect();
  const first = [...deck.querySelectorAll(selector)].find((card) => Math.abs(card.getBoundingClientRect().left - clip.left) <= 1);
  return first && (first.querySelector('h3').textContent === name) === match;
}, { parent, selector, name, match });

async function checkArrows(previous, next, width, key) {
  for (const arrow of [previous, next]) {
    const { x, width: w, height: h } = await arrow.boundingBox();
    assert(x >= -0.5 && x + w <= width + 0.5 && w >= 44 && h >= 44, `${key}: une flèche sort de l’écran`);
  }
}

async function checkFilterLabel(page, key) {
  const metrics = await page.locator('[data-catalogue-filter-button]').evaluate((button) => {
    const bounds = button.getBoundingClientRect();
    const group = button.querySelector('[data-filter-button-group]').getBoundingClientRect();
    const label = button.querySelector('[data-filter-button-label]');
    const range = document.createRange();
    range.selectNodeContents(label);
    const text = range.getBoundingClientRect();
    return { height: bounds.height, centered: Math.abs((bounds.left + bounds.right) / 2 - (group.left + group.right) / 2) <= 1,
      fits: text.left >= bounds.left && text.right <= bounds.right && text.top >= bounds.top && text.bottom <= bounds.bottom,
      lines: range.getClientRects().length, textAlign: getComputedStyle(label).textAlign };
  });
  assert(metrics.height >= 44 && metrics.centered && metrics.fits && metrics.lines === 1 && metrics.textAlign === 'center',
    `${key}: alignement du libellé : ${JSON.stringify(metrics)}`);
}

async function checkNeighborhoods(page, { lang, width, expected, key }) {
  const parent = '[data-neighborhood-carousel]';
  const selector = '.fq-card';
  const deck = page.locator(parent).first();
  // A return to #discover first shows the crawlable snapshot; wait for the
  // shared collection to finish its one-time replacement before scrolling.
  await page.locator('[data-city-carousel] [data-carousel-next]:enabled').first().waitFor();
  await deck.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const next = deck.getByRole('button', { name: labels[lang][1], exact: true });
  const prev = deck.getByRole('button', { name: labels[lang][0], exact: true });
  if (expected !== 1) {
    assert.equal((await geometry(deck, selector)).cards.length, 3);
    assert.equal(await next.count(), 0, 'En grille desktop, pas de flèches exposées');
    return { desktopCards: 3 };
  }
  await next.locator('xpath=self::*[not(@disabled)]').waitFor();
  await checkArrows(prev, next, width, key);
  const initial = await geometry(deck, selector);
  assert.equal(initial.cards.length, 1);
  assert.equal(initial.cards[0].width, initial.width);
  if (width < 768) assert.deepEqual([initial.left, initial.right], [20, 20], `${key}: gouttières des quartiers`);
  const firstName = initial.cards[0].name;
  await next.tap();
  await waitForCard(page, parent, selector, firstName, false);
  const after = await geometry(deck, selector);
  assert.equal(after.cards.length, 1);
  if (width === 390) {
    const card = deck.locator(selector).filter({ has: page.getByRole('heading', { name: after.cards[0].name, exact: true }) });
    await card.locator('img').evaluate((img) => img.decode());
    await deck.screenshot({ path: `${output}/quartiers-${key}.png`, animations: 'disabled', scale: 'css' });
    const link = card.getByRole('link');
    const href = await link.getAttribute('href');
    assert(href.startsWith(`/${lang}/`));
    await link.tap();
    await page.waitForURL(`${origin}${href}`);
    await page.locator('[data-active-filter="neighborhood_id"]').waitFor();
    await checkFilterLabel(page, `${key}/quartier`);
  } else {
    await prev.tap();
    await waitForCard(page, parent, selector, firstName, true);
  }
  return { initial, after };
}

async function check(browser, engine, [width, height, lang, expected]) {
  const touch = width < 1024;
  const record = process.env.AMH_HOME_RECORD === '1' && engine === 'chromium' && width === 390 && lang === 'fr';
  const context = await browser.newContext({ viewport: { width, height }, screen: { width, height }, hasTouch: touch,
    isMobile: touch, deviceScaleFactor: touch ? 2 : 1, reducedMotion: record ? 'no-preference' : 'reduce',
    ...(record ? { recordVideo: { dir: output, size: { width, height } } } : {}) });
  if (record) await context.tracing.start({ snapshots: true, screenshots: true });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error' && /Minified React error|AMH:/.test(message.text())) errors.push(message.text()); });
  page.on('response', (response) => { if (response.url().startsWith(`${origin}/`) && response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
  const key = `${engine}-${lang}-${width}`;
  try {
    assert.equal((await page.goto(`${origin}/${lang}/`, { waitUntil: 'domcontentloaded' })).status(), 200);
    await page.getByRole('button', { name: reject[lang], exact: true }).click();
    await page.locator('#cc-main .cm').waitFor({ state: 'hidden' });
    await page.locator('#root[data-enhanced="true"]').waitFor();
    await page.evaluate(async () => { scrollTo({ top: 0, behavior: 'instant' }); await document.fonts.ready; });
    const hero = await page.locator('.amh-home-hero').evaluate(async (node) => {
      const photo = node.querySelector('picture.is-active img');
      await photo.decode();
      const rect = (element) => { const r = element.getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
      return { header: rect(document.querySelector('.amh-site-header[data-shown=true]')), intro: rect(node.querySelector('.hero-topline')),
        text: node.textContent,
        eyebrow: rect(node.querySelector('.hero-eyebrow-row span')), headline: rect(node.querySelector('h1')), copy: rect(node.querySelector('.hero-subtitle')),
        indicators: rect(node.querySelector('.hero-slides')), destination: rect(node.querySelector('[data-booking-field=destination]')),
        submit: rect(node.querySelector('[data-booking-field=submit]')), discover: rect(node.querySelector('.hero-discover')),
        badge: rect(document.querySelector('[data-floating-book]')), crop: new URL(photo.currentSrc).pathname,
        overflows: document.documentElement.scrollWidth > innerWidth + 1 };
    });
    assert.doesNotMatch(hero.text, /AMH\s*·\s*Voyages/i);
    assert(!hero.overflows);
    if (expected === 1) {
      assert(hero.eyebrow.y >= hero.header.bottom + 30, `${key}: cartouche trop haut`);
      if (hero.intro.height) assert(hero.intro.y >= hero.header.bottom + 12 && hero.eyebrow.y >= hero.intro.bottom + 10);
      assert(hero.eyebrow.bottom < hero.headline.y && hero.headline.bottom < hero.copy.y && hero.copy.bottom < hero.indicators.y);
      assert(hero.indicators.bottom <= hero.destination.y && hero.submit.bottom <= height, `${key}: formulaire hors du premier écran`);
      if (width < 768) assert.match(hero.crop, /-portrait-/);
    }
    assert.equal(hero.badge.width, width >= 1024 ? 128 : width >= 640 ? 90 : 78);
    if (width >= 1024) {
      assert.equal(height - hero.badge.bottom, 92);
      assert(hero.badge.bottom < hero.destination.y, `${key}: le badge doit être au-dessus de la réservation`);
    }
    assert(hero.badge.bottom <= hero.destination.y || hero.badge.right < hero.destination.x || hero.badge.y >= hero.submit.bottom);
    if (expected === 1 || width >= 1024) {
      await page.locator('[data-floating-book]').waitFor({ state: 'visible' });
      await page.waitForFunction(() => {
        const link = document.querySelector('[data-floating-book]');
        const r = link.getBoundingClientRect();
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('[data-floating-book]') === link;
      });
    }
    if ([320, 377, 390, 844, 1440].includes(width)) await page.screenshot({ path: `${output}/hero-${key}.png`, scale: 'css' });

    await page.locator('.hero-discover').click();
    if (record) await page.waitForFunction(() => document.getElementById('discover').getBoundingClientRect().top < 110);
    const deck = page.locator('[data-city-carousel]').first();
    const next = deck.getByRole('button', { name: labels[lang][1], exact: true });
    const previous = deck.getByRole('button', { name: labels[lang][0], exact: true });
    await next.locator('xpath=self::*[not(@disabled)]').waitFor();
    await checkFilterLabel(page, key);
    assert(await previous.isDisabled());
    const parent = '[data-city-carousel]';
    const selector = '.carousel-slide article';
    const propertyFrame = await geometry(deck, selector);
    const first = propertyFrame.cards;
    assert.equal(first.length, expected, `${key}: nombre de cartes visibles au repos`);
    assert(first.every((card) => Math.abs(card.width - card.card) <= 1), 'Aucune carte ne doit être rognée au repos');
    if (width < 768) assert.deepEqual([propertyFrame.left, propertyFrame.right], [20, 20], `${key}: gouttières des hébergements`);
    await checkArrows(previous, next, width, key);
    const advance = touch ? () => next.tap() : async () => { await next.focus(); await page.keyboard.press('Enter'); };
    await advance();
    const firstName = first[0].name;
    await waitForCard(page, parent, selector, firstName, false);
    const after = (await geometry(deck, selector)).cards;
    assert.equal(after.length, expected);
    const secondName = after[0].name;
    assert.notEqual(secondName, firstName);
    if (width === 390 && lang === 'fr') {
      // Open the exact property reached by a single press; not merely a transform.
      const card = deck.locator('article').filter({ has: page.getByRole('heading', { name: secondName, exact: true }) });
      const link = card.getByRole('link', { name: secondName, exact: true }).first();
      const href = await link.getAttribute('href');
      assert.match(href, /^\/fr\//);
      await deck.locator('.amh-city-carousel').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${output}/carousel-${key}.png`, scale: 'css' });
      await (touch ? link.tap() : link.click());
      await page.waitForURL(`${origin}${href}`);
      await page.locator('main h1').filter({ hasText: secondName }).waitFor();
      if (record) await page.waitForFunction(() => document.querySelector('[data-perf-property-hero] img')?.complete);
      await page.goto(`${origin}/${lang}/#discover`, { waitUntil: 'domcontentloaded' });
    } else {
      await (touch ? previous.tap() : previous.click());
      await previous.locator('xpath=self::*[@disabled]').waitFor();
      await waitForCard(page, parent, selector, firstName, true);
      assert.equal((await geometry(deck, selector)).cards[0]?.name, firstName);
    }
    const neighborhoods = await checkNeighborhoods(page, { lang, width, expected, key });
    assert.deepEqual(errors, []);
    const { text: _heroText, ...heroGeometry } = hero;
    report.push({ engine, width, height, lang, hero: heroGeometry, propertyFrame, after, neighborhoods });
    console.log(`✓ ${key} : hero et réservation ; hébergements et quartiers, géométrie, navigation et liens.`);
  } finally {
    if (record) await context.tracing.stop({ path: `${output}/${key}.zip` });
    await context.close();
    if (record) await page.video().saveAs(`${output}/${key}.webm`);
  }
}

for (const [engine, driver, cases] of [['chromium', chromium, profiles], ['webkit', webkit, [[377, 672, 'fr', 1]]]]) {
  const browser = await driver.launch();
  try { for (const profile of cases) await check(browser, engine, profile); }
  finally { await writeFile(`${output}/report.json`, `${JSON.stringify(report, null, 2)}\n`); await browser.close(); }
}
