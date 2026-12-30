import { appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { obtainCatalog } from './fetch-public-catalog.mjs';
import { catalogVersion } from './catalog-version.mjs';

const production = 'https://centrale-des-riads.com';

async function publishedResource(path) {
  const response = await fetch(new URL(path, production), {
    redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Publication LWS inaccessible : ${path} (${response.status})`);
  return response;
}

// Follow the deployed page's versioned assets, not /api/partner/hotels on LWS:
// that endpoint can already be current while the published pages are stale.
async function publishedHotels() {
  const home = await (await publishedResource(`/fr/?catalog-check=${Date.now()}`)).text();
  const navigation = home.match(/data-site="(\/data\/site-[a-f0-9]{16}\.json)"/)?.[1];
  if (!navigation) throw new Error('Manifeste de navigation publié introuvable.');
  const { catalogPath } = await (await publishedResource(navigation)).json();
  if (!/^\/data\/catalog-[a-f0-9]{16}\.json$/.test(catalogPath)) throw new Error('Chemin catalogue invalide.');
  return (await (await publishedResource(catalogPath)).json()).hotels;
}

function hotelIds(rows) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('Catalogue absent ou vide.');
  const ids = new Set(rows.map(row => String(row?.id ?? '')));
  if (ids.size !== rows.length || [...ids].some(id => !/^[a-z0-9-]{2,64}$/i.test(id))) {
    throw new Error('Identifiants hôteliers invalides ou dupliqués.');
  }
  return ids;
}

export function compareCatalog(source, published, previousVersion) {
  const current = hotelIds(source.hotels);
  const previous = hotelIds(published);
  const added = [...current].filter(id => !previous.has(id)).length;
  const removed = [...previous].filter(id => !current.has(id)).length;
  if (removed > previous.size * 0.05) throw new Error(`Retrait de ${removed} fiches : vérifier le flux avant publication manuelle.`);
  const version = catalogVersion(source);
  if (previousVersion && version.listingOnly.some(id => previous.has(id) && !previousVersion.listingOnly.includes(id))) {
    throw new Error('Une fiche détaillée ne renvoie plus que le résumé. Publication interrompue.');
  }
  // The first deployment predates the digest. Establish a baseline once.
  const changed = added + removed > 0 || previousVersion?.digest !== version.digest;
  return { source: current.size, published: previous.size, added, removed, changed };
}

export async function checkCatalogChanges() {
  const [published, deployment] = await Promise.all([
    publishedHotels(),
    publishedResource(`/deployment.json?catalog-check=${Date.now()}`).then(response => response.json()),
  ]);
  const source = await obtainCatalog({ refresh: true });
  return compareCatalog(source, published, deployment.catalog);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await checkCatalogChanges();
  console.log(result);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `changed=${result.changed}\n`);
}
