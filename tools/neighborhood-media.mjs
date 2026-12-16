// Photographs already assigned to neighborhoods in the public MGH catalogue.
// Commons records were checked against imageinfo (author, license and source).
// A new Commons file needs its own vetted entry before it can be republished.
const commons = new Map([
  ['9/9c/Pavillon_Menaragärten.jpg', 'Acp', 'BY-SA 3.0', 'original'],
  ['a/ae/Draa_River.jpg', 'Jon Lean', 'BY-SA 2.0'],
  ['5/5a/Palmeraie_de_Marrakech.JPG', 'Alex', 'BY-SA 3.0'],
  ['7/79/Djemaa_el_Fna.jpg', 'Boris Macek', 'BY-SA 3.0'],
  ['b/b6/Morocco_-_Essaouira_Part_2_(31679848385).jpg', 'Visions of Domino', 'BY 2.0'],
  ['c/c0/Medina_of_Essaouira_(formerly_Mogador)-113160.jpg', 'Leila Maziz', 'BY-SA 3.0 IGO'],
  ['3/3a/Coranic_School_(106589859).jpeg', 'Wolfgang B', 'BY-SA 3.0'],
  ['0/0b/Dar_el_Bacha.jpg', '74913002A', 'BY-SA 4.0'],
  ['3/3b/Saadian_Tombs_1044-HDR.jpg', 'C messier', 'BY-SA 4.0'],
  ['e/e0/Mouassine_mosque_02.jpg', 'Robert Prazeres', 'BY-SA 4.0'],
  ['8/84/Agafay_desert.jpg', 'Pierre.hamelin', 'BY-SA 4.0'],
  ['7/78/Agdale_(retouched).jpg', 'Anaslaassibi (retouche : Robert Prazeres)', 'BY-SA 3.0'],
  ['6/68/Bab_doukkala_IMG_3357.jpg', 'Robert Prazeres', 'BY-SA 4.0'],
  ['7/78/In_the_narrow_streets_of_Mellah_of_Marrakech.jpg', 'TomiValny', 'BY-SA 4.0'],
  ['b/b8/Porte_de_ville_sur_les_remparts,_personnages_et_ânes_sap04_10l00124_p.jpg', 'Lucien Roy (1850–1941)', 'Public domain', 'original'],
  ['d/d5/Ksar_Aït_Benhaddou,_Marocco_(أيت_بن_حدو،_المغرب,_ⴰⵢⵜ_ⵃⴰⴷⴷⵓ).jpg', 'Petar Milošević', 'BY-SA 4.0'],
  ['3/3b/Ksar_of_Taourirt,_Ouarzazate,_Morocco_(قصبة_تاوريرت,_ⵜⴰⵡⵔⵉⵔⵜ).jpg', 'Petar Milošević', 'BY-SA 4.0'],
  ['3/39/Calèche_typique_de_Marrakech.jpg', 'Elfahryaziz', 'BY-SA 4.0'],
  ['7/7c/Ouazrariyassine2.jpg', 'Ouazrari yassine', 'BY-SA 4.0', 'original'],
  ['6/6d/Moulay_El_Yazid_Mosque_in_Marrakech.jpg', 'Pitchoon76', 'BY-SA 4.0'],
  ['3/3c/Caleche_in_Marrakech_(2902168814).jpg', 'mwanasimba', 'BY-SA 2.0'],
  ['b/bb/Caleches_in_Marrakech_(2901397989).jpg', 'mwanasimba', 'BY-SA 2.0', 'original'],
  ['8/8e/Ait_Ben_Haddou_(16112394620).jpg', 'jjmusgrove', 'BY 2.0'],
  ['3/3f/Ksar_Ait_Benhaddou_DSC_0078_(40858312145).jpg', 'János Korom Dr.', 'BY-SA 2.0'],
  ['8/83/Aït_Benhaddou,_a_Kasbah.JPG', 'Donar Reiskoffer', 'BY 3.0', 'original'],
  ['a/ae/Essaouira_beach.jpg', 'Uploadmo', 'BY-SA 3.0'],
  ['d/db/EssaouiraRamparts.JPG', 'Per Honor et Gloria (Wikipédia en anglais)', 'Public domain', 'original'],
  ['c/c2/City_Walls_,_Essaouira_-_panoramio_(24).jpg', 'Patrick Nouhailler’s…', 'BY-SA 3.0'],
  ['6/6d/Atlas_Corporation_Studios-Ouarzazate.jpg', 'Yair Haklai', 'BY-SA 4.0'],
].map(([path, artist, license, size]) => [path, { artist, license, size }]));

const MGH_STORAGE = 'dzuwwfttnigeisicqyto.supabase.co';
const storePath = /^\/storage\/v1\/object\/public\/quartier_medina\/[a-z0-9][a-z0-9_.-]*\.(?:jpe?g|png|webp|avif)$/i;
const encodeFilename = (value) => encodeURIComponent(value).replace(/[()]/g, (char) => char === '(' ? '%28' : '%29');

// Editorial plans refer to these reviewed Commons originals, never arbitrary
// URLs read out of content. IDs include the directory of the actual file.
export function approvedCommonsUrl(path) {
  if (!commons.has(path)) throw new Error(`Photographie Wikimedia non vérifiée : ${path}`);
  const filename = path.split('/').at(-1);
  return `https://upload.wikimedia.org/wikipedia/commons/${path.slice(0, -filename.length)}${encodeFilename(filename)}`;
}

export function neighborhoodPhotoSource(value) {
  if (typeof value !== 'string' || !value.startsWith('https://')) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.port || url.search) return null;
    if (url.hostname === MGH_STORAGE && storePath.test(url.pathname)) return { url: url.origin + url.pathname };
    if (url.hostname !== 'upload.wikimedia.org' || !url.pathname.startsWith('/wikipedia/commons/')) return null;
    const path = decodeURIComponent(url.pathname.slice('/wikipedia/commons/'.length));
    const entry = commons.get(path);
    if (!entry) return null;
    const filename = path.split('/').at(-1);
    const directory = path.slice(0, -filename.length);
    const name = encodeFilename(filename);
    const [terms, version, extra] = entry.license.split(' ');
    const licenseUrl = entry.license === 'Public domain' ? ''
      : `https://creativecommons.org/licenses/${terms.toLowerCase()}/${version}/${extra === 'IGO' ? 'igo/' : ''}`;
    const credit = {
      title: filename.replaceAll('_', ' '), artist: entry.artist,
      license: licenseUrl ? `CC ${entry.license}` : entry.license, licenseUrl,
      source: `https://commons.wikimedia.org/wiki/File:${name}`,
    };
    // Use Commons' standard published derivative, not multi-megabyte originals.
    const download = entry.size === 'original' ? `${url.origin}/wikipedia/commons/${directory}${name}`
      : `https://thumb.wikimedia.org/wikipedia/commons/thumb/${directory}${name}/1280px-${name}`;
    return { url: download, credit };
  } catch { return null; }
}

export function photoCreditText(credits) {
  return ['Crédits photo : guides, quartiers et expériences · Photo credits · Créditos de fotografía',
    'Photographies du catalogue MGH et de Wikimedia Commons. Les versions WebP sont redimensionnées et conservent les licences indiquées.', '',
    ...[...credits].sort((a, b) => a.title.localeCompare(b.title)).map((credit) => [
      `${credit.title} — ${credit.artist} — ${credit.license}`, credit.source, credit.licenseUrl, credit.path,
    ].filter(Boolean).join('\n') + '\n'),
  ].join('\n');
}
