import { useSyncExternalStore } from 'react';

const preference = '(prefers-reduced-motion: reduce)';
function subscribe(fn) {
  const query = window.matchMedia(preference);
  query.addEventListener('change', fn);
  return () => query.removeEventListener('change', fn);
}
// The server snapshot is also used for the first hydration pass. A browser's
// preference can then switch motion primitives without changing the initial DOM.
export const useSiteReducedMotion = () => useSyncExternalStore(subscribe, () => window.matchMedia(preference).matches, () => false);
