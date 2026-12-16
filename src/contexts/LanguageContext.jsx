import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Link as RouterLink, NavLink as RouterNavLink, useLocation, useNavigate } from 'react-router-dom';
import { createSiteI18n } from '@/i18n';
import { pathLocale } from '@/seo/site';

const LanguageContext = createContext(null);
const BookingContext = createContext(null);
export const useLanguage = () => useContext(LanguageContext);
export const usePublicSite = useLanguage;
export const useBooking = () => useContext(BookingContext);

function BookingProvider({ children }) {
  const [date, setDate] = useState({ from: undefined, to: undefined });
  const [destination, setDestination] = useState('');
  const [roomAllocations, setRoomAllocations] = useState([{ adults: 2, childAges: [] }]);
  const booking = useMemo(() => ({ date, onDateChange: setDate, destination, setDestination, roomAllocations, setRoomAllocations }),
    [date, destination, roomAllocations]);
  return <BookingContext.Provider value={booking}>{children}</BookingContext.Provider>;
}

export function LanguageProvider({ children, site, catalogs }) {
  const location = useLocation();
  const navigate = useNavigate();
  const page = site.resolve(location.pathname);
  // The public route owns the language both in SSR and after hydration. Do
  // not mix legacy saved/detected languages with route-based navigation.
  const currentLanguage = page?.locale || pathLocale(location.pathname);
  const i18n = useMemo(() => createSiteI18n(currentLanguage), [currentLanguage]);
  const localeHref = (locale) => `${site.translation(page, locale)}${location.search}${location.hash}`;
  useEffect(() => { document.documentElement.lang = currentLanguage; }, [currentLanguage]);

  return <LanguageContext.Provider value={{ currentLanguage, changeLanguage: (locale) => navigate(localeHref(locale)),
    localeHref, t: i18n.t.bind(i18n), site, page, catalogs }}>
    <BookingProvider>{children}</BookingProvider>
  </LanguageContext.Provider>;
}

export const Link = React.forwardRef(function LocalizedLink({ to, ...props }, ref) {
  const { site, currentLanguage } = useLanguage();
  return <RouterLink ref={ref} to={site.href(to, currentLanguage)} {...props} />;
});

export const NavLink = React.forwardRef(function LocalizedNavLink({ to, ...props }, ref) {
  const { site, currentLanguage } = useLanguage();
  return <RouterNavLink ref={ref} to={site.href(to, currentLanguage)} {...props} />;
});

export function useSiteNavigate() {
  const { site, currentLanguage } = useLanguage();
  const navigate = useNavigate();
  return (to, options) => navigate(site.href(to, currentLanguage), options);
}
