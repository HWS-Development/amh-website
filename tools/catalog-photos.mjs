import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { catalogImageEntry, CATALOG_PHOTO_DIR, CATALOG_PHOTO_WIDTHS } from '../src/lib/catalogMediaFormat.js';
import { isNeighborhoodPhoto } from '../src/lib/neighborhoodPhoto.js';
import { obtainCatalog } from './fetch-public-catalog.mjs';
import { neighborhoodPhotoSource } from './neighborhood-media.mjs';
import { compileEditorialPhotos, editorialPhotoPlan, editorialPhotos } from './editorial-photo-plan.mjs';
import { approvedMissingPropertyPhotos } from './photo-exceptions.mjs';

// Only the two exact CDNs observed in the site's published Centra catalogue.
// No generic URL fetching, redirect following or credentials.
const CENTRA_CDNS = new Set(['cdn.centra.global', 'cdn-prod.centra.global']);
const VALID_RASTER = /\.(?:jpe?g|png|webp|avif|heic|heif)$/i;
const RASTER_TYPES = /^image\/(?:jpeg|jpg|png|webp|avif|heic|heif)(?:;|$)/i;
// The largest validated catalogue original is 9498 × 6332 (60.14 MP).
const IMAGE_PIXEL_LIMIT = 62_000_000;
const IMAGE_BYTE_LIMIT = 18 * 1024 * 1024;
// Centra lists some valid JPEG and PNG originals over 18 MiB. This limit is
// only for its two approved CDNs, not arbitrary input or the browser output.
const CENTRA_IMAGE_BYTE_LIMIT = 48 * 1024 * 1024;
const CACHE_HOURS = 24;
const RECIPE = `amh-centra-webp-v1:${sharp.versions.vips}:1280x1600:78/73`;
const digest = (value) => createHash('sha256').update(value).digest('hex');
const values = (value) => Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item.trim()) : [];
const coverCandidates = (row) => row ? [row.main_image_url, row.mainImageUrl, ...values(row.image_urls), ...values(row.imageUrls)].filter(Boolean) : [];
export function catalogPhotoSource(value) {
  if (typeof value !== 'string' || !/^https:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    if (!CENTRA_CDNS.has(url.hostname) || url.port || url.username || url.password || !VALID_RASTER.test(url.pathname)) return null;
    url.hash = '';
    return url.href;
  } catch { return null; }
}
const existingLocal = isNeighborhoodPhoto;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function limitedPhoto(url) {
  const first = await limitedPhotoAttempt(url);
  if (!['temporary', 'timeout'].includes(first.status)) return first;
  await wait(650);
  return limitedPhotoAttempt(url);
}

// Used once after a transient HTTP response. Keep the same byte and MIME limits.
async function limitedPhotoAttempt(url) {
  try {
    const host = new URL(url).hostname;
    const centra = CENTRA_CDNS.has(host);
    const wikimedia = ['thumb.wikimedia.org', 'upload.wikimedia.org'].includes(host);
    const maxBytes = centra ? CENTRA_IMAGE_BYTE_LIMIT : IMAGE_BYTE_LIMIT;
    const headers = { Accept: 'image/*', ...(wikimedia ? { 'User-Agent': 'AMH-website/1.0 (https://centrale-des-riads.com/)' } : {}) };
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(centra ? 45_000 : 12_000), headers });
    if (response.ok && Number(response.headers.get('content-length')) > maxBytes) {
      await response.body?.cancel();
      return { status: 'too-large' };
    }
    if (!response.ok || !RASTER_TYPES.test(response.headers.get('content-type') || '') || !response.body) {
      await response.body?.cancel();
      return { status: response.ok ? 'not-a-raster' : wikimedia && response.status === 429 ? 'rate-limited' : response.status >= 500 || response.status === 429 ? 'temporary' : `http-${response.status}` };
    }
    const body = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > maxBytes) return { status: 'too-large' };
      body.push(chunk);
    }
    return size ? { body: Buffer.concat(body, size) } : { status: 'empty' };
  } catch (error) { return { status: error?.name === 'TimeoutError' ? 'timeout' : 'temporary' }; }
}

async function photoDecoder(buffer, recoverJpegScanWarning = false) {
  const original = () => sharp(buffer, { limitInputPixels: IMAGE_PIXEL_LIMIT, failOn: recoverJpegScanWarning ? 'error' : 'warning' });
  const meta = await original().metadata();
  if (recoverJpegScanWarning && meta.format !== 'jpeg') throw new Error('JPEG recovery requires a JPEG source');
  if (meta.format !== 'heif' || meta.compression !== 'hevc') return { decoder: () => original().rotate(), codec: recoverJpegScanWarning ? ':jpeg-scan-recovery' : '' };
  // Sharp's portable binaries support AVIF but not HEVC. Decode the validated
  // HEIC into pixels only on the build machine; still publish ordinary WebP.
  if (!(meta.width > 0 && meta.height > 0 && meta.width * meta.height <= IMAGE_PIXEL_LIMIT)) throw new Error('Large HEIC');
  const { default: decode } = await import('heic-decode');
  const { width, height, data } = await decode({ buffer });
  if (!(width > 0 && height > 0 && width * height <= IMAGE_PIXEL_LIMIT && data.length === width * height * 4)) throw new Error('Invalid HEIC pixels');
  return { decoder: () => sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { raw: { width, height, channels: 4 } }), codec: ':hevc-wasm' };
}

export async function preparePhoto(buffer) {
  const encode = (decoded) => decoded.decoder().resize({ width: 1280, height: 1600, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 78 }).toBuffer({ resolveWithObject: true });
  let decoded = await photoDecoder(buffer);
  try { return { ...decoded, ...await encode(decoded) }; }
  catch (error) {
    // Two published JPEG originals contain a non-standard sequential SOS
    // header. libjpeg can decode them: retry this exact warning only, still
    // rejecting actual errors and enforcing the same dimensions/byte limits.
    if (!/^VipsJpeg: Invalid SOS parameters for sequential JPEG\s*$/.test(error.message)) throw error;
    decoded = await photoDecoder(buffer, true);
    return { ...decoded, ...await encode(decoded) };
  }
}

async function writeAtomic(file, value) {
  const temp = `${file}.${process.pid}.${Math.random().toString(36).slice(2, 10)}.tmp`;
  await writeFile(temp, value);
  await rename(temp, file);
}

export async function prepareCatalogPhotos(source, { outputDir, scope = 'all', cacheFolder = 'dist-ssr/catalog-photos', editorial } = {}) {
  if (!['covers', 'all'].includes(scope)) throw new Error('AMH_CATALOG_PHOTO_SCOPE doit valoir covers ou all.');
  if (scope === 'covers' && process.env.GITHUB_ACTIONS === 'true') throw new Error('Les publications Git doivent inclure les galeries, pas seulement les couvertures.');
  const cache = resolve(cacheFolder);
  const assetDir = join(cache, 'webp');
  const indexDir = join(cache, 'sources');
  await Promise.all([mkdir(assetDir, { recursive: true }), mkdir(indexDir, { recursive: true })]);
  const target = outputDir && resolve(outputDir, `.${CATALOG_PHOTO_DIR}`);
  if (target) await mkdir(target, { recursive: true });

  const photos = new Map();
  // A riad can replace a photo without changing its CDN URL. Re-fetch even a
  // warm cache entry when the owning profile has changed since its download.
  const updatedAt = new Map();
  for (const hotel of source.hotels) {
    const revision = Date.parse(source.revisions?.[hotel.id]);
    if (!Number.isFinite(revision)) continue;
    for (const value of [...coverCandidates(hotel), ...coverCandidates(source.details?.[hotel.id])]) {
      const url = catalogPhotoSource(value);
      if (url) updatedAt.set(url, Math.max(updatedAt.get(url) || 0, revision));
    }
  }
  const files = new Set();
  const failures = new Map();
  let downloaded = 0;
  let cached = 0;
  let reusedDuringOutage = 0;
  function addFiles(path) {
    const image = catalogImageEntry(path);
    for (const entry of [image, ...image.variants]) files.add(basename(entry.path));
  }

  async function readyEntry(path) {
    const image = catalogImageEntry(path);
    if (!image) return false;
    return (await Promise.all([image, ...image.variants].map((entry) => stat(join(assetDir, basename(entry.path))).then((file) => file.isFile() && file.size > 20).catch(() => false)))).every(Boolean);
  }

  async function acquire(url, cachedOnly) {
    const index = join(indexDir, `${digest(`${RECIPE}\n${url}`)}.json`);
    const saved = await readFile(index, 'utf8').then(JSON.parse).catch(() => null);
    const validCache = saved && saved.fetchedAt >= (updatedAt.get(url) || 0) && await readyEntry(saved.path);
    const age = Date.now() - saved?.fetchedAt;
    if (validCache && age >= 0 && age < CACHE_HOURS * 3_600_000) {
      cached++;
      return saved.path;
    }
    if (cachedOnly) return null;
    const fetched = await limitedPhoto(url);
    if (!fetched.body) {
      if (validCache && ['temporary', 'timeout', 'rate-limited'].includes(fetched.status)) { reusedDuringOutage++; return saved.path; }
      failures.set(url, fetched.status);
      return null;
    }
    try {
      const { decoder, codec, data, info } = await preparePhoto(fetched.body);
      const stem = createHash('sha256').update(RECIPE + codec).update(fetched.body).digest('hex').slice(0, 20);
      const path = `${CATALOG_PHOTO_DIR}/${stem}-${info.width}x${info.height}.webp`;
      for (const width of CATALOG_PHOTO_WIDTHS.filter((width) => width < info.width)) {
        const variant = await decoder().resize({ width, withoutEnlargement: true }).webp({ quality: 73 }).toBuffer();
        await writeAtomic(join(assetDir, `${stem}-${width}.webp`), variant);
      }
      await writeAtomic(join(assetDir, basename(path)), data);
      await writeAtomic(index, JSON.stringify({ path, fetchedAt: Date.now() }));
      downloaded++;
      return path;
    } catch (error) {
      if (error.code && ['ENOSPC', 'EACCES', 'EROFS'].includes(error.code)) throw error;
      const source = new URL(url);
      console.error('Décodage photo impossible :', JSON.stringify({ url: source.origin + source.pathname, error: String(error.message).slice(0, 500) }));
      failures.set(url, 'decode');
      return null;
    }
  }

  async function processPhotos(links, { cachedOnly = false, urlFor = catalogPhotoSource, label = 'Photos Centra', concurrency = 4 } = {}) {
    const list = [...new Set(links.map(urlFor).filter((url) => url && !photos.has(url)))];
    let index = 0;
    let seen = 0;
    if (list.length && !cachedOnly) console.log(`${label} : ${list.length} références à vérifier.`);
    await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, async () => {
      while (index < list.length) {
        const url = list[index++];
        const path = await acquire(url, cachedOnly);
        photos.set(url, path);
        if (path) addFiles(path);
        seen++;
      if (seen % 400 === 0 && !cachedOnly) console.log(`${label} : ${seen}/${list.length} références vérifiées.`);
      }
    }));
  }

  const details = source.details || {};
  const neighborhoods = source.catalogs.neighborhoods || [];
  const rows = source.hotels.map((hotel) => {
    const detail = details[hotel.id];
    // The two projections can disagree; candidates are always from the same property.
    const candidates = [...new Set([hotel.main_image_url, detail?.mainImageUrl, ...coverCandidates(hotel), ...coverCandidates(detail)].filter(Boolean))];
    return { hotel, detail, candidates };
  });
  function choose(value) { return existingLocal(value) ? value : photos.get(catalogPhotoSource(value)) || null; }
  const galleryCandidates = rows.flatMap(({ candidates }) => candidates);
  if (scope === 'all') await processPhotos(galleryCandidates);
  else {
    await processPhotos(rows.map(({ candidates }) => candidates.find(catalogPhotoSource)));
    for (let i = 0; i < 3; i++) {
      const fallback = rows.filter(({ candidates }) => !candidates.some(choose)).map(({ candidates }) => candidates.find((value) => {
        const url = catalogPhotoSource(value);
        return url && !photos.has(url);
      })).filter(Boolean);
      if (!fallback.length) break;
      await processPhotos(fallback);
    }
    // Fast local preview: ensure the cards first, then include all gallery
    // derivatives that are already present rather than showing only the covers.
    await processPhotos(galleryCandidates, { cachedOnly: true });
  }
  // The neighborhood photos are cover images in both build modes. Only this
  // field can use the editorial sources; hotel galleries stay Centra-only.
  const neighborhoodUrlFor = (value) => neighborhoodPhotoSource(value)?.url || catalogPhotoSource(value);
  const editorialPlan = editorial && editorialPhotoPlan(editorial);
  await processPhotos([...neighborhoods.flatMap((row) => values(row.images)), ...(editorialPlan ? editorialPhotos(editorialPlan) : [])],
    { urlFor: neighborhoodUrlFor, label: 'Photos éditoriales et de quartiers', concurrency: 2 });

  const missing = [];
  let intended = 0;
  let covered = 0;
  const rewritten = { ...source, hotels: [], details: {}, catalogs: { ...source.catalogs } };
  for (const { hotel, detail, candidates } of rows) {
    const actual = candidates.map(choose).filter(Boolean);
    const expectsPhoto = candidates.length > 0;
    if (expectsPhoto) intended++;
    if (actual.length) covered++;
    else missing.push({ id: String(hotel.id), name: hotel.hotelName, reason: expectsPhoto ? 'source-indisponible' : 'aucune-photo-publiée' });
    const cover = choose(hotel.main_image_url) || choose(detail?.mainImageUrl) || actual[0] || null;
    const localList = [...new Set(values(hotel.image_urls).map(choose).filter(Boolean))];
    rewritten.hotels.push({ ...hotel, main_image_url: cover, image_urls: localList });
    if (detail) {
      const localGallery = [...new Set(values(detail.imageUrls).map(choose).filter(Boolean))];
      rewritten.details[hotel.id] = { ...detail, mainImageUrl: choose(detail.mainImageUrl) || cover, imageUrls: localGallery.length ? localGallery : localList };
    }
  }
  const photoCredits = new Map();
  const editorialPhoto = (value) => {
    const entry = neighborhoodPhotoSource(value);
    const path = photos.get(entry?.url || catalogPhotoSource(value)) || (isNeighborhoodPhoto(value) ? value : null);
    if (path && entry?.credit) photoCredits.set(path, { path, ...entry.credit });
    return path;
  };
  if (editorialPlan) rewritten.editorial = compileEditorialPhotos(editorialPlan, editorialPhoto);
  rewritten.catalogs.neighborhoods = neighborhoods.map((row) => {
    const images = values(row.images).map(editorialPhoto).filter(Boolean);
    return { ...row, images: [...new Set(images)] };
  });
  const districts = { sourcesProvided: neighborhoods.filter((row) => values(row.images).length).length,
    restored: rewritten.catalogs.neighborhoods.filter((row) => row.images.length).length,
    missing: neighborhoods.filter((row, index) => values(row.images).length && !rewritten.catalogs.neighborhoods[index].images.length).map((row) => row.id) };
  const unapproved = missing.filter((row) => row.reason !== 'aucune-photo-publiée' || !approvedMissingPropertyPhotos.has(row.id));
  if (unapproved.length) throw new Error(`Couverture manquante (non autorisée) : ${unapproved.map((row) => `${row.id} (${row.reason})`).join(', ')}`);
  if (districts.missing.length) throw new Error(`Photos éditoriales de quartiers manquantes : ${districts.missing.join(', ')}`);
  if (intended > 0 && covered < Math.ceil(intended * 0.90)) throw new Error(`Couvertures insuffisantes : ${covered}/${intended}. Publication arrêtée au lieu de générer des cartes vides.`);
  if (target) {
    const names = [...files].sort();
    for (let start = 0; start < names.length; start += 40) {
      await Promise.all(names.slice(start, start + 40).map((name) => copyFile(join(assetDir, name), join(target, name))));
    }
  }
  const failedByReason = Object.create(null);
  for (const reason of failures.values()) failedByReason[reason] = (failedByReason[reason] || 0) + 1;
  const rejectedSources = [...failures].map(([value, reason]) => {
    const url = new URL(value);
    return { url: url.origin + url.pathname, reason };
  });
  const report = { scope, listings: rows.length, withPublishedPhotoSource: intended, covers: covered, missing, prepared: [...photos.values()].filter(Boolean).length, files: files.size, cached, downloaded, reusedDuringOutage, failedByReason, rejectedSources, districts };
  await writeFile(join(cache, `report-${scope}.json`), JSON.stringify(report, null, 2) + '\n');
  console.log(`Photos : ${covered}/${rows.length} couvertures, ${districts.restored}/${districts.sourcesProvided} quartiers avec photo éditoriale, ${report.prepared} références et ${files.size} WebP (${cached} en cache).`);
  if (scope === 'all' && failures.size) throw new Error(`${failures.size} photo(s) déclarée(s) mais non préparée(s) : ${JSON.stringify(failedByReason)}. Voir dist-ssr/catalog-photos/report-all.json.`);
  return { source: rewritten, assetDir, report, photoCredits: [...photoCredits.values()] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await prepareCatalogPhotos(await obtainCatalog(), { scope: process.argv.includes('--covers') ? 'covers' : 'all' });
}
