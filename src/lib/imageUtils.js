/**
 * Image URL optimization utilities.
 *
 * Selects real local image variants prepared during the media migration.
 * No runtime CDN transformation, signed-image request or quality API.
 *
 * The same utility is used to build single src and srcset entries.
 */

import { localMedia, mediaEntry } from './localMedia';

/**
 * Return an optimized version of an image URL.
 *
 * @param {string} url        — original image URL
 * @param {object} [options]
 * @param {number} [options.quality=60] — JPEG/WebP quality (1-100)
 * @param {number} [options.width]      — optional resize width (px)
 * @param {number} [options.height]     — optional resize height (px)
 * @returns {string}
 */
export function optimizeImageUrl(url, { width } = {}) {
  if (!url || typeof url !== 'string') return url || '';
  return localMedia(url, width);
}

/**
 * Returns true if the URL supports CDN-side resizing (so srcset variants
 * actually produce different sizes).
 */
export function supportsResponsiveResize(url) {
  if (!url || typeof url !== 'string') return false;
  return Boolean(mediaEntry(url)?.variants?.length);
}

export function localImageVariants(url) {
  return mediaEntry(url)?.variants || [];
}

export function localImageMetadata(url, selected) {
  const entry = mediaEntry(url);
  return entry?.variants?.find((variant) => variant.path === selected) || entry || {};
}
