import { readFile, mkdir, writeFile, readdir } from 'node:fs/promises';
import { dirname, extname, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'parse5';
import sharp from 'sharp';
import { catalogImageEntry } from '../src/lib/catalogMediaFormat.js';

const rasterFormats = new Map([['.webp', 'webp'], ['.avif', 'heif'], ['.jpg', 'jpeg'], ['.jpeg', 'jpeg'], ['.png', 'png'], ['.gif', 'gif']]);
const visualExtensions = /\.(?:webp|avif|jpe?g|png|gif|svg|ico|mp4|webm|mov)(?:[?#]|$)/i;
const placeholderName = /(?:^|\/)(?:unavailable|1789adea4810de4d2e090b0d)\.svg(?:[?#]|$)/;
const mediaFields = /^(?:main_?image_?url|image_?urls?|hero_?image_?urls?|gallery_?urls?|cover_?image_?url|images?|(?:video|poster)_?url)$/i;

export function srcsetUrls(value) {
  const urls = [];
  let rest = value.trim();
  while (rest) {
    const token = /^[^\s]+/.exec(rest)?.[0];
    if (!token) break;
    const source = token.replace(/,+$/, '');
    if (source) urls.push(source);
    rest = rest.slice(token.length);
    if (source === token) {
      const end = rest.indexOf(',');
      rest = end < 0 ? '' : rest.slice(end + 1);
    }
    rest = rest.replace(/^[\s,]+/, '');
  }
  return urls;
}

function cssUrls(css, add) {
  for (const [, quotedDouble, quotedSingle, bare] of css.matchAll(/\burl\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]+))\s*\)/gi)) {
    const value = quotedDouble ?? quotedSingle ?? bare;
    if (/^data:image\//i.test(value) || visualExtensions.test(value)) add(value);
  }
}

export function htmlMedia(html, add, empty) {
  let images = 0;
  const visit = (node) => {
    const a = Object.fromEntries((node.attrs || []).map(({ name, value }) => [name, value]));
    const tag = node.tagName;
    if (tag === 'img') {
      images++;
      if (a.src != null || !a.srcset) {
        if (a.src == null && a['data-media-deferred'] === 'property-carousel' && a.alt === '') { /* initially unassigned carousel layer */ }
        else if (!a.src?.trim()) empty('img.src', a.alt);
        else add(a.src, 'img.src', a.alt);
      }
    }
    if (tag === 'img' || tag === 'source') {
      for (const url of srcsetUrls(a.srcset || '')) add(url, `${tag}.srcset`, a.alt);
    }
    if (tag === 'video' || tag === 'source' && a.src != null) {
      if (a.src) add(a.src, `${tag}.src`);
      if (a.poster != null) a.poster ? add(a.poster, 'video.poster') : empty('video.poster');
    }
    if (tag === 'meta' && /^(?:og:image(?::url|:secure_url)?|twitter:image(?::src)?)$/.test(a.property || a.name || '')) {
      a.content ? add(a.content, a.property || a.name) : empty(a.property || a.name);
    }
    if (tag === 'link' && (/\b(?:icon|apple-touch-icon|mask-icon)\b/.test(a.rel || '') || a.as === 'image')) {
      if (a.href) add(a.href, 'link.image');
      for (const url of srcsetUrls(a.imagesrcset || '')) add(url, 'link.imagesrcset');
    }
    if (tag === 'image') {
      const href = a.href || a['xlink:href'];
      if (href && !href.startsWith('#')) add(href, 'svg.image');
    }
    if (a.style) cssUrls(a.style, (url) => add(url, 'style'));
    if (tag === 'style') cssUrls((node.childNodes || []).map((child) => child.value || '').join(''), (url) => add(url, 'style'));
    for (const child of node.childNodes || []) visit(child);
    if (node.content) visit(node.content);
  };
  visit(parse(html, { scriptingEnabled: false }));
  return images;
}

export async function auditMedia(dist, { reportOnly = false } = {}) {
  dist = resolve(dist);
  const read = (file) => readFile(resolve(dist, file), 'utf8');
  const map = JSON.parse(await read('data/route-map.json'));
  const references = new Map();
  const problems = new Map();
  let images = 0, inline = 0;
  const put = (entry, key, where) => {
    entry.count++;
    if (entry.examples.length < 8 && !entry.examples.some((row) => row.page === where.page && row.field === where.field && row.label === where.label)) entry.examples.push(where);
    return key;
  };
  const problem = (reason, path, where, count = 1) => {
    const key = JSON.stringify([reason, path]);
    if (!problems.has(key)) problems.set(key, { reason, path, count: 0, examples: [] });
    const entry = problems.get(key);
    put(entry, key, where);
    entry.count += count - 1;
  };
  const add = (uri, page, field, label) => {
    const context = { page, field, ...(label ? { label } : {}) };
    if (/^data:image\//i.test(uri)) { inline++; return; } // inline decoration, no filesystem dependency
    let url;
    try { url = new URL(uri, new URL(page, map.origin)); } catch { problem('URL invalide', uri, context); return; }
    // No query strings in the QA report (legacy CMS URLs may be signed).
    if (url.origin !== map.origin || url.username || url.password || uri.startsWith('//')) {
      problem('Média non local', url.origin + url.pathname, context); return;
    }
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { problem('Chemin invalide', url.pathname, context); return; }
    if (!references.has(path)) references.set(path, { count: 0, examples: [] });
    const entry = references.get(path);
    put(entry, path, context);
    const master = catalogImageEntry(path);
    // These variants can also be selected dynamically by hydrated galleries.
    if (master && field.startsWith('data.')) for (const variant of master.variants) {
      if (variant.path !== path) add(variant.path, page, 'data.variant', label);
    }
  };
  const documents = [...Object.entries(map.routes).map(([page, { file }]) => [page, file]),
    ...Object.entries(map.paginated || {}),
    ...['fr', 'en', 'es'].map((lang) => [`/${lang}/404.html`, `${lang}/404.html`]), ['/', 'index.html'], ['/404.html', '404.html']];
  for (const [page, file] of documents) {
    images += htmlMedia(await read(file), (src, field, label) => add(src, page, field, label),
      (field, label) => problem('Attribut image vide', '', { page, field, label }));
  }
  const assetFolder = resolve(dist, 'assets');
  for (const file of await readdir(assetFolder)) if (file.endsWith('.css')) {
    cssUrls(await read(`assets/${file}`), (url) => add(url, `/assets/${file}`, 'css.url'));
  }
  const manifest = JSON.parse(await read('manifest.json'));
  for (const { src } of manifest.icons || []) if (src) add(src, '/manifest.json', 'app.icon');
  const data = new Map([[map.catalogPath, 'catalogue'], [map.navigationPath, 'navigation'],
    ...Object.entries(map.detailPaths).map(([owner, url]) => [url, owner])]);
  const visitData = (node, page, field = '', label) => {
    if (typeof node === 'string') {
      if (mediaFields.test(field)) add(node, page, `data.${field}`, label);
    } else if (Array.isArray(node)) {
      for (const child of node) visitData(child, page, field, label);
    } else if (node && typeof node === 'object') {
      const name = [node.hotelName, node.slug, node.id, label].find((value) => typeof value === 'string');
      for (const [key, child] of Object.entries(node)) visitData(child, page, key, name);
      if (node.coverPortrait?.src) add(node.coverPortrait.src, page, 'data.coverPortrait', name);
      if (node.coverPortrait?.avif?.src) add(node.coverPortrait.avif.src, page, 'data.coverPortrait.avif', name);
    }
  };
  for (const [page, owner] of data) visitData(JSON.parse(await read(page.slice(1))), page, '', owner);

  const files = [...references];
  let cursor = 0;
  let decodedRasters = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (cursor < files.length) {
      const [path, entry] = files[cursor++];
      const issue = (reason) => {
        problem(reason, path, entry.examples[0], entry.count);
        const target = problems.get(JSON.stringify([reason, path]));
        target.examples = entry.examples;
      };
      if (placeholderName.test(path)) { issue('Pictogramme de photo indisponible'); continue; }
      const file = resolve(dist, `.${path}`);
      if (!file.startsWith(dist + sep)) { issue('Chemin hors publication'); continue; }
      const raw = await readFile(file).catch(() => null);
      if (!raw?.length) { issue('Fichier absent ou vide'); continue; }
      const extension = extname(path).toLowerCase();
      try {
        if (rasterFormats.has(extension)) {
          const input = sharp(raw, { failOn: 'warning', limitInputPixels: 65_000_000 });
          const metadata = await input.metadata();
          if (metadata.format !== rasterFormats.get(extension) || (extension === '.avif' && metadata.compression !== 'av1')) throw new Error('extension');
          if (!(metadata.width > 1 && metadata.height > 1)) throw new Error('dimensions');
          // libvips decodes the image; checking a filename or header alone
          // would not catch truncated or malformed photo payloads.
          if (!reportOnly) await input.resize(8, 8, { fit: 'inside', withoutEnlargement: true }).raw().toBuffer();
          decodedRasters++;
        } else if (extension === '.svg') {
          const svg = raw.toString('utf8');
          if (/photographie indisponible|photo unavailable|imagen no disponible/i.test(svg)) { issue('Pictogramme de photo indisponible'); continue; }
          if (!/<svg\b/i.test(svg)) throw new Error('svg');
        } else if (extension === '.ico') {
          if (raw.length < 6 || raw.readUInt32LE(0) !== 65536) throw new Error('ico');
        } else if (['.mp4', '.mov', '.webm'].includes(extension)) {
          if (extension === '.webm' ? raw.readUInt32BE(0) !== 0x1a45dfa3 : raw.toString('ascii', 4, 8) !== 'ftyp') throw new Error('video');
        } else throw new Error('format visuel inconnu');
      } catch { issue('Média illisible ou mal encodé'); }
    }
  }));
  return { artifact: relative(process.cwd(), dist), pages: Object.keys(map.routes).length, htmlDocuments: documents.length, images,
    inlineReferences: inline, referencedFiles: references.size, rasterFiles: decodedRasters, pixelDecode: !reportOnly, publishedDataFiles: data.size,
    problems: [...problems.values()].sort((a, b) => b.count - a.count || a.path.localeCompare(b.path)) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const reportOnly = process.argv.includes('--report');
  const report = await auditMedia(process.env.AMH_DIST || 'dist', { reportOnly });
  const target = process.env.AMH_MEDIA_REPORT || 'dist-ssr/media-audit.json';
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, JSON.stringify(report, null, 2) + '\n');
  console.log(`Médias : ${report.htmlDocuments} HTML, ${report.publishedDataFiles} JSON, ${report.referencedFiles} fichiers, ${report.problems.length} anomalie(s) — ${target}`);
  for (const entry of report.problems) console.error(`${entry.reason} (${entry.count}) ${entry.path} — ${JSON.stringify(entry.examples[0])}`);
  if (report.problems.length && !reportOnly) process.exitCode = 1;
}
