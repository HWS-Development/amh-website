import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogImageEntry } from '../src/lib/catalogMediaFormat.js';
import { catalogPhotoSource } from '../tools/catalog-photos.mjs';
import { neighborhoodPhotoSource } from '../tools/neighborhood-media.mjs';
import { isNeighborhoodPhoto } from '../src/lib/neighborhoodPhoto.js';

const id = '0123456789abcdef0123';
test('only real widths are advertised for the same local photo, without enlarging it', () => {
  const medium = `/media/riads/${id}-636x425.webp`;
  const image = catalogImageEntry(medium);
  assert.equal(image.width, 636);
  assert.equal(image.height, 425);
  assert.deepEqual(image.variants.map(({ path, width }) => [path, width]), [[`/media/riads/${id}-480.webp`, 480], [medium, 636]]);
  assert.equal(catalogImageEntry(`/media/riads/${id}-200x320.webp`).variants.length, 0);
  assert.equal(catalogImageEntry(`/media/riads/${id}-480.webp`), undefined);
  assert.equal(catalogImageEntry('/media/unavailable.svg'), undefined);
});

test('published photo downloads are restricted to the identified Centra CDNs', () => {
  assert.equal(catalogPhotoSource('https://cdn.centra.global/site/cover.jpg#focal'), 'https://cdn.centra.global/site/cover.jpg');
  assert.equal(catalogPhotoSource('https://cdn-prod.centra.global/site/photo.JPEG'), 'https://cdn-prod.centra.global/site/photo.JPEG');
  for (const unsafe of ['http://cdn.centra.global/cover.jpg', 'https://cdn.centra.global.example.net/cover.jpg', 'https://cdn.centra.global@site.example/cover.jpg', 'https://cdn.centra.global:1234/cover.jpg', 'https://cdn.centra.global/logo.svg']) {
    assert.equal(catalogPhotoSource(unsafe), null);
  }
});

test('district media only accepts the published public bucket or a reviewed Commons file', () => {
  const agency = 'https://dzuwwfttnigeisicqyto.supabase.co/storage/v1/object/public/quartier_medina/riad_zitoune.jpg';
  assert.deepEqual(neighborhoodPhotoSource(agency), { url: agency });
  assert.equal(catalogPhotoSource(agency), null);
  const commons = neighborhoodPhotoSource('https://upload.wikimedia.org/wikipedia/commons/7/79/Djemaa_el_Fna.jpg');
  assert.equal(commons.url, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/79/Djemaa_el_Fna.jpg/1280px-Djemaa_el_Fna.jpg');
  assert.equal(commons.credit.artist, 'Boris Macek');
  assert.equal(commons.credit.licenseUrl, 'https://creativecommons.org/licenses/by-sa/3.0/');
  const denied = [agency.replace('/public/', '/sign/'), `${agency}?token=opaque`, agency.replace('.supabase.co/', '.supabase.co.example/'),
    'https://upload.wikimedia.org/wikipedia/commons/7/79/Unreviewed.jpg', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/foo.jpg/1280px-foo.jpg'];
  for (const value of denied) assert.equal(neighborhoodPhotoSource(value), null);
});

test('a neighborhood cover cannot be a legacy icon or an unresolved remote image', () => {
  for (const value of ['/media/unavailable.svg', '/media/vendor-local/1789adea4810de4d2e090b0d.svg', 'https://example.com/neighborhood.webp', '//example.com/photo.webp']) {
    assert.equal(isNeighborhoodPhoto(value), false);
  }
  assert.equal(isNeighborhoodPhoto(`/media/riads/${id}-636x425.webp`), true);
});
