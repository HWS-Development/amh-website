import React, { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import Breadcrumb from "@/components/Breadcrumb";
import NotFoundPage from "@/pages/NotFoundPage";
import { useLanguage } from "@/contexts/LanguageContext";
import { getTranslated, getTranslatedArray } from "@/lib/utils";
import DestinationHeader from "@/components/destination/DestinationHeader";
import DestinationNav from "@/components/destination/DestinationNav";
import DestinationGettingHere from "@/components/destination/DestinationGettingHere";
import DestinationWhatToDo from "@/components/destination/DestinationWhatToDo";
import DestinationGoodToKnow from "@/components/destination/DestinationGoodToKnow";
import DestinationWhenToVisit from "@/components/destination/DestinationWhenToVisit";
import DestinationFAQ from "@/components/destination/DestinationFAQ";
import DestinationGallery from "@/components/destination/DestinationGallery";
import DestinationMap from "@/components/destination/DestinationMap";
import RelatedExperiencesSlider from "@/components/destination/RelatedExperiencesSlider";
import { useSiteReducedMotion } from '@/lib/useSiteReducedMotion';

const DestinationPage = () => {
  const location = useLocation();
  const { t, currentLanguage, page } = useLanguage();
  const destination = page?.group.data;
  const reduce = useSiteReducedMotion();
  const sectionsRef = useRef({});
  const stickyNavRef = useRef(null);

  const scrollToSection = (id) => {
    const element = sectionsRef.current[id];
    if (element) {
      const stickyNavHeight = stickyNavRef.current?.offsetHeight || 0;
      const headerHeight = 80;
      const elementPosition = element.getBoundingClientRect().top;
      const offsetPosition =
        elementPosition + window.pageYOffset - headerHeight - stickyNavHeight;
      window.scrollTo({ top: offsetPosition, behavior: reduce ? "instant" : "smooth" });
    }
  };

  useEffect(() => {
    if (location.hash && destination) {
      const id = location.hash.substring(1);
      const timer = setTimeout(() => scrollToSection(id), 300);
      return () => clearTimeout(timer);
    }
  }, [location.hash, destination]);

  if (!destination) {
    return <NotFoundPage />;
  }

  const name = getTranslated(destination.name, currentLanguage);
  const subtitle = getTranslated(destination.subtitle, currentLanguage);
  const intro_rich = getTranslated(destination.intro_rich, currentLanguage);

  const getting_here = getTranslatedArray(
    destination.getting_here,
    currentLanguage
  );
  const what_to_do = getTranslatedArray(
    destination.what_to_do,
    currentLanguage
  );
  const good_to_know = getTranslatedArray(
    destination.good_to_know,
    currentLanguage
  );
  const when_to_visit = getTranslated(
    destination.when_to_visit,
    currentLanguage
  );
  const faq = getTranslatedArray(destination.faq, currentLanguage);

  const cta_label = getTranslated(destination.cta_label, currentLanguage);
  const {
    hero_image_urls,
    gallery_urls,
    map_embed_url,
    related_experiences,
    related_collections,
    cta_url,
    best_months,
  } = destination;

  const bestMonthsList = Array.isArray(best_months)
    ? best_months
    : (typeof best_months === 'object' && best_months !== null
        ? getTranslatedArray(best_months, currentLanguage)
        : []);

  const breadcrumbItems = [
    { label: t("home") || "Home", href: "/" },
    { label: t("destinations"), href: "/destinations" },
    { label: name },
  ];

  return (
    <>
      <div className="bg-white">
        <DestinationHeader
          name={name}
          subtitle={subtitle}
          heroImage={hero_image_urls?.[0]}
          slug={destination.slug}
        />

        <div className="py-6 px-[6%] md:px-[5%] max-w-[1280px] mx-auto">
          <Breadcrumb items={breadcrumbItems} />
        </div>

        <DestinationNav
          destination={destination}
          stickyNavRef={stickyNavRef}
          scrollToSection={scrollToSection}
        />

        {intro_rich && (
          <section
            className="amh-editorial-entry relative py-24 md:py-32 bg-white overflow-hidden"
          >
            <div
              aria-hidden
              className="pointer-events-none absolute -top-10 -right-6 md:right-10 select-none font-display italic text-[clamp(7rem,18vw,16rem)] leading-none text-brand-action/[0.05] tracking-tight"
            >
              {name}
            </div>
            <div className="content-wrapper relative">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-x-10 gap-y-8 items-start">
                <div className="md:col-span-4 md:sticky md:top-32">
                  <span className="block font-montserrat uppercase tracking-[0.4em] text-[0.6rem] text-brand-action font-semibold mb-5">
                    {t("introduction") || "Introduction"}
                  </span>
                  <h2 className="font-display italic text-brand-ink/90 text-[clamp(1.6rem,2.2vw,2.2rem)] leading-[1.15] tracking-tight">
                    {subtitle || name}
                  </h2>
                  <div className="mt-6 h-px w-16 bg-brand-action/50" />
                  {bestMonthsList.length > 0 && (
                    <div className="mt-8">
                      <span className="block font-montserrat uppercase tracking-[0.3em] text-[0.55rem] text-brand-ink/40 font-semibold mb-3">
                        {t("bestMonths") || "Meilleure période"}
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {bestMonthsList.map((m, i) => (
                          <span
                            key={i}
                            className="font-montserrat text-[0.65rem] uppercase tracking-[0.2em] text-brand-ink/70 border border-brand-ink/15 px-3 py-1.5"
                          >
                            {m}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <div className="md:col-span-8">
                  <p className="font-montserrat text-[clamp(1rem,1.3vw,1.15rem)] text-brand-ink/75 leading-[1.95] tracking-[0.005em]">
                    {intro_rich}
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}

        <DestinationGettingHere
          gettingHere={getting_here}
          sectionRef={(el) => (sectionsRef.current["getting-here"] = el)}
        />
        <DestinationWhatToDo
          whatToDo={what_to_do}
          heroImage={hero_image_urls?.[0]}
          sectionRef={(el) => (sectionsRef.current["what-to-do"] = el)}
        />
        <DestinationGoodToKnow
          goodToKnow={good_to_know}
          sectionRef={(el) => (sectionsRef.current["good-to-know"] = el)}
        />
        <DestinationWhenToVisit
          whenToVisit={when_to_visit}
          ctaLabel={cta_label}
          ctaUrl={cta_url}
          sectionRef={(el) => (sectionsRef.current["when-to-visit"] = el)}
        />
        <DestinationFAQ
          faq={faq}
          sectionRef={(el) => (sectionsRef.current["faq"] = el)}
        />
        <DestinationGallery
          gallery={gallery_urls}
          destinationName={name}
          sectionRef={(el) => (sectionsRef.current["gallery"] = el)}
        />
        <DestinationMap
          mapUrl={map_embed_url}
          destinationName={name}
          sectionRef={(el) => (sectionsRef.current["map"] = el)}
        />
        <RelatedExperiencesSlider experienceSlugs={related_experiences} />
      </div>
    </>
  );
};

export default DestinationPage;
