import { isNeighborhoodPhoto as isLocalRaster } from '../src/lib/neighborhoodPhoto.js';
import { approvedCommonsUrl } from './neighborhood-media.mjs';

// Restores the published MGH photo assignments. The four stale Unsplash URLs
// on two destination galleries were 404. Their replacements below document
// the same cities, are already approved for the site's local guides and are
// credited, rather than repeating a hero or using an unrelated photo.
const planned = (ids) => ids.map(approvedCommonsUrl);
const galleries = {
  marrakech: planned(['6/6d/Moulay_El_Yazid_Mosque_in_Marrakech.jpg', '7/79/Djemaa_el_Fna.jpg', '7/78/In_the_narrow_streets_of_Mellah_of_Marrakech.jpg']),
  essaouira: planned(['b/b6/Morocco_-_Essaouira_Part_2_(31679848385).jpg', 'a/ae/Essaouira_beach.jpg', 'd/db/EssaouiraRamparts.JPG']),
};
const experiences = {
  'marrakech-caleche': planned(['3/39/Calèche_typique_de_Marrakech.jpg', '7/7c/Ouazrariyassine2.jpg', '6/6d/Moulay_El_Yazid_Mosque_in_Marrakech.jpg', '3/3c/Caleche_in_Marrakech_(2902168814).jpg', 'b/bb/Caleches_in_Marrakech_(2901397989).jpg']),
  'ouarzazate-kasbah-oasis': planned(['d/d5/Ksar_Aït_Benhaddou,_Marocco_(أيت_بن_حدو،_المغرب,_ⴰⵢⵜ_ⵃⴰⴷⴷⵓ).jpg', '8/8e/Ait_Ben_Haddou_(16112394620).jpg', '3/3f/Ksar_Ait_Benhaddou_DSC_0078_(40858312145).jpg', '8/83/Aït_Benhaddou,_a_Kasbah.JPG']),
  'essaouira-velo': planned(['b/b6/Morocco_-_Essaouira_Part_2_(31679848385).jpg', 'a/ae/Essaouira_beach.jpg', 'd/db/EssaouiraRamparts.JPG', 'c/c2/City_Walls_,_Essaouira_-_panoramio_(24).jpg']),
};
const activities = {
  essaouira: planned(['d/db/EssaouiraRamparts.JPG', 'c/c0/Medina_of_Essaouira_(formerly_Mogador)-113160.jpg']),
  ouarzazate: planned(['d/d5/Ksar_Aït_Benhaddou,_Marocco_(أيت_بن_حدو،_المغرب,_ⴰⵢⵜ_ⵃⴰⴷⴷⵓ).jpg', '6/6d/Atlas_Corporation_Studios-Ouarzazate.jpg',
    '3/3b/Ksar_of_Taourirt,_Ouarzazate,_Morocco_(قصبة_تاوريرت,_ⵜⴰⵡⵔⵉⵔⵜ).jpg']),
};

// Keep newer verified local photos if the editorial snapshot is updated in
// the future. Replace only the broken entries, not legitimate curation.
const repair = (current, verified = []) => (current || []).map((photo, index) => isLocalRaster(photo) ? photo : verified[index] || photo);
const mapActivities = (value, transform) => Array.isArray(value) ? value.map(transform)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([lang, items]) => [lang, mapActivities(items, transform)])) : value;

export function editorialPhotoPlan(snapshot) {
  return {
    ...snapshot,
    destinations: snapshot.destinations.map((row) => ({ ...row,
      gallery_urls: repair(row.gallery_urls, galleries[row.slug]),
      what_to_do: mapActivities(row.what_to_do, (activity, index) => {
        if (!activity.image_url || isLocalRaster(activity.image_url)) return activity;
        const source = activities[row.slug]?.[index];
        return { ...activity, image_url: source || activity.image_url };
      }),
    })),
    experiences: snapshot.experiences.map((row) => ({ ...row,
      hero_image_url: isLocalRaster(row.hero_image_url) ? row.hero_image_url : experiences[row.slug]?.[0] || row.hero_image_url,
      gallery_urls: repair(row.gallery_urls, experiences[row.slug]),
    })),
  };
}

export function editorialPhotos(snapshot) {
  const references = [...snapshot.destinations, ...snapshot.experiences].flatMap((row) => [row.hero_image_url, ...(row.hero_image_urls || []), ...(row.gallery_urls || [])]);
  for (const row of snapshot.destinations) mapActivities(row.what_to_do, (activity) => references.push(activity.image_url));
  return references.filter(Boolean);
}

export function compileEditorialPhotos(snapshot, resolvePhoto) {
  const select = (value, row) => {
    const local = isLocalRaster(value) ? value : resolvePhoto(value);
    if (!isLocalRaster(local)) throw new Error(`Photo éditoriale indisponible pour ${row.slug} : retrouver la source vérifiée avant de publier.`);
    return local;
  };
  const gallery = (row) => [...new Set((row.gallery_urls || []).map((value) => select(value, row)))];
  return { ...snapshot,
    destinations: snapshot.destinations.map((row) => {
      if (!row.hero_image_urls?.length) throw new Error(`Photo de couverture éditoriale absente : ${row.slug}`);
      return { ...row, hero_image_urls: row.hero_image_urls.map((value) => select(value, row)), gallery_urls: gallery(row),
        what_to_do: mapActivities(row.what_to_do, (activity) => activity.image_url ? { ...activity, image_url: select(activity.image_url, row) } : activity),
      };
    }),
    experiences: snapshot.experiences.map((row) => ({ ...row, hero_image_url: select(row.hero_image_url, row), gallery_urls: gallery(row) })),
  };
}
