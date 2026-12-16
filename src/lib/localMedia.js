import mediaMap from './media-map.local.json';
import { catalogImageEntry } from './catalogMediaFormat.js';

const identity = (value) => {
  try {
    const url = new URL(value.replaceAll('&amp;', '&'));
    if (url.hostname.endsWith('.supabase.co') && url.pathname.includes('/storage/v1/object/sign/')) {
      for (const name of [...url.searchParams.keys()]) if (name.toLowerCase() === 'token') url.searchParams.delete(name);
      return url.toString();
    }
  } catch {}
  return value;
};
const key = (value) => btoa(String.fromCharCode(...new TextEncoder().encode(identity(value))));
export const mediaEntry = (url) => {
  if (typeof url !== 'string') return undefined;
  if (url.startsWith('data:') || url.startsWith('blob:')) return undefined;
  const catalog = catalogImageEntry(url);
  if (catalog) return catalog;
  if (mediaMap[key(url)]) return mediaMap[key(url)];
  try { return mediaMap[key(new URL(url).pathname)]; } catch { return undefined; }
};
export function localMedia(url, width) {
  if (!url || typeof url !== 'string') return url || '';
  if (url.startsWith('data:') || url.startsWith('blob:')) return url;
  const entry = mediaEntry(url);
  if (entry) return width && entry.variants?.length ? (entry.variants.find((v) => v.width >= width) || entry.variants.at(-1)).path : entry.path;
  if (url.startsWith('/') && !url.startsWith('//')) return /^\/(?:api|hcgi)(?:\/|\?)/.test(url) ? '/media/unavailable.svg' : url;
  if (typeof window !== 'undefined') {
    try { const local = new URL(url); if (local.origin === window.location.origin) return localMedia(local.pathname + local.search + local.hash, width); } catch {}
  }
  // Never expose an expired signed origin or invent a substitute photograph.
  return /\.(mp4|webm|mov)(?:[?#]|$)/i.test(url) ? '' : '/media/unavailable.svg';
}

export function localizeMediaTree(value) {
  if (typeof value === 'string' && /^https?:\/\//.test(value) && (/\.(?:jpe?g|png|webp|avif|gif|svg|ico|mp4|webm|mov)(?:[?#]|$)/i.test(value) || value.includes('imagedelivery.net/'))) return localMedia(value);
  if (Array.isArray(value)) return value.map(localizeMediaTree);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([field, child]) => {
    if (/^(source|source_url|sourceUrl|attribution|license|license_url|href|link)$/.test(field)) return [field, child];
    if (typeof child === 'string' && /^https?:\/\//.test(child) && (/\.(?:jpe?g|png|webp|avif|gif|svg|ico|mp4|webm|mov)(?:[?#]|$)/i.test(child) || child.includes('imagedelivery.net/'))) return [field, localMedia(child)];
    return [field, localizeMediaTree(child)];
  }));
}
