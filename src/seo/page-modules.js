import { lazy } from 'react';

const names = {
  home: 'HomePage', riads: 'AllRiadsPage', city: 'AllRiadsPage', district: 'AllRiadsPage',
  destinations: 'DestinationsLandingPage', destination: 'DestinationPage', districts: 'MedinaQuartiersPage',
  experiences: 'ExperiencesIndexPage', experience: 'ExperiencePage', property: 'RiadDetailPage', about: 'AboutPage', contact: 'ContactPage',
};
const loaders = import.meta.env.SSR ? {} : import.meta.glob(['../pages/*.jsx', '!../pages/NotFoundPage.jsx', '!../pages/QuartierDetailPage.jsx']);
const pagePath = (kind) => `../pages/${names[kind]}.jsx`;
const components = new Map();
export async function loadPage(kind) {
  const path = pagePath(kind);
  if (!loaders[path]) return null;
  const module = await loaders[path]();
  components.set(path, module.default);
  return module.default;
}
export function routeComponent(kind, eager) {
  const path = pagePath(kind);
  if (eager) return eager[path]?.default;
  if (!components.has(path) && loaders[path]) components.set(path, lazy(loaders[path]));
  return components.get(path);
}
