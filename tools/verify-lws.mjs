import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { resolveHttp } from '../src/seo/http.js';

const buildDirectory = resolve(process.env.AMH_DIST || 'dist');
const map = JSON.parse(await readFile(resolve(buildDirectory, 'data/route-map.json'), 'utf8'));
const paths = [
  '/', '/?utm_source=first-visit', '/?lng=EN-gb&utm_source=legacy', '/index.html', '/fr', '/FR/riad/riad-mazaya/', '/fr/riad/riad-mazaya/index.html',
  '/about?lng=en&campaign=search', '/all-riads?lang=es&city=marrakech&utm_source=search&utm_source=ref',
  '/null/dar-karma', '/riad/HT-8D267D44', '/riad/HT-8D267D44/titre-ancien', '/en/riad/HT-8D267D44/titre-ancien',
  '/es/inconnu/', '/fr/hebergements/?page=2', '/fr/hebergements/?page=1&utm_source=sch', '/es/propiedades/?amenities=pool',
  '/fr/riads/?page=2&utm_source=ancien', '/en/riads/marrakech/', '/es/riads/uarzazat/', '/fr/riads/essaouira/index.html',
  '/properties', '/proprietes/', '/propiedades/', '/quartiers/quartier-inexistant?lang=en',
  '/en/stays/', '/es/alojamientos/', '/fr/proprietes/marrakech/?utm_source=old', '/en/properties/?city=marrakech', '/fr/hebergement/riad-adarissa/',
  '/quartiers/quartier-inexistant', '/booking-search?city=marrakech&lang=FR&guests=A%2CA%2C7%7CA&in=2027-03-14&out=2027-03-17',
];
const urls = paths.map((path) => `${map.origin}${path}`).concat('http://www.centrale-des-riads.com/about?lng=en&utm_source=mag', 'http://centrale-des-riads.com/fr/');
const inputs = urls.map((value) => { const u = new URL(value); return [u.pathname + u.search, u.host, u.protocol === 'https:']; });
const runner = `$root = $argv[2];
    require $root . '/__amh-route.php';
    $map = json_decode(file_get_contents($root . '/data/route-map.json'), true, 512, JSON_THROW_ON_ERROR);
    $checks = json_decode($argv[1], true, 512, JSON_THROW_ON_ERROR);
    $expected = 0;
    foreach ($map['routes'] as $path => $item) {
        $value = amh_route($path, 'centrale-des-riads.com', true, $map);
        if ($value['kind'] !== 'page' || $value['route'] !== $item || $value['noindex'] === $item['indexable'] || !amh_page_ready($value['route']['file'])) {
            fwrite(STDERR, 'Route incohérente : ' . $path); exit(1);
        }
        $expected++;
    }
    foreach ($map['paginated'] as $path => $file) {
        $value = amh_route($path, 'centrale-des-riads.com', true, $map);
        if ($value['kind'] !== 'page' || $value['route']['file'] !== $file || !$value['noindex'] || !amh_page_ready($file)) {
            fwrite(STDERR, 'Pagination inaccessible : ' . $path); exit(1);
        }
    }
    $preview = amh_route('/fr/', 'preview.lws.example', true, $map);
    $previewRobots = amh_route('/robots.txt', 'preview.lws.example', true, $map);
    $productionRobots = amh_route('/robots.txt', 'centrale-des-riads.com', true, $map);
    $results = array_map(static function($check) use ($map) { return amh_route(...array_merge($check, [$map])); }, $checks);
    echo json_encode(['version'=>PHP_VERSION, 'pages'=>$expected, 'results'=>$results, 'protected'=>$preview['noindex'] && $previewRobots['preview'] && !$productionRobots['preview']]);`;
const native = process.env.AMH_PHP_BIN || 'php';
const run = (bin, args) => spawnSync(bin, args, { encoding: 'utf8', timeout: 30000 });
const args = ['-r', runner, '--', JSON.stringify(inputs), buildDirectory];
let processResult = run(native, args);
if (processResult.error?.code === 'ENOENT') {
  processResult = run('npm', ['exec', '--yes', '--package', '@php-wasm/cli@3.1.68', '--', 'php-wasm-cli', ...args]);
}
if (processResult.error || processResult.status !== 0) throw new Error(processResult.stderr || processResult.error?.message || `PHP status ${processResult.status}`);
const report = JSON.parse(processResult.stdout);
assert.equal(report.pages, Object.keys(map.routes).length);
assert(report.protected);
assert.deepEqual(report.results[0], { kind: 'redirect', status: 301, location: '/fr/', noindex: false });
for (const [index, url] of urls.entries()) {
  const expected = resolveHttp(url, map);
  const actual = report.results[index];
  // The PHP adapter includes explicit false for redirect responses.
  if (expected.kind === 'redirect') expected.noindex = Boolean(expected.noindex);
  assert.deepEqual(actual, expected, url);
}
console.log(`LWS, PHP ${report.version} : ${report.pages} routes, ${urls.length} scénarios de parité, prévisualisation noindex. Exécuté localement, pas sur le serveur LWS de production.`);
