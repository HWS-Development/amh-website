import React, { useEffect, useRef } from 'react';
import { Link } from '@/contexts/LanguageContext';
import { Facebook, Instagram } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { protectBookingBadgeSpace } from '@/lib/bookingBadge';

const Footer = () => {
  const { t } = useLanguage();
  const links = useRef(null);
  useEffect(() => protectBookingBadgeSpace(links.current), []);

  return (
    <footer className="amh-site-footer bg-brand-beige text-brand-ink py-4">
      <div className="content-wrapper">
        <div ref={links} data-amh-footer-content>
        {/* Main row */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          {/* Quick Links */}
          <nav className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm font-montserrat">
            <Link to="/" className="hover:text-brand-action transition-colors">{t('home')}</Link>
            <Link to="/all-riads" className="hover:text-brand-action transition-colors">{t('allProperties')}</Link>
            <Link to="/experiences" className="hover:text-brand-action transition-colors">{t('experiences')}</Link>
            <Link to="/about" className="hover:text-brand-action transition-colors">{t('about')}</Link>
            <Link to="/contact" className="hover:text-brand-action transition-colors">{t('contact')}</Link>
          </nav>

          {/* Social Icons */}
          <div className="flex items-center gap-4">
            <a href="https://web.facebook.com/moroccanguesthouses/" target="_blank" rel="noopener noreferrer" aria-label="Facebook" className="text-brand-ink/60 hover:text-brand-action transition-colors">
              <Facebook className="w-5 h-5" />
            </a>
            <a href="https://www.instagram.com/moroccanguesthouses/" target="_blank" rel="noopener noreferrer" aria-label="Instagram" className="text-brand-ink/60 hover:text-brand-action transition-colors">
              <Instagram className="w-5 h-5" />
            </a>
          </div>
        </div>

        {/* Copyright */}
        <div className="mt-4 pt-2 border-t border-brand-ink/10 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 text-xs font-montserrat">
          <p className="col-span-2 sm:col-span-1 text-brand-ink/70">
            © 2026 Association Maisons d'Hôtes de Marrakech. {t('allRightsReserved')}
          </p>
          <div data-legal-links className="col-span-2 sm:col-span-1 flex items-baseline justify-between gap-x-5">
            <span className="whitespace-nowrap text-brand-ink/70">Developed by <a className="hover:text-brand-action underline" href="https://www.hospitalitywebservices.com/" target="_blank" rel="noopener noreferrer">HWS</a></span>
            <a href="#cookie-preferences" data-amh-cookie-settings aria-haspopup="dialog"
              className="ml-auto inline-flex min-h-11 items-center text-right text-brand-ink/80 underline underline-offset-4 hover:text-brand-action focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-action">
              {t('cookieSettings')}
            </a>
          </div>
        </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
