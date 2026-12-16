import React, { lazy, Suspense, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import { useToast } from '@/components/ui/use-toast';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import ScrollToTop from '@/components/ScrollToTop';
import BackToTopButton from '@/components/BackToTopButton';
import FloatingBookButton from '@/components/FloatingBookButton';
import NotFoundPage from '@/pages/NotFoundPage';
import { usePublicSite } from '@/contexts/LanguageContext';
import { BRAND, SITE_ORIGIN } from '@/seo/site';
import { metadataFor, safeJson, socialLocale } from '@/seo/metadata';
import { createSimpleBookingLink } from '@/lib/simpleBooking';
import { isFacetView } from '@/seo/http';
import { routeComponent } from '@/seo/page-modules';

const ToastView = lazy(() => import('@/components/ui/toaster').then(({ Toaster }) => ({ default: Toaster })));

function Notifications() {
  const { toasts } = useToast();
  return toasts.length ? <Suspense fallback={null}><ToastView toasts={toasts} /></Suspense> : null;
}

function SeoHead({ isBooking }) {
  const { page, site, catalogs, currentLanguage } = usePublicSite();
  const location = useLocation();
  const seo = metadataFor(page, site, catalogs, currentLanguage);
  const facets = new URLSearchParams(location.search);
  const filtered = isFacetView(page?.group.type, facets);
  const robots = isBooking || filtered ? 'noindex,follow' : seo.robots;
  const indexable = robots.startsWith('index,');
  return <Helmet defer={false} htmlAttributes={{ lang: currentLanguage }}>
    <title>{seo.title}</title>
    <meta name="description" content={seo.description} />
    <meta name="robots" content={robots} />
    {seo.url && <link rel="canonical" href={seo.url} />}
    {indexable && Object.entries(seo.alternates || {}).map(([locale, path]) => <link key={locale} rel="alternate" hrefLang={locale} href={`${SITE_ORIGIN}${path}`} />)}
    {seo.url && <meta property="og:url" content={seo.url} />}
    <meta property="og:locale" content={socialLocale[currentLanguage]} />
    {indexable && Object.keys(seo.alternates || {}).filter((locale) => locale !== currentLanguage && socialLocale[locale]).map((locale) => <meta key={locale} property="og:locale:alternate" content={socialLocale[locale]} />)}
    <meta property="og:site_name" content={BRAND} />
    <meta property="og:type" content="website" />
    <meta property="og:title" content={seo.title} />
    <meta property="og:description" content={seo.description} />
    {seo.image && <meta property="og:image" content={seo.image} />}
    {seo.image && <meta property="og:image:alt" content={seo.imageAlt} />}
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content={seo.title} />
    <meta name="twitter:description" content={seo.description} />
    {seo.image && <meta name="twitter:image" content={seo.image} />}
    {indexable && seo.jsonLd && <script type="application/ld+json">{safeJson(seo.jsonLd)}</script>}
  </Helmet>;
}

function LegacyBooking() {
  const { search } = useLocation();
  const { t } = usePublicSite();
  const href = createSimpleBookingLink(search);
  useEffect(() => { window.location.replace(href); }, [href]);
  return <div className="content-wrapper pt-32 pb-24"><h1>{t('bookNow')}</h1><a href={href}>{t('searchDates')}</a></div>;
}

function PageContent({ Page, isBooking }) {
  const { page, site } = usePublicSite();
  site.readPageData?.(page);
  return <><SeoHead isBooking={isBooking} /><Page key={page?.group.key || 'fallback'} /></>;
}

export default function App({ eager }) {
  const { page, t } = usePublicSite();
  useEffect(() => { document.getElementById('root').dataset.enhanced = 'true'; }, []);
  const isBooking = /^\/booking-search\/?$/.test(useLocation().pathname);
  const Page = isBooking ? LegacyBooking : routeComponent(page?.group.type, eager) || NotFoundPage;
  return <div className="min-h-screen bg-white grain-overlay">
    <ScrollToTop />
    <Header />
    <main className="bg-white">
      <Suspense fallback={<p className="content-wrapper pt-32 min-h-[55vh]" role="status">{t('loading')}</p>}><PageContent Page={Page} isBooking={isBooking} /></Suspense>
    </main>
    <Footer />
    <Notifications />
    <BackToTopButton />
    <FloatingBookButton />
  </div>;
}
