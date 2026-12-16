import React, { Suspense, lazy, useState, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { Link, NavLink as RouterNavLink } from "@/contexts/LanguageContext";
import { X, ChevronDown, Search } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { editorialCatalog } from "@/lib/mghApi";
import { getTranslated } from "@/lib/utils";
import OptimizedImage from "@/components/ui/OptimizedImage";
import './siteShell.css';

const BookingStrip = lazy(() => import('@/components/BookingStrip.jsx'));

const useStickyHeader = (isHomePage, enabled) => {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const handleScroll = () => setShown(window.scrollY > (isHomePage ? window.innerHeight * 0.6 : 100));
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
    };
  }, [isHomePage, enabled]);
  return enabled && shown;
};

const languages = [
  { code: "fr", name: "Français", flag: "/images/flags/fr.svg" },
  { code: "en", name: "English",  flag: "/images/flags/gb.svg" },
  { code: "es", name: "Español",  flag: "/images/flags/es.svg" },
];

const LanguageSelector = () => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const { currentLanguage, localeHref } = useLanguage();
  const current = languages.find((l) => l.code === currentLanguage) || languages[0];

  useEffect(() => {
    if (!open) return;
    const onClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onEsc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-site-locale={current.code}
        className="group flex items-center gap-2 px-3 py-2 border border-brand-ink/10 hover:border-brand-action transition-colors duration-300"
      >
        <span className="inline-flex w-5 h-[14px] overflow-hidden rounded-[2px] ring-1 ring-black/10 shadow-sm">
          <img src={current.flag} alt="" aria-hidden="true" className="w-full h-full object-cover" loading="lazy" />
        </span>
        <span className="font-montserrat text-[0.65rem] font-semibold uppercase tracking-[0.22em] text-brand-ink group-hover:text-brand-action transition-colors duration-300">
          {current.code}
        </span>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="10" height="10" viewBox="0 0 24 24"
          fill="none" stroke="currentColor" strokeWidth="2.4"
          strokeLinecap="round" strokeLinejoin="round"
          className={`text-brand-ink/40 transition-transform duration-300 ${open ? "rotate-180" : ""}`}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      <div
        role="listbox"
        className={`absolute right-0 top-[calc(100%+8px)] min-w-[170px] bg-white border border-brand-ink/10 shadow-[0_18px_40px_-20px_rgba(20,20,20,0.25)] origin-top-right transition-all duration-300 ${
          open ? "opacity-100 scale-100 pointer-events-auto" : "opacity-0 scale-95 pointer-events-none"
        }`}
      >
        {languages.map((lang) => {
          const active = lang.code === currentLanguage;
          return (
            <Link
              key={lang.code}
              role="option"
              aria-selected={active}
              to={localeHref(lang.code)}
              hrefLang={lang.code}
              lang={lang.code}
              tabIndex={open ? 0 : -1}
              onClick={() => setOpen(false)}
              className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors duration-200 ${
                active
                  ? "bg-brand-beige/60 text-brand-action"
                  : "text-brand-ink hover:bg-brand-beige/40 hover:text-brand-action"
              }`}
            >
              <span className="inline-flex w-6 h-[18px] overflow-hidden rounded-[2px] ring-1 ring-black/10 shadow-sm flex-shrink-0">
                <img src={lang.flag} alt="" aria-hidden="true" className="w-full h-full object-cover" loading="lazy" />
              </span>
              <span className="flex-1 font-montserrat text-[0.72rem] font-semibold tracking-wide">
                {lang.name}
              </span>
              <span className={`font-montserrat text-[0.6rem] font-semibold uppercase tracking-[0.2em] ${active ? "text-brand-action" : "text-brand-ink/30"}`}>
                {lang.code}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
};

const Sidebar = ({ open, onClose, navLinks, t }) => {
  const panelRef = useRef(null);
  const [openDropdown, setOpenDropdown] = useState(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const trigger = document.activeElement;
    panelRef.current?.querySelector('button')?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = prev;
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (!open) setOpenDropdown(null);
  }, [open]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    if (open) document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[200]">
      <div onClick={onClose} className="amh-menu-scrim absolute inset-0 bg-brand-ink/70 backdrop-blur-sm" aria-hidden />
      <div
        ref={panelRef}
        data-badge-panel
        className="amh-menu-panel absolute right-0 top-0 h-full w-full max-w-md bg-white shadow-2xl flex flex-col"
      >
        <div className="flex items-center justify-between px-6 md:px-8 py-5 border-b border-brand-ink/5">
          <Link to="/" onClick={onClose}>
            <OptimizedImage
              src="/images/CR%20svg%20brown.svg"
              alt="Centrale des Riads"
              className="h-[40px] md:h-[56px] w-auto max-w-[72vw] object-contain"
            />
          </Link>
          <button
            onClick={onClose}
            className="w-9 h-9 grid place-items-center text-brand-ink/40 hover:text-brand-action transition-colors rounded-full hover:bg-brand-ink/5"
            aria-label={t("close") || "Close"}
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-6 md:px-8 py-6">
          <ul className="space-y-1">
            {navLinks.map((link, i) => (
              <li key={link.labelKey} data-sidebar-item>
                {link.dropdown && link.dropdown.length > 0 ? (
                  <div>
                    <button
                      onClick={() => setOpenDropdown(openDropdown === link.labelKey ? null : link.labelKey)}
                      className="w-full flex items-center justify-between py-3 font-montserrat text-sm font-semibold uppercase tracking-[0.2em] text-brand-ink hover:text-brand-action transition-colors duration-200"
                    >
                      <span>{t(link.labelKey)}</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform duration-300 ${
                          openDropdown === link.labelKey ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    <div
                      className={`overflow-hidden transition-all duration-300 ease-in-out ${
                        openDropdown === link.labelKey ? "max-h-[500px] opacity-100" : "max-h-0 opacity-0"
                      }`}
                    >
                      <div className="pl-4 pb-2 space-y-0.5 border-l-2 border-brand-beige ml-2">
                        {link.dropdown.map((item) => (
                          <Link
                            key={item.href}
                            to={item.href}
                            onClick={onClose}
                            className="block py-2.5 pl-3 font-montserrat text-xs text-brand-ink/60 hover:text-brand-action hover:bg-brand-beige/50 transition-all duration-200 rounded-sm"
                          >
                            {item.label || t(item.labelKey)}
                          </Link>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <RouterNavLink
                    to={link.href}
                    onClick={onClose}
                    className={({ isActive }) =>
                      `block py-3 font-montserrat text-sm font-semibold uppercase tracking-[0.2em] transition-colors duration-200 ${
                        isActive ? "text-brand-action" : "text-brand-ink hover:text-brand-action"
                      }`
                    }
                  >
                    {t(link.labelKey)}
                  </RouterNavLink>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-5"><LanguageSelector /></div>
        </nav>
      </div>
    </div>
  );
};

const Header = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isBookingWidgetOpen, setIsBookingWidgetOpen] = useState(false);
  const [wide, setWide] = useState(false);
  const [desktop, setDesktop] = useState(false);
  const { currentLanguage, t, page } = useLanguage();
  const location = useLocation();
  const isHomePage = page?.group.type === 'home';
  // On a phone or touch tablet the home form is part of the hero only. A
  // short touch landscape can match the desktop width, so width isn't enough.
  const allowStickyHeader = !isHomePage || desktop;
  const showStickyHeader = useStickyHeader(isHomePage, allowStickyHeader);
  const bookingLoading = <p className="p-3 text-white text-sm" role="status">{t('loading')}</p>;

  useEffect(() => {
    const media = matchMedia('(min-width: 768px)');
    const desktopMedia = matchMedia('(min-width: 768px) and (hover: hover) and (pointer: fine)');
    const update = () => { setWide(media.matches); setDesktop(desktopMedia.matches); };
    update();
    media.addEventListener('change', update);
    desktopMedia.addEventListener('change', update);
    return () => {
      media.removeEventListener('change', update);
      desktopMedia.removeEventListener('change', update);
    };
  }, []);

  const experiences = (editorialCatalog.experiences || []).map((entry) => ({ label: getTranslated(entry.title_tr, currentLanguage), href: `/experiences/${entry.slug}` }));
  const destinations = (editorialCatalog.destinations || []).map((entry) => ({ label: getTranslated(entry.name_tr ?? entry.name, currentLanguage), href: `/destinations/${entry.slug}` }));

  useEffect(() => {
    const handleEsc = e => {
      if (e.key === "Escape") {
        setSidebarOpen(false);
        setIsBookingWidgetOpen(false);
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, []);

  useEffect(() => {
    setSidebarOpen(false);
    setIsBookingWidgetOpen(false);
  }, [location.pathname]);

  const navLinks = [
    { labelKey: "home", href: "/" },
    { labelKey: "allProperties", href: "/all-riads" },
    { labelKey: "experiences", href: "/experiences", dropdown: experiences },
    { labelKey: "destinations", href: "/destinations", dropdown: destinations },
    { labelKey: "about", href: "/about" },
  ];

  const openSidebar = () => setSidebarOpen(true);

  return (
    <>
      <header
        data-shown={!showStickyHeader}
        aria-hidden={showStickyHeader || undefined}
        className="amh-site-header fixed top-0 left-0 right-0 z-50 bg-white/95 backdrop-blur-md border-b border-brand-ink/5"
      >
        <div className="content-wrapper flex items-center justify-between py-1 md:py-1">
          <Link to="/" className="flex-shrink-0">
            <OptimizedImage
              src="/images/CR%20svg%20brown.svg"
              alt="Centrale des Riads"
              loading="eager"
              fade={false}
              className="h-[40px] md:h-[56px] lg:h-[72px] w-auto max-w-[62vw] md:max-w-none object-contain"
            />
          </Link>

          <div className="flex items-center gap-3 md:gap-5">
            <div className="hidden md:block">
              <LanguageSelector />
            </div>

            <Link
              to="/about"
              className="hidden md:inline-block uppercase font-medium text-xs tracking-widest text-brand-ink hover:text-brand-action transition-colors duration-200"
            >
              {t("aboutPageTitle") || "Qui sommes-nous ?"}
            </Link>

            <button
              onClick={openSidebar}
              className="relative w-11 h-11 flex items-center justify-center text-brand-ink hover:text-brand-action transition-all duration-200 group"
              aria-label="Menu"
            >
              <div className="flex flex-col gap-[5px] items-center justify-center">
                <span className="block w-5 h-[2px] bg-current transition-all duration-300 group-hover:w-6" />
                <span className="block w-5 h-[2px] bg-current" />
                <span className="block w-5 h-[2px] bg-current transition-all duration-300 group-hover:w-3 ml-auto" />
              </div>
            </button>
          </div>
        </div>
      </header>

      {allowStickyHeader && <div
        data-sticky-booking
        data-shown={showStickyHeader}
        aria-hidden={!showStickyHeader || undefined}
        className="amh-site-header fixed top-0 left-0 right-0 z-50 bg-brand-action shadow-sm"
      >
        <div className="content-wrapper flex items-center justify-between py-2 gap-3">
          <button
            onClick={openSidebar}
            className="flex items-center gap-2 h-11 px-4 border border-white/25 text-white hover:border-white/50 hover:text-white/90 transition-colors bg-transparent"
          >
            <div className="flex flex-col gap-[4px]">
              <span className="block w-4 h-[2px] bg-current" />
              <span className="block w-4 h-[2px] bg-current" />
              <span className="block w-3 h-[2px] bg-current" />
            </div>
            <span className="uppercase text-xs font-semibold tracking-widest">{t("menu") || "Menu"}</span>
          </button>

          <div className="flex-grow hidden md:block min-h-[56px]">
            {showStickyHeader && wide && <Suspense fallback={bookingLoading}><BookingStrip isSticky /></Suspense>}
          </div>

          {!isHomePage && <div className="flex-grow md:hidden">
            <button
              onClick={() => setIsBookingWidgetOpen(true)}
              className="w-full h-11 text-left px-4 border border-white/25 bg-transparent text-white flex items-center gap-2"
            >
              <Search className="w-4 h-4 text-white/70" />
              <span className="text-white/70 text-xs">{t("searchDates") || "Rechercher"}</span>
            </button>
          </div>}
        </div>

        {!isHomePage && <div
          className={`md:hidden border-t border-white/15 overflow-hidden transition-all duration-250 ease-in-out ${
            isBookingWidgetOpen ? "max-h-[400px] opacity-100" : "max-h-0 opacity-0"
          }`}
        >
          <div className="p-4">
            {isBookingWidgetOpen && <Suspense fallback={bookingLoading}><BookingStrip isMobile onSearch={() => setIsBookingWidgetOpen(false)} /></Suspense>}
          </div>
        </div>}
      </div>}

      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        navLinks={navLinks}
        t={t}
      />
    </>
  );
};

export default Header;
