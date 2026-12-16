import React, { useEffect, useRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { protectBookingBadgeSpace } from '@/lib/bookingBadge';
import './catalogueCarousel.css';

export default function CarouselArrows({ onPrevious, onNext, active = true }) {
  const { t } = useLanguage();
  const previous = useRef(null);
  const enabled = Boolean(onPrevious);
  useEffect(() => active && enabled ? protectBookingBadgeSpace(previous.current) : undefined, [active, enabled]);

  return <>
    <button ref={previous} type="button" data-carousel-previous aria-label={t('previous')}
      className="amh-city-carousel-prev amh-city-carousel-arrow absolute left-0 md:left-[max(-3.35rem,-4vw)] top-1/2 -translate-y-1/2 z-10 grid h-16 w-11 place-items-center disabled:opacity-35 disabled:pointer-events-none"
      disabled={!onPrevious} onClick={onPrevious}>
      <span className="amh-city-carousel-arrow-icon" aria-hidden="true" />
    </button>
    <button type="button" data-carousel-next aria-label={t('next')}
      className="amh-city-carousel-next amh-city-carousel-arrow absolute right-0 md:right-[max(-3.35rem,-4vw)] top-1/2 -translate-y-1/2 z-10 grid h-16 w-11 place-items-center disabled:opacity-35 disabled:pointer-events-none"
      disabled={!onNext} onClick={onNext}>
      <span className="amh-city-carousel-arrow-icon" aria-hidden="true" />
    </button>
  </>;
}
