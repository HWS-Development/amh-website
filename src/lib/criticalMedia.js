import data from '../../dist-ssr/critical-media.json';

export const criticalMedia = data;
export const heroPortraitMedia = '(max-width: 767px) and (orientation: portrait)';
export const responsiveSources = (entries = []) => entries.map(({ src, width }) => `${src} ${width}w`).join(', ');
export const homeHeroImages = (slug) => data.heroes[slug];
