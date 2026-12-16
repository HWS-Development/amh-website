import { QueryClient } from '@tanstack/react-query';
import { makeSite, navigationFromSnapshot, navigationSnapshot } from './site.js';
import { editorialCatalog, setEditorialCatalog } from '../lib/mghApi.js';
import { localizeMediaTree } from '../lib/localMedia.js';

export function publicPayload(source) {
  return localizeMediaTree({ hotels: source.hotels, catalogs: source.catalogs, details: source.details });
}

export function createPublication(payload) {
  const site = makeSite({ ...payload, editorial: editorialCatalog });
  return { query: createQuery(payload.catalogs, compactListings(payload.hotels)), site, catalogs: payload.catalogs };
}

// List cards keep their cover, taxonomy, names and excerpts. Complete descriptions
// and galleries remain on property pages rather than the initial catalogue transfer.
export function compactListings(hotels) {
  const excerpt = (value) => typeof value === 'string' && value.length > 235
    ? `${value.slice(0, 235).replace(/\s+\S*$/, '')}…` : value;
  return hotels.map(({ image_urls: images, description, ...hotel }) => ({ ...hotel,
    main_image_url: hotel.main_image_url || images?.[0],
    description: description && typeof description === 'object'
      ? Object.fromEntries(Object.entries(description).map(([language, text]) => [language, excerpt(text)])) : excerpt(description),
  }));
}

export function browserSnapshot(site, options) {
  const pick = (row, fields) => Object.fromEntries(fields.filter((key) => key in row).map((key) => [key, row[key]]));
  return {
    ...navigationSnapshot(site, options),
    editorial: {
      destinations: editorialCatalog.destinations.map((row) => pick(row, ['slug', 'name', 'name_tr', 'subtitle', 'subtitle_tr', 'intro_rich', 'intro_rich_tr', 'hero_image_urls', 'gallery_urls', 'map_embed_url', 'lat', 'lng'])),
      experiences: editorialCatalog.experiences.map((row) => pick(row, ['slug', 'title_tr', 'short_intro_tr', 'hero_image_url', 'destination', 'destination_tr', 'duration_label', 'duration_tr', 'sort_order'])),
    },
  };
}
export const usesListing = (kind) => ['riads', 'city', 'district', 'destinations', 'districts', 'experience'].includes(kind);

function createQuery(catalogs, hotels) {
  const query = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, gcTime: Infinity, retry: false } } });
  for (const [key, value] of [['partner-hotels', hotels], ['partner-catalogs', catalogs], ['mgh-destinations', editorialCatalog.destinations]]) {
    query.setQueryDefaults([key], { staleTime: Infinity, gcTime: Infinity });
    if (value) query.setQueryData([key], value);
  }
  return query;
}

export function createClientPublication(snapshot) {
  setEditorialCatalog(snapshot.editorial);
  const query = createQuery(snapshot.catalogs);
  const site = navigationFromSnapshot(snapshot, editorialCatalog);
  const resources = new Map();
  function request(url, commit) {
    if (!/^\/data\/(?:catalog|stay|story)-[a-f0-9]{16}\.json$/.test(url || '')) throw new Error('Ressource de publication invalide');
    if (!resources.has(url)) {
      const record = {};
      record.pending = fetch(url, { credentials: 'same-origin' }).then((response) => {
        if (!response.ok) throw new Error(`Publication indisponible (${response.status})`);
        return response.json();
      }).then((data) => {
        commit(data);
        record.ready = true;
      }).catch((error) => { record.error = error; throw error; });
      resources.set(url, record);
    }
    return resources.get(url);
  }
  const listing = () => request(snapshot.catalogPath, ({ hotels }) => query.setQueryData(['partner-hotels'], hotels));
  function forPage(page) {
    if (!page) return [];
    const files = [];
    if (page.group.detailPath) files.push(request(page.group.detailPath, (data) => { page.group.data = data; }));
    if (usesListing(page.group.type)) files.push(listing());
    return files;
  }
  site.loadListings = () => listing().pending;
  site.loadPageData = (page) => Promise.all(forPage(page).map((record) => record.pending));
  site.readPageData = (page) => {
    for (const record of forPage(page)) {
      if (record.error) throw record.error;
      if (!record.ready) throw record.pending;
    }
  };
  return { query, site, catalogs: snapshot.catalogs };
}
