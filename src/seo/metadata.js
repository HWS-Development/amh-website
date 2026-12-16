import { ASSOCIATION, BRAND, SITE_ORIGIN, absoluteUrl, exactText, plainText } from './site.js';
import { mapPartnerHotelToRiad } from '../lib/partnerHotelTransform.js';
import { getTelephoneHref, getTranslated } from '../lib/utils.js';
import { localMedia } from '../lib/localMedia.js';

const TEXT = {
  fr: {
    home: ['Riads et maisons d’hôtes au Maroc : réservez en direct', 'Trouvez un riad ou une maison d’hôtes à Marrakech, Essaouira et Ouarzazate. Comparez les adresses et réservez directement auprès des hébergeurs.'],
    riads: ['Hébergements au Maroc : le catalogue et la réservation directe', 'Explorez les hébergements au Maroc par ville, quartier et équipement. Consultez les fiches et retrouvez les liens de réservation des établissements.'],
    destinations: ['Où séjourner au Maroc ? Les guides des destinations', 'Explorez Marrakech, Essaouira, Ouarzazate, Fès et Meknès : quartiers, visites, accès et conseils pour préparer votre séjour au Maroc.'],
    districts: ['Quartiers des médinas du Maroc : où choisir son riad ?', 'Comparez les quartiers de Marrakech et des autres destinations du catalogue. Explorez les caractéristiques et les hébergements par quartier.'],
    experiences: ['Que faire au Maroc ? Activités et expériences', 'Préparez votre voyage au Maroc avec les guides d’activités et d’expériences de La Centrale des Riads : idées de visites et conseils pratiques.'],
    about: ['Qui sommes-nous ? L’association Moroccan Guest Houses', 'Découvrez Moroccan Guest Houses et le rôle de La Centrale des Riads, créée pour faciliter la réservation directe auprès des riads et maisons d’hôtes.'],
    contact: ['Contact : La Centrale des Riads et Moroccan Guest Houses', 'Contactez l’association Moroccan Guest Houses à Marrakech : adresse, téléphone, e-mail et itinéraire vers ses bureaux.'],
    notFound: ['Page introuvable', 'Cette page est introuvable. Retrouvez les destinations et hébergements de La Centrale des Riads.'],
    cities: { marrakech: 'Riads à Marrakech', essaouira: 'Riads et maisons d’hôtes à Essaouira', ouarzazate: 'Kasbahs et maisons d’hôtes à Ouarzazate' },
    cityCopy: (name) => `Comparez les hébergements du catalogue à ${name}. Explorez leurs photos, leurs quartiers et les informations de réservation de chaque établissement.`,
    district: (name, city) => `Riads et hébergements à ${name}, ${city}`,
    guide: (name) => `Que faire à ${name} ? Guide de voyage`,
    property: (name, city) => `${name}${city ? ` à ${city}` : ''}`,
    propertyCopy: (name, city) => `Découvrez ${name}${city ? ` à ${city}` : ''} : photos, emplacement et coordonnées disponibles sur La Centrale des Riads.`,
    nav: { home: 'Accueil', riads: 'Hébergements', destinations: 'Destinations', districts: 'Quartiers', experiences: 'Expériences', about: 'À propos', contact: 'Contact' },
  },
  en: {
    home: ['Riads and guesthouses in Morocco: book direct', 'Find a riad or guesthouse in Marrakech, Essaouira and Ouarzazate. Explore places to stay in Morocco and book directly with the properties.'],
    riads: ['Properties in Morocco: browse the collection and book direct', 'Explore properties in Morocco by city, neighborhood and amenities. See property profiles and find links to book directly with participating properties.'],
    destinations: ['Where to stay in Morocco? Destination guides', 'Explore our guides to Marrakech, Essaouira, Ouarzazate, Fez and Meknes: sights, neighborhoods, transport and tips to plan your stay.'],
    districts: ['Moroccan medina neighborhoods: where to stay', 'Compare neighborhoods in Marrakech and other Moroccan destinations. Explore the area descriptions and find accommodation by neighborhood.'],
    experiences: ['Things to do in Morocco: activities and experiences', 'Plan your trip with our guides to activities and experiences in Morocco. Discover places to visit and practical tips for your stay.'],
    about: ['About us: the Moroccan Guest Houses association', 'Meet Moroccan Guest Houses and discover why it created La Centrale des Riads to connect travelers directly with riads and guesthouses.'],
    contact: ['Contact La Centrale des Riads and Moroccan Guest Houses', 'Contact the Moroccan Guest Houses association in Marrakech: office address, telephone, email and directions.'],
    notFound: ['Page not found', 'This page could not be found. Explore La Centrale des Riads destinations and places to stay.'],
    cities: { marrakech: 'Riads in Marrakech', essaouira: 'Riads and guesthouses in Essaouira', ouarzazate: 'Kasbahs and guesthouses in Ouarzazate' },
    cityCopy: (name) => `Compare places to stay in ${name}. Explore their photos, locations and booking details directly on each property profile.`,
    district: (name, city) => `Riads and places to stay in ${name}, ${city}`,
    guide: (name) => `Things to do in ${name}: travel guide`,
    property: (name, city) => `${name}${city ? ` in ${city}` : ''}`,
    propertyCopy: (name, city) => `Discover ${name}${city ? ` in ${city}` : ''}: photos, location and available contact details on La Centrale des Riads.`,
    nav: { home: 'Home', riads: 'Properties', destinations: 'Destinations', districts: 'Neighborhoods', experiences: 'Experiences', about: 'About', contact: 'Contact' },
  },
  es: {
    home: ['Riads y casas de huéspedes en Marruecos: reserva directa', 'Encuentra un riad o una casa de huéspedes en Marrakech, Esauira y Uarzazat. Consulta los alojamientos y reserva directamente con ellos.'],
    riads: ['Propiedades en Marruecos: catálogo y reserva directa', 'Explora las propiedades en Marruecos por ciudad, barrio y servicios. Consulta las fichas y los enlaces de reserva de cada alojamiento.'],
    destinations: ['Dónde alojarse en Marruecos: guías de destinos', 'Explora Marrakech, Esauira, Uarzazat, Fez y Mequinez: qué visitar, barrios, transportes y consejos para preparar tu estancia.'],
    districts: ['Barrios de las medinas de Marruecos: dónde alojarse', 'Compara los barrios de Marrakech y otros destinos marroquíes. Conoce cada zona y encuentra alojamientos cerca.'],
    experiences: ['Qué hacer en Marruecos: actividades y experiencias', 'Prepara tu viaje con nuestras guías de actividades y experiencias en Marruecos. Descubre qué visitar y consejos útiles para tu estancia.'],
    about: ['Quiénes somos: la asociación Moroccan Guest Houses', 'Conoce Moroccan Guest Houses y por qué creó La Centrale des Riads para facilitar la reserva directa con riads y casas de huéspedes.'],
    contact: ['Contacto de La Centrale des Riads y Moroccan Guest Houses', 'Contacta con la asociación Moroccan Guest Houses en Marrakech: dirección, teléfono, correo electrónico y cómo llegar.'],
    notFound: ['Página no encontrada', 'No se ha encontrado esta página. Explora los destinos y alojamientos de La Centrale des Riads.'],
    cities: { marrakech: 'Riads en Marrakech', essaouira: 'Riads y casas de huéspedes en Esauira', ouarzazate: 'Kasbahs y casas de huéspedes en Uarzazat' },
    cityCopy: (name) => `Compara alojamientos en ${name}. Explora las fotos, los barrios y la información de reserva en la ficha de cada establecimiento.`,
    district: (name, city) => `Riads y alojamientos en ${name}, ${city}`,
    guide: (name) => `Qué hacer en ${name}: guía de viaje`,
    property: (name, city) => `${name}${city ? ` en ${city}` : ''}`,
    propertyCopy: (name, city) => `Descubre ${name}${city ? ` en ${city}` : ''}: fotos, ubicación y datos de contacto disponibles en La Centrale des Riads.`,
    nav: { home: 'Inicio', riads: 'Propiedades', destinations: 'Destinos', districts: 'Barrios', experiences: 'Experiencias', about: 'Quiénes somos', contact: 'Contacto' },
  },
};

const SOCIAL_FALLBACK = '/images/hero_koutoubia.webp';
const organizationId = `${SITE_ORIGIN}/#publisher`;
const websiteId = `${SITE_ORIGIN}/#website`;
const website = { '@type': 'WebSite', '@id': websiteId, url: `${SITE_ORIGIN}/`, name: BRAND, publisher: { '@id': organizationId }, inLanguage: ['fr', 'en', 'es'] };
const publisher = { '@type': 'Organization', '@id': organizationId, name: ASSOCIATION.name, url: ASSOCIATION.website,
  sameAs: ASSOCIATION.social, logo: absoluteUrl('/images/CR%20svg%20brown.svg') };
export const getAssociationAddress = () => ({ '@type': 'PostalAddress', streetAddress: ASSOCIATION.street, postalCode: ASSOCIATION.postcode, addressLocality: ASSOCIATION.city, addressCountry: 'MA' });

function trimDescription(value, fallback) {
  const text = plainText(value);
  const clean = text.length >= 25 ? text : fallback;
  if (clean.length <= 166) return clean;
  const sentence = clean.match(/^.{65,157}?[.!?](?=\s|$)/u)?.[0];
  const space = clean.lastIndexOf(' ', 159);
  return sentence || `${clean.slice(0, space > 80 ? space : 159).replace(/[,;:\s]+$/, '')}…`;
}

export function listingCopy(page, site) {
  const { group, locale } = page;
  const text = TEXT[locale];
  const city = getTranslated(site.byCity.get(group.city)?.name, locale) || group.city;
  if (group.type === 'city') return [text.cities[group.city], text.cityCopy(city)];
  if (group.type === 'district') {
    const name = getTranslated(group.data.label, locale);
    return [text.district(name, city), plainText(exactText(group.data.longDescTr, locale) || exactText(group.data.shortDescTr, locale)) || text.cityCopy(city)];
  }
  return null;
}

function usableImage(value) {
  const path = value && localMedia(value);
  return path && !path.endsWith('/unavailable.svg') ? absoluteUrl(path) : undefined;
}

export function metadataFor(page, site, catalogs, fallbackLocale = 'fr') {
  if (!page) return { title: `${TEXT[fallbackLocale].notFound[0]} | ${BRAND}`, description: TEXT[fallbackLocale].notFound[1], robots: 'noindex,follow' };
  const { group, locale, path, indexable } = page;
  const text = TEXT[locale];
  const url = absoluteUrl(path);
  let [headline, description] = Array.isArray(text[group.type]) ? text[group.type] : [];
  let hero;
  let entity;
  if (group.type === 'destination') {
    const name = getTranslated(group.data.name, locale);
    headline = text.guide(name);
    description = trimDescription(exactText(group.data.seo_description, locale) || exactText(group.data.intro_rich, locale), text.cityCopy(name));
    hero = usableImage(group.data.hero_image_urls?.[0]);
    entity = { '@type': 'Place', '@id': `${url}#destination`, name };
  } else if (group.type === 'experience') {
    headline = getTranslated(group.data.title_tr, locale);
    description = trimDescription(exactText(group.data.seo_description_tr, locale) || exactText(group.data.short_intro_tr, locale) || exactText(group.data.description_rich_tr, locale), headline);
    hero = usableImage(group.data.hero_image_url);
  } else if (group.type === 'city' || group.type === 'district') {
    [headline, description] = listingCopy(page, site);
    description = trimDescription(description, headline);
    hero = usableImage(group.data.hero_image_urls?.[0] || group.data.images?.[0]);
  } else if (group.type === 'property') {
    const data = group.data;
    const item = mapPartnerHotelToRiad(data, locale, catalogs);
    const city = group.city ? getTranslated(site.byCity.get(group.city)?.name, locale) || item.city : '';
    const name = item.hotelName;
    headline = text.property(name, city);
    description = trimDescription(exactText(data.description, locale), text.propertyCopy(name, city));
    hero = usableImage(item.main_image_url || item.imageUrl);
    const website = absoluteUrl(data.website);
    const tel = getTelephoneHref(item.phone)?.slice(4);
    const hostAddress = [item.street, city, item.country].filter(Boolean);
    const latitude = Number(data.latitude), longitude = Number(data.longitude);
    const hasGeo = data.latitude != null && data.longitude != null && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 && (latitude !== 0 || longitude !== 0);
    entity = {
      '@type': 'LodgingBusiness', '@id': `${SITE_ORIGIN}/#lodging-${encodeURIComponent(data.id)}`,
      name, url, description, ...(hero ? { image: [hero] } : {}), ...(tel ? { telephone: tel } : {}),
      ...(hostAddress.length ? { address: { '@type': 'PostalAddress', ...(item.street ? { streetAddress: item.street } : {}), ...(city ? { addressLocality: city } : {}), ...(item.country ? { addressCountry: item.country } : {}) } } : {}),
      ...(hasGeo ? { geo: { '@type': 'GeoCoordinates', latitude, longitude } } : {}),
      ...(website && website !== url && !website.startsWith(`${SITE_ORIGIN}/`) ? { sameAs: [website] } : {}),
    };
  }

  const title = `${headline} | ${BRAND}`;
  const graph = [website, group.type === 'contact' ? { ...publisher, address: getAssociationAddress(), telephone: ASSOCIATION.telephone, email: ASSOCIATION.email } : publisher];
  const pageType = group.type === 'contact' ? 'ContactPage' : group.type === 'about' ? 'AboutPage' : ['riads', 'destinations', 'districts', 'experiences', 'city', 'district'].includes(group.type) ? 'CollectionPage' : 'WebPage';
  const pageNode = { '@type': pageType, '@id': `${url}#webpage`, url, name: headline, description, inLanguage: locale, isPartOf: { '@id': websiteId } };
  if (entity) { graph.push(entity); pageNode.mainEntity = { '@id': entity['@id'] }; }
  if (group.type !== 'home') {
    const parent = site.groups.get(group.parent);
    const parentLabel = parent?.type === 'city' ? text.cities[parent.city] : text.nav[parent?.type];
    const crumbs = [[text.nav.home, site.groups.get('home').variants[locale].path], ...(parent && parentLabel ? [[parentLabel, parent.variants[locale].path]] : []), [headline, path]];
    const id = `${url}#breadcrumb`;
    graph.push({ '@type': 'BreadcrumbList', '@id': id, itemListElement: crumbs.map(([name, href], i) => ({ '@type': 'ListItem', position: i + 1, name, item: absoluteUrl(href) })) });
    pageNode.breadcrumb = { '@id': id };
  }
  graph.push(pageNode);
  return { title, description, url, image: hero || absoluteUrl(SOCIAL_FALLBACK), imageAlt: headline,
    robots: indexable ? 'index,follow,max-image-preview:large' : 'noindex,follow',
    alternates: site.alternates(page), jsonLd: indexable ? { '@context': 'https://schema.org', '@graph': graph } : null,
  };
}

export const socialLocale = { fr: 'fr_FR', en: 'en_GB', es: 'es_ES' };
export const safeJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
