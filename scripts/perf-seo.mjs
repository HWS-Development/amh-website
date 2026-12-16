import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { chromium } from 'playwright';

const label = process.env.AMH_LH_LABEL;
if (label && !/^[a-z0-9-]+$/i.test(label)) throw new Error('Invalid AMH_LH_LABEL');
const root = `dist-ssr/qa/lighthouse${label ? `/${label}` : ''}`;
const port = process.env.AMH_LH_PORT || '4184';
const origin = process.env.AMH_LH_ORIGIN || `http://127.0.0.1:${port}`;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error('Lighthouse preview must be local.');
const repetitions = Number(process.env.AMH_LH_RUNS || 1);
if (!Number.isInteger(repetitions) || repetitions < 1 || repetitions > 3) throw new Error('AMH_LH_RUNS must be 1–3');
const gate = process.env.AMH_LH_GATE === '1';
if (gate && repetitions !== 3) throw new Error('AMH_LH_GATE requires three runs per route');
const resume = process.env.AMH_LH_RESUME === '1';
const locales = ['fr', 'en', 'es'];
const routePattern = /^\/(?:fr|en|es)(?:\/[a-z0-9-]+)*\/$/;
const customRoutes = process.env.AMH_LH_ROUTES?.split(',').map((path) => path.trim());
if (customRoutes && !customRoutes.every((path) => routePattern.test(path))) throw new Error('Invalid AMH_LH_ROUTES');
const standardGroups = ['/fr/', '/fr/hebergements/', '/fr/destinations/marrakech/', '/fr/contact/', '/fr/riad/riad-mazaya/', '/fr/maison-dhotes/riad-golden-baibah/', '/fr/riad/riad-dar-ti-janat/', '/fr/riad/riad-la-temperance/'];
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const result = [];
const metrics = (report) => {
  const all = report.audits['network-requests']?.details?.items || [];
  const bytes = (pattern) => all.filter((entry) => pattern.test(entry.url)).reduce((sum, entry) => sum + entry.transferSize, 0);
  return {
    scores: Object.fromEntries(Object.entries(report.categories).map(([key, value]) => [key, Math.round(value.score * 100)])),
    lcpMs: Math.round(report.audits['largest-contentful-paint'].numericValue),
    cls: Number(report.audits['cumulative-layout-shift'].numericValue.toFixed(3)),
    tbtMs: Math.round(report.audits['total-blocking-time'].numericValue),
    fcpMs: Math.round(report.audits['first-contentful-paint'].numericValue),
    bytes: { document: all.find((item) => item.url === report.finalDisplayedUrl)?.transferSize || 0, localJs: bytes(/127\.0\.0\.1:\d+\/assets\/.*\.js$/), fonts: bytes(/woff2\b/), localCss: bytes(/127\.0\.0\.1:\d+\/.*\.css$/), data: bytes(/\/data\//) },
    observedLcpMs: report.audits.metrics?.details?.items?.[0]?.observedLargestContentfulPaint ?? null,
    lcpDetails: report.audits['lcp-breakdown-insight']?.details || report.audits['largest-contentful-paint-element']?.details || null,
    longestTasks: report.audits['long-tasks']?.details?.items?.slice(0, 8) || [],
    heaviestResources: [...all].sort((a, b) => (b.transferSize || 0) - (a.transferSize || 0)).slice(0, 12).map(({ url, transferSize, resourceType, priority, networkRequestTime, networkEndTime }) => ({ url, transferSize, resourceType, priority, networkRequestTime, networkEndTime })),
    failingAudits: Object.values(report.categories).flatMap((category) => category.auditRefs).map(({ id }) => report.audits[id]).filter((audit) => audit && audit.score === 0).map(({ id, title }) => ({ id, title })),
  };
};
async function measure(route, file) {
  const env = { ...process.env, CHROME_PATH: process.env.CHROME_PATH || chromium.executablePath() };
  await new Promise((resolve, reject) => {
    const cmd = spawn('npm', ['exec', '--yes', '--package', 'lighthouse@12.8.2', '--', 'lighthouse', `${origin}${route}`, '--quiet', '--output=json', `--output-path=${file}`,
      '--chrome-flags=--headless --no-sandbox --disable-dev-shm-usage', '--max-wait-for-load=18000', '--only-categories=performance,accessibility,best-practices,seo'],
    { stdio: ['ignore', 'ignore', 'inherit'], env, detached: process.platform !== 'win32' });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      // A stalled Chrome trace may not respect max-wait-for-load. Terminate
      // only the process group created for this particular Lighthouse run.
      try { if (process.platform === 'win32') cmd.kill(); else process.kill(-cmd.pid, 'SIGKILL'); } catch { /* already ended */ }
    }, 60_000);
    cmd.once('error', (error) => { clearTimeout(timer); reject(error); });
    cmd.once('exit', (status) => {
      clearTimeout(timer);
      if (timedOut) reject(new Error(`Lighthouse hung on ${route} (60s limit)`));
      else if (status !== 0) reject(new Error(`Lighthouse ${route} code ${status}`));
      else resolve();
    });
  });
  const report = JSON.parse(await readFile(file, 'utf8'));
  if (report.runtimeError) throw new Error(`${route}: ${report.runtimeError.message}`);
  if (report.finalDisplayedUrl !== `${origin}${route}` || !Number.isFinite(report.audits['largest-contentful-paint']?.numericValue)) {
    throw new Error(`Lighthouse did not measure the expected page: ${route}`);
  }
  return report;
}
await mkdir(root, { recursive: true });
const server = process.env.AMH_LH_ORIGIN ? null : spawn(process.execPath, ['tools/preview.mjs', '--port', port], { stdio: 'inherit' });
try {
  let ready = false;
  for (let i = 0; i < 50; i++) {
    if (await fetch(`${origin}/robots.txt`).then((response) => response.ok).catch(() => false)) { ready = true; break; }
    await pause(100);
  }
  if (!ready) throw new Error(`Preview unavailable: ${origin}`);
  const mapResponse = await fetch(`${origin}/data/route-map.json`);
  if (!mapResponse.ok) throw new Error(`Missing route map: ${origin}`);
  const map = await mapResponse.json();
  const routes = customRoutes || standardGroups.flatMap((key) => locales.map((locale) => {
    const route = map.variations[key]?.[locale];
    if (!route) throw new Error(`Missing ${locale} version for ${key}`);
    return route;
  }));
  const saved = resume ? JSON.parse(await readFile(`${root}/summary.json`, 'utf8')) : [];
  for (const route of routes) {
    if (!routePattern.test(route) || !Object.hasOwn(map.routes, route)) throw new Error(`Not a published route: ${route}`);
    const previous = saved.find((row) => row.path === route && row.version === '12.8.2' && row.runs.length === repetitions &&
      row.median && row.runs.every((run) => run.heaviestResources.some(({ url }) => url.startsWith(`${origin}/`))));
    if (previous) { result.push(previous); continue; }
    const record = { path: route, kind: map.routes[route].kind, locale: map.routes[route].locale, indexable: map.routes[route].indexable, runs: [] };
    for (let index = 0; index < repetitions; index++) {
      const file = `${root}/${route.split('/').filter(Boolean).join('_')}-${index + 1}.json`;
      const report = await measure(route, file).catch((error) => {
        console.warn(`${error.message}; retrying ${route} (${index + 1}/${repetitions})`);
        return measure(route, file);
      });
      record.version = report.lighthouseVersion;
      record.userAgent = report.userAgent;
      record.throttling = { method: report.configSettings.throttlingMethod, ...report.configSettings.throttling };
      record.runs.push(metrics(report));
    }
    record.median = {
      scores: Object.fromEntries(Object.keys(record.runs[0].scores).map((key) => [key, median(record.runs.map((run) => run.scores[key]))])),
      ...Object.fromEntries(['fcpMs', 'lcpMs', 'tbtMs', 'cls'].map((key) => [key, median(record.runs.map((run) => run[key]))])),
    };
    record.meetsPerformanceTarget = record.median.scores.performance >= 95 && record.median.lcpMs < 2500;
    result.push(record);
    await writeFile(`${root}/summary.json`, JSON.stringify(result, null, 2) + '\n');
    console.log(JSON.stringify({ path: route, version: record.version, median: record.median, meetsPerformanceTarget: record.meetsPerformanceTarget }));
  }
  if (gate && result.some((record) => !record.meetsPerformanceTarget)) process.exitCode = 1;
} finally {
  await writeFile(`${root}/summary.json`, JSON.stringify(result, null, 2) + '\n');
  server?.kill();
}
