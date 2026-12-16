import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = process.env.AMH_PREVIEW_ORIGIN || 'http://127.0.0.1:4204';
const label = process.env.AMH_QA_LABEL;
if (label && !/^[a-z0-9-]+$/i.test(label)) throw new Error('Invalid AMH_QA_LABEL');
const output = `dist-ssr/qa/catalogue-filters${label ? `/${label}` : ''}`;
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const newPage = (width) => browser.newPage({ viewport: { width, height: width === 320 ? 740 : width < 500 ? 844 : 900 }, reducedMotion: 'reduce', hasTouch: width < 500, isMobile: width < 500 });
const consent = { fr: 'Refuser les cookies optionnels', en: 'Reject optional cookies', es: 'Rechazar las cookies opcionales' };
const reject = (page, lang = 'fr') => page.getByRole('button', { name: consent[lang], exact: true }).click();
const lastLabel = (chips) => chips.locator('button').last().innerText().then((value) => value.toLowerCase());

try {
  const district = await newPage(1440);
  await district.goto(`${origin}/fr/quartiers/marrakech/kasbah/`, { waitUntil: 'domcontentloaded' });
  await reject(district);
  await district.locator('#root[data-enhanced="true"]').waitFor();
  const preset = district.locator('[data-active-filters]');
  assert.equal(await preset.locator('[data-active-filter]').count(), 2);
  assert.match(await preset.locator('[data-active-filter="city_id"]').innerText(), /Marrakech/i);
  assert.match(await preset.locator('[data-active-filter="neighborhood_id"]').innerText(), /Kasbah/i);
  assert.equal(await lastLabel(preset), 'tout réinitialiser');
  await preset.screenshot({ path: `${output}/kasbah-fr-1440.png`, animations: 'disabled' });
  await preset.locator('[data-active-filter="neighborhood_id"]').click();
  await district.waitForURL(`${origin}/fr/hebergements/?city=marrakech`);
  // History updates before React commits the new route and its data.
  await preset.locator('[data-active-filter="neighborhood_id"]').waitFor({ state: 'hidden' });
  await preset.locator('[data-active-filter="city_id"]').waitFor();
  const results = district.locator('[data-result-city]');
  assert.deepEqual(await results.evaluateAll((cards) => [...new Set(cards.map((card) => card.dataset.resultCity))]), ['marrakech']);
  await preset.getByRole('button', { name: /tout réinitialiser/i }).click();
  await district.waitForURL(`${origin}/fr/hebergements/`);
  await preset.waitFor({ state: 'hidden' });
  assert((await results.evaluateAll((cards) => new Set(cards.map((card) => card.dataset.resultCity)).size)) > 1);
  await district.goto(`${origin}/fr/quartiers/marrakech/kasbah/?search=aucun-etablissement-test`, { waitUntil: 'domcontentloaded' });
  await preset.locator('[data-active-filter="search"]').waitFor();
  await district.getByText('Aucun résultat', { exact: true }).waitFor();
  await preset.getByRole('button', { name: /tout réinitialiser/i }).click();
  await district.waitForURL(`${origin}/fr/hebergements/`);
  await preset.waitFor({ state: 'hidden' });
  assert.equal(await district.getByRole('searchbox').inputValue(), '');
  await results.first().waitFor();
  console.log('Kasbah : les deux filtres sont visibles et peuvent être retirés ou réinitialisés.');

  const home = await newPage(390);
  await home.goto(`${origin}/fr/#discover`, { waitUntil: 'domcontentloaded' });
  await reject(home);
  await home.getByRole('button', { name: /affiner ma recherche/i }).tap();
  const drawer = home.getByRole('dialog');
  await drawer.getByRole('radio', { name: 'Marrakech', exact: true }).tap();
  await drawer.getByRole('radiogroup').filter({ hasText: 'Bab Doukkala' }).getByRole('radio', { name: 'Kasbah', exact: true }).tap();
  await drawer.getByRole('radio', { name: 'Riad', exact: true }).tap();
  await drawer.getByRole('radio', { name: '4.5+', exact: true }).tap();
  await drawer.getByRole('checkbox').first().tap();
  await drawer.getByRole('checkbox').last().tap();
  await drawer.getByRole('button', { name: /résultats/i }).tap();
  await drawer.waitFor({ state: 'hidden' });
  const scope = home.locator('#discover');
  const search = scope.getByPlaceholder('Nom, ville ou quartier…');
  await search.fill('Dar');
  const chips = scope.locator('[data-active-filters]');
  await chips.locator('[data-active-filter="search"]').waitFor();
  const fields = await chips.locator('[data-active-filter]').evaluateAll((elements) => elements.map((element) => element.dataset.activeFilter));
  assert.deepEqual(fields, ['city_id', 'neighborhood_id', 'property_type_id', 'amenity_ids', 'service_ids', 'rating', 'search']);
  assert.equal(await lastLabel(chips), 'tout réinitialiser');
  await chips.screenshot({ path: `${output}/accueil-fr-390.png`, animations: 'disabled' });
  await chips.getByRole('button', { name: /tout réinitialiser/i }).tap();
  await chips.waitFor({ state: 'hidden' });
  assert.equal(await search.inputValue(), '');
  assert(await home.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert((await scope.locator('.city-heading-row h2').count()) > 1);
  console.log('Accueil tactile : les sept sélections et la remise à zéro sont cohérentes.');

  await district.goto(`${origin}/fr/`, { waitUntil: 'domcontentloaded' });
  assert.match(await district.locator('.amh-home-hero').innerText(), /\b1\s*\/\s*5\b/);
  assert.doesNotMatch(await district.locator('.amh-home-hero').innerText(), /\b01\s*\/\s*05\b/);
  await district.locator('#discover').evaluate((element) => element.scrollIntoView());
  assert.match(await district.locator('#discover').innerText(), /\b1\s*\/\s*4\b/);
  assert.equal((await district.locator('[data-neighborhood-id="kasbah"]').first().locator('span').first().textContent()).trim(), '2');
  console.log('Numérotations : compteurs du hero, de la collection et des quartiers sans zéro initial.');

  const { variations } = await fetch(`${origin}/data/route-map.json`).then((response) => response.json());
  const resetLabels = { fr: 'tout réinitialiser', en: 'reset all', es: 'restablecer todo' };
  for (const width of [320, 390, 1440]) {
    const page = await newPage(width);
    for (const lang of ['fr', 'en', 'es']) {
      const path = variations['/fr/hebergements/'][lang];
      await page.goto(`${origin}${path}?city=marrakech&quartier=kasbah&property_type=riad&rating=4.5&search=riad`, { waitUntil: 'domcontentloaded' });
      if (lang === 'fr') await reject(page);
      await page.locator('#root[data-enhanced="true"]').waitFor();
      const summary = page.locator('[data-active-filters]');
      assert.deepEqual(await summary.locator('[data-active-filter]').evaluateAll((items) => items.map((item) => item.dataset.activeFilter)), ['city_id', 'neighborhood_id', 'property_type_id', 'rating', 'search']);
      assert.equal(await lastLabel(summary), resetLabels[lang]);
      assert(await summary.locator('button').evaluateAll((items) => items.every((item) => {
        const { left, right, height } = item.getBoundingClientRect();
        return left >= 0 && right <= innerWidth && height >= 44;
      })), `${lang} ${width}: chip overflow or undersized touch target`);
      if (width === 320) {
        const badge = page.locator('[data-floating-book]');
        await summary.evaluate((element) => {
          window.scrollTo({ top: scrollY + element.getBoundingClientRect().bottom + 16, behavior: 'instant' });
        });
        await badge.waitFor();
        await summary.evaluate((element) => {
          window.scrollTo({ top: scrollY + element.getBoundingClientRect().bottom - innerHeight + 25, behavior: 'instant' });
        });
        await page.waitForFunction(() => {
          const link = document.querySelector('[data-floating-book]');
          const b = link.getBoundingClientRect();
          const controls = document.querySelector('[data-active-filters]').getBoundingClientRect();
          return getComputedStyle(link).visibility === 'visible' && b.top >= 0 && b.bottom <= innerHeight &&
            (b.bottom <= controls.top || b.top >= controls.bottom || b.right <= controls.left);
        });
        assert(await badge.isVisible(), 'Le badge reste visible quand les puces s’approchent');
        await summary.screenshot({ path: `${output}/catalogue-${lang}-320.png`, animations: 'disabled' });
      }
      await summary.locator('button').last().click();
      await page.waitForURL(`${origin}${path}`);
      await summary.waitFor({ state: 'hidden' });
      assert.equal(await page.getByRole('searchbox').inputValue(), '');
      await page.locator('[data-result-city]').first().waitFor();
      await page.locator('[data-floating-book]').waitFor();
    }
    await page.context().close();
  }
  console.log('Catalogue : puces, commandes de 44 px et reset FR/EN/ES à 320, 390 et 1440 px.');
} finally { await browser.close(); }
