import React, { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';

export function useMapVisibility() {
  const frame = useRef(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (shown || !frame.current) return;
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((item) => item.isIntersecting)) {
        observer.disconnect();
        setShown(true);
      }
    }, { threshold: 0.08 });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [shown]);
  return { frame, shown, show: () => setShown(true) };
}

export function MapPlaceholder({ label, onClick }) {
  return <button type="button" onClick={onClick} className="absolute inset-0 flex h-full w-full flex-col items-center justify-center gap-3 bg-brand-beige/35 px-4 text-center font-montserrat text-sm text-brand-ink hover:bg-brand-beige/60 focus-visible:outline focus-visible:outline-brand-action" aria-label={label}>
    <MapPin className="h-6 w-6 text-brand-action" aria-hidden />{label}
  </button>;
}

export default function ViewportMap({ title, src, label, className = 'aspect-[4/3]', ...props }) {
  const { frame, shown, show } = useMapVisibility();
  return <div ref={frame} className={`relative w-full ${className}`} data-map-frame>
    {shown ? <iframe {...props} title={title} src={src} className="absolute inset-0 h-full w-full border-0" loading="lazy" />
      : <MapPlaceholder label={label} onClick={show} />}
  </div>;
}
