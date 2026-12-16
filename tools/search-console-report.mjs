const token = process.env.GSC_ACCESS_TOKEN;
if (!token) throw new Error('GSC_ACCESS_TOKEN requis : jeton OAuth de lecture webmasters.readonly, à fournir hors du code et du chat.');
const site = process.env.GSC_SITE || 'sc-domain:centrale-des-riads.com';
const api = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`;
const day = 86400000;
const end = process.env.GSC_END_DATE ? Date.parse(`${process.env.GSC_END_DATE}T00:00:00Z`) : Date.now() - 4 * day;
if (!Number.isFinite(end)) throw new Error('GSC_END_DATE invalide (AAAA-MM-JJ).');
const range = (offset) => ({ startDate: new Date(end - (offset + 27) * day).toISOString().slice(0, 10), endDate: new Date(end - offset * day).toISOString().slice(0, 10) });
async function query(period, dimensions = [], added = {}) {
  const response = await fetch(api, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...period, dimensions, type: 'web', dataState: 'final', rowLimit: 25000, ...added }), signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Search Console HTTP ${response.status}. Vérifier le site, le scope et les droits du compte.`);
  return (await response.json()).rows || [];
}
const brand = /(centrale\s+des\s+riads|moroccan\s+guest\s+houses|centrale.?des.?riads\.com)/i;
const cleanSum = (rows) => ({ clicks: rows.reduce((n, row) => n + row.clicks, 0), impressions: rows.reduce((n, row) => n + row.impressions, 0) });
async function report(period) {
  const [sum, byPath, byTerm, countries, devices] = await Promise.all([query(period), query(period, ['page']), query(period, ['query']), query(period, ['country']), query(period, ['device'])]);
  const segment = (lang) => byPath.filter(({ keys }) => new URL(keys[0]).pathname.startsWith(`/${lang}/`));
  return { ...period, total: sum[0] || null, paths: Object.fromEntries(['fr', 'en', 'es'].map((lang) => [lang, cleanSum(segment(lang))])),
    brand: cleanSum(byTerm.filter(({ keys }) => brand.test(keys[0]))), nonBrand: cleanSum(byTerm.filter(({ keys }) => !brand.test(keys[0]))),
    countries: countries.slice(0, 12), devices, topPages: byPath.slice(0, 20), lowHangingFruit: byTerm.filter((row) => row.position >= 4 && row.position <= 20 && !brand.test(row.keys[0])).sort((a, b) => b.impressions - a.impressions).slice(0, 20),
    cappedRows: byPath.length === 25_000 || byTerm.length === 25_000 };
}
// Google removes anonymized terms from this breakdown. The dimension sums are
// not control totals, and comparison never asserts attribution to this release.
const [recent, previous] = await Promise.all([report(range(0)), report(range(28))]);
console.log(JSON.stringify({ site, type: 'web', recent, previous, note: 'Source: Search Console. Les totaux de requêtes anonymisées ne sont pas imputés aux segments.' }, null, 2));
