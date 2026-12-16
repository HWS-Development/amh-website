// Nearby lodging markets for the four published MGH experiences. Ourika is
// consistently listed under Marrakech and the High Atlas in all three locales.
const cityByExperience = Object.freeze({
  'marrakech-caleche': 'marrakech',
  'essaouira-velo': 'essaouira',
  'ouarzazate-kasbah-oasis': 'ouarzazate',
  'vallee-ourika-haut-atlas': 'marrakech',
});

export function experienceCatalogueHref(site, locale, experienceSlug) {
  const catalogue = site.href('/all-riads', locale);
  const city = Object.hasOwn(cityByExperience, experienceSlug) ? cityByExperience[experienceSlug] : null;
  // Start from the localized catalogue URL so the city stays an editable
  // facet, rather than becoming a permanent city-page preset.
  return { city, href: city ? `${catalogue}?${new URLSearchParams({ city })}` : catalogue };
}
