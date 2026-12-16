/**
 * Public MGH content client.
 *
 * Destinations and experiences come from the official MGH Dashboard public
 * API. Hotel, taxonomy, neighborhood, contact, and booking data come from
 * Centra.
 */

import { useQuery } from '@tanstack/react-query';
import { getTranslated } from '@/lib/utils';
export let editorialCatalog = { experiences: [], destinations: [] };
export function setEditorialCatalog(catalog) { editorialCatalog = catalog; }
export const getPublishedExperiences = () => editorialCatalog.experiences || [];
export function experienceCards(locale) {
  return getPublishedExperiences().map((row) => ({ slug: row.slug,
    title: getTranslated(row.title_tr, locale), desc: getTranslated(row.short_intro_tr, locale), img: row.hero_image_url,
    href: `/experiences/${row.slug}`, destination: row.destination || getTranslated(row.destination_tr, locale),
    duration: row.duration_label || getTranslated(row.duration_tr, locale), sort: row.sort_order ?? 9999,
  })).sort((a, b) => a.sort - b.sort);
}

const fetchMghPublicData = async (path, { signal } = {}) => {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const url = new URL(path, 'https://local.invalid');
  const [kind, item] = url.pathname.split('/').filter(Boolean);
  const rows = editorialCatalog[kind];
  if (!Array.isArray(rows)) return null;
  if (item && item !== 'by-slugs') return structuredClone(rows.find((row) => row.slug === decodeURIComponent(item)) || null);
  const slugs = url.searchParams.get('slugs')?.split(',').filter(Boolean);
  const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit')) || 500));
  return structuredClone((slugs?.length ? rows.filter((row) => slugs.includes(row.slug)) : rows).slice(0, limit));
};

// ─── Experiences ───────────────────────────────────────────────────────────

export async function listExperiences({ slugs, limit, signal } = {}) {
  const params = new URLSearchParams();
  if (slugs?.length) params.set('slugs', slugs.join(','));
  params.set('limit', String(limit || 500));

  const data = await fetchMghPublicData(`/experiences?${params}`, { signal });
  return Array.isArray(data) ? data : [];
}

export async function getExperienceBySlug(slug, { signal } = {}) {
  if (!slug) return null;
  return fetchMghPublicData(`/experiences/${encodeURIComponent(slug)}`, { signal });
}

export async function listExperiencesBySlugs(slugs, { signal } = {}) {
  if (!slugs || slugs.length === 0) return [];
  const params = new URLSearchParams({
    slugs: slugs.join(','),
    limit: String(Math.min(slugs.length, 50)),
  });
  const data = await fetchMghPublicData(`/experiences/by-slugs?${params}`, { signal });
  if (!Array.isArray(data)) return [];

  const bySlug = new Map(data.map((experience) => [experience.slug, experience]));
  return slugs.map((slug) => bySlug.get(slug)).filter(Boolean);
}

// ─── Destinations ──────────────────────────────────────────────────────────

export async function listDestinations({ slugs, limit, signal } = {}) {
  const params = new URLSearchParams();
  if (slugs?.length) params.set('slugs', slugs.join(','));
  params.set('limit', String(limit || 500));

  const data = await fetchMghPublicData(`/destinations?${params}`, { signal });
  return Array.isArray(data) ? data : [];
}

export function useMghDestinations() {
  return useQuery({
    queryKey: ['mgh-destinations'],
    queryFn: ({ signal }) => listDestinations({ signal }),
    initialData: editorialCatalog.destinations,
    staleTime: 60 * 1000,
  });
}

// Keep the published MGH catalog as the source of city choices while using
// Centra IDs where a hotel/neighborhood filter needs one.
export function mapDestinationsToHotelCities(destinations, hotelCities, language) {
  const normalize = (value) => String(value || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/fez/g, 'fes').replace(/[^a-z0-9]/g, '');

  return destinations.map((destination) => {
    const name = getTranslated(destination.name_tr ?? destination.name, language);
    const city = hotelCities.find((entry) => [entry.id, entry.name, entry.label]
      .some((value) => normalize(value) === normalize(destination.slug) || normalize(value) === normalize(name)));
    return {
      id: city?.id || destination.slug,
      slug: destination.slug,
      name,
      label: name,
      hotelCount: city?.hotelCount || 0,
    };
  });
}

export async function getDestinationBySlug(slug, { signal } = {}) {
  if (!slug) return null;
  return fetchMghPublicData(`/destinations/${encodeURIComponent(slug)}`, { signal });
}
