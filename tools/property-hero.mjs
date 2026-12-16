import { createHash } from 'node:crypto';
import { stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { catalogImageEntry } from '../src/lib/catalogMediaFormat.js';

// Produce a centered variant from the same published photo, giving the phone
// crop more usable pixels without sending the cropped-out sides. No upscale.
export async function propertyPortrait(dist, path) {
  const image = catalogImageEntry(path);
  if (!image || image.width / image.height <= 0.72) return undefined;
  const width = Math.min(540, Math.floor(image.height * 0.60), image.width);
  if (width < 300) return undefined;
  const height = Math.min(image.height, Math.floor(width / 0.60));
  const current = image.variants.find(({ width }) => width >= 700) || image;
  const { size } = await stat(join(dist, current.path.slice(1)));
  const crop = sharp(join(dist, path.slice(1))).resize(width, height, { fit: 'cover', position: 'centre', withoutEnlargement: true });
  const webp = await crop.clone().webp({ quality: 77 }).toBuffer();
  if (webp.length >= size * 0.92) return undefined;
  const avif = await crop.avif({ quality: 52, effort: 3 }).toBuffer();
  const save = async (bytes, extension) => {
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
    const src = `/media/riads/portrait-${width}x${height}-${hash}.${extension}`;
    await writeFile(join(dist, src.slice(1)), bytes);
    return { src, width, height, bytes: bytes.length };
  };
  const fallback = await save(webp, 'webp');
  return avif.length < webp.length * 0.85 ? { ...fallback, avif: await save(avif, 'avif') } : fallback;
}
