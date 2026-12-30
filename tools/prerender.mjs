import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { obtainCatalog } from './fetch-public-catalog.mjs';
import { catalogVersion } from './catalog-version.mjs';
import { prepareCatalogPhotos } from './catalog-photos.mjs';
import { inlineCssForPrerender } from './critical-css.mjs';
import { propertyPortrait } from './property-hero.mjs';
import { neighborhoodCreditsPath } from '../src/lib/neighborhoodPhoto.js';
import { photoCreditText } from './neighborhood-media.mjs';
import { CATALOGUE_PAGE_SIZE } from '../src/lib/cataloguePagination.js';

// React's static render never executes effects or browser consent. Use its
// production renderer, not a headless browser with personalized state.
process.env.NODE_ENV = 'production';
const { createPublication, publicPayload, compactListings, navigationSnapshot, metadataFor, renderPage, SITE_ORIGIN, editorial, setEditorialCatalog } = await import('../dist-ssr/renderer/entry-server.js');
const dist = resolve(process.env.AMH_DIST || 'dist');
const viteManifest = JSON.parse(await readFile(join(dist, '.vite/manifest.json'), 'utf8'));
const consentFile = viteManifest['src/consent-entry.js']?.file;
if (!consentFile) throw new Error('Le consentement doit rester une entrée Vite indépendante.');
const { favicon, touchIcon, appIcon, heroes } = JSON.parse(await readFile('dist-ssr/critical-media.json', 'utf8'));
const partnerData = await obtainCatalog();
const catalog = catalogVersion(partnerData);
const { source, report: photos, photoCredits } = await prepareCatalogPhotos(partnerData, {
  outputDir: dist, scope: process.env.AMH_CATALOG_PHOTO_SCOPE || 'all', editorial,
});
setEditorialCatalog(source.editorial);
await output(neighborhoodCreditsPath.slice(1), photoCreditText(photoCredits));
const payload = publicPayload(source);
const publication = createPublication(payload);
const { site, catalogs } = publication;
const template = await readFile(join(dist, 'index.html'), 'utf8');
if (!template.includes('<!-- AMH:HEAD -->') || !template.includes('<div id="root"></div>')) throw new Error('Le pré-rendu nécessite le HTML neuf de vite build.');
const cssTag = template.match(/<link rel="stylesheet"[^>]+href="(\/assets\/[a-zA-Z0-9_.-]+\.css)"[^>]*>/);
const criticalCss = cssTag && process.env.AMH_INLINE_CSS !== '0' ? inlineCssForPrerender(await readFile(join(dist, cssTag[1].slice(1)), 'utf8')) : null;
const assetPath = (kind, contents) => `/data/${kind}-${createHash('sha256').update(contents).digest('hex').slice(0, 16)}.json`;
const catalogContent = JSON.stringify({ hotels: compactListings(payload.hotels) });
const catalogPath = assetPath('catalog', catalogContent);
const propertyGroups = [...site.groups.values()].filter((group) => group.type === 'property');
for (let start = 0; start < propertyGroups.length; start += 8) {
  await Promise.all(propertyGroups.slice(start, start + 8).map(async (group) => {
    const cover = group.data.mainImageUrl || group.data.main_image_url || group.data.imageUrls?.[0] || group.data.image_urls?.[0];
    const portrait = await propertyPortrait(dist, cover);
    if (portrait) group.data = { ...group.data, coverPortrait: { ...portrait, source: cover } };
  }));
}
const detailPaths = Object.fromEntries(await Promise.all([...site.groups.values()].filter((group) => ['property', 'destination', 'experience'].includes(group.type)).map(async (group) => {
  const contents = JSON.stringify(group.data);
  const path = assetPath(group.type === 'property' ? 'stay' : 'story', contents);
  await output(path.slice(1), `${contents}\n`);
  return [group.key, path];
})));
const navigation = JSON.stringify(navigationSnapshot(site, { detailPaths, catalogPath, catalogs }));
const navigationPath = assetPath('site', navigation);
await output(navigationPath.slice(1), `${navigation}\n`);

function document(path, search = '') {
  const { body, head, lang } = renderPage(`${path}${search}`, publication);
  if (!body.includes('<h1') || !head.includes('<title')) throw new Error(`Rendu incomplet ${path}${search}`);
  const known = site.resolve(path);
  const first = heroes.marrakech;
  const subset = (group) => group.map(({ src, width }) => `${src} ${width}w`).join(', ');
  const portraitPreload = (candidates, avif) => `<link rel="preload" as="image" ${avif ? 'type="image/avif" ' : ''}fetchpriority="high" media="(max-width: 767px) and (orientation: portrait)" imagesrcset="${candidates}" imagesizes="100vw">`;
  const preload = known?.group.type === 'home' && first ? [
    portraitPreload(subset(first.avif || first.mobile), Boolean(first.avif)),
    `<link rel="preload" as="image" fetchpriority="high" media="(min-width: 768px), (orientation: landscape)" imagesrcset="${subset(first.desktop)}" imagesizes="100vw">`,
  ].join('') : '';
  const detailHero = ['property', 'destination', 'riads'].includes(known?.group.type)
    ? [...body.matchAll(/<img\b([^>]+)>/gi)].map((match) => match[1]).find((attributes) => /fetchpriority="high"/.test(attributes)) : '';
  const heroCandidates = detailHero?.match(/\bsrcset="([^"]+)"/i)?.[1];
  const heroSource = detailHero?.match(/\bsrc="([^"]+)"/i)?.[1];
  const picture = body.match(/<picture[^>]*\bdata-perf-(?:property|destination)-hero[^>]*>([\s\S]*?)<\/picture>/i)?.[1];
  const portraitSource = picture?.match(/<source\b[^>]*\bsrcset="[^"]+"[^>]*>/i)?.[0];
  const portraitHero = portraitSource?.match(/\bsrcset="([^"]+)"/i)?.[1];
  const detailPreload = heroCandidates && portraitHero ? [
    portraitPreload(portraitHero, portraitSource.includes('type="image/avif"')),
    `<link rel="preload" as="image" fetchpriority="high" media="(min-width: 768px), (orientation: landscape)" imagesrcset="${heroCandidates}" imagesizes="100vw">`,
  ].join('') : heroCandidates ? `<link rel="preload" as="image" fetchpriority="high" imagesrcset="${heroCandidates}" imagesizes="${detailHero.match(/\bsizes="([^"]+)"/i)?.[1] || '100vw'}">`
    : heroSource ? `<link rel="preload" as="image" fetchpriority="high" href="${heroSource}">` : '';
  const htmlTemplate = criticalCss && ['home', 'property', 'riads', 'city', 'district', 'destination', 'contact'].includes(known?.group.type)
    ? template.replace(cssTag[0], () => `<style data-amh-critical>${criticalCss(body)}</style><link rel="stylesheet" href="${cssTag[1]}" media="print" fetchpriority="low" onload="this.media='all'"><noscript>${cssTag[0]}</noscript>`)
    : template;
  const fontPreload = (href) => `<link rel="preload" as="font" type="font/woff2" href="${href}" crossorigin>`;
  const displayHeading = ['riads', 'city', 'district', 'destination', 'contact'].includes(known?.group.type);
  return htmlTemplate.replace('<html lang="fr">', `<html lang="${lang}">`)
    .replace('<!-- AMH:CRITICAL -->', () => `${preload}${detailPreload}<script type="module" fetchpriority="high" src="/${consentFile}"></script>${fontPreload('/media/vendor-local/6438d7b8ea9c7c3992d5e2fd.woff2')}${displayHeading ? fontPreload('/media/vendor-local/5d618c462b7a5b74f442e154.woff2') : ''}<link rel="icon" type="image/png" sizes="32x32" href="${favicon.src}"><link rel="apple-touch-icon" sizes="180x180" href="${touchIcon.src}">`)
    .replace('<!-- AMH:HEAD -->', () => `${head}${photoCredits.length ? `<link rel="describedby" href="${neighborhoodCreditsPath}">` : ''}`)
    .replace('<div id="root"></div>', () => `<div id="root" data-site="${navigationPath}"${known ? ` data-render-path="${known.path}" data-render-kind="${known.group.type}"` : ''}${search ? ` data-render-search="${search}"` : ''}>${body}</div>`);
}

async function output(path, value) {
  const target = join(dist, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, value);
}

const escapeXml = (value) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]);
const aliases = Object.fromEntries([...site.aliases].map(([key, { group }]) => [key, group.variants.fr.path]));
const aliasLocales = Object.fromEntries([...site.aliases].flatMap(([key, { forcedLocale }]) => forcedLocale ? [[key, forcedLocale]] : []));
const idAliases = Object.fromEntries([...site.oldHotelIds].map(([id, group]) => [id, group.variants.fr.path]));
const variations = Object.fromEntries([...site.groups.values()].map((group) => [group.variants.fr.path, Object.fromEntries(Object.values(group.variants).map((page) => [page.locale, page.path]))]));
const routeMap = { origin: SITE_ORIGIN, catalogPath, navigationPath, detailPaths, aliases, aliasLocales, idAliases, variations, routes: {}, paginated: {} };
const sitemap = [];
const omitted = [];
const grouped = Object.create(null);
for (const page of site.pages.values()) {
  const { path, indexable, group, locale } = page;
  const metadata = metadataFor(page, site, catalogs);
  const file = `${path.slice(1)}index.html`;
  routeMap.routes[path] = { indexable, kind: group.type, locale, file };
  await output(file, document(path));
  if (group.type === 'riads') {
    // Same catalogue, same canonical URL. Real linked HTML at ?page=N lets
    // users without JS and crawlers reach every property without a second catalogue.
    for (let pageNumber = 2; pageNumber <= Math.ceil(payload.hotels.length / CATALOGUE_PAGE_SIZE); pageNumber++) {
      const search = `?page=${pageNumber}`;
      const paginatedFile = `${path.slice(1)}_page-${pageNumber}.html`;
      routeMap.paginated[`${path}${search}`] = paginatedFile;
      await output(paginatedFile, document(path, search));
    }
  }
  if (!indexable) { omitted.push({ path, type: group.type, reason: 'localisation, localisation géographique ou texte descriptif insuffisant/dupliqué' }); continue; }
  const localized = Object.entries(site.alternates(page)).map(([language, href]) => `<xhtml:link rel="alternate" hreflang="${language}" href="${escapeXml(SITE_ORIGIN + href)}" />`).join('');
  sitemap.push(`<url><loc>${escapeXml(metadata.url)}</loc>${localized}</url>`);
  (grouped[group.type] ||= []).push({ path, label: metadata.title.split(' | ')[0], description: metadata.description, locale });
}

for (const lang of ['fr', 'en', 'es']) await output(`${lang}/404.html`, document(`/${lang}/_not-found`));
await output('404.html', document('/fr/_not-found'));
await output('index.html', document('/fr/'));
const appManifest = JSON.parse(await readFile(join(dist, 'manifest.json'), 'utf8'));
appManifest.icons = [touchIcon, appIcon].map(({ src, width, height }) => ({ src, sizes: `${width}x${height}`, type: 'image/png' }));
await output('manifest.json', `${JSON.stringify(appManifest)}\n`);
await output('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${sitemap.join('\n')}\n</urlset>\n`);
await output('robots.txt', `User-agent: *\nDisallow: /api/\nDisallow: /data/route-map.json\nDisallow: /booking-search\n\nUser-agent: OAI-SearchBot\nDisallow: /api/\nDisallow: /data/route-map.json\nDisallow: /booking-search\n\nUser-agent: GPTBot\nDisallow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`);
const sections = { home: 'Accueil et langues', riads: 'Catalogue des hébergements', city: 'Hébergements par ville', destinations: 'Destinations', destination: 'Guides de destination', experiences: 'Expériences', about: 'Association', contact: 'Contact' };
await output('llms.txt', ['# La Centrale des Riads', '', '> Site public de découverte et de réservation directe auprès de riads et maisons d’hôtes du Maroc. Les prix et disponibilités ne figurent pas dans ce guide.', '',
  ...Object.entries(sections).flatMap(([key, name]) => [`## ${name}`, ...(grouped[key] || []).map((entry) => `- [${entry.label} (${entry.locale})](${SITE_ORIGIN}${entry.path}): ${entry.description}`), '']),
  '## Optional', `- [Plan complet XML](${SITE_ORIGIN}/sitemap.xml): fiches, quartiers, destinations et pages disponibles.`, '',
].join('\n'));
await output(catalogPath, catalogContent + '\n');
await output('data/route-map.json', JSON.stringify(routeMap) + '\n');
const commit = /^[a-f0-9]{40}$/i.test(process.env.GITHUB_SHA || '') ? process.env.GITHUB_SHA.toLowerCase() : null;
await output('deployment.json', JSON.stringify({ commit, builtAt: new Date().toISOString(), indexablePages: sitemap.length, catalog }, null, 2) + '\n');
await writeFile('dist-ssr/seo-report.json', JSON.stringify({ catalogCapturedAt: source.capturedAt, source: source.sourceOrigin, properties: source.hotels.length, detailFallbacks: source.unavailable.length, photos, navigationBytes: Buffer.byteLength(navigation),
  rendered: site.pages.size, indexable: sitemap.length, byType: Object.fromEntries(Object.entries(grouped).map(([key, rows]) => [key, rows.length])), catalogBytes: Buffer.byteLength(catalogContent), omitted }, null, 2) + '\n');
console.log(`SEO : ${site.pages.size} pages FR/EN/ES rendues ; ${sitemap.length} URL dans le sitemap ; ${omitted.length} variantes en noindex.`);
