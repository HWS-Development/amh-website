import React, { useEffect, useRef } from 'react';
import { Swiper, SwiperSlide } from 'swiper/react';
import { Navigation, Pagination, Keyboard } from 'swiper/modules';
import { X } from 'lucide-react';
import OptimizedImage from '@/components/ui/OptimizedImage';
import { useLanguage } from '@/contexts/LanguageContext';
import 'swiper/css';
import 'swiper/css/navigation';
import 'swiper/css/pagination';

export default function RiadGallery({ images, startIndex, onClose }) {
  const close = useRef(null);
  const { currentLanguage } = useLanguage();
  const copy = {
    fr: ['Galerie', 'Fermer la galerie', 'Photo'], en: ['Gallery', 'Close gallery', 'Photo'], es: ['Galería', 'Cerrar galería', 'Foto'],
  }[currentLanguage];
  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    close.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    // Swiper's arrow can leave focus outside the dialog after a pointer click.
    // Escape must still dismiss the open gallery in that state.
    function dismiss(event) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      onClose();
    }
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [onClose]);

  return <div role="dialog" aria-modal="true" aria-label={copy[0]} data-badge-panel className="fixed inset-0 z-[9999] bg-black flex flex-col">
    <button ref={close} type="button" onClick={onClose} className="absolute top-5 right-5 z-10 w-12 h-12 flex items-center justify-center text-white/75 hover:text-white transition-colors" aria-label={copy[1]}>
      <X className="w-7 h-7" aria-hidden />
    </button>
    <div className="flex-1 min-h-0">
      <Swiper modules={[Navigation, Pagination, Keyboard]} navigation pagination={{ type: 'fraction' }} keyboard={{ enabled: true }} initialSlide={startIndex}
        className="w-full h-full riad-gallery-swiper" style={{ '--swiper-navigation-color': '#bf673e', '--swiper-pagination-color': '#bf673e' }}>
        {images.map((url, index) => <SwiperSlide key={`${url}-${index}`}>
          <div className="w-full h-full flex items-center justify-center">
            <OptimizedImage src={url} alt={`${copy[2]} ${index + 1}`} sizes="100vw" className="w-full h-full object-contain select-none" draggable={false} />
          </div>
        </SwiperSlide>)}
      </Swiper>
    </div>
    <style>{`.riad-gallery-swiper .swiper-button-next,.riad-gallery-swiper .swiper-button-prev { color:#bf673e; opacity:.75; transition:opacity .4s; min-width:44px; min-height:44px; }
      .riad-gallery-swiper .swiper-button-next:hover,.riad-gallery-swiper .swiper-button-prev:hover { opacity:1; }
      .riad-gallery-swiper .swiper-button-next::after,.riad-gallery-swiper .swiper-button-prev::after { font-size:14px; font-weight:700; }
      .riad-gallery-swiper .swiper-pagination { font-family:Montserrat,sans-serif; font-size:13px; letter-spacing:.15em; }`}</style>
  </div>;
}
