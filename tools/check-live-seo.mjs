import assert from 'node:assert/strict';

const canonical = 'https://centrale-des-riads.com';
const origin = new URL(process.env.AMH_LIVE_ORIGIN || canonical).origin;
const preview = process.env.AMH_EXPECT_PREVIEW === '1';
const routes = ['/fr/', '/en/', '/es/', '/fr/hebergements/', '/en/properties/', '/es/propiedades/', '/fr/hebergements/marrakech/', '/en/destinations/essaouira/', '/es/destinos/marrakech/', '/fr/riad/riad-mazaya/', '/en/riad/riad-mazaya/', '/fr/contact/', '/en/contact/'];
const request = async (path) => fetch(origin + path, { redirect: 'manual', signal: AbortSignal.timeout(12000) });
const errors = [];
async function check(path, test) {
  try { await test(await request(path)); console.log(`OK ${path}`); }
  catch (error) { errors.push(`${path}: ${error.message}`); }
}
for (const path of routes) await check(path, async (response) => {
  assert.equal(response.status, 200);
  assert(response.headers.get('content-type')?.includes('text/html'));
  const main = await response.text();
  assert.match(main, /<h1\b[^>]*>[^<]*\S/i);
  assert(main.includes(`href="${canonical}${path}"`), 'canonical absent');
  assert.match(main, /application\/ld\+json/);
  assert.equal(response.headers.get('x-robots-tag')?.includes('noindex') || false, preview);
});
await check('/robots.txt', async (response) => {
  assert.equal(response.status, 200);
  assert(response.headers.get('content-type')?.startsWith('text/plain'));
  const body = await response.text();
  if (preview) assert.match(body, /Disallow: \/\s*(?:\n|$)/);
  else { assert.match(body, /User-agent: OAI-SearchBot/); assert(body.includes(`Sitemap: ${canonical}/sitemap.xml`)); }
});
await check('/sitemap.xml', async (response) => {
  assert.equal(response.status, 200);
  assert(response.headers.get('content-type')?.includes('xml'));
  const body = await response.text();
  assert.match(body, /xhtml:link[\s\S]+hreflang="x-default"/);
  for (const route of routes) assert(body.includes(`<loc>${canonical}${route}</loc>`), `absent ${route}`);
});
await check('/llms.txt', async (response) => { assert.equal(response.status, 200); assert(response.headers.get('content-type')?.startsWith('text/plain')); assert.match(await response.text(), /^# La Centrale des Riads/); });
await check('/riad/riad-mazaya?lng=en&utm_source=seo-check', (response) => { assert.equal(response.status, 301); assert.equal(new URL(response.headers.get('location'), origin).pathname, '/en/riad/riad-mazaya/'); });
await check('/es/riad/unknown-seo-check/', (response) => { assert.equal(response.status, 404); });
await check('/fr/hebergements/?page=2', (response) => { assert.equal(response.status, 200); assert.match(response.headers.get('x-robots-tag') || '', /noindex/); });
if (process.env.AMH_EXPECT_COMMIT) await check('/deployment.json', async (response) => {
  assert.equal(response.status, 200);
  assert.equal((await response.json()).commit, process.env.AMH_EXPECT_COMMIT);
});
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
