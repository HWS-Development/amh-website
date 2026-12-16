import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

const publicDir = resolve('public');
const directory = resolve(publicDir, 'media/perf');
await mkdir(directory, { recursive: true });
await mkdir('dist-ssr', { recursive: true });

const editorial = JSON.parse(await readFile('src/lib/mgh-catalog.local.json', 'utf8'));
// Preserve both verified font snapshots; a Latin subset was tested separately
// but led to duplicate font downloads for real names and locale punctuation.
const fonts = new Map();
const fontNames = ['53673bd5cdd983ceb682fa74', '804d28f918eb26e4423c724a'];
for (const name of fontNames) {
  const sheet = await readFile(resolve(publicDir, `media/vendor-local/${name}.css`), 'utf8');
  for (const [, declarations] of sheet.matchAll(/@font-face\s*\{([^}]+)\}/g)) {
    const descriptor = (key) => new RegExp(`${key}:\\s*([^;]+)`).exec(declarations)?.[1]?.trim();
    fonts.set(['font-family', 'font-style', 'font-weight', 'unicode-range'].map(descriptor).join('|'), `@font-face {${declarations}}`);
  }
}
await writeFile('dist-ssr/critical-fonts.css', [...fonts.values()].join('\n'));
const file = (url) => {
  if (!/^\/(?:media\/vendor-local|images)\/[a-zA-Z0-9_.% -]+$/.test(url)) throw new Error(`Unsupported hero asset: ${url}`);
  return resolve(publicDir, `.${url}`);
};

async function store(label, work, format = 'webp', quality = 79) {
  const encoded = format === 'png' ? work.png({ compressionLevel: 9, ...(label === 'touch' ? { palette: true, colours: 192 } : {}) })
    : format === 'avif' ? work.avif({ quality, effort: 4 }) : work.webp({ quality });
  const { data, info } = await encoded.toBuffer({ resolveWithObject: true });
  const hash = createHash('sha256').update(data).digest('hex').slice(0, 16);
  const name = `${label}-${info.width}x${info.height}-${hash}.${format}`;
  await writeFile(resolve(directory, name), data);
  return { src: `/media/perf/${name}`, width: info.width, height: info.height, bytes: data.length };
}

const icon = file('/images/favIcon.png');
const badgeFile = file('/images/Badge-reservez-en-direct.png');
const [favicon, touchIcon, appIcon, ...badges] = await Promise.all([
  store('icon', sharp(icon).resize(32, 32, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }), 'png'),
  store('touch', sharp(icon).resize(180, 180, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }), 'png'),
  store('app', sharp(icon).resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }), 'png'),
  store('badge', sharp(badgeFile).resize({ width: 96, withoutEnlargement: true }), 'webp', 89),
  store('badge', sharp(badgeFile).resize({ width: 192, withoutEnlargement: true }), 'webp', 89),
  store('badge', sharp(badgeFile).resize({ width: 256, withoutEnlargement: true }), 'webp', 89),
]);

const heroes = {};
for (const { slug, hero_image_urls: photos } of editorial.destinations) {
  if (!photos?.[0]) continue;
  const source = file(photos[0]);
  const input = await sharp(source).metadata();
  if (!input.width || !input.height) throw new Error(`Missing hero dimensions: ${slug}`);
  const widths = [...new Set([960, 1440, 1920].map((width) => Math.min(width, input.width)))];
  const mobileWidths = [...new Set([416, 640, 832].map((width) => Math.min(width, input.width, Math.floor(input.height * 0.55))))].filter(Boolean);
  const desktop = await Promise.all(widths.map((width) => store(`hero-${slug}`, sharp(source).rotate().resize({ width, withoutEnlargement: true }))));
  const phoneCrop = (width) => sharp(source).rotate().resize({ width, height: Math.floor(width / 0.55), fit: 'cover', position: 'centre', withoutEnlargement: true });
  const mobile = await Promise.all(mobileWidths.map((width) => store(`hero-${slug}-portrait`, phoneCrop(width), 'webp', 78)));
  const avif = await Promise.all(mobileWidths.map((width) => store(`hero-${slug}-portrait`, phoneCrop(width), 'avif', 51)));
  heroes[slug] = { mobile, desktop, ...(avif.every((file, i) => file.bytes < mobile[i].bytes * 0.85) ? { avif } : {}) };
}
await writeFile('dist-ssr/critical-media.json', JSON.stringify({ favicon, touchIcon, appIcon, badges, heroes }) + '\n');
console.log(`Médias critiques : icône ${favicon.bytes} octets, badge ${badges[0].bytes} octets, ${Object.keys(heroes).length} photographies adaptées aux écrans.`);
