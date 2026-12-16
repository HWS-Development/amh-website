// The generated filename carries the master dimensions. Variants are derived
// from the same bytes, so static HTML and hydration need no extra image manifest.
export const CATALOG_PHOTO_WIDTHS = [480, 768];
export const CATALOG_PHOTO_DIR = '/media/riads';
const base = `${CATALOG_PHOTO_DIR}/`;
const masterName = /^[a-f0-9]{20}-([1-9]\d{0,3})x([1-9]\d{0,3})\.webp$/;

export function catalogImageEntry(path) {
  if (typeof path !== 'string' || !path.startsWith(base)) return undefined;
  const name = path.slice(base.length);
  const match = masterName.exec(name);
  if (!match) return undefined;
  const width = Number(match[1]), height = Number(match[2]);
  if (width > 1280 || height > 1600) return undefined;
  const variants = CATALOG_PHOTO_WIDTHS.filter((size) => size < width).map((size) => ({
    path: `${base}${name.slice(0, 20)}-${size}.webp`, width: size, height: Math.max(1, Math.round(height * size / width)),
  }));
  if (variants.length) variants.push({ path, width, height });
  return { path, width, height, variants };
}
