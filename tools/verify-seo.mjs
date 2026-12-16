import assert from 'node:assert/strict';
import { readFile, access, readdir } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { resolveHttp } from '../src/seo/http.js';
import { catalogImageEntry, CATALOG_PHOTO_DIR } from '../src/lib/catalogMediaFormat.js';
import { isNeighborhoodPhoto, neighborhoodCreditsPath } from '../src/lib/neighborhoodPhoto.js';

const dist = resolve(process.env.AMH_DIST || 'dist');
const read = (name) => readFile(resolve(dist, name), 'utf8');
const map = JSON.parse(await read('data/route-map.json'));
const { origin } = map;
const catalogue = JSON.parse(await read(map.catalogPath.slice(1)));
const covers = catalogue.hotels.filter((hotel) => catalogImageEntry(hotel.main_image_url));
assert(covers.length >= Math.ceil(catalogue.hotels.length * 0.90), `Couvertures WebP manquantes (${covers.length}/${catalogue.hotels.length})`);
const details = await Promise.all(Object.entries(map.detailPaths).filter(([key]) => key.startsWith('property:')).map(async ([, path]) => JSON.parse(await read(path.slice(1)))));
assert.equal(details.length, catalogue.hotels.length, 'Une ressource détaillée par fiche du catalogue');
const navigation = JSON.parse(await read(map.navigationPath.slice(1)));
assert(Array.isArray(navigation.groups), 'Index de navigation absent');
const neighborhoods = navigation.catalogs.neighborhoods;
const neighborhoodPhotos = new Set(neighborhoods.flatMap((item) => item.images || []));
for (const path of neighborhoodPhotos) {
  assert(isNeighborhoodPhoto(path), `Image de quartier non locale ou pictogramme : ${path}`);
  await access(resolve(dist, path.slice(1)));
}
assert((await read(neighborhoodCreditsPath.slice(1))).includes('Wikimedia Commons'));
const localPhotos = new Set([...catalogue.hotels, ...details].flatMap((hotel) => [hotel.main_image_url, hotel.mainImageUrl, ...(hotel.image_urls || []), ...(hotel.imageUrls || [])]).filter(Boolean));
const packaged = new Set(await readdir(resolve(dist, `.${CATALOG_PHOTO_DIR}`)));
for (const path of [...localPhotos, ...neighborhoodPhotos]) {
  assert(!/^https?:\/\/|\/media\/unavailable\.svg$/.test(path), `La publication ne doit pas substituer ou hotlinker une photo du catalogue : ${path}`);
  const entry = catalogImageEntry(path);
  if (entry) for (const picture of [entry, ...entry.variants]) assert(packaged.has(basename(picture.path)), `Variante WebP absente : ${picture.path}`);
}
for (const label of ['Riad Golden Baibah', 'Riad Dar Ti Janat', 'Riad La Temperance']) {
  const item = covers.find((hotel) => hotel.hotelName === label);
  if (!catalogue.hotels.some((hotel) => hotel.hotelName === label)) continue;
  assert(item, `Régression du catalogue : ${label}`);
  const image = await readFile(resolve(dist, item.main_image_url.slice(1)));
  assert(image.subarray(0, 4).toString() === 'RIFF' && image.subarray(8, 12).toString() === 'WEBP', `Faux WebP : ${label}`);
}
const sitemap = await read('sitemap.xml');
const robots = await read('robots.txt');
const guide = await read('llms.txt');
const apache = await read('.htaccess');
const adapter = await read('__amh-route.php');
assert.match(apache, /RewriteRule \^api\(\?:\/\.\*\)\?\$ api\/index\.php/);
assert.match(apache, /RewriteRule \^ __amh-route\.php \[END\]/);
assert(!/RewriteRule \^ index\.html/.test(apache), 'Le fallback SPA rend des faux 200');
assert.match(adapter, /http_response_code\(\$known \? 200 : 404\)/);
const attributes = (value) => Object.fromEntries(Array.from(value.matchAll(/([\w-]+)="([^"]*)"/g), ([, key, content]) => [key.toLowerCase(), content.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'")]));
const shown = new Set();
const graphEdges = new Map();
const titles = new Set();
const expected = Object.entries(map.routes).filter(([, value]) => value.indexable).map(([path]) => `${origin}${path}`);
const locs = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), (match) => match[1]);
assert.deepEqual(locs.toSorted(), expected.toSorted(), 'Sitemap exact des pages indexables');
assert.match(sitemap, /^<\?xml .*encoding="UTF-8"\?>/);
assert.match(robots, /User-agent: OAI-SearchBot\nDisallow: \/api\//);
assert.match(robots, /User-agent: GPTBot\nDisallow: \/\n/);
assert(robots.includes(`Sitemap: ${origin}/sitemap.xml`));
assert.match(guide, /^# La Centrale des Riads/);
assert(!guide.includes('No description available') && !guide.includes('/notfound'));
const sitemapAlts = new Map();
for (const [, loc, body] of sitemap.matchAll(/<url><loc>([^<]+)<\/loc>(.*?)<\/url>/g)) {
  sitemapAlts.set(loc, Object.fromEntries(Array.from(body.matchAll(/<xhtml:link\s+([^>]+)>/g), ([, v]) => {
    const a = attributes(v); return [a.hreflang, a.href];
  })));
}
const checkedAssets = new Set();
const assertAsset = async (asset, page) => {
  const url = new URL(asset, origin);
  assert.equal(url.origin, origin, `Meta / asset d’une autre origine : ${page} ${asset}`);
  if (checkedAssets.has(url.pathname)) return;
  checkedAssets.add(url.pathname);
  await access(resolve(dist, decodeURIComponent(url.pathname.slice(1)))).catch(() => assert.fail(`Asset non livré : ${page} ${asset}`));
};
const pagination = Object.entries(map.paginated || {}).map(([path, file]) => [path, { ...map.routes[path.split('?')[0]], file, indexable: false }]);
for (const [path, route] of [...Object.entries(map.routes), ...pagination]) {
  const canonicalPath = path.split('?')[0];
  const html = await read(route.file);
  const [, head, body] = html.match(/<head[^>]*>([\s\S]*?)<\/head>\s*<body[^>]*>([\s\S]*?)<\/body>/i) || [];
  assert(head && body, `Document incomplet : ${path}`);
  assert.match(html, new RegExp(`<html\\s+lang="${route.locale}">`), path);
  assert.equal((body.match(/<h1(?:\s|>)/gi) || []).length, 1, `H1 initial unique : ${path}`);
  assert.equal((body.match(/<main(?:\s|>)/gi) || []).length, 1, `Un main : ${path}`);
  assert(!/hwsConsent\.(?:accept|reject)|class="hws-consent/.test(body), `Une préférence de consentement a été sérialisée : ${path}`);
  assert(!body.includes(`href="${neighborhoodCreditsPath}"`), `Lien de crédits photo visible : ${path}`);
  if (route.kind === 'home' || route.kind === 'districts') {
    const cards = [...body.matchAll(/\bdata-neighborhood-id="([^"]+)"/g)].map(([, id]) => id);
    const images = [...body.matchAll(/<img\s+([^>]+)>/g)].map(([, value]) => attributes(value)).filter((image) => image['data-neighborhood-photo']);
    for (const image of images) {
      assert(isNeighborhoodPhoto(image.src), `Photo de quartier remplacée : ${path} / ${image['data-neighborhood-photo']}`);
      assert.equal(image.loading, 'lazy', path);
      await assertAsset(image.src, path);
    }
    if (route.kind === 'home') {
      for (const id of ['derb-dabachi-riad-zitoun', 'kasbah', 'souks']) {
        if (neighborhoods.some((row) => row.id === id) && catalogue.hotels.some((hotel) => String(hotel.neighborhood_id) === id)) {
          assert(cards.includes(id), `Quartier de Marrakech absent de l’accueil : ${path} / ${id}`);
        }
      }
      assert.deepEqual(images.map((image) => image['data-neighborhood-photo']), cards, `Cartes de quartier sans vraie photo : ${path}`);
    }
  }
  const title = head.match(/<title[^>]*>([^<]+)<\/title>/g) || [];
  assert.equal(title.length, 1, `Title unique : ${path}`);
  if (route.indexable) { assert(!titles.has(title[0]), `Title dupliqué : ${title[0]} (${path})`); titles.add(title[0]); }
  const links = Array.from(head.matchAll(/<link\s+([^>]+)>/g), ([, value]) => attributes(value));
  const canonicals = links.filter((link) => link.rel === 'canonical');
  assert.deepEqual(canonicals.map((link) => link.href), [`${origin}${canonicalPath}`], path);
  const meta = Array.from(head.matchAll(/<meta\s+([^>]+)>/g), ([, value]) => attributes(value));
  const value = (name) => meta.find((field) => field.name === name || field.property === name)?.content;
  assert.equal(meta.filter((m) => m.name === 'description').length, 1, path);
  assert(value('description')?.trim().length >= 25, path);
  assert.equal(value('og:url'), `${origin}${canonicalPath}`, path);
  assert(value('robots')?.startsWith(route.indexable ? 'index,' : 'noindex,'), path);
  assert(value('twitter:card'), path);
  await assertAsset(value('og:image'), path);
  const alternates = Object.fromEntries(links.filter((link) => link.rel === 'alternate' && link.hreflang).map((link) => [link.hreflang, link.href]));
  assert.deepEqual(alternates, sitemapAlts.get(`${origin}${path}`) || {}, path);
  if (Object.keys(alternates).length) assert(alternates[route.locale] === `${origin}${path}` && alternates['x-default'], path);
  for (const [locale, href] of Object.entries(alternates)) {
    assert(expected.includes(href), `Alternate non indexable : ${href}`);
    assert.deepEqual(sitemapAlts.get(href), alternates, `Retour hreflang manquant vers ${path}`);
    if (locale !== 'x-default') assert.equal(map.routes[new URL(href).pathname].locale, locale);
  }
  const scripts = Array.from(head.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]+?)<\/script>/gi), ([, text]) => JSON.parse(text));
  assert.equal(scripts.length, route.indexable ? 1 : 0, path);
  if (route.indexable) {
    const graph = scripts[0]['@graph'];
    assert(graph?.length && graph.some((node) => node.url === `${origin}${path}` && node.inLanguage === route.locale), path);
    if (route.kind === 'property') assert(graph.some((node) => node['@type'] === 'LodgingBusiness' && node.name && !node.offers && !node.aggregateRating), path);
    if (route.kind !== 'home') assert(graph.some((node) => node['@type'] === 'BreadcrumbList' && node.itemListElement.at(-1).item === `${origin}${path}`), path);
  }
  const edges = new Set();
  for (const [, href] of body.matchAll(/<a\b[^>]*\bhref="(\/[^"#]*)"/gi)) {
    const url = new URL(href.replace(/&amp;/g, '&'), origin);
    const target = resolveHttp(url, map);
    assert(target.kind !== '404', `Lien interne cassé : ${path} → ${href}`);
    if (target.kind === 'page') {
      const paginated = `${url.pathname}${url.search}`;
      edges.add(map.paginated?.[paginated] ? paginated : url.pathname);
    }
  }
  graphEdges.set(path, edges);
  shown.add(path);
}
const reachable = new Set(['/fr/', '/en/', '/es/']);
const queue = [...reachable];
while (queue.length) for (const path of graphEdges.get(queue.shift()) || []) if (!reachable.has(path)) { reachable.add(path); queue.push(path); }
const orphaned = expected.map((value) => new URL(value).pathname).filter((path) => !reachable.has(path));
assert.deepEqual(orphaned, [], 'Les URL déclarées ne doivent pas dépendre seulement du sitemap');
for (const home of ['/fr/', '/en/', '/es/']) assert(shown.has(home));
for (const legacy of ['/', '/about?lng=en', '/all-riads?city=marrakech', '/null/dar-karma', '/riad/HT-8D267D44', '/riad/HT-8D267D44/ancien-titre']) {
  const res = resolveHttp(`${origin}${legacy}`, map);
  assert.equal(res.status, 301, legacy);
  assert.equal(resolveHttp(new URL(res.location, origin), map).kind, 'page', legacy);
}
assert.equal(resolveHttp(`${origin}/fr/riad/ce-riad-nexiste-pas/`, map).kind, '404');
assert.equal(resolveHttp(`${origin}/en/properties/?city=essaouira&view=list`, map).noindex, true);
assert.equal(resolveHttp(`${origin}/es/propiedades/?utm_source=search`, map).noindex, false);
for (const [locale, slug] of Object.entries({ fr: 'hebergements', en: 'properties', es: 'propiedades' })) {
  const target = `/${locale}/${slug}/`;
  for (const old of [`/${locale}/riads/`, `/${slug}`]) {
    const res = resolveHttp(`${origin}${old}?utm_source=test`, map);
    assert.equal(res.status, 301, old);
    assert.equal(res.location, `${target}?utm_source=test`, old);
    assert.equal(resolveHttp(`${origin}${res.location}`, map).kind, 'page', old);
  }
  assert(!shown.has(`/${locale}/riads/`), `Ancien catalogue encore rendu : ${locale}`);
}
for (const [old, target] of Object.entries({ '/fr/proprietes/': '/fr/hebergements/', '/en/stays/': '/en/properties/', '/es/alojamientos/': '/es/propiedades/' })) {
  assert(!shown.has(old), `Catalogue en doublon : ${old}`);
  assert.equal(resolveHttp(`${origin}${old}`, map).location, target, old);
}
console.log(`Contrôles SEO : ${shown.size} documents, ${expected.length} URL indexables reliées, ${checkedAssets.size} images sociales, statuts et redirections cohérents.`);
