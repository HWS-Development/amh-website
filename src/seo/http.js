import { createSimpleBookingLink } from '../lib/simpleBooking.js';

export const FACETS = ['city', 'cities', 'quartier', 'neighborhood', 'search', 'amenities', 'services', 'rating', 'property_type', 'page'];
const listing = new Set(['riads', 'districts', 'city', 'district']);
const locales = new Set(['fr', 'en', 'es']);
const clean = (path) => `/${path.split('/').filter(Boolean).join('/')}`.toLowerCase();
const found = (object, key) => Object.hasOwn(object, key) ? object[key] : null;
export function isFacetView(kind, params) { return listing.has(kind) && FACETS.some((key) => params.has(key) && !(key === 'page' && params.get(key) === '1')); }

export function resolveHttp(url, map) {
  const u = new URL(url);
  const preferred = new URL(map.origin);
  const www = u.hostname === `www.${preferred.hostname}`;
  const swapHost = www || (u.hostname === preferred.hostname && u.protocol !== 'https:');
  const siteUrl = (path, search = u.search) => `${swapHost ? preferred.origin : ''}${path}${search}`;
  let pathname;
  try { pathname = decodeURI(u.pathname); } catch { return { kind: '404', locale: 'fr' }; }
  const key = clean(pathname.replace(/(?:\/index\.html|\.html)$/i, ''));
  const parts = key.split('/').slice(1);
  const prefix = locales.has(parts[0]) ? parts.shift() : null;
  const legacy = `/${parts.join('/')}`;
  const oldLang = String(u.searchParams.get('lng') || u.searchParams.get('lang') || '').toLowerCase().split('-')[0];
  const locale = prefix || (locales.has(oldLang) ? oldLang : found(map.aliasLocales || {}, legacy) || 'fr');
  if (key === '/booking-search') return { kind: 'redirect', status: 302, location: createSimpleBookingLink(u.search), noindex: true };
  const canonical = key === '/' ? '/' : `${key}/`;
  const actual = found(map.routes, canonical);
  if (actual) {
    if (swapHost || u.pathname !== canonical) return { kind: 'redirect', status: 301, location: siteUrl(canonical) };
    const paginated = found(map.paginated || {}, `${canonical}${u.search}`);
    return { kind: 'page', route: paginated ? { ...actual, file: paginated } : actual, noindex: !actual.indexable || isFacetView(actual.kind, u.searchParams) };
  }
  const pathById = parts.length === 3 && parts[0] === 'riad' && found(map.idAliases, parts[1]);
  const target = found(map.aliases, key) || found(map.aliases, legacy) || pathById;
  if (target) {
    const translated = found(map.variations, target)?.[locale] || target;
    const params = new URLSearchParams(u.search);
    if (!prefix && locales.has(oldLang)) { params.delete('lng'); params.delete('lang'); }
    return { kind: 'redirect', status: 301, location: siteUrl(translated, params.size ? `?${params}` : '') };
  }
  if (legacy.startsWith('/quartiers/') && parts.length === 2 && /^[a-z0-9_/-]+$/.test(parts[1])) {
    const params = new URLSearchParams(u.search);
    params.set('quartier', parts[1]);
    return { kind: 'redirect', status: 301, location: siteUrl(map.variations[map.aliases['/all-riads']][locale], `?${params}`) };
  }
  if (swapHost) return { kind: 'redirect', status: 301, location: `${preferred.origin}${u.pathname}${u.search}` };
  if (/^\/(?:assets|images|media|fonts|data|\.well-known)\//.test(pathname) || /^\/(?:sitemap\.xml|robots\.txt|llms\.txt|manifest\.json|deployment\.json|local-media-version\.json|favicon\.ico)$/.test(pathname)) return { kind: 'asset' };
  return { kind: '404', locale: prefix || 'fr' };
}
