import { slugifyPropertyName as slug } from '../lib/partnerHotelsApi.js';
import { mapPartnerHotelToRiad } from '../lib/partnerHotelTransform.js';
import { getTranslated } from '../lib/utils.js';

export const SITE_ORIGIN = 'https://centrale-des-riads.com';
export const BRAND = 'La Centrale des Riads';
export const LOCALES = ['fr', 'en', 'es'];
export const DEFAULT_LOCALE = 'fr';
export const ASSOCIATION = Object.freeze({
  name: 'Moroccan Guest Houses', source: 'https://www.mgh-association.com/contact-amhms/',
  website: 'https://www.mgh-association.com/', street: 'Coworking L’BLASSA, immeuble N4, 38 rue Tariq Bnou Ziad',
  postcode: '40000', city: 'Marrakech', telephone: '+212662852846', email: 'info.MoroccanGuesthouses@gmail.com',
  mapQuery: 'L’BLASSA Coworking, 38 Rue Tariq Bnou Ziad, Marrakech 40000, Maroc',
  social: ['https://www.facebook.com/moroccanguesthouses/', 'https://www.instagram.com/moroccanguesthouses/'],
});

const slugs = {
  home: ['', '', ''], riads: ['hebergements', 'properties', 'propiedades'],
  destinations: ['destinations', 'destinations', 'destinos'], experiences: ['experiences', 'experiences', 'experiencias'],
  districts: ['quartiers', 'neighborhoods', 'barrios'], about: ['a-propos', 'about', 'quienes-somos'],
  contact: ['contact', 'contact', 'contacto'],
};
const legacy = {
  home: '/', riads: '/all-riads', destinations: '/destinations', experiences: '/experiences',
  districts: '/quartiers', about: '/about', contact: '/contact',
};
const legacyExtra = { home: ['/home'], riads: ['/allriads', '/riads', '/all-properties', '/allproperties'], districts: ['/quartiers-medina', '/medinaquartiers'] };
const types = {
  riad: ['riad', 'riad', 'riad'], guesthouse: ['maison-dhotes', 'guesthouse', 'casa-de-huespedes'],
  kasbah: ['kasbah', 'kasbah', 'kasbah'], property: ['hebergement', 'accommodation', 'alojamiento'],
};
export const CITY_STAYS = {
  marrakech: { slug: ['marrakech', 'marrakech', 'marrakech'], kind: 'riad' },
  essaouira: { slug: ['essaouira', 'essaouira', 'essaouira'], kind: null },
  ouarzazate: { slug: ['ouarzazate', 'ouarzazate', 'uarzazat'], kind: null },
};
const cleanRoute = (path) => `/${String(path).split('/').filter(Boolean).join('/')}`;
export const routeKey = (path) => {
  try { return cleanRoute(decodeURI(path)).toLowerCase(); } catch { return ''; }
};
export const pathLocale = (pathname) => {
  const segment = routeKey(pathname).split('/')[1];
  return LOCALES.includes(segment) ? segment : DEFAULT_LOCALE;
};
export const localPath = (locale, suffix = '') => `/${locale}/${suffix ? `${suffix}/` : ''}`;
const plainMap = { '&amp;': '&', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
export function plainText(input) {
  return String(input ?? '').replace(/<[^>]*>/g, ' ').replace(/&(?:amp|quot|nbsp);|&#39;/g, (m) => plainMap[m]).replace(/\s+/g, ' ').trim();
}
export function exactText(value, locale) {
  if (typeof value === 'string') {
    if (!value.trim().startsWith('{')) return locale === 'fr' ? value.trim() : '';
    try { return exactText(JSON.parse(value), locale); } catch { return ''; }
  }
  return typeof value?.[locale] === 'string' ? value[locale].trim() : '';
}
export function hasCopy(value, locale, size = 80) { return plainText(exactText(value, locale)).length >= size; }
export function absoluteUrl(value) {
  if (!value || typeof value !== 'string') return undefined;
  try {
    const url = new URL(value, SITE_ORIGIN);
    if (url.protocol !== 'https:' || url.username || url.password) return undefined;
    return url.href;
  } catch { return undefined; }
}

export function makeSite({ hotels = [], details = {}, catalogs = {}, editorial = {} } = {}) {
  const groups = new Map();
  const pages = new Map();
  const aliases = new Map();
  const oldHotelIds = new Map();
  const byPropertySlug = new Map();
  const combined = hotels.map((row) => ({ ...row, ...details[row.id], id: row.id }));
  const byHotel = new Map(combined.map((row) => [String(row.id), row]));
  const mappedHotels = combined.map((hotel) => mapPartnerHotelToRiad(hotel, DEFAULT_LOCALE, catalogs));
  const byCity = new Map((editorial.destinations || []).map((row) => [row.slug, row]));
  const byDistrict = new Map((catalogs.neighborhoods || []).map((row) => [String(row.id), row]));
  const counts = new Map();
  for (const locale of LOCALES) {
    const map = new Map();
    for (const row of combined) {
      const text = plainText(exactText(row.description, locale)).toLowerCase();
      if (text) map.set(text, (map.get(text) || 0) + 1);
    }
    counts.set(locale, map);
  }

  function alias(key, group, forcedLocale) {
    const normalized = routeKey(key);
    const existing = aliases.get(normalized);
    if (existing && existing.group !== group) throw new Error(`Collision d’alias : ${key}`);
    aliases.set(normalized, { group, forcedLocale });
  }

  function add(key, type, suffixes, data = {}, eligible = () => true) {
    const group = { key, type, ...data, variants: {} };
    groups.set(key, group);
    for (const [i, locale] of LOCALES.entries()) {
      const path = localPath(locale, suffixes[i]);
      const canonical = routeKey(path);
      if (pages.has(canonical)) throw new Error(`Collision de routes : ${path}`);
      const page = { group, locale, path, indexable: eligible(locale) };
      pages.set(canonical, page);
      group.variants[locale] = page;
    }
    return group;
  }

  for (const [type, suffixes] of Object.entries(slugs)) {
    const group = add(type, type, suffixes);
    alias(legacy[type], group);
    for (const name of legacyExtra[type] || []) alias(name, group);
    if (type === 'riads') {
      suffixes.forEach((suffix, i) => alias(`/${suffix}`, group, LOCALES[i]));
      alias('/proprietes', group, 'fr');
      alias('/stays', group, 'en');
      alias('/alojamientos', group, 'es');
    }
  }

  for (const source of byCity.values()) {
    const city = source.slug;
    const group = add(`destination:${city}`, 'destination', slugs.destinations.map((base) => `${base}/${city}`),
      { data: source, parent: 'destinations', city }, (locale) => hasCopy(source.intro_rich || source.intro_rich_tr, locale));
    alias(`/destinations/${city}`, group);
    if (city === 'marrakech') alias('/destinations/marrakesh', group);

    const config = CITY_STAYS[city];
    const selected = config && mappedHotels.filter((hotel) => hotel.city_id === city && (!config.kind || hotel.property_type_id === config.kind));
    if (selected?.length >= 2) {
      const listing = add(`city:${city}`, 'city', slugs.riads.map((base, i) => `${base}/${config.slug[i]}`), {
        data: source, city, parent: 'riads', filters: { city_id: city, ...(config.kind ? { property_type_id: config.kind } : {}) },
      });
      alias(`/riads/${city}`, listing);
      alias(`/proprietes/${config.slug[0]}`, listing, 'fr');
      config.slug.forEach((suffix, i) => {
        alias(`/riads/${suffix}`, listing);
        alias(`/${slugs.riads[i]}/${suffix}`, listing, LOCALES[i]);
      });
    }
  }

  for (const source of editorial.experiences || []) {
    const group = add(`experience:${source.slug}`, 'experience', slugs.experiences.map((base) => `${base}/${source.slug}`),
      { data: source, parent: 'experiences' }, (locale) => hasCopy(source.description_rich_tr || source.short_intro_tr, locale));
    alias(`/experiences/${source.slug}`, group);
  }

  for (const [id, source] of byDistrict) {
    const city = source.cityId;
    const place = slug(id);
    if (!byCity.has(city) || !place || mappedHotels.filter((hotel) => hotel.city_id === city && String(hotel.neighborhood_id) === id).length < 2) continue;
    if (!LOCALES.some((locale) => hasCopy(source.longDescTr || source.shortDescTr, locale, 100))) continue;
    const group = add(`district:${id}`, 'district', slugs.districts.map((base) => `${base}/${city}/${place}`),
      { data: source, city, parent: 'districts', filters: { city_id: city, neighborhood_id: id } },
      (locale) => hasCopy(source.longDescTr || source.shortDescTr, locale, 100));
    for (const name of new Set([id, place])) alias(`/quartiers/${name}`, group);
  }

  for (const source of combined) {
    const map = mapPartnerHotelToRiad(source, DEFAULT_LOCALE, catalogs);
    const nameSlug = slug(getTranslated(source.hotelName || source.name, 'fr'));
    if (!nameSlug) throw new Error(`Nom établissement non utilisable : ${source.id}`);
    const approvedType = Object.hasOwn(types, map.property_type_id) ? map.property_type_id : 'property';
    const group = add(`property:${source.id}`, 'property', types[approvedType].map((base) => `${base}/${nameSlug}`),
      { data: source, parent: groups.has(`city:${map.city_id}`) ? `city:${map.city_id}` : 'riads', city: map.city_id, nameSlug }, (locale) => {
        const description = plainText(exactText(source.description, locale));
        const fr = plainText(exactText(source.description, 'fr'));
        const en = plainText(exactText(source.description, 'en'));
        return Boolean(map.city_id && description.length >= 100 && counts.get(locale).get(description.toLowerCase()) === 1 &&
          (locale === 'fr' || description !== fr) && (locale !== 'es' || description !== en));
      });
    const oldRow = hotels.find((row) => row.id === source.id);
    const oldName = slug(oldRow?.hotelName || oldRow?.name);
    const acceptedTypes = new Set(['riad', 'property', 'null', approvedType, slug(oldRow?.property_type_id), slug(map.property_type_id)].filter(Boolean));
    for (const oldSlug of new Set([oldName, nameSlug].filter(Boolean))) {
      for (const type of acceptedTypes) alias(`/${type}/${oldSlug}`, group);
      byPropertySlug.set(oldSlug, group);
    }
    for (const id of new Set([source.id, source.hotelId, oldRow?.publicDetailKey].filter(Boolean).map(String))) {
      if (!/^[a-z0-9-]{2,64}$/i.test(id)) continue;
      oldHotelIds.set(id.toLowerCase(), group);
      alias(`/riad/${id}`, group);
    }
  }

  return bindNavigation({ groups, pages, aliases, oldHotelIds, byHotel, byCity, byDistrict, byPropertySlug });
}

function bindNavigation(index) {
  const { groups, pages, aliases, oldHotelIds } = index;

  function resolve(pathname, requestedLocale) {
    const key = routeKey(pathname);
    const page = pages.get(key);
    if (page) return page;
    const segments = key.split('/').slice(1);
    const prefixed = LOCALES.includes(segments[0]) ? segments.shift() : null;
    const base = `/${segments.join('/')}`;
    const hit = aliases.get(key) || aliases.get(base);
    const byId = segments.length === 3 && segments[0] === 'riad' ? oldHotelIds.get(segments[1]) : null;
    const locale = prefixed || requestedLocale || hit?.forcedLocale || DEFAULT_LOCALE;
    return (hit?.group || byId)?.variants[locale] || null;
  }

  function href(to, locale = DEFAULT_LOCALE) {
    if (typeof to !== 'string' || !to.startsWith('/') || to.startsWith('//')) return to;
    const url = new URL(to, SITE_ORIGIN);
    const path = routeKey(url.pathname);
    if (!pages.has(path) && ['/all-riads', '/allriads'].includes(path)) {
      const id = slug(url.searchParams.get('city') || url.searchParams.get('cities'));
      const city = id === 'marrakesh' ? 'marrakech' : id;
      const district = url.searchParams.get('quartier') || url.searchParams.get('neighborhood');
      const listing = district ? groups.get(`district:${district}`) : groups.get(`city:${city}`);
      if (listing?.variants[locale]?.indexable) {
        for (const key of ['city', 'cities', 'quartier', 'neighborhood']) url.searchParams.delete(key);
        if (url.searchParams.get('page') === '1') url.searchParams.delete('page');
        return `${listing.variants[locale].path}${url.search}${url.hash}`;
      }
    }
    if (path.startsWith('/quartiers/') && !resolve(url.pathname)) {
      return `${groups.get('riads').variants[locale].path}?quartier=${encodeURIComponent(path.split('/').at(-1))}${url.hash}`;
    }
    const match = resolve(url.pathname, locale);
    return match ? `${match.path}${url.search}${url.hash}` : to;
  }

  function translation(page, locale) { return (page?.group || groups.get('home')).variants[locale]?.path; }
  function alternates(page) {
    if (!page?.indexable) return {};
    const result = Object.fromEntries(LOCALES.map((locale) => [locale, page.group.variants[locale]]).filter(([, variant]) => variant.indexable).map(([locale, variant]) => [locale, variant.path]));
    if (Object.keys(result).length < 2) return {};
    result['x-default'] = result.fr || result.en || result.es;
    return result;
  }
  return { ...index, resolve, href, translation, alternates };
}

export function navigationSnapshot(site, { detailPaths, catalogPath, catalogs }) {
  return {
    catalogPath, catalogs,
    groups: [...site.groups.values()].map(({ key, type, parent, city, filters, nameSlug, variants }) => ({
      key, type, parent, city, filters, nameSlug, detailPath: detailPaths[key],
      paths: LOCALES.map((locale) => [variants[locale].path, variants[locale].indexable ? 1 : 0]),
    })),
    aliases: [...site.aliases].map(([path, { group, forcedLocale }]) => forcedLocale ? [path, group.key, forcedLocale] : [path, group.key]),
    oldHotelIds: [...site.oldHotelIds].map(([id, group]) => [id, group.key]),
  };
}

export function navigationFromSnapshot(snapshot, editorial) {
  const pages = new Map();
  const groups = new Map();
  const byCity = new Map(editorial.destinations.map((row) => [row.slug, row]));
  const byExperience = new Map(editorial.experiences.map((row) => [row.slug, row]));
  const byDistrict = new Map((snapshot.catalogs.neighborhoods || []).map((row) => [String(row.id), row]));
  for (const { paths, ...record } of snapshot.groups) {
    const group = { ...record, variants: {} };
    if (group.type === 'city' || group.type === 'destination') group.data = byCity.get(group.city);
    if (group.type === 'experience') group.data = byExperience.get(group.key.slice(11));
    if (group.type === 'district') group.data = byDistrict.get(String(group.filters.neighborhood_id));
    groups.set(group.key, group);
    for (const [i, locale] of LOCALES.entries()) {
      const [path, bit] = paths[i];
      const page = { group, locale, path, indexable: bit === 1 };
      group.variants[locale] = page;
      pages.set(routeKey(path), page);
    }
  }
  return bindNavigation({ groups, pages, byCity, byDistrict,
    aliases: new Map(snapshot.aliases.map(([path, key, forcedLocale]) => [path, { group: groups.get(key), forcedLocale }])),
    oldHotelIds: new Map(snapshot.oldHotelIds.map(([id, key]) => [id, groups.get(key)])),
  });
}
