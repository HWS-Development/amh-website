<?php
declare(strict_types=1);

// LWS serves the same HTML and route table as the Node preview. This adapter
// neither calls the catalogue upstream nor modifies the existing /api handler.
function amh_url_query(string $query): array
{
    $pairs = [];
    foreach (explode('&', $query) as $parameter) {
        if ($parameter === '') continue;
        [$key, $value] = array_pad(explode('=', $parameter, 2), 2, '');
        $pairs[] = [urldecode($key), urldecode($value)];
    }
    return $pairs;
}

function amh_query_first(array $pairs, string $key): ?string
{
    foreach ($pairs as [$name, $value]) if ($name === $key) return $value;
    return null;
}

function amh_query_string(array $pairs): string
{
    $encode = static function (string $value): string { return strtr(urlencode($value), ['%2A' => '*']); };
    return implode('&', array_map(static function (array $pair) use ($encode): string {
        return $encode($pair[0]) . '=' . $encode($pair[1]);
    }, $pairs));
}

function amh_route(string $uri, string $host, bool $https, array $map): array
{
    [$path, $search] = array_pad(explode('?', $uri, 2), 2, '');
    $preferred = (string) parse_url($map['origin'], PHP_URL_HOST);
    $host = strtolower(explode(':', $host, 2)[0]);
    $swapHost = $host === 'www.' . $preferred || ($host === $preferred && !$https);
    $preview = $host !== $preferred && $host !== 'www.' . $preferred;
    $locales = ['fr', 'en', 'es'];
    $redirect = static function (string $to, string $query = '', int $status = 301, bool $noindex = false) use ($swapHost, $preview, $map): array {
        $location = ($swapHost && strpos($to, '/') === 0 ? $map['origin'] : '') . $to . ($query !== '' ? '?' . $query : '');
        return ['kind' => 'redirect', 'status' => $status, 'location' => $location, 'noindex' => $noindex || $preview];
    };

    if (!preg_match('~^/(?!/)[^\x00-\x20\x7f]*$~D', $path) || preg_match('~%(?![0-9a-f]{2})|%2f|%5c|%0[ad]~i', $path)) {
        return ['kind' => '404', 'locale' => 'fr'];
    }
    // Prevent header control characters even when running outside Apache.
    $search = preg_replace('/[\x00-\x1f\x7f]/', '', $search);
    $pathname = rawurldecode($path);
    $key = strtolower('/' . implode('/', array_filter(explode('/', preg_replace('~(?:/index\.html|\.html)$~i', '', $pathname)), 'strlen')));
    $parts = array_slice(explode('/', $key), 1);
    $prefix = in_array($parts[0] ?? '', $locales, true) ? array_shift($parts) : null;
    $legacy = '/' . implode('/', $parts);
    $pairs = amh_url_query($search);
    $oldLanguage = explode('-', strtolower(amh_query_first($pairs, 'lng') ?: amh_query_first($pairs, 'lang') ?: ''), 2)[0];
    $validLegacyLanguage = in_array($oldLanguage, $locales, true);
    $locale = $prefix ?: ($validLegacyLanguage ? $oldLanguage : ($map['aliasLocales'][$legacy] ?? 'fr'));

    if ($key === '/booking-search') {
        $booking = [];
        foreach (['lang', 'cur', 'in', 'out', 'guests'] as $field) {
            $value = amh_query_first($pairs, $field);
            if ($value !== null && $value !== '') $booking[] = [$field, $value];
        }
        $place = ['marrakech' => '252', 'essaouira' => '251'][strtolower(amh_query_first($pairs, 'city') ?: '')] ?? null;
        if ($place !== null) $booking[] = ['placeId', $place];
        return $redirect('https://www.simplebooking.it/portal/256', amh_query_string($booking), 302, true);
    }

    $canonical = $key === '/' ? '/' : $key . '/';
    $route = $map['routes'][$canonical] ?? null;
    if ($route) {
        if ($swapHost || $canonical !== $path) return $redirect($canonical, $search);
        $facet = false;
        if (in_array($route['kind'], ['riads', 'districts', 'city', 'district'], true)) {
            foreach (['city', 'cities', 'quartier', 'neighborhood', 'search', 'amenities', 'services', 'rating', 'property_type', 'page'] as $filter) {
                $value = amh_query_first($pairs, $filter);
                if ($value !== null && ($filter !== 'page' || $value !== '1')) { $facet = true; break; }
            }
        }
        $paginated = $map['paginated'][$canonical . '?' . $search] ?? null;
        if ($paginated) $route['file'] = $paginated;
        return ['kind' => 'page', 'route' => $route, 'noindex' => $preview || !$route['indexable'] || $facet];
    }

    $byId = count($parts) === 3 && $parts[0] === 'riad' ? ($map['idAliases'][$parts[1]] ?? null) : null;
    $target = $map['aliases'][$key] ?? $map['aliases'][$legacy] ?? $byId;
    if ($target) {
        if (!$prefix && $validLegacyLanguage) {
            $pairs = array_values(array_filter($pairs, static function (array $pair): bool { return !in_array($pair[0], ['lng', 'lang'], true); }));
        }
        return $redirect($map['variations'][$target][$locale] ?? $target, amh_query_string($pairs));
    }

    if (count($parts) === 2 && $parts[0] === 'quartiers' && preg_match('/^[a-z0-9_-]+$/D', $parts[1])) {
        $pairs = array_values(array_filter($pairs, static function (array $pair): bool { return $pair[0] !== 'quartier'; }));
        $pairs[] = ['quartier', $parts[1]];
        return $redirect($map['variations'][$map['aliases']['/all-riads']][$locale], amh_query_string($pairs));
    }
    if ($swapHost) return $redirect($path, $search);
    if ($path === '/robots.txt') return ['kind' => 'robots', 'preview' => $preview];
    return ['kind' => '404', 'locale' => $prefix ?: 'fr'];
}

function amh_page_ready(string $file): bool
{
    // Allow generated pagination files (_page-2.html, etc.) from the manifest.
    return preg_match('~^(?:[a-z0-9-]+/)*(?:[a-z0-9-]+|_page-[0-9]+)\.html$~D', $file)
        && is_file(__DIR__ . '/' . $file);
}

if (PHP_SAPI === 'cli') return;

header('X-Content-Type-Options: nosniff');
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$head = $method === 'HEAD';
if (!in_array($method, ['GET', 'HEAD'], true)) {
    http_response_code(405);
    header('Allow: GET, HEAD');
    exit;
}

$manifest = @file_get_contents(__DIR__ . '/data/route-map.json');
$map = is_string($manifest) ? json_decode($manifest, true) : null;
if (!is_array($map) || !isset($map['origin'], $map['routes'], $map['aliases'], $map['variations'])) {
    http_response_code(503);
    header('Cache-Control: no-store');
    header('Retry-After: 300');
    if (!$head) echo 'Publication momentanément indisponible.';
    exit;
}

$https = !empty($_SERVER['HTTPS']) && strtolower($_SERVER['HTTPS']) !== 'off';
$result = amh_route($_SERVER['REQUEST_URI'] ?? '/', $_SERVER['HTTP_HOST'] ?? '', $https, $map);
if (!empty($result['noindex']) || $result['kind'] === '404') header('X-Robots-Tag: noindex, follow');
if ($result['kind'] === 'redirect') {
    header('Location: ' . $result['location'], true, $result['status']);
    exit;
}
if ($result['kind'] === 'robots') {
    header('Content-Type: text/plain; charset=UTF-8');
    header('Cache-Control: public, max-age=300');
    if ($result['preview']) {
        header('X-Robots-Tag: noindex, follow');
        if (!$head) echo "User-agent: *\nDisallow: /\n";
    } elseif (!$head) readfile(__DIR__ . '/robots.txt');
    exit;
}

$known = $result['kind'] === 'page';
$locale = $known ? $result['route']['locale'] : $result['locale'];
$file = $known ? $result['route']['file'] : $locale . '/404.html';
if (!amh_page_ready($file)) {
    http_response_code(503);
    header('Retry-After: 300');
    if (!$head) echo 'Publication momentanément indisponible.';
    exit;
}
http_response_code($known ? 200 : 404);
header('Content-Type: text/html; charset=UTF-8');
header('Content-Language: ' . $locale);
header('Cache-Control: no-cache, must-revalidate');
if (!$head) readfile(__DIR__ . '/' . $file);
