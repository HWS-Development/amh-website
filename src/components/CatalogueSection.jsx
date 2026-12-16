import React, { useDeferredValue, useEffect, useState, useMemo, useCallback, useRef } from "react";
import { Loader2, Search } from "lucide-react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePartnerHotels } from "@/lib/partnerHotelsApi";
import { usePartnerCatalogs } from "@/lib/partnerCatalogsApi";
import { getAvailableFilterOptions, mapPartnerHotelToRiad } from "@/lib/partnerHotelTransform";
import RiadCard from "@/components/RiadCard";
import SectionHeader from "@/components/ui/SectionHeader";
import FilterDrawer from "@/components/FilterDrawer";
import ActiveCatalogueFilters from '@/components/ActiveCatalogueFilters';
import { activeCatalogueFilters, emptyCatalogueFilters, withoutCatalogueFilter } from '@/lib/catalogueFilters';
import useEmblaCarousel from "embla-carousel-react";
import { gsapEase, duration, stagger } from "@/lib/motion";
import { useSiteReducedMotion } from '@/lib/useSiteReducedMotion';
import CarouselArrows from '@/components/CarouselArrows';
import CatalogueFilterButton from '@/components/CatalogueFilterButton';

gsap.registerPlugin(ScrollTrigger);

const shuffleArray = (array) => {
  const shuffled = [...array];
  let seed = 27_493;
  for (let i = shuffled.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
};

const CityCarousel = ({ cityName, riads, index, totalCities }) => {
  const containerRef = useRef(null);
  const reduce = useSiteReducedMotion();
  const [emblaRef, emblaApi] = useEmblaCarousel({
    align: "start",
    loop: false,
    slidesToScroll: 1,
    containScroll: "trimSnaps",
  });
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);
  const [visibleCount, setVisibleCount] = useState(6);
  const visibleRiads = riads.slice(0, visibleCount);

  const onSelect = useCallback(() => {
    if (!emblaApi) return;
    setCanScrollPrev(emblaApi.canScrollPrev());
    setCanScrollNext(emblaApi.canScrollNext() || visibleCount < riads.length);
    if (visibleCount < riads.length && emblaApi.slidesInView().some((index) => index >= visibleCount - 2)) {
      setVisibleCount((count) => Math.max(count, visibleCount + 6));
    }
  }, [emblaApi, riads.length, visibleCount]);

  useEffect(() => {
    if (!emblaApi) return;
    onSelect();
    emblaApi.on("select", onSelect);
    emblaApi.on("reInit", onSelect);
    emblaApi.on("slidesInView", onSelect);
    return () => {
      emblaApi.off("select", onSelect);
      emblaApi.off("reInit", onSelect);
      emblaApi.off("slidesInView", onSelect);
    };
  }, [emblaApi, onSelect]);

  useEffect(() => {
    if (!riads.length || !containerRef.current || reduce) return;
    const ctx = gsap.context(() => {
      gsap.from(".city-heading-row > *", {
        y: 20, duration: duration.slow, stagger: stagger.tight,
        ease: gsapEase.editorial,
        scrollTrigger: { trigger: containerRef.current, start: "top 82%", once: true },
      });
      gsap.from(".carousel-slide", {
        // Keep the listing readable at #discover and if scroll activation fails.
        y: 32, duration: duration.slow, stagger: stagger.tight,
        ease: gsapEase.editorial,
        scrollTrigger: { trigger: containerRef.current, start: "top 82%", once: true },
      });
    }, containerRef);
    return () => ctx.revert();
  }, [riads, reduce]);

  return (
    <div ref={containerRef} data-city-carousel className="mb-20 last:mb-0">
      <div className="city-heading-row flex items-end justify-between flex-wrap gap-4 mb-10">
        <div className="flex items-baseline gap-5">
          <span className="font-display italic text-brand-action text-[1.5rem] md:text-[1.75rem] leading-none font-medium">
            {index + 1}
            <span className="text-brand-ink/30 ml-1.5 not-italic">/{totalCities}</span>
          </span>
          <h2 className="font-display text-brand-ink text-[clamp(2rem,4.5vw,3.5rem)] leading-[1] tracking-tight font-medium">
            {cityName}
          </h2>
        </div>
        <span className="hidden md:inline-flex items-center gap-3 text-brand-ink/55 font-montserrat text-[0.65rem] uppercase tracking-[0.32em]">
          <span className="h-px w-10 bg-brand-ink/25" />
          {riads.length} {riads.length > 1 ? "maisons" : "maison"}
        </span>
      </div>

      <div className="amh-city-carousel relative">
        <CarouselArrows
          onPrevious={canScrollPrev ? () => emblaApi?.scrollPrev(reduce) : undefined}
          onNext={canScrollNext ? () => {
            if (emblaApi?.canScrollNext()) emblaApi.scrollNext(reduce);
            else if (visibleCount < riads.length) setVisibleCount((count) => count + 6);
          } : undefined} />

        <div ref={emblaRef} data-carousel-viewport className="overflow-hidden">
          <div className="amh-city-carousel-track flex gap-4 md:gap-0 md:-ml-6 [touch-action:pan-y_pinch-zoom]">
            {visibleRiads.map((riad) => (
              <div
                key={riad.id}
                className="carousel-slide min-w-0 shrink-0 grow-0 basis-full md:basis-1/2 lg:basis-1/3 md:pl-6"
              >
                <RiadCard riad={riad} imageSizes="(min-width: 1600px) 500px, (min-width: 1024px) 31vw, (min-width: 768px) and (max-height: 520px) and (pointer: coarse) and (orientation: landscape) 536px, (min-width: 768px) 46vw, calc(100vw - 40px)" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default function CatalogueSection() {
  const { t, currentLanguage } = useLanguage();
  const { data: hotelsData, isLoading } = usePartnerHotels();
  const { data: partnerCatalogs } = usePartnerCatalogs();

  const [filters, setFilters] = useState(emptyCatalogueFilters);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);

  const loading = isLoading;

  const riadsMap = useMemo(() => {
    return (hotelsData || []).map((hotel) => mapPartnerHotelToRiad(hotel, currentLanguage, partnerCatalogs));
  }, [hotelsData, currentLanguage, partnerCatalogs]);

  const filterOptions = useMemo(
    () => getAvailableFilterOptions(riadsMap),
    [riadsMap]
  );

  const normalize = (s = "") =>
    s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

  // Client-side filtering (same business logic as AllRiadsPage)
  const filtered = useMemo(() => {
    let list = [...riadsMap];
    if (!list.length) return [];

    if (deferredSearch.trim()) {
      const q = normalize(deferredSearch);
      list = list.filter(
        (r) =>
          normalize(r.hotelName).includes(q) ||
          normalize(r.city).includes(q) ||
          normalize(r.neighborhood).includes(q)
      );
    }
    if (filters.city_id) {
      list = list.filter((r) => String(r.city_id) === String(filters.city_id));
    }
    if (filters.neighborhood_id) {
      list = list.filter((r) => String(r.neighborhood_id) === String(filters.neighborhood_id));
    }
    if (filters.property_type_id) {
      list = list.filter((r) => String(r.property_type_id) === String(filters.property_type_id));
    }
    if (filters.amenity_ids?.length > 0) {
      list = list.filter((r) =>
        filters.amenity_ids.every((aid) => (r.amenity_ids || []).includes(aid))
      );
    }
    if (filters.service_ids?.length > 0) {
      list = list.filter((r) =>
        filters.service_ids.every((sid) => (r.service_ids || []).includes(sid))
      );
    }
    if (filters.rating) {
      list = list.filter((r) => (r.rating_avg || 0) >= filters.rating);
    }
    return list;
  }, [riadsMap, deferredSearch, filters]);

  // Group filtered results by city for carousel display
  const groupedByCity = useMemo(() => {
    const groups = {};
    filtered.forEach((r) => {
      if (!r.city_id) return;
      if (!groups[r.city_id]) groups[r.city_id] = [];
      groups[r.city_id].push(r);
    });
    Object.keys(groups).forEach((key) => { groups[key] = shuffleArray(groups[key]); });
    return groups;
  }, [filtered]);

  const selected = activeCatalogueFilters(filters, filterOptions, { search: deferredSearch, locale: currentLanguage, t });
  const activeFiltersCount = selected.length;

  const visibleCities = filterOptions.cities
    .map((city) => ({ slug: city.id, name: city.label, riads: groupedByCity[city.id] || [] }))
    .filter((c) => c.riads.length > 0);

  const totalCount = filtered.length;

  const clearFilters = useCallback(() => {
    setFilters(emptyCatalogueFilters());
    setSearch("");
  }, []);

  const removeFilter = (filter) => {
    if (filter.field === 'search') setSearch('');
    else setFilters((prev) => withoutCatalogueFilter(prev, filter));
  };

  if (loading) {
    return (
      <section className="section-padding bg-white">
        <div className="content-wrapper flex justify-center items-center h-64">
          <Loader2 className="w-8 h-8 text-brand-action animate-spin" />
        </div>
      </section>
    );
  }

  return (
    <section className="section-padding bg-brand-beige relative overflow-hidden">
      <div className="section-divider" aria-hidden />
      <div className="content-wrapper-wide relative">
        <SectionHeader
          eyebrow={t("catalogueEyebrow") || "Our collection"}
          title={t("catalogueTitle") || "Riads & Maisons d\u2019h\u00f4tes"}
          subtitle={t("catalogueSubtitle") || ""}
        />

        {/* Filter bar — same design as AllRiadsPage */}
        <div className="mb-12 max-w-5xl mx-auto">
          <div className="flex flex-col lg:flex-row gap-3">
            <div className="relative group flex-1">
              <div className="absolute inset-0 bg-gradient-to-r from-brand-action/20 to-brand-ink/20 blur-lg group-hover:blur-xl transition-all opacity-0 group-hover:opacity-100" />
              <div className="relative flex items-center bg-white border-2 border-gray-200 hover:border-brand-action/50 focus-within:border-brand-action transition-all shadow-lg hover:shadow-xl h-14">
                <Search className="w-5 h-5 text-gray-400 ml-4" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("searchPlaceholder")}
                  className="w-full h-full bg-transparent px-4 outline-none text-gray-800 placeholder:text-gray-400"
                />
              </div>
            </div>

            <CatalogueFilterButton count={activeFiltersCount} open={isFilterOpen} onOpen={() => setIsFilterOpen(true)} />
          </div>

          <ActiveCatalogueFilters selected={selected} onRemove={removeFilter} onReset={clearFilters} />

          <div className="mt-4 flex items-center justify-between px-1">
            <span className="text-sm font-semibold text-gray-600">
              {totalCount}{" "}
              <span className="text-brand-action">{t("propertiesAvailable")}</span>
              {activeFiltersCount > 0 && (
                <span className="ml-2 text-xs text-brand-ink/55 font-normal">
                  · {activeFiltersCount} {activeFiltersCount > 1 ? t("filtersActivePlural") : t("filtersActive")}
                </span>
              )}
            </span>
          </div>
        </div>

        {visibleCities.length === 0 ? (
          <div className="text-center py-20">
            <p className="font-montserrat text-sm text-brand-ink/50">{t("noResults")}</p>
            {activeFiltersCount > 0 && (
              <button onClick={clearFilters} className="mt-4 text-brand-action hover:underline text-sm font-semibold">{t("resetAll") || "Reset all filters"}</button>
            )}
          </div>
        ) : (
          visibleCities.map((c, i) => {
            const cityName = c.name || c.riads[0]?.city;
            return (
              <CityCarousel key={c.slug} cityName={cityName} riads={c.riads} index={i} totalCities={visibleCities.length} />
            );
          })
        )}
      </div>

      <FilterDrawer
        open={isFilterOpen}
        onOpenChange={setIsFilterOpen}
        filters={filters}
        neighborhoods={filterOptions.neighborhoods}
        cities={filterOptions.cities}
        propertyTypes={filterOptions.propertyTypes}
        amenities={filterOptions.amenities}
        services={filterOptions.services}
        onFiltersChange={(next) => { setFilters(next); }}
        onReset={clearFilters}
        resultCount={totalCount}
        riadsMap={riadsMap}
        t={t}
      />
    </section>
  );
}
