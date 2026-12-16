import React from 'react';
import ViewportMap from '@/components/ViewportMap';
import { MapPin, Phone, Mail, ExternalLink } from 'lucide-react';
import Breadcrumb from '@/components/Breadcrumb';
import { useLanguage } from '@/contexts/LanguageContext';
import { ASSOCIATION } from '@/seo/site';

const UI = {
  fr: ['Contact', 'Pour une question sur La Centrale des Riads, contactez l’association Moroccan Guest Houses. Pour un séjour, contactez directement le riad depuis sa fiche.', 'Bureaux de l’association', 'Itinéraire Google Maps', 'Site officiel de l’association', 'Maroc'],
  en: ['Contact', 'For questions about La Centrale des Riads, contact the Moroccan Guest Houses association. For a stay, contact the property directly from its profile.', 'Association offices', 'Directions on Google Maps', 'Official association website', 'Morocco'],
  es: ['Contacto', 'Si tienes preguntas sobre La Centrale des Riads, contacta con la asociación Moroccan Guest Houses. Para una estancia, contacta con el alojamiento desde su ficha.', 'Oficinas de la asociación', 'Cómo llegar en Google Maps', 'Web oficial de la asociación', 'Marruecos'],
};

export default function ContactPage() {
  const { currentLanguage, t } = useLanguage();
  const [heading, intro, offices, directions, source, country] = UI[currentLanguage];
  const place = encodeURIComponent(ASSOCIATION.mapQuery);
  return <div className="min-h-screen bg-gradient-to-b from-white via-brand-beige/20 to-white pt-24">
    <header className="border-y border-brand-ink/5 bg-brand-beige/35 py-12 md:py-16">
      <div className="content-wrapper">
        <Breadcrumb items={[{ label: t('home'), href: '/' }, { label: heading }]} />
        <div className="mx-auto mt-8 max-w-3xl text-center">
          <p className="font-montserrat text-[0.65rem] font-semibold uppercase tracking-[0.35em] text-brand-action">Moroccan Guest Houses</p>
          <h1 className="mt-4 font-display text-[clamp(2.5rem,6vw,5rem)] leading-none text-brand-ink">{heading}</h1>
          <p className="mt-5 font-montserrat text-sm leading-relaxed text-brand-ink/65 md:text-base">{intro}</p>
        </div>
      </div>
    </header>
    <section className="content-wrapper section-padding grid gap-8 lg:grid-cols-2 lg:items-center">
      <div className="min-w-0 border border-brand-ink/10 bg-white p-6 md:p-10">
        <h2 className="font-display text-3xl text-brand-ink">{offices}</h2>
        <address className="my-5 not-italic font-montserrat leading-relaxed"><MapPin className="mb-2 w-5 h-5 text-brand-action" aria-hidden />
          {ASSOCIATION.street}<br />{ASSOCIATION.postcode} {ASSOCIATION.city}, {country}</address>
        <a className="flex items-center gap-3 min-h-11 hover:text-brand-action" href={`tel:${ASSOCIATION.telephone}`}><Phone className="w-4 h-4 shrink-0" aria-hidden />+212 662 85 28 46</a>
        <a className="flex items-center gap-3 min-h-11 text-sm break-all hover:text-brand-action" href={`mailto:${ASSOCIATION.email}`}><Mail className="w-4 h-4 shrink-0" aria-hidden />{ASSOCIATION.email}</a>
        <a className="flex items-center gap-3 min-h-11 underline hover:text-brand-action" href={ASSOCIATION.website} target="_blank" rel="noopener noreferrer"><ExternalLink className="w-4 h-4 shrink-0" aria-hidden />{source}</a>
      </div>
      <figure className="overflow-hidden border border-brand-ink/10 bg-brand-beige/40">
        <ViewportMap title={`${offices} – Marrakech`} label={{ fr: 'Afficher la carte', en: 'Show map', es: 'Ver mapa' }[currentLanguage]} src={`https://www.google.com/maps?q=${place}&z=16&hl=${currentLanguage}&output=embed`} width="640" height="480" referrerPolicy="strict-origin-when-cross-origin" />
        <figcaption className="p-3 text-center"><a className="inline-flex min-h-11 items-center text-brand-action underline" href={`https://www.google.com/maps/dir/?api=1&destination=${place}`} target="_blank" rel="noopener noreferrer">{directions}</a></figcaption>
      </figure>
    </section>
  </div>;
}
