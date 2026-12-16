import React from 'react';
import { useBooking, useLanguage } from '@/contexts/LanguageContext';
import { bookingDate } from '@/lib/bookingDates';
import { createSimpleBookingLink, validStay } from '@/lib/simpleBooking';
import { trackBookingHandoff } from '@/lib/bookingTracking';
import { criticalMedia, responsiveSources } from '@/lib/criticalMedia';
import './siteShell.css';

export default function FloatingBookButton() {
  const { t, currentLanguage } = useLanguage();
  const { date, destination, roomAllocations } = useBooking();
  const arrival = bookingDate(date.from);
  const departure = bookingDate(date.to);
  const guests = roomAllocations.every((room) => room.childAges.every(Number.isInteger))
    ? roomAllocations.map((room) => [...Array(room.adults).fill('A'), ...room.childAges].join(',')).join('|') : null;
  const href = createSimpleBookingLink({ lang: currentLanguage.toUpperCase(), cur: 'EUR', city: destination,
    ...(validStay(arrival, departure) ? { in: arrival, out: departure } : {}), ...(guests ? { guests } : {}),
  }, import.meta.env.VITE_SIMPLEBOOKING_BASE);
  const [base] = criticalMedia.badges;
  return (
    <a data-floating-book href={href} onClick={() => trackBookingHandoff({ surface: 'floating_badge', locale: currentLanguage, destination })}
      target="_blank" rel="noopener noreferrer" aria-label={t('badgeBookDirect') || 'Réservez en direct'}
      className="fab-book-direct fixed block select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#c4804a] rounded-full">
      <span aria-hidden className="amh-fab-ring" />
      <img src={base.src} srcSet={responsiveSources(criticalMedia.badges)} sizes="(min-width: 1024px) 128px, (min-width: 640px) 90px, 78px"
        width={base.width} height={base.height} alt="" draggable={false} decoding="async" fetchpriority="low"
        className="amh-fab-photo relative z-10 w-full h-full object-contain" />
    </a>
  );
}
