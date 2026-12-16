import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.AMH_BEFORE_ORIGIN || 'http://127.0.0.1:4173';
const optimized = process.env.AMH_PREVIEW_ORIGIN || 'http://127.0.0.1:4184';
const label = process.env.AMH_QA_LABEL;
if (label && !/^[a-z0-9-]+$/i.test(label)) throw new Error('Invalid AMH_QA_LABEL');
const output = `dist-ssr/qa/mobile-waterfall${label ? `/${label}` : ''}`;
const routes = process.env.AMH_WATERFALL_ROUTES?.split(',') || ['/fr/', '/fr/riad/riad-mazaya/'];
if (routes.some((route) => !/^\/(?:fr|en|es)(?:\/[a-z0-9-]+)*\/$/.test(route))) throw new Error('Invalid AMH_WATERFALL_ROUTES');
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const records = [];
const viewport = { width: 390, height: 844 };
const profile = { ...viewport, deviceScaleFactor: 2, cpu: 4, rttMs: 150, downKbps: 1600, upKbps: 750 };
const cap = 8_000;

try {
  for (const route of routes) for (const [variant, origin] of [['before', base], ['after', optimized]]) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await context.addInitScript(() => {
      const candidates = [];
      let cls = 0;
      new PerformanceObserver((entries) => entries.getEntries().forEach((entry) => candidates.push({ ms: entry.startTime,
        element: entry.element?.tagName || '', inConsent: Boolean(entry.element?.closest('#cc-main')), url: entry.url || '' }))).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((entries) => entries.getEntries().forEach((entry) => { if (!entry.hadRecentInput) cls += entry.value; })).observe({ type: 'layout-shift', buffered: true });
      window.amhReadPaint = () => ({ candidates, cls });
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: profile.rttMs, downloadThroughput: profile.downKbps * 1024 / 8, uploadThroughput: profile.upKbps * 1024 / 8, connectionType: 'cellular4g' });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
    await page.goto(`${origin}${route}`, { waitUntil: 'commit' });
    // Fixed observation window, no pointer actions or cookie choices before capture.
    await page.waitForFunction((limit) => performance.now() >= limit && Boolean(window.amhReadPaint), cap);
    const sample = await page.evaluate((limit) => ({ ...window.amhReadPaint(),
      fcpMs: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,
      transfers: performance.getEntriesByType('resource').filter((entry) => entry.responseEnd <= limit && entry.name.startsWith(location.origin)).map((entry) => ({ path: new URL(entry.name).pathname, bytes: entry.transferSize })) }), cap);
    const latest = sample.candidates.filter((candidate) => candidate.ms <= cap).at(-1);
    await page.screenshot({ path: `${output}/${route.split('/').filter(Boolean).join('_')}-${variant}.jpg`, quality: 85, type: 'jpeg' });
    await context.close();
    const row = { route, label: variant, url: `${origin}${route}`, fcpMs: sample.fcpMs && Math.round(sample.fcpMs), lcpMs: latest && Math.round(latest.ms), element: latest?.element, inConsent: latest?.inConsent, source: latest?.url, cls: Number(sample.cls.toFixed(3)), transfers: sample.transfers };
    records.push(row);
    console.log(`${variant} ${route}: FCP ${row.fcpMs} ms, LCP ${row.lcpMs} ms (${row.inConsent ? 'consent ' : ''}${row.element}), CLS ${row.cls}`);
  }
} finally {
  await browser.close();
  await writeFile(`${output}/report.json`, JSON.stringify({ profile, runsPerVariant: 1, cap, records }, null, 2) + '\n');
}
