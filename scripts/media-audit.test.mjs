import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { auditMedia, htmlMedia, srcsetUrls } from '../tools/verify-media.mjs';

test('media discovery covers srcset, lazy posters, social cards and backgrounds without splitting embedded commas', () => {
  assert.deepEqual(srcsetUrls('data:image/gif;base64,R0lGODlh 1x, /images/photo,80.webp 2x, /images/large.webp 3x'),
    ['data:image/gif;base64,R0lGODlh', '/images/photo,80.webp', '/images/large.webp']);
  const observed = [];
  const empty = [];
  htmlMedia(`<meta property="og:image" content="/media/social.webp"><style>.cover{background:url('/media/bg.webp')}</style>
    <picture><source srcset="/media/480.webp 480w, /media/768.webp 768w"><img src="/media/cover.webp" alt="Photo"></picture>
    <video poster="/media/poster.webp"><source src="/media/clip.mp4"></video>
    <img data-media-deferred="property-carousel" alt=""><img alt="Unintentionally empty"><img src="" data-media-deferred="property-carousel" alt="">`,
  (src) => observed.push(src), (field) => empty.push(field));
  assert.deepEqual(observed, ['/media/social.webp','/media/bg.webp','/media/480.webp','/media/768.webp','/media/cover.webp','/media/poster.webp','/media/clip.mp4']);
  assert.deepEqual(empty, ['img.src', 'img.src']);
});

test('the build gate catches missing files, disguised placeholder SVGs, fake WebP and remote gallery images', async (t) => {
  const artifact = await mkdtemp(join(tmpdir(), 'amh-media-audit-'));
  t.after(() => rm(artifact, { recursive: true, force: true }));
  for (const folder of ['assets', 'data', 'media', 'fr', 'en', 'es']) await mkdir(join(artifact, folder));
  const text = (rel, data) => writeFile(join(artifact, rel), data);
  const json = (rel, data) => text(rel, JSON.stringify(data));
  const webp = await sharp({ create: { width: 32, height: 18, channels: 3, background: '#213448' } }).webp().toBuffer();
  const jpg = await sharp(webp).jpeg().toBuffer();
  await text('media/ok.webp', webp);
  await text('media/fake.webp', jpg);
  await text('media/disguised.svg', '<svg xmlns="http://www.w3.org/2000/svg"><text>Photographie indisponible</text></svg>');
  await text('assets/main.css', '.hero{background:url(/media/missing.webp)}');
  const html = '<img src="/media/ok.webp" alt="Vraie photo"><img src="/media/disguised.svg"><img src="/media/fake.webp">';
  for (const path of ['index.html', '404.html', 'fr/index.html', 'fr/404.html', 'en/404.html', 'es/404.html']) await text(path, path === 'fr/index.html' ? html : '');
  await json('manifest.json', { icons: [{ src: '/media/ok.webp' }] });
  await json('data/route-map.json', { origin: 'https://example.com', routes: { '/fr/': { file: 'fr/index.html' } }, catalogPath: '/data/catalog.json',
    navigationPath: '/data/navigation.json', detailPaths: { 'property:h1': '/data/detail.json' } });
  await json('data/catalog.json', { hotels: [] });
  await json('data/navigation.json', {});
  await json('data/detail.json', { hotelName: 'Une propriété', imageUrls: ['https://example.org/photo.webp?credential=private', '/media/ok.webp'] });
  const bad = await auditMedia(artifact);
  assert.equal(bad.rasterFiles, 1);
  assert.deepEqual(bad.problems.map((problem) => [problem.path, problem.reason]), [
    ['/media/disguised.svg', 'Pictogramme de photo indisponible'], ['/media/fake.webp', 'Média illisible ou mal encodé'],
    ['/media/missing.webp', 'Fichier absent ou vide'], ['https://example.org/photo.webp', 'Média non local'],
  ]);
  await text('fr/index.html', '<img src="/media/ok.webp" alt="Vraie photo">');
  await text('assets/main.css', '.hero{background:url(/media/ok.webp)}');
  await json('data/detail.json', { imageUrls: ['/media/ok.webp'] });
  assert.deepEqual((await auditMedia(artifact)).problems, []);
});
