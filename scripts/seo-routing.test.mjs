import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimpleBookingLink, validStay, todayInMorocco, withBookingLanguage } from '../src/lib/simpleBooking.js';
import { trackBookingHandoff } from '../src/lib/bookingTracking.js';
import { resolveHttp } from '../src/seo/http.js';
import { experienceCatalogueHref } from '../src/lib/experienceCatalogue.js';

const origin = 'https://centrale-des-riads.com';
const map = { origin, routes: {
  '/fr/': { indexable: true, locale: 'fr', kind: 'home' },
  '/fr/hebergements/': { indexable: true, locale: 'fr', kind: 'riads' }, '/en/properties/': { indexable: true, locale: 'en', kind: 'riads' },
  '/es/propiedades/': { indexable: true, locale: 'es', kind: 'riads' },
  '/fr/hebergements/ouarzazate/': { indexable: true, locale: 'fr', kind: 'city' }, '/es/propiedades/uarzazat/': { indexable: true, locale: 'es', kind: 'city' },
  '/fr/riad/exemple/': { indexable: true, locale: 'fr', kind: 'property' }, '/en/riad/exemple/': { indexable: false, locale: 'en', kind: 'property' },
}, aliases: { '/': '/fr/', '/all-riads': '/fr/hebergements/', '/riads': '/fr/hebergements/', '/properties': '/fr/hebergements/', '/proprietes': '/fr/hebergements/',
  '/propiedades': '/fr/hebergements/', '/stays': '/fr/hebergements/', '/alojamientos': '/fr/hebergements/',
  '/riads/uarzazat': '/fr/hebergements/ouarzazate/', '/null/exemple': '/fr/riad/exemple/' },
aliasLocales: { '/proprietes': 'fr', '/properties': 'en', '/propiedades': 'es', '/stays': 'en', '/alojamientos': 'es' },
idAliases: { 'ht-test': '/fr/riad/exemple/' }, variations: {
  '/fr/hebergements/': { fr: '/fr/hebergements/', en: '/en/properties/', es: '/es/propiedades/' },
  '/fr/hebergements/ouarzazate/': { fr: '/fr/hebergements/ouarzazate/', es: '/es/propiedades/uarzazat/' },
  '/fr/riad/exemple/': { fr: '/fr/riad/exemple/', en: '/en/riad/exemple/' },
} };

test('migration un seul saut, prend en charge old ID / langue et garde les paramètres utiles', () => {
  const res = resolveHttp('http://www.centrale-des-riads.com/all-riads?lng=en&city=essaouira&utm_source=partner', map);
  assert.equal(res.status, 301);
  assert.equal(res.location, 'https://centrale-des-riads.com/en/properties/?city=essaouira&utm_source=partner');
  assert.equal(resolveHttp(res.location, map).noindex, true);
  assert.equal(resolveHttp(`${origin}/en/riad/HT-TEST/ancien-slug`, map).location, '/en/riad/exemple/');
});
test('paramètres de mesure et vrais 404 ne redéfinissent pas les canoniques', () => {
  assert.equal(resolveHttp(`${origin}/fr/hebergements/?utm_medium=organic`, map).noindex, false);
  assert.equal(resolveHttp(`${origin}/fr/hebergements/?page=2`, map).noindex, true);
  assert.deepEqual(resolveHttp(`${origin}/es/riad/jamais-publie/`, map), { kind: '404', locale: 'es' });
  assert.equal(resolveHttp(`${origin}/en/riad/exemple/`, map).noindex, true);
});
test('les anciennes listes redirigent dans la bonne langue sans perdre les filtres', () => {
  for (const [from, to] of [
    ['/fr/riads/?page=2&search=soir', '/fr/hebergements/?page=2&search=soir'],
    ['/en/riads/', '/en/properties/'], ['/es/riads/uarzazat/?rating=4', '/es/propiedades/uarzazat/?rating=4'],
    ['/properties', '/en/properties/'], ['/propiedades/', '/es/propiedades/'], ['/proprietes', '/fr/hebergements/'],
    ['/en/stays/', '/en/properties/'], ['/es/alojamientos/', '/es/propiedades/'],
    ['/quartiers/non-indexe?lang=en', '/en/properties/?lang=en&quartier=non-indexe'],
  ]) {
    const result = resolveHttp(`${origin}${from}`, map);
    assert.equal(result.status, 301, from);
    assert.equal(result.location, to, from);
    assert.equal(resolveHttp(`${origin}${to}`, map).kind, 'page', from);
  }
});
test('une expérience ouvre le catalogue localisé, avec sa ville dans le filtre modifiable', () => {
  const variants = map.variations['/fr/hebergements/'];
  const site = { href: (_path, locale) => variants[locale] };
  assert.deepEqual(experienceCatalogueHref(site, 'en', 'marrakech-caleche'), { city: 'marrakech', href: '/en/properties/?city=marrakech' });
  assert.equal(experienceCatalogueHref(site, 'fr', 'vallee-ourika-haut-atlas').href, '/fr/hebergements/?city=marrakech');
  assert.equal(experienceCatalogueHref(site, 'es', 'essaouira-velo').href, '/es/propiedades/?city=essaouira');
  assert.equal(experienceCatalogueHref(site, 'en', 'ouarzazate-kasbah-oasis').href, '/en/properties/?city=ouarzazate');
  assert.deepEqual(experienceCatalogueHref(site, 'fr', 'non-publie'), { city: null, href: '/fr/hebergements/' });
});
test('dates civiles marocaines, calendrier invalide, changement de mois et minimum', () => {
  assert.equal(todayInMorocco(new Date('2027-05-02T23:30:00Z')), '2027-05-03');
  assert.equal(validStay('2027-05-02', '2027-05-03', '2027-05-03'), false);
  assert.equal(validStay('2027-02-29', '2027-03-01', '2027-02-01'), false);
  assert.equal(validStay('2027-03-14', '2027-03-14', '2027-03-01'), false);
  assert.equal(validStay('2027-03-31', '2027-04-02', '2027-03-31', 2), true);
});
test('la réservation remet le bon portail, les dates, langue et les chambres sans double encodage', () => {
  const url = new URL(createSimpleBookingLink({ city: 'essaouira', in: '2027-06-04', out: '2027-06-07', lang: 'EN', cur: 'EUR', guests: 'A,A,7|A', redirect: '//example.org' }));
  assert.equal(url.hostname, 'www.simplebooking.it');
  assert.equal(url.pathname, '/portal/256');
  assert.equal(url.searchParams.get('placeId'), '251');
  assert.equal(url.searchParams.get('guests'), 'A,A,7|A');
  assert.equal(url.searchParams.get('in'), '2027-06-04');
  assert.equal(url.searchParams.get('out'), '2027-06-07');
  assert.equal(url.searchParams.get('lang'), 'EN');
  assert.equal(url.searchParams.has('redirect'), false);
  assert.match(withBookingLanguage('https://www.simplebooking.it/ibe2/hotel/11010/?hid=11010&lang=EN&cur=MAD', 'fr'), /hid=11010&lang=FR&cur=MAD/);
  assert.equal(withBookingLanguage('javascript:alert(1)', 'fr'), null);
});
test('mesure : aucune émission sans consentement ; handoff distinct de purchase', () => {
  const events = [];
  const payload = { surface: 'portal_search', locale: 'fr', destination: 'marrakech' };
  const host = { hwsConsent: { allowed: () => false }, gtag: (...args) => events.push(args) };
  assert.equal(trackBookingHandoff(payload, host), false);
  assert.equal(events.length, 0);
  host.hwsConsent.allowed = (type) => type === 'analytics';
  assert.equal(trackBookingHandoff(payload, host), true);
  assert.equal(events.length, 1);
  assert.deepEqual(events[0].slice(0, 2), ['event', 'booking_handoff']);
  assert.deepEqual(Object.keys(events[0][2]).sort(), ['destination', 'locale', 'send_to', 'surface', 'transport_type']);
});
