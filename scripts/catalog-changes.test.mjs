import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { prepareCatalogPhotos } from '../tools/catalog-photos.mjs';
import { fetchHotelRows } from '../tools/fetch-public-catalog.mjs';
import { catalogVersion } from '../tools/catalog-version.mjs';
import { checkCatalogChanges, compareCatalog } from '../tools/check-catalog-changes.mjs';

const hotels = Array.from({ length: 248 }, (_, i) => ({ id: `hotel-${i}`, hotelName: `Riad ${i}` }));
function fixture(rows = hotels) {
  return structuredClone({
    hotels: rows, capturedAt: '2026-12-29', revisions: {},
    details: Object.fromEntries(rows.map(({ id }) => [id, {
      hotelId: id, imageUrls: ['cover.jpg', 'patio.jpg'],
      description: { fr: 'Vue patio', en: 'Courtyard view', es: 'Vista al patio' },
    }])),
    catalogs: { amenities: [{ id: 'pool', label: { fr: 'Piscine' } }, { id: 'wifi' }] },
  });
}
const previous = catalogVersion(fixture());
const compare = source => compareCatalog(source, hotels, previous);

test('three new hotels since publication trigger a refresh', () => {
  const old = fixture(hotels.slice(0, 245));
  assert.deepEqual(compareCatalog(fixture(), old.hotels, catalogVersion(old)),
    { source: 248, published: 245, added: 3, removed: 0, changed: true });
});

test('first publication creates a baseline, then capture time and order do not trigger rebuilds', () => {
  const source = fixture([...hotels].reverse());
  source.capturedAt = '2026-12-30';
  source.catalogs.amenities.reverse();
  source.details['hotel-1'].description = { es: 'Vista al patio', en: 'Courtyard view', fr: 'Vue patio' };
  assert.equal(compareCatalog(source, hotels, undefined).changed, true);
  assert.equal(compare(source).changed, false);
});

test('detect replacement at equal count and normal withdrawal', () => {
  assert.equal(compare(fixture(hotels.slice(1))).removed, 1);
  assert.deepEqual(compare(fixture([...hotels.slice(1), { id: 'new' }])),
    { source: 248, published: 248, added: 1, removed: 1, changed: true });
});

for (const [field, change] of Object.entries({
  phone: s => { s.hotels[0].phone = '+212000000000'; },
  email: s => { s.details['hotel-0'].email = 'test@example.org'; },
  translation: s => { s.details['hotel-0'].description.es = 'Nueva descripción'; },
  withdrawal: s => { delete s.details['hotel-0'].description.fr; },
  booking: s => { s.details['hotel-0'].beLink = 'https://example.org/book'; },
  services: s => { s.details['hotel-0'].serviceIds = ['parking']; },
  cover: s => { s.hotels[0].main_image_url = 'new.jpg'; },
  gallery: s => { s.details['hotel-0'].imageUrls.reverse(); },
  revision: s => { s.revisions['hotel-0'] = '2026-12-30T13:00:00Z'; },
  taxonomy: s => { s.catalogs.amenities[0].label.fr = 'Piscine chauffée'; },
})) {
  test(`detect ${field} change with identical IDs, then skip the next run`, () => {
    const source = fixture();
    change(source);
    assert.equal(compare(source).changed, true);
    assert.equal(compareCatalog(source, hotels, catalogVersion(source)).changed, false);
  });
}

test('allow existing short profiles but reject a new fallback on a complete profile', () => {
  const source = fixture();
  delete source.details['hotel-1'].hotelId;
  assert.throws(() => compare(source), /résumé/);
  assert.equal(compareCatalog(source, hotels, catalogVersion(source)).changed, false);
  delete source.details['hotel-2'];
  assert.throws(() => compare(source), /incomplètes/);
});

test('reject large removals, duplicate IDs, missing IDs and truncated responses', async t => {
  assert.throws(() => compare(fixture(hotels.slice(0, 230))), /Retrait/);
  assert.throws(() => compare(fixture([...hotels, hotels[0]])), /dupliqués/);
  assert.throws(() => compare(fixture([...hotels, {}])), /invalides/);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true, data: hotels.slice(0, 10) }));
  await assert.rejects(fetchHotelRows(), /incomplet/);
});

test('do not follow a manifest pointing off-site', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url.origin, 'https://centrale-des-riads.com');
    if (url.pathname === '/fr/') return new Response('<div data-site="/data/site-0123456789abcdef.json"></div>');
    return Response.json({ catalogPath: 'https://example.org/catalog.json' });
  });
  await assert.rejects(checkCatalogChanges(), /Chemin catalogue invalide/);
});

test('a new Centra revision invalidates a cached photo at the same URL', async t => {
  const cacheFolder = await mkdtemp(join(tmpdir(), 'amh-photos-'));
  t.after(() => rm(cacheFolder, { recursive: true, force: true }));
  let background = 'blue';
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(
    await sharp({ create: { width: 60, height: 80, channels: 3, background } }).png().toBuffer(),
    { headers: { 'content-type': 'image/png' } },
  ));
  const source = { hotels: [{ id: 'aa', main_image_url: 'https://cdn.centra.global/cover.png' }], catalogs: {}, revisions: {} };
  const prepare = async () => (await prepareCatalogPhotos(source, { cacheFolder })).source.hotels[0].main_image_url;
  const first = await prepare();
  assert.equal(await prepare(), first);
  assert.equal(mock.mock.callCount(), 1);
  background = 'red';
  source.revisions.aa = new Date(Date.now() + 1000).toISOString();
  assert.notEqual(await prepare(), first);
  assert.equal(mock.mock.callCount(), 2);
});
