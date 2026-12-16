import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { preparePhoto } from '../tools/catalog-photos.mjs';

test('only a recoverable sequential JPEG scan warning gets a valid local WebP', async () => {
  const source = await sharp({ create: { width: 80, height: 60, channels: 3, background: '#48694b' } }).jpeg().toBuffer();
  const scan = source.indexOf(Buffer.from([0xff, 0xda]));
  assert(scan > 0);
  source[scan + 2 + source.readUInt16BE(scan + 2) - 3] = 1;
  await assert.rejects(sharp(source, { failOn: 'warning' }).webp().toBuffer(), /Invalid SOS parameters for sequential JPEG/);
  const result = await preparePhoto(source);
  assert.equal(result.codec, ':jpeg-scan-recovery');
  const metadata = await sharp(result.data, { failOn: 'warning' }).metadata();
  assert.deepEqual([metadata.format, metadata.width, metadata.height], ['webp', 80, 60]);
  const stats = await sharp(result.data, { failOn: 'warning' }).stats();
  assert(stats.channels[1].mean > stats.channels[0].mean, 'The source photograph is decoded, not replaced');
  await assert.rejects(preparePhoto(Buffer.from('not a photograph')));
});
