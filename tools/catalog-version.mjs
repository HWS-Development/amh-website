import { createHash } from 'node:crypto';

// Compare the public source fields before WebP rewriting and text truncation.
// Ignore capture time, API row order and JSON key order, but keep gallery order.
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
}

function byId(rows) {
  const indexed = Object.fromEntries(rows.map(row => [row.id, row]));
  if (!rows.length || rows.some(row => !row.id) || Object.keys(indexed).length !== rows.length) {
    throw new Error('Identifiants catalogue absents ou dupliqués.');
  }
  return indexed;
}

export function catalogVersion({ hotels, details, catalogs, revisions, unavailable }) {
  if (unavailable?.length || hotels.some(row => !Object.hasOwn(details, row.id))) {
    throw new Error('Fiches incomplètes : publication interrompue.');
  }
  const content = canonical({
    hotels: byId(hotels), details, revisions,
    catalogs: Object.fromEntries(Object.entries(catalogs).map(([key, rows]) => [key, byId(rows)])),
  });
  return {
    digest: createHash('sha256').update(JSON.stringify(content)).digest('hex'),
    listingOnly: hotels.filter(row => !details[row.id].hotelId).map(row => String(row.id)).sort(),
  };
}
