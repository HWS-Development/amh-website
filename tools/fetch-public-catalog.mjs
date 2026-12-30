import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const SOURCE = 'https://mgh.hospitalitywebservices.com';
const LOCALES = ['fr', 'en', 'es'];
const LIST_FIELDS = ['id', 'hotelName', 'name', 'description', 'address', 'phone', 'country', 'city', 'street', 'city_id', 'neighborhood_id', 'property_type_id', 'amenity_ids', 'service_ids', 'main_image_url', 'image_urls', 'rating_avg', 'reviews_count', 'be_link', 'whatsapp_number'];
const DETAIL_FIELDS = ['id', 'hotelId', 'hotelName', 'name', 'description', 'address', 'phone', 'email', 'country', 'city', 'street', 'cityId', 'neighborhoodId', 'propertyTypeId', 'amenityIds', 'serviceIds', 'bookingConditionIds', 'extraInfo', 'website', 'beLink', 'whatsappNumber', 'latitude', 'longitude', 'ratingAvg', 'reviewsCount', 'mainImageUrl', 'imageUrls'];
const CATALOG_FIELDS = {
  amenities: ['id', 'label', 'scope'], services: ['id', 'label', 'scope'], bookingConditions: ['id', 'label'],
  neighborhoods: ['id', 'label', 'shortDescTr', 'longDescTr', 'images', 'isFeatured', 'displayOrder', 'walkingMinutesFromJemaa', 'categoryTags', 'ambianceTags', 'latitude', 'longitude', 'cityId'],
};
const pick = (row, keys) => Object.fromEntries(keys.filter((key) => row?.[key] != null).map((key) => [key, row[key]]));
const firstText = (source) => typeof source === 'string' ? source.trim() : LOCALES.map((locale) => source?.[locale]).find((value) => typeof value === 'string' && value.trim())?.trim();

async function request(origin, pathname) {
  let failure;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(new URL(pathname, origin), { signal: AbortSignal.timeout(9000), redirect: 'error' });
      if (response.status === 404 || response.status === 403) return null;
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
        throw new Error(`${response.status} ${pathname}`);
      }
      const json = await response.json();
      if (!json.success || json.data == null) throw new Error(`Réponse catalogue invalide : ${pathname}`);
      if (pathname === '/api/partner/hotels' && json.meta?.total != null && Number(json.meta.total) !== json.data.length) {
        throw new Error('Nombre de propriétés incohérent avec le total Centra.');
      }
      return json.data;
    } catch (error) {
      failure = error;
      if (!attempt) await new Promise((done) => setTimeout(done, 400));
    }
  }
  throw failure;
}

function catalogOrigin() {
  const origin = new URL(process.env.AMH_PUBLIC_CATALOG_ORIGIN || SOURCE);
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
    throw new Error('AMH_PUBLIC_CATALOG_ORIGIN doit être une origine HTTPS, sans credentials ni chemin.');
  }
  return origin;
}

export async function fetchHotelRows(origin = catalogOrigin()) {
  const rows = await request(origin, '/api/partner/hotels');
  // A silently truncated catalog would convert real profiles into 404s.
  const minimum = Number(process.env.AMH_MIN_PUBLISHED_HOTELS || 220);
  if (!Number.isInteger(minimum) || minimum < 1 || !Array.isArray(rows) || rows.length < minimum) throw new Error(`Catalogue hôtel incomplet (${rows?.length ?? 0}).`);
  return rows;
}

export async function obtainCatalog({ refresh = process.env.AMH_REFRESH_CATALOG === '1' } = {}) {
  const snapshotPath = resolve(process.env.AMH_CATALOG_SNAPSHOT || 'dist-ssr/catalog-snapshot.json');
  const maxAgeHours = Number(process.env.AMH_MAX_CATALOG_AGE_HOURS || 24);
  if (!refresh) {
    try {
      const cached = JSON.parse(await readFile(snapshotPath, 'utf8'));
      const ageHours = (Date.now() - Date.parse(cached.capturedAt)) / 3_600_000;
      if (cached.hotels?.length && cached.catalogs && cached.details && ageHours >= 0 && ageHours < maxAgeHours) return cached;
      if (process.env.AMH_CATALOG_SNAPSHOT) throw new Error('Le snapshot explicitement fourni est périmé ou invalide.');
    } catch (error) {
      if (error.code !== 'ENOENT' || process.env.AMH_CATALOG_SNAPSHOT) throw error;
    }
  }
  const origin = catalogOrigin();
  const [rows, rawCatalogs] = await Promise.all([fetchHotelRows(origin), request(origin, '/api/partner/catalogs')]);
  const catalogs = Object.fromEntries(Object.entries(CATALOG_FIELDS).map(([key, fields]) => {
    if (!Array.isArray(rawCatalogs?.[key]) || !rawCatalogs[key].length) throw new Error(`Taxonomie manquante : ${key}`);
    return [key, rawCatalogs[key].map((row) => {
      if (!row?.id || !row.label) throw new Error(`Taxonomie incomplète : ${key}`);
      return pick(row, fields);
    })];
  }));
  const hotels = rows.map((row) => {
    if (!LIST_FIELDS.every(key => Object.hasOwn(row, key))) throw new Error('Ligne catalogue incomplète.');
    const hotel = pick(row, LIST_FIELDS);
    const id = String(hotel.id || '');
    if (!/^[a-z0-9-]{2,64}$/i.test(id) || !firstText(hotel.hotelName ?? hotel.name)) throw new Error('Ligne catalogue sans identifiant ou nom publiable.');
    hotel.publicDetailKey = (hotel.image_urls || []).map((url) => /\/(HT-[A-Z0-9]+)\//i.exec(String(url))?.[1]).find(Boolean) || id;
    return hotel;
  });
  if (new Set(hotels.map((hotel) => hotel.id)).size !== hotels.length) throw new Error('Identifiants hôteliers dupliqués.');
  console.log(`Catalogue partenaire : ${hotels.length} établissements. Lecture des fiches par lots…`);
  const details = {};
  const revisions = {};
  const unavailable = [];
  let cursor = 0;
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (cursor < hotels.length) {
      const row = hotels[cursor++];
      const detail = await request(origin, `/api/partner/hotels/${encodeURIComponent(row.publicDetailKey)}/content`);
      if (!detail || !firstText(detail.hotelName ?? detail.name)) {
        unavailable.push(row.id);
        continue;
      }
      // The proxy can return the short listing instead of a full profile.
      // Keep the revision outside browser data, for sync and photo invalidation.
      const expectedIds = [String(row.id), row.publicDetailKey];
      if (!expectedIds.includes(String(detail.hotelId)) && !expectedIds.includes(String(detail.id))) {
        throw new Error(`Fiche incohérente pour ${row.id}.`);
      }
      const fields = detail.hotelId ? DETAIL_FIELDS : LIST_FIELDS;
      if (!fields.every(key => Object.hasOwn(detail, key))) {
        throw new Error(`Réponse partielle pour la fiche ${row.id}.`);
      }
      if (detail.updatedAt) revisions[row.id] = detail.updatedAt;
      details[row.id] = pick(detail, DETAIL_FIELDS);
    }
  }));
  if (unavailable.length) throw new Error(`Enrichissement des fiches indisponible (${unavailable.length}/${hotels.length}). Ne pas déployer.`);
  const catalog = { capturedAt: new Date().toISOString(), sourceOrigin: origin.origin, unavailable: unavailable.sort(), hotels, catalogs, details, revisions };
  await mkdir(dirname(snapshotPath), { recursive: true });
  const temp = `${snapshotPath}.${process.pid}.tmp`;
  await writeFile(temp, JSON.stringify(catalog));
  await rename(temp, snapshotPath);
  console.log(`Catalogue : ${Object.keys(details).length} fiches détaillées ; ${unavailable.length} repli(s) sur les données déjà publiques.`);
  return catalog;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await obtainCatalog();
