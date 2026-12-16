// The build resolves editorial sources. A local SVG sentinel, unknown CDN URL
// or missing value must never outrank a photograph from this neighborhood.
export function isNeighborhoodPhoto(path) {
  return typeof path === 'string' && /^\/(?:media|images)\/[\w%./ -]+\.(?:webp|jpe?g|png|avif)$/i.test(path)
    && !path.split('/').includes('..');
}

export const neighborhoodCreditsPath = '/media/credits-quartiers.txt';
