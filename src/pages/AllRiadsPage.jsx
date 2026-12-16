import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { listingCopy } from "@/seo/metadata";
import {
  LayoutGrid, List, ChevronLeft, ChevronRight,
  Search, Sparkles, Compass,
} from "lucide-react";
import { useSiteReducedMotion as useReducedMotion } from '@/lib/useSiteReducedMotion';

import { Link, useLanguage } from "@/contexts/LanguageContext";
import { Button } from "@/components/ui/button";
import RiadCard from "@/components/RiadCard";
import RiadListItem from "@/components/RiadListItem";
import FilterDrawer from "@/components/FilterDrawer";
import ActiveCatalogueFilters from '@/components/ActiveCatalogueFilters';
import CatalogueFilterButton from '@/components/CatalogueFilterButton';
import { useLocation, useNavigate } from "react-router-dom";
import { useToast } from "@/components/ui/use-toast";
import { QueryParamProvider, useQueryParams, StringParam, NumberParam } from "use-query-params";
import { ReactRouter6Adapter } from 'use-query-params/adapters/react-router-6';
import { usePartnerHotels } from "@/lib/partnerHotelsApi";
import { usePartnerCatalogs } from "@/lib/partnerCatalogsApi";
import { getAvailableFilterOptions, mapPartnerHotelToRiad } from "@/lib/partnerHotelTransform";
import { mapDestinationsToHotelCities, useMghDestinations } from "@/lib/mghApi";
import { CATALOGUE_PAGE_SIZE, cataloguePageHref } from '@/lib/cataloguePagination';
import { activeCatalogueFilters, emptyCatalogueFilters, withoutCatalogueFilter } from '@/lib/catalogueFilters';

const normalize = (s = "") =>
  String(s ?? '').normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const matchFilter = (entries, value) => value ? entries.find((entry) =>
  String(entry.id) === value || entry.slug === value || normalize(entry.label) === normalize(value))?.id ?? null : null;
const splitFilter = (value) => (value || '').split(',').map((entry) => entry.trim()).filter(Boolean);

const pageControl = 'h-12 w-12 bg-gradient-to-br from-gray-100 to-gray-50 hover:from-gray-200 hover:to-gray-100 border border-gray-300 flex items-center justify-center transition-all shadow-sm hover:shadow-md active:scale-95';
function PageArrow({ href, label, icon: Icon }) {
  const content = <Icon className="w-5 h-5 text-gray-700" aria-hidden />;
  return href ? <Link to={href} aria-label={label} className={pageControl}>{content}</Link>
    : <button type="button" disabled aria-label={label} className={`${pageControl} opacity-50 cursor-not-allowed`}>{content}</button>;
}

const AllRiadsPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { t, currentLanguage, page: seoPage, site } = useLanguage();
  const preset = seoPage?.group.filters;
  const copy = preset ? listingCopy(seoPage, site) : null;
  const { toast } = useToast();

  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const searched = new URLSearchParams(location.search).get('search') || '';
  const [searchInput, setSearchInput] = useState(searched);
  const [search, setSearch] = useState(searched);
  const listStartRef = useRef(null);
  const hasPaginatedRef = useRef(false);
  const gridRef = useRef(null);
  const reduce = useReducedMotion();

  // Stable ordering across first HTML, hydration and subsequent pages.
  const shuffleSeedRef = useRef(201649);

  // Debounce search input (250ms) — avoids re-filtering on every keystroke
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const [query, setQuery] = useQueryParams({
    page: NumberParam,
    view: StringParam,
    city: StringParam,
    cities: StringParam,
    quartier: StringParam,
    neighborhood: StringParam,
    property_type: StringParam,
    amenities: StringParam,
    services: StringParam,
    rating: NumberParam,
    search: StringParam,
  });

  const page = Number.isSafeInteger(query.page) && query.page > 0 ? query.page : 1;
  const view = query.view === "list" ? "list" : "cards";

  const { data: hotelsData, isLoading: hotelsLoading, error: hotelsError } = usePartnerHotels();
  const loading = hotelsLoading;
  const { data: mghDestinations = [] } = useMghDestinations();
  const { data: partnerCatalogs } = usePartnerCatalogs();

  const riadsMap = useMemo(() => {
    // Deterministic pseudo-random hash (seed + id) so the order is stable
    // across re-renders within a session but random across sessions.
    const seed = shuffleSeedRef.current;
    const hash = (str) => {
      let h = seed >>> 0;
      const s = String(str);
      for (let i = 0; i < s.length; i++) {
        h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
      }
      return h;
    };

    const mapped = (hotelsData || []).map((hotel) => mapPartnerHotelToRiad(hotel, currentLanguage, partnerCatalogs));

    // Random display order (stable per session via seed)
    return mapped.sort((a, b) => hash(a.id) - hash(b.id));
  }, [hotelsData, currentLanguage, partnerCatalogs]);

  const filterOptions = useMemo(
    () => {
      const options = getAvailableFilterOptions(riadsMap);
      return {
        ...options,
        cities: mapDestinationsToHotelCities(mghDestinations, options.cities, currentLanguage),
      };
    },
    [riadsMap, mghDestinations, currentLanguage]
  );
  // Apply a shared URL on the very first render, not after an unfiltered
  // paint. Keeping facet state in the query also preserves it on reload and
  // language changes and makes removal update both the results and the URL.
  const filters = useMemo(() => ({
    city_id: matchFilter(filterOptions.cities, query.city || query.cities),
    neighborhood_id: matchFilter(filterOptions.neighborhoods, query.quartier || query.neighborhood),
    property_type_id: matchFilter(filterOptions.propertyTypes, query.property_type),
    amenity_ids: splitFilter(query.amenities),
    service_ids: splitFilter(query.services),
    rating: Number.isFinite(query.rating) && query.rating > 0 ? query.rating : null,
    ...preset,
  }), [filterOptions, query, preset]);
  // Initial loading state
  useEffect(() => {
    if (hotelsError) {
      toast({
        variant: "destructive",
        title: "Error loading riads",
        description: hotelsError.message || "Failed to load riads",
      });
    }
  }, [hotelsError, toast]);

  const selected = activeCatalogueFilters(filters, filterOptions, { search, locale: currentLanguage, t });
  const activeFiltersCount = selected.length;

  // Client-side filtering: all filters applied instantly on the full dataset
  const filtered = useMemo(() => {
    let list = [...riadsMap];
    if (!list.length) return [];

    if (search.trim()) {
      const q = normalize(search);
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
  }, [riadsMap, search, filters]);

  // Pagination
  const paged = useMemo(() => {
    const start = (page - 1) * CATALOGUE_PAGE_SIZE;
    return filtered.slice(start, start + CATALOGUE_PAGE_SIZE);
  }, [filtered, page]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / CATALOGUE_PAGE_SIZE));

  useEffect(() => {
    if (!loading && page > totalPages) setQuery({ page: undefined }, 'replaceIn');
  }, [totalPages, page, setQuery, loading]);

  useEffect(() => {
    if (!hasPaginatedRef.current) {
      hasPaginatedRef.current = true;
      return;
    }
    listStartRef.current?.scrollIntoView({ behavior: reduce ? "instant" : "smooth", block: "start" });
  }, [page]);

  // The catalogue is already visible at first paint. Cue view/page changes only.
  const previousView = useRef({ page, view });
  useEffect(() => {
    const changed = page !== previousView.current.page || view !== previousView.current.view;
    previousView.current = { page, view };
    if (!changed || reduce || loading || !gridRef.current?.animate) return;
    const animation = gridRef.current.animate([{ transform: 'translateY(8px)' }, { transform: 'none' }], {
      duration: 240, easing: 'cubic-bezier(.22,1,.36,1)',
    });
    return () => animation.cancel();
  }, [loading, page, view, reduce]);

  useEffect(() => {
    setSearchInput(searched);
    setSearch(searched);
  }, [searched]);

  const handleFiltersChange = useCallback(
    (next, clearSearch = false) => {
      const exitPreset = Object.keys(preset || {}).some((field) => next[field] !== preset[field]);
      const values = { page: undefined,
        city: !exitPreset && preset?.city_id ? undefined : next.city_id || undefined, cities: undefined,
        quartier: !exitPreset && preset?.neighborhood_id ? undefined : next.neighborhood_id || undefined, neighborhood: undefined,
        property_type: !exitPreset && preset?.property_type_id ? undefined : next.property_type_id || undefined,
        amenities: next.amenity_ids?.join(',') || undefined, services: next.service_ids?.join(',') || undefined,
        rating: next.rating || undefined, search: clearSearch ? undefined : searchInput.trim() || undefined,
      };
      if (clearSearch) {
        setSearchInput('');
        setSearch('');
      }
      if (exitPreset) {
        // A district/city route always carries its preset. To remove one of
        // those filters, reopen the main catalogue with only the remaining ones.
        const params = new URLSearchParams(location.search);
        for (const [key, value] of Object.entries(values)) {
          if (value == null) params.delete(key);
          else params.set(key, String(value));
        }
        navigate(`${site.href('/all-riads', currentLanguage)}${params.size ? `?${params}` : ''}`);
      } else setQuery(values, 'pushIn');
    },
    [setQuery, preset, searchInput, location.search, navigate, site, currentLanguage]
  );

  const clearFilters = useCallback(() => {
    handleFiltersChange(emptyCatalogueFilters(), true);
  }, [handleFiltersChange]);

  const removeFilter = (filter) => {
    if (filter.field === 'search') handleFiltersChange(filters, true);
    else handleFiltersChange(withoutCatalogueFilter(filters, filter));
  };

  return (
    <>
      <div className="bg-gradient-to-b from-white via-white to-gray-50 pt-32 section-padding content-wrapper">
        {/* ─── PREMIUM HEADER ─── */}
        <div
          className="relative mb-10 overflow-hidden rounded-[28px] border border-brand-ink/10 bg-gradient-to-br from-brand-beige/80 via-brand-beige/40 to-white p-7 md:p-10 shadow-[0_25px_70px_-30px_rgba(29,29,27,0.25)]"
        >
          {/* Decorative serif wordmark */}
          <span
            aria-hidden
            className="pointer-events-none absolute -top-8 -right-6 select-none font-display italic text-[clamp(7rem,16vw,13rem)] leading-none text-brand-action/[0.07] tracking-tight"
          >
            {t('propertiesWordmark')}
          </span>
          {/* Decorative hairline orbs */}
          <span aria-hidden className="pointer-events-none absolute -bottom-24 -left-20 w-72 h-72 rounded-full bg-brand-action/10 blur-3xl" />

          <div className="relative flex flex-col md:flex-row md:items-end justify-between gap-8">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-2 font-montserrat text-[0.65rem] font-semibold uppercase tracking-[0.36em] text-brand-action mb-5">
                <Compass className="w-3.5 h-3.5" />
                {t("certifiedCollection") || "Collection certifiée"}
              </p>
              <h1 className="font-display text-brand-ink text-[clamp(2.2rem,5vw,4.2rem)] leading-[1.02] tracking-tight font-medium">
                {copy?.[0] || t('allProperties')}
              </h1>
              <div className="mt-5 h-px w-16 bg-brand-action" />
              <p className="mt-5 font-montserrat text-brand-ink/70 text-base md:text-lg leading-relaxed">
                {copy?.[1] || t('exploreCertifiedProperties')}
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0 self-start md:self-end">
              <div className="inline-flex items-center rounded-full border border-brand-ink/15 bg-white/90 backdrop-blur-md p-1 shadow-[0_10px_30px_-15px_rgba(29,29,27,0.3)]">
                {["cards", "list"].map((viewOption) => {
                  const active = view === viewOption;
                  return (
                    <button
                      key={viewOption}
                      onClick={() => setQuery({ view: viewOption }, 'pushIn')}
                      className={`relative inline-flex items-center justify-center w-11 h-11 rounded-full transition-all duration-300 ${
                        active
                          ? "bg-brand-ink text-white shadow-[0_8px_24px_-8px_rgba(29,29,27,0.55)]"
                          : "text-brand-ink/55 hover:text-brand-action"
                      }`}
                      aria-label={viewOption}
                      aria-pressed={active}
                    >
                      {viewOption === "cards"
                        ? <LayoutGrid className="w-4 h-4" />
                        : <List className="w-4 h-4" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Search + Filter + Quick actions */}
        <div className="mb-10">
          <div className="flex flex-col lg:flex-row gap-3 mb-4">
            <div className="relative group flex-1">
              <div className="absolute inset-0 bg-gradient-to-r from-brand-action/20 to-brand-ink/20 blur-lg group-hover:blur-xl transition-all opacity-0 group-hover:opacity-100" />
              <div className="relative flex items-center bg-white border-2 border-gray-200 hover:border-brand-action/50 focus-within:border-brand-action transition-all shadow-lg hover:shadow-xl h-14">
                <Search className="w-5 h-5 text-gray-400 ml-4" />
                <input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={t("searchPlaceholder")}
                  aria-label={t("searchPlaceholder")}
                  type="search"
                  className="w-full h-full bg-transparent px-4 outline-none text-gray-800 placeholder:text-gray-400"
                />
              </div>
            </div>

            <CatalogueFilterButton count={activeFiltersCount} open={isFilterOpen} onOpen={() => setIsFilterOpen(true)} />
          </div>

          <ActiveCatalogueFilters selected={selected} onRemove={removeFilter} onReset={clearFilters} />

          <div className="mt-4 flex items-center justify-between px-1">
            <span className="text-sm font-semibold text-gray-600">
              {filtered.length}{" "}
              <span className="text-brand-action">{t("results")}</span>
              {activeFiltersCount > 0 && (
                <span className="ml-2 text-xs text-brand-ink/55 font-normal">
                  · {activeFiltersCount} {activeFiltersCount > 1 ? t("filtersActivePlural") : t("filtersActive")}
                </span>
              )}
            </span>
            {filtered.length > 0 && (
              <span className="text-xs text-gray-500">
                {t("page")} {page} {t("of")} {totalPages}
              </span>
            )}
          </div>
        </div>

        <div ref={listStartRef} className="scroll-mt-32" />

        {loading ? (
          <div className="flex items-center justify-center py-32">
            <div className="text-center">
              <div className="w-12 h-12 border-3 border-gray-200 border-t-brand-action mx-auto mb-4 animate-spin" />
              <p className="text-gray-600 font-medium">{t("loading")}</p>
            </div>
          </div>
        ) : paged.length === 0 ? (
          <div className="text-center py-20">
            <Sparkles className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-600 font-medium">{t("noResults")}</p>
            {activeFiltersCount > 0 && (
              <button onClick={clearFilters} className="mt-4 text-brand-action hover:underline text-sm font-semibold">
                {t("resetAll") || "Reset all filters"}
              </button>
            )}
          </div>
        ) : view === "cards" ? (
          <div ref={gridRef} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {paged.map((riad, index) => (
               <div key={riad.id} data-result-city={riad.city_id}>
                <RiadCard riad={riad} titleAs="h2" priority={index === 0 && selected.length === 0} />
              </div>
            ))}
          </div>
        ) : (
          <div ref={gridRef} className="space-y-5">
            {paged.map((riad) => (
               <div key={riad.id} data-result-city={riad.city_id}>
                <RiadListItem riad={riad} />
              </div>
            ))}
          </div>
        )}

        {totalPages > 1 && paged.length > 0 && (
          <div className="flex justify-center items-center gap-6 mt-16">
            <PageArrow href={page > 1 ? cataloguePageHref(location.pathname, location.search, page - 1) : undefined} label={t('previous')} icon={ChevronLeft} />

            <div className="flex items-center gap-3">
              <span className="text-sm font-bold text-gray-700">
                {t("page")} <span className="text-brand-action">{page}</span>
              </span>
              <span className="text-gray-400">/</span>
              <span className="text-sm font-bold text-gray-700">{totalPages}</span>
            </div>

            <PageArrow href={page < totalPages ? cataloguePageHref(location.pathname, location.search, page + 1) : undefined} label={t('next')} icon={ChevronRight} />
          </div>
        )}
      </div>

      <FilterDrawer
        open={isFilterOpen}
        onOpenChange={setIsFilterOpen}
        filters={filters}
        cities={filterOptions.cities}
        neighborhoods={filterOptions.neighborhoods}
        propertyTypes={filterOptions.propertyTypes}
        amenities={filterOptions.amenities}
        services={filterOptions.services}
        onFiltersChange={handleFiltersChange}
        onReset={clearFilters}
        resultCount={filtered.length}
        riadsMap={riadsMap}
        t={t}
      />
    </>
  );
};

export default function CatalogueRoute() {
  return <QueryParamProvider adapter={ReactRouter6Adapter}><AllRiadsPage /></QueryParamProvider>;
}
