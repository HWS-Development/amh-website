import http from 'node:http';
import { gzipSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { resolveHttp } from '../src/seo/http.js';

const output = resolve(process.env.AMH_DIST || 'dist');
const map = JSON.parse(await readFile(resolve(output, 'data/route-map.json'), 'utf8'));
const MIME = { '.html': 'text/html', '.xml': 'application/xml', '.txt': 'text/plain', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.webm': 'video/webm' };
const arg = (key, fallback) => process.argv.includes(key) ? process.argv[process.argv.indexOf(key) + 1] : fallback;
const port = Number(arg('--port', process.env.PORT || 4173));
const host = arg('--host', '127.0.0.1');
http.createServer(async (req, res) => {
  try {
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
    const url = new URL(req.url, `http://${host}:${port}`);
    const decision = resolveHttp(url, map);
    if (decision.kind === 'redirect') { res.writeHead(decision.status, { Location: decision.location, ...(decision.noindex ? { 'X-Robots-Tag': 'noindex,follow' } : {}) }).end(); return; }
    let status = decision.kind === '404' ? 404 : 200;
    let part = decision.kind === 'page' ? decision.route.file : decision.kind === 'asset' ? decodeURIComponent(url.pathname.slice(1)) : `${decision.locale}/404.html`;
    let file = resolve(output, part);
    if (!file.startsWith(output + sep)) throw Object.assign(new Error('Invalid path'), { code: 'ENOENT' });
    let body;
    try { body = await readFile(file); } catch (error) {
      if (decision.kind !== 'asset') throw error;
      status = 404; file = resolve(output, '404.html'); body = await readFile(file);
    }
    const type = MIME[extname(file)] || 'application/octet-stream';
    const compressible = /^(text\/|application\/(?:json|xml)|image\/svg)/.test(type);
    const zip = compressible && /\bgzip\b/.test(req.headers['accept-encoding'] || '') && body.length > 2048;
    if (zip) body = gzipSync(body);
    const fingerprinted = /^\/(?:assets\/[^/]+\.[a-z]+$|media\/(?:perf|vendor-local|riads)\/|data\/(?:catalog|site|stay|story)-[a-f0-9]{16}\.json$)/.test(url.pathname);
    res.writeHead(status, { 'Content-Type': type + (compressible ? '; charset=utf-8' : ''), 'Content-Length': body.length,
      ...(fingerprinted && status === 200 ? { 'Cache-Control': 'public, max-age=31536000, immutable' } : {}),
      ...(compressible ? { Vary: 'Accept-Encoding' } : {}), ...(zip ? { 'Content-Encoding': 'gzip' } : {}),
      ...(decision.noindex || status === 404 ? { 'X-Robots-Tag': 'noindex,follow' } : {}),
      ...(decision.locale || decision.route?.locale ? { 'Content-Language': decision.locale || decision.route.locale } : {}),
    }).end(req.method === 'HEAD' ? undefined : body);
  } catch { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); }
}).listen(port, host, () => console.log(`AMH SEO preview: http://${host}:${port}`));
