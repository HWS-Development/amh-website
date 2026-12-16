import React, { useEffect, useRef, useState } from 'react';
import { optimizeImageUrl, localImageVariants, localImageMetadata } from '@/lib/imageUtils';

/**
 * Drop-in `<img>` replacement with:
 *   - `loading="lazy"` by default            (skipped when `loading="eager"`)
 *   - `decoding="async"` + `fetchpriority="auto"`
 *   - Pre-encoded local WebP assets, without a runtime quality/CDN request
 *   - Responsive `srcset` describing real, locally generated width variants
 *   - Images paint from the initial HTML, independently of hydration.
 *
 * Accepts all standard <img> attributes plus:
 *   - `quality`   (number) — JPEG/WebP quality (default 60).
 *   - `sizes`     (string) — CSS `sizes` hint (default '100vw' on mobile).
 *   - `responsive`(bool)   — disable srcset generation when false.
 *   - `fade`      (bool)   — disable fade-in when false.
 *   - `width`     (number) — base width hint for the 1x source.
 */

const OptimizedImage = React.forwardRef(
  (
    {
      src,
      loading = 'lazy',
      quality = 60,
      width,
      height,
      sizes,
      responsive = true,
      fade = false,
      onLoad,
      onError,
      style,
      fetchPriority,
      fetchpriority,
      className = '',
      ...props
    },
    ref,
  ) => {
    const [loaded, setLoaded] = useState(false);
    const image = useRef(null);

    const baseSrc = optimizeImageUrl(src, {
      quality,
      width: width || undefined,
      height: height || undefined,
    });

    // srcset only when the CDN actually supports resize
    let srcSet;
    const variants = localImageVariants(src);
    const dimensions = localImageMetadata(src, baseSrc);
    useEffect(() => {
      if (fade && image.current?.complete && image.current.naturalWidth > 0) setLoaded(true);
    }, [baseSrc, fade]);
    if (responsive && variants.length) {
      srcSet = variants.map((variant) => `${variant.path} ${variant.width}w`).join(', ');
    }

    const handleLoad = (e) => {
      if (fade) setLoaded(true);
      if (onLoad) onLoad(e);
    };

    const handleError = (e) => {
      // Reveal even on error so the broken-image icon / alt text shows
      if (fade) setLoaded(true);
      if (onError) onError(e);
    };

    const fadeStyle = fade
      ? {
          opacity: loaded ? 1 : 0,
          transition: 'opacity 320ms ease-out',
          backgroundColor: loaded ? undefined : 'rgba(214, 200, 178, 0.18)',
          ...style,
        }
      : style;

    return (
      <img
        ref={(element) => {
          image.current = element;
          if (typeof ref === 'function') ref(element);
          else if (ref) ref.current = element;
        }}
        src={baseSrc}
        width={dimensions.width}
        height={dimensions.height}
        srcSet={srcSet}
        sizes={srcSet ? (sizes || '(max-width: 768px) 100vw, 50vw') : undefined}
        loading={loading}
        decoding="async"
        fetchpriority={fetchPriority || fetchpriority || (loading === 'lazy' ? 'low' : undefined)}
        onLoad={handleLoad}
        onError={handleError}
        style={fadeStyle}
        className={className}
        {...props}
      />
    );
  },
);

OptimizedImage.displayName = 'OptimizedImage';
export default OptimizedImage;
