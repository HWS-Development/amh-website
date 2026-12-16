import React, { Suspense, lazy, useEffect, useState, useMemo, useRef, useCallback } from "react";

import OptimizedImage from "@/components/ui/OptimizedImage";
import { Link } from "@/contexts/LanguageContext";
import {
  ArrowLeft, Star, MapPin, Check, Phone, Mail, Globe,
  ChevronRight, Sparkles, Wifi, Waves, Bath, Sun, Wind, Users,
  Utensils, Tv, Coffee, Car, Key, Thermometer, Heart, Baby,
  Accessibility, Dumbbell, ParkingCircle, BedDouble, Shirt, PawPrint,
  CigaretteOff, Snowflake, ConciergeBell, Plane, Lock,
  ChevronDown, BookOpen, ExternalLink, Pause, Play,
} from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";

import { useLanguage } from "@/contexts/LanguageContext";
import { getTelephoneHref, getTranslated } from "@/lib/utils";
import { trackRiadContactClick } from "@/lib/riadContactTracking";
import { localImageMetadata, localImageVariants, optimizeImageUrl } from "@/lib/imageUtils";
import { heroPortraitMedia } from '@/lib/criticalMedia';
import { useSiteReducedMotion } from '@/lib/useSiteReducedMotion';
import { idToLabel } from "@/lib/partnerHotelsApi";
import { withBookingLanguage } from '@/lib/simpleBooking';
import { trackBookingHandoff } from '@/lib/bookingTracking';
import { formatInternationalAddress, mapPartnerHotelToRiad } from "@/lib/partnerHotelTransform";
import GooglePlaceMap from "@/components/GooglePlaceMap";
import NotFoundPage from "@/pages/NotFoundPage";

const PHOTO_CONTROLS = {
  fr: ['Photo précédente', 'Photo suivante', 'Mettre le diaporama en pause', 'Reprendre le diaporama'],
  en: ['Previous photo', 'Next photo', 'Pause slideshow', 'Resume slideshow'],
  es: ['Foto anterior', 'Foto siguiente', 'Pausar la presentación', 'Reanudar la presentación'],
};
const SLIDE_INTERVAL = 5500;

const getAmenityIcon = (label = "") => {
  const text = label.toLowerCase();
  if (text.includes("wifi") || text.includes("wi-fi") || text.includes("internet")) return Wifi;
  if (text.includes("pool") || text.includes("piscine") || text.includes("swimming")) return Waves;
  if (text.includes("bath") || text.includes("bain") || text.includes("shower") || text.includes("douche")) return Bath;
  if (text.includes("terrace") || text.includes("terrasse") || text.includes("sun") || text.includes("solarium")) return Sun;
  if (text.includes("air") || text.includes("clim") || text.includes("conditioning")) return Snowflake;
  if (text.includes("chauffage") || text.includes("heating")) return Thermometer;
  if (text.includes("restaurant") || text.includes("breakfast") || text.includes("petit-déjeuner") || text.includes("dinner") || text.includes("food")) return Utensils;
  if (text.includes("coffee") || text.includes("café") || text.includes("tea") || text.includes("thé")) return Coffee;
  if (text.includes("tv") || text.includes("television") || text.includes("télé")) return Tv;
  if (text.includes("family") || text.includes("famille") || text.includes("group")) return Users;
  if (text.includes("baby") || text.includes("bébé") || text.includes("child") || text.includes("children")) return Baby;
  if (text.includes("parking") || text.includes("garage")) return ParkingCircle;
  if (text.includes("car") || text.includes("voiture") || text.includes("rental")) return Car;
  if (text.includes("airport") || text.includes("aéroport") || text.includes("transfer") || text.includes("shuttle")) return Plane;
  if (text.includes("spa") || text.includes("massage") || text.includes("wellness") || text.includes("bien-être")) return Heart;
  if (text.includes("gym") || text.includes("fitness") || text.includes("sport")) return Dumbbell;
  if (text.includes("room") || text.includes("bed") || text.includes("lit") || text.includes("suite")) return BedDouble;
  if (text.includes("laundry") || text.includes("linge") || text.includes("pressing")) return Shirt;
  if (text.includes("pet") || text.includes("animal")) return PawPrint;
  if (text.includes("non-smoking") || text.includes("non fumeur") || text.includes("smoking")) return CigaretteOff;
  if (text.includes("accessible") || text.includes("handicap") || text.includes("wheelchair")) return Accessibility;
  if (text.includes("safe") || text.includes("security") || text.includes("sécurité")) return Lock;
  if (text.includes("reception") || text.includes("concierge") || text.includes("front desk")) return ConciergeBell;
  if (text.includes("key") || text.includes("clé")) return Key;
  if (text.includes("view") || text.includes("vue")) return Sun;
  if (text.includes("wind") || text.includes("ventilation")) return Wind;
  return Check;
};

const normalizeExternalUrl = (url) => {
  if (!url) return null;
  return url.startsWith("http") ? url : `https://${url}`;
};

const normalizeMapText = (value = "") =>
  String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const buildGoogleMapsPlaceQuery = ({ hotelName, street, neighborhood, city, country, position }) => {
  const parts = [];
  const addPart = (value) => {
    const text = String(value || "").trim();
    if (!text) return;
    const normalized = normalizeMapText(text);
    if (parts.some((part) => normalizeMapText(part) === normalized)) return;
    parts.push(text);
  };

  addPart(hotelName);
  addPart(street || neighborhood);
  addPart(city);

  if (parts.length > 0) {
    addPart(country || "MA");
    return parts.join(", ");
  }

  return position ? `${position[0]},${position[1]}` : "";
};

const getHotelRouteId = (hotel) =>
  hotel?.id ||
  hotel?.hotel_id ||
  hotel?.hotelId ||
  hotel?.publicDetailKey ||
  null;

const photoSrcSet = (url, portrait = false) => localImageVariants(url)
  .filter(({ width }) => !portrait || width <= 768)
  .map(({ path, width }) => `${path} ${width}w`).join(', ') || undefined;

const avifSrcSet = (portrait) => portrait?.avif ? `${portrait.avif.src} ${portrait.avif.width}w` : undefined;

function setHeroPhoto(element, url, portrait) {
  const options = photoSrcSet(url);
  const mobile = element.previousElementSibling;
  const avif = mobile?.previousElementSibling;
  if (avif?.type === 'image/avif') {
    const source = portrait?.source === url ? avifSrcSet(portrait) : undefined;
    if (source) avif.srcset = source;
    else avif.removeAttribute('srcset');
  }
  const mobileSource = portrait?.source === url ? `${portrait.src} ${portrait.width}w` : photoSrcSet(url, true);
  if (mobile?.tagName === 'SOURCE') {
    if (mobileSource) mobile.srcset = mobileSource;
    else mobile.removeAttribute('srcset');
  }
  if (options) element.srcset = options;
  else element.removeAttribute('srcset');
  element.src = optimizeImageUrl(url);
}


const GalleryModal = lazy(() => import('@/components/RiadGallery.jsx'));

const StarRow = ({ count = 5, filled = 5 }) => (
  <div className="flex gap-0.5">
    {Array.from({ length: count }).map((_, i) => (
      <Star
        key={i}
        className="w-3 h-3"
        style={{
          color: i < filled ? "#bf673e" : "rgba(191,103,62,0.15)",
          fill: i < filled ? "#bf673e" : "none",
        }}
      />
    ))}
  </div>
);

const SectionEyebrow = ({ label }) => (
  <div className="flex items-center gap-3 mb-5">
    <span className="h-px w-6 bg-brand-action/60" />
    <span className="font-montserrat uppercase tracking-[0.35em] text-[0.55rem] text-brand-action font-semibold">
      {label}
    </span>
    <span className="h-px flex-1 bg-brand-action/10" />
  </div>
);

const normalizePartnerHotel = (hotel, language, catalogs) => {
  if (!hotel) return null;
  const mapped = mapPartnerHotelToRiad(hotel, language, catalogs);

  return {
    ...hotel,
    ...mapped,
    hotel_id: hotel.hotel_id || hotel.hotelId || null,
    org_id: hotel.org_id || hotel.orgId || null,
    city_id: mapped.city_id,
    neighborhood_id: mapped.neighborhood_id,
    property_type_id: mapped.property_type_id,
    amenity_ids: mapped.amenity_ids,
    service_ids: mapped.service_ids,
    main_image_url: mapped.main_image_url,
    image_urls: mapped.image_urls,
    rating_avg: mapped.rating_avg,
    reviews_count: mapped.reviews_count,
    extra_info: hotel.extra_info || hotel.extraInfo || null,
    phone_number: mapped.phone,
    email: hotel.email || null,
    website: hotel.website || null,
    beLink: mapped.simple_booking_link,
    whatsappNumber: mapped.whatsapp_number,
    simple_booking_link: mapped.simple_booking_link,
    source_created_at: hotel.source_created_at || hotel.sourceCreatedAt || null,
    country: mapped.country,
    city: mapped.city,
    neighborhood: mapped.neighborhood,
    propertyType: mapped.propertyType,
    street: mapped.street,
    latitude: hotel.latitude ?? hotel.lat ?? null,
    longitude: hotel.longitude ?? hotel.lng ?? hotel.lon ?? null,
  };
};

const RiadDetailPage = () => {
  const { t, currentLanguage, page, catalogs } = useLanguage();
  const source = page?.group.data;
  const riad = useMemo(() => normalizePartnerHotel(source, currentLanguage, catalogs), [source, currentLanguage, catalogs]);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [photoIdx, setPhotoIdx] = useState(0);
  const [rotationOff, setRotationOff] = useState(false);
  const [heroReady, setHeroReady] = useState(false);
  const reduce = useSiteReducedMotion();
  const [previous, next, pause, resume] = PHOTO_CONTROLS[currentLanguage];
  
  const imgLayerA = useRef(null);
  const imgLayerB = useRef(null);
  const activeLayer = useRef("A");
  const requestId = useRef(0);
  const requestedIndex = useRef(0);
  const transition = useRef(null);
  const progressBarRef = useRef(null);
  const carouselRef = useRef(null);
  const trackedRiadViewRef = useRef(null);

  const hotelName = riad ? getTranslated(riad.hotelName, currentLanguage) : "";
  const description = riad ? getTranslated(riad.description, currentLanguage) : "";
  const internationalAddress = formatInternationalAddress(riad);
  const city = riad?.city || "";
  const neighborhood = riad?.neighborhood || "";
  const propertyType = riad?.propertyType || (riad?.property_type_id ? idToLabel(riad.property_type_id) : "");
  const analyticsRiadId = riad ? getHotelRouteId(riad) : null;

  useEffect(() => {
    if (!analyticsRiadId || !hotelName || trackedRiadViewRef.current === analyticsRiadId) return;
    if (typeof window.gtag !== "function" || !window.hwsConsent?.allowed('analytics')) return;

    trackedRiadViewRef.current = analyticsRiadId;
    window.gtag("event", "view_item", {
      items: [{
        item_id: analyticsRiadId,
        item_name: hotelName,
        item_category: propertyType || "Riad",
        ...(city ? { item_category2: city } : {}),
      }],
    });
  }, [analyticsRiadId, hotelName, city, propertyType]);

  const images = useMemo(() => {
    if (!riad) return [];
    const availableImages = [
      ...(riad.main_image_url ? [riad.main_image_url] : []),
      ...(Array.isArray(riad.image_urls) ? riad.image_urls.filter((url) => url !== riad.main_image_url) : []),
    ];
    return availableImages;
  }, [riad]);
  const amenities = riad
    ? (riad.amenities || (riad.amenity_ids || []).map(idToLabel))
    : [];
  const services = riad
    ? (riad.services || (riad.service_ids || []).map(idToLabel))
    : [];
  const bookingConditions = riad
    ? (riad.bookingConditions || (riad.booking_condition_ids || []).map(idToLabel))
    : [];
  const position = riad && riad.latitude && riad.longitude ? [riad.latitude, riad.longitude] : null;
  const heroPortrait = source?.coverPortrait?.source === images[0] ? source?.coverPortrait : undefined;
  const ratingNum = riad ? (parseFloat(riad.rating_avg) || 0) : 0;
  const ratingFull = Math.round(ratingNum);
  const extraInfo = riad ? getTranslated(riad.extra_info, currentLanguage) : "";
  const extraInfoLines = extraInfo
    ? extraInfo.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
    : [];
  const mapPlaceQuery = buildGoogleMapsPlaceQuery({
    hotelName,
    street: riad?.street,
    neighborhood,
    city,
    country: riad?.country,
    position,
  });
  const mapAddressQuery = buildGoogleMapsPlaceQuery({
    street: riad?.street,
    neighborhood,
    city,
    country: riad?.country,
    position,
  });
  const encodedMapPlaceQuery = encodeURIComponent(mapPlaceQuery);
  const googleMapsSearchUrl = mapPlaceQuery
    ? `https://www.google.com/maps/search/?api=1&query=${encodedMapPlaceQuery}`
    : null;
  const googleMapsDirectionsUrl = mapPlaceQuery
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodedMapPlaceQuery}`
    : null;
  const locationLabel = internationalAddress || [neighborhood, city, riad?.country].filter(Boolean).join(", ");
  const displayAddress = locationLabel || mapPlaceQuery;

  const telephoneHref = getTelephoneHref(riad?.phone_number || riad?.phone);
  const phoneNumber = telephoneHref?.slice('tel:'.length) || null;
  const email = riad?.email || null;
  const website = riad?.website || null;
  const beLink = withBookingLanguage(riad?.beLink || riad?.simple_booking_link, currentLanguage);
  const whatsappNumber = riad?.whatsappNumber || null;

  const animateSlide = useCallback(async (newIdx, dir) => {
    const enterLayer = activeLayer.current === "A" ? imgLayerB : imgLayerA;
    const exitLayer = activeLayer.current === "A" ? imgLayerA : imgLayerB;
    if (!enterLayer.current || !exitLayer.current) return;
    const enter = enterLayer.current;
    const exit = exitLayer.current;
    const id = ++requestId.current;
    requestedIndex.current = newIdx;
    // Keep the current photograph in place until the selected one decodes.
    setHeroPhoto(enter, images[newIdx], heroPortrait);
    try { await enter.decode(); } catch {
      if (id === requestId.current) requestedIndex.current = photoIdx;
      return;
    }
    if (id !== requestId.current || !enter.isConnected) return;
    transition.current?.forEach((animation) => animation.cancel());
    enter.alt = `${hotelName} ${newIdx + 1}`;
    exit.alt = '';
    enter.style.opacity = '1';
    exit.style.opacity = '0';
    enter.style.zIndex = '1';
    exit.style.zIndex = '0';
    if (!reduce && enter.animate) {
      const options = { duration: 650, easing: 'cubic-bezier(.22,1,.36,1)' };
      transition.current = [
        enter.animate([{ opacity: 0, transform: `translateX(${dir * 24}px) scale(1.04)` }, { opacity: 1, transform: 'none' }], options),
        exit.animate([{ opacity: 1 }, { opacity: 0 }], options),
      ];
    }
    activeLayer.current = activeLayer.current === 'A' ? 'B' : 'A';
    setPhotoIdx(newIdx);
  }, [images, hotelName, photoIdx, reduce, heroPortrait]);

  useEffect(() => {
    if (imgLayerA.current?.complete && imgLayerA.current.naturalWidth > 0) setHeroReady(true);
    return () => {
      requestId.current++;
      transition.current?.forEach((animation) => animation.cancel());
    };
  }, []);

  useEffect(() => {
    const area = carouselRef.current;
    if (!heroReady || !area || images.length <= 1 || reduce || rotationOff || galleryOpen || navigator.connection?.saveData || !('IntersectionObserver' in window)) return;
    let timer;
    let progress;
    let onScreen = false;
    const sync = () => {
      clearTimeout(timer);
      progress?.cancel();
      if (!onScreen || document.visibilityState !== 'visible') return;
      progress = progressBarRef.current?.animate?.([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: SLIDE_INTERVAL, fill: 'forwards' });
      timer = setTimeout(() => animateSlide((photoIdx + 1) % images.length, 1), SLIDE_INTERVAL);
    };
    const observer = new IntersectionObserver(([entry]) => { onScreen = entry.intersectionRatio >= 0.5; sync(); }, { threshold: 0.5 });
    observer.observe(area);
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearTimeout(timer);
      progress?.cancel();
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [animateSlide, galleryOpen, heroReady, images.length, photoIdx, reduce, rotationOff]);

  const browse = (direction, index = (requestedIndex.current + direction + images.length) % images.length) => {
    setRotationOff(true);
    if (index !== photoIdx || index !== requestedIndex.current) animateSlide(index, direction);
  };

  const openGallery = (index) => {
    setActiveImageIndex(index);
    setGalleryOpen(true);
  };

  if (!riad) return <NotFoundPage />;

  return (
    <>
      {galleryOpen && <Suspense fallback={<div className="fixed inset-0 z-[9999] grid place-items-center bg-black text-white" role="status">{t('loading')}</div>}>
        <GalleryModal images={images} startIndex={activeImageIndex} onClose={() => setGalleryOpen(false)} />
      </Suspense>}

      <div className="relative bg-white font-montserrat min-h-screen overflow-hidden">

        <div ref={carouselRef} data-property-no-photo={images.length === 0 ? analyticsRiadId : undefined}
          className={`relative overflow-hidden bg-[#1d1d1b] ${images.length ? 'h-screen max-h-[700px] md:max-h-[800px]' : 'h-[370px] md:h-[410px]'}`}>
          {images.length > 0 && (
            <picture data-perf-property-hero className="contents">
              <source type="image/avif" media={heroPortraitMedia} srcSet={avifSrcSet(heroPortrait)} sizes="100vw" />
              <source media={heroPortraitMedia} srcSet={heroPortrait ? `${heroPortrait.src} ${heroPortrait.width}w` : photoSrcSet(images[0], true)} sizes="100vw" />
              <img
              ref={imgLayerA}
               className="absolute inset-0 w-full h-full object-cover"
              src={optimizeImageUrl(images[0])}
              srcSet={photoSrcSet(images[0])}
              sizes="100vw"
              width={localImageMetadata(images[0]).width}
              height={localImageMetadata(images[0]).height}
              alt={`${hotelName} 1`}
              loading="eager"
               fetchpriority="high"
               onLoad={() => setHeroReady(true)}
              />
            </picture>
          )}
          {images.length > 1 && (
            <picture className="contents">
              <source type="image/avif" media={heroPortraitMedia} sizes="100vw" />
              <source media={heroPortraitMedia} sizes="100vw" />
              <img
               ref={imgLayerB}
               data-media-deferred="property-carousel"
               className="absolute inset-0 w-full h-full object-cover"
              sizes="100vw"
              alt=""
               fetchpriority="low"
              decoding="async"
              style={{ opacity: 0 }}
              />
            </picture>
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-[#1d1d1b]/80 via-[#1d1d1b]/30 via-40% to-transparent pointer-events-none z-[2]" />

          <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/40 to-transparent pointer-events-none z-[2]" />

          <div className="absolute inset-6 border border-white/10 pointer-events-none z-[2]" />

          {/* Back link — inside hero overlay */}
          <div className="absolute top-8 left-8 z-20">
            <Link
              to="/all-riads"
              className="inline-flex items-center gap-2.5 text-white/50 hover:text-white transition-colors text-xs tracking-[0.15em] uppercase group font-montserrat"
            >
              <span className="w-8 h-px bg-white/30 group-hover:bg-white transition-colors duration-500" />
              <span className="transition-colors duration-500">{t("backToListings")}</span>
            </Link>
          </div>

          {/* Content remains visible from the first render. */}
          <div
            className="absolute bottom-24 md:bottom-32 left-8 md:left-14 right-8 md:right-14 z-10"
          >
            <div className="max-w-3xl">
              {propertyType && (
                <div className="flex items-center gap-3 mb-5">
                  <span className="h-px w-8 bg-brand-action" />
                  <span className="font-montserrat uppercase tracking-[0.45em] text-[0.6rem] text-brand-action font-semibold">
                    {propertyType}
                  </span>
                </div>
              )}
              <h1 className="font-montserrat font-bold uppercase text-white text-[clamp(1.8rem,3.5vw,3.2rem)] leading-[1.15] max-w-2xl tracking-[0.04em] [text-shadow:0_4px_30px_rgba(0,0,0,0.5)]">
                {hotelName}
              </h1>
              {locationLabel && (
                <div className="flex items-center gap-2 mt-5 text-white/50">
                  <MapPin className="w-3.5 h-3.5 text-brand-action" />
                  <span className="text-[0.7rem] uppercase tracking-[0.2em] font-medium">
                    {locationLabel}
                  </span>
                </div>
              )}
              {images.length === 0 && <p className="mt-3 text-sm text-white/75">{t('propertyPhotoNotProvided')}</p>}
            </div>
          </div>

          {/* Progress bar */}
          {images.length > 1 && (
            <div className="absolute bottom-8 md:bottom-12 left-8 md:left-14 right-8 md:right-14 flex items-center gap-4 text-white z-10">
              <span className="font-montserrat text-[0.65rem] tracking-[0.4em] text-brand-action font-medium">
                {photoIdx + 1}
              </span>
              <div className="flex-1 h-[1px] bg-white/15 relative overflow-hidden">
                <span
                  ref={progressBarRef}
                  style={{ transformOrigin: "left", transform: "scaleX(0)" }}
                  className="absolute inset-0 bg-gradient-to-r from-brand-action to-white/60"
                />
              </div>
              <span className="font-montserrat text-[0.65rem] tracking-[0.4em] text-white/60">
                {images.length}
              </span>
              <button type="button" aria-label={rotationOff ? resume : pause} disabled={reduce} onClick={() => setRotationOff((value) => !value)}
                className="absolute -right-2 bottom-4 grid h-11 w-11 place-items-center border border-white/10 bg-black/20 hover:bg-brand-action/80 disabled:invisible motion-reduce:invisible">
                {rotationOff ? <Play className="h-4 w-4" aria-hidden /> : <Pause className="h-4 w-4" aria-hidden />}
              </button>
            </div>
          )}

          {/* Navigation arrows */}
          {images.length > 1 && (
            <>
              <button
                 type="button" onClick={() => browse(-1)}
                 aria-label={previous}
                className="group absolute left-6 top-1/2 -translate-y-1/2 z-10 w-14 h-14 flex items-center justify-center bg-black/20 backdrop-blur-sm border border-white/10 text-white/70 hover:text-white hover:bg-brand-action/80 hover:border-brand-action transition-all duration-500"
              >
                <span className="text-2xl leading-none transition-transform duration-500 group-hover:-translate-x-0.5">&#8249;</span>
              </button>
              <button
                 type="button" onClick={() => browse(1)}
                 aria-label={next}
                className="group absolute right-6 top-1/2 -translate-y-1/2 z-10 w-14 h-14 flex items-center justify-center bg-black/20 backdrop-blur-sm border border-white/10 text-white/70 hover:text-white hover:bg-brand-action/80 hover:border-brand-action transition-all duration-500"
              >
                <span className="text-2xl leading-none transition-transform duration-500 group-hover:translate-x-0.5">&#8250;</span>
              </button>
            </>
          )}
        </div>

        {/* ── Main content ── */}
        <div className="max-w-[1440px] mx-auto px-6 md:px-12 lg:px-16 -mt-20 relative z-10 pb-16">

          <div className="grid lg:grid-cols-12 gap-10 lg:gap-16 items-start">

            {/* ── Empty left column spacer ── */}
            <div className="hidden lg:block lg:col-span-1" />

            {/* ── Info Card ── */}
            <div className="lg:col-span-5 relative pt-20 md:pt-24">
              <div className="bg-white border border-brand-ink/5 shadow-xl relative flex flex-col overflow-hidden">
                <div className="absolute top-4 left-4 w-4 h-4 border-t border-l border-brand-action/20 pointer-events-none z-10" />
                <div className="absolute top-4 right-4 w-4 h-4 border-t border-r border-brand-action/20 pointer-events-none z-10" />
                <div className="absolute bottom-4 left-4 w-4 h-4 border-b border-l border-brand-action/20 pointer-events-none z-10" />
                <div className="absolute bottom-4 right-4 w-4 h-4 border-b border-r border-brand-action/20 pointer-events-none z-10" />

                {/* Rating + Location */}
                <div className="px-8 md:px-10 pt-10 md:pt-12">
                  {riad.rating_avg && (
                    <div className="flex items-center gap-4 mb-4">
                      <StarRow count={5} filled={ratingFull} />
                      <span className="text-brand-ink/40 text-xs tracking-wide">
                        {riad.rating_avg} &middot; {riad.reviews_count} {t("reviews")}
                      </span>
                    </div>
                  )}
                </div>

                {/* Scrollable content */}
                <div className="relative flex-1 min-h-0 px-8 md:px-10 pb-4">
                  <div className="h-full overflow-y-auto max-h-[560px]">
                    {description && (
                      <p className="text-[0.85rem] text-brand-ink/60 leading-[1.9] mb-8 font-light">
                        {description}
                      </p>
                    )}

                    {amenities.length > 0 && (
                      <div className="mb-7">
                        <SectionEyebrow label={t("amenities")} />
                        <ul className="grid grid-cols-2 gap-x-5 gap-y-3 text-[0.8rem] text-brand-ink/70">
                          {amenities.map((a, i) => (
                            <li key={`${a}-${i}`} className="flex items-start gap-3">
                              <span className="mt-[6px] h-[4px] w-[4px] bg-brand-action shrink-0" />
                              <span>{a}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {services.length > 0 && (
                      <div className="mb-7">
                        <SectionEyebrow label={t("services")} />
                        <ul className="grid grid-cols-2 gap-x-5 gap-y-3 text-[0.8rem] text-brand-ink/70">
                          {services.map((s, i) => (
                            <li key={`${s}-${i}`} className="flex items-start gap-3">
                              <span className="mt-[6px] h-[4px] w-[4px] bg-brand-action shrink-0" />
                              <span>{s}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {bookingConditions.length > 0 && (
                      <div className="mb-7">
                        <SectionEyebrow label={t("bookingConditions") || "Booking Conditions"} />
                        <ul className="grid grid-cols-1 gap-y-3 text-[0.8rem] text-brand-ink/70">
                          {bookingConditions.map((condition, i) => (
                            <li key={`${condition}-${i}`} className="flex items-start gap-3">
                              <span className="mt-[6px] h-[4px] w-[4px] bg-brand-action shrink-0" />
                              <span>{condition}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {extraInfoLines.length > 0 && (
                      <div className="mb-7">
                        <SectionEyebrow label={t("practicalInformation") || "Practical Information"} />
                        <ul className="grid grid-cols-1 gap-y-3 text-[0.8rem] text-brand-ink/70">
                          {extraInfoLines.map((line, i) => (
                            <li key={`extra-${i}`} className="flex items-start gap-3">
                              <span className="mt-[6px] h-[4px] w-[4px] bg-brand-action shrink-0" />
                              <span>{line}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                  </div>
                </div>

                {/* Bottom: actions + read more */}
                <div className="shrink-0 px-8 md:px-10 pb-10 md:pb-12 pt-4">
                  <div className="flex flex-col gap-3">
                    {telephoneHref && (
                      <a
                        href={telephoneHref}
                        data-riad-contact="appeler"
                        onClick={(event) => trackRiadContactClick(event, 'appeler', hotelName)}
                        aria-label={`${t('callUs')} : ${phoneNumber}`}
                        className="group w-full min-h-[52px] bg-white border border-brand-ink/10 text-brand-ink/70 flex items-center justify-center gap-3 px-4 py-2 font-montserrat hover:bg-brand-action hover:text-white hover:border-brand-action focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-action focus-visible:ring-offset-2 transition-colors duration-300"
                      >
                        <Phone className="w-4 h-4 text-brand-action group-hover:text-white shrink-0 transition-colors duration-300" aria-hidden="true" />
                        <span className="flex flex-col items-center gap-1">
                          <span className="text-[0.65rem] font-semibold uppercase tracking-[0.2em]">{t('callUs')}</span>
                          <span className="text-xs tabular-nums tracking-wide">{phoneNumber}</span>
                        </span>
                      </a>
                    )}

                    {email && (
                      <a
                        href={`mailto:${email}`}
                        data-riad-contact="email"
                        onClick={(event) => trackRiadContactClick(event, 'email', hotelName)}
                        aria-label="Email"
                        className="w-full h-[52px] border border-brand-ink/10 text-brand-ink/40 flex items-center justify-center gap-3 hover:bg-brand-action hover:text-white hover:border-brand-action transition-all duration-400"
                      >
                        <Mail className="w-4 h-4 shrink-0" />
                        <span className="text-[0.65rem] font-semibold uppercase tracking-[0.2em] font-montserrat truncate">{email}</span>
                      </a>
                    )}

                    {website && (
                      <a
                        href={normalizeExternalUrl(website)}
                        data-riad-contact="site_riad"
                        onClick={(event) => trackRiadContactClick(event, 'site_riad', hotelName)}
                        target="_blank"
                        rel="noreferrer"
                        className="group w-full h-[52px] inline-flex items-center justify-center gap-3 px-6 bg-white border border-brand-ink/10 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-brand-ink/70 hover:text-brand-ink hover:border-brand-action/40 hover:bg-white transition-all duration-500 font-montserrat"
                      >
                           <Globe className="w-3.5 h-3.5 text-brand-action shrink-0 transition-transform group-hover:-translate-y-0.5" />
                        <span className="truncate">
                          {(() => { try { return new URL(normalizeExternalUrl(website)).hostname.replace(/^www\./, ''); } catch { return website; } })()}
                        </span>
                        <ExternalLink className="w-3 h-3 text-brand-ink/30 group-hover:text-brand-action transition-colors shrink-0" />
                      </a>
                    )}

                    {(beLink || website) && (
                      <a
                        href={beLink || normalizeExternalUrl(website)}
                        data-riad-contact="reserver"
                        onClick={(event) => {
                          trackRiadContactClick(event, 'reserver', hotelName);
                          if (beLink) trackBookingHandoff({ surface: 'property_booking', locale: currentLanguage, destination: riad?.city_id });
                        }}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group w-full h-[52px] inline-flex items-center justify-center gap-3 bg-brand-action text-white px-6 text-[0.65rem] font-semibold uppercase tracking-[0.2em] hover:bg-brand-ink transition-all duration-500 font-montserrat"
                      >
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{t("bookNow")}</span>
                        <span className="inline-block transition-transform duration-500 group-hover:translate-x-1 shrink-0" aria-hidden>&#8594;</span>
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* ── Gallery Thumb Strip — width-matched to info card ── */}
            <div className="hidden lg:block lg:col-span-1" />
            <div className="lg:col-span-5 pt-20 md:pt-24">
              {images.length > 1 && (
                <div data-thumb-strip>
                  <div className="flex items-center gap-3 mb-6">
                    <span className="h-px flex-1 bg-brand-ink/5" />
                    <span className="font-montserrat text-[0.5rem] uppercase tracking-[0.4em] text-brand-ink/20 font-semibold">
                      {t("gallery") || "Gallery"}
                    </span>
                    <span className="h-px flex-1 bg-brand-ink/5" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {images.slice(0, 6).map((src, i) => (
                      <button
                        key={`thumb-${i}`}
                        onClick={() => {
                          const dir = i > photoIdx ? 1 : -1;
                           browse(dir, i);
                        }}
                        aria-label={`Photo ${i + 1}`}
                        className={`relative group overflow-hidden transition-all duration-500 ${
                          photoIdx === i
                            ? "ring-2 ring-brand-action ring-offset-2 ring-offset-white scale-[1.02]"
                            : "hover:scale-[1.02]"
                        }`}
                      >
                        <div className="aspect-[4/3] overflow-hidden bg-brand-beige/40">
                          <OptimizedImage
                            src={src}
                            alt=""
                            sizes="(min-width: 1024px) 230px, 44vw"
                            fetchPriority="low"
                            className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-110"
                          />
                        </div>
                        {photoIdx === i && (
                          <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-brand-action shadow-sm" />
                        )}
                        <span className="absolute bottom-2 left-2 font-montserrat text-[0.5rem] font-bold text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]">
                          {i + 1}
                        </span>
                      </button>
                    ))}
                    {images.length > 6 && (
                      <button
                        type="button"
                        onClick={() => openGallery(0)}
                        aria-haspopup="dialog"
                        aria-label={`${t('gallery')} : +${images.length - 6}`}
                        className="relative aspect-[4/3] overflow-hidden bg-brand-ink group cursor-pointer transition-all duration-500 hover:scale-[1.02]"
                      >
                        <div className="absolute inset-0 bg-gradient-to-br from-brand-action/10 to-brand-ink/90 flex items-center justify-center">
                          <div className="text-center">
                            <BookOpen className="w-5 h-5 text-white/60 mx-auto mb-2" />
                            <span className="block font-montserrat text-[0.6rem] font-bold text-white/80 uppercase tracking-[0.2em]">
                              +{images.length - 6}
                            </span>
                          </div>
                        </div>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ═══════ Address + Map Section ═══════ */}
          {mapPlaceQuery && (
            <div className="amh-editorial-entry mt-24 md:mt-32 relative overflow-hidden">
              {/* Full-bleed warm background layer */}
              <div
                className="absolute inset-0 bg-gradient-to-b from-brand-beige/30 via-white to-brand-beige/20 -mx-6 md:-mx-12 lg:-mx-16"
              />

              <div className="relative">
                {/* Section header */}
                <div className="flex items-center gap-4 mb-10 md:mb-12">
                  <span className="h-px w-10 bg-brand-action" />
                  <span className="font-montserrat uppercase tracking-[0.4em] text-[0.5rem] text-brand-action font-semibold">
                    {t("location") || "Location"}
                  </span>
                  <span className="h-px flex-1 bg-brand-action/10" />
                </div>

                <div className="grid lg:grid-cols-12 gap-8 lg:gap-12">
                  {/* Address Card */}
                  <div className="lg:col-span-4" data-address-card>
                    <div className="bg-white border border-brand-ink/5 shadow-lg p-8 md:p-10 relative h-full flex flex-col">
                      <span className="absolute top-4 left-4 w-4 h-4 border-t border-l border-brand-action/20 pointer-events-none" />
                      <span className="absolute top-4 right-4 w-4 h-4 border-t border-r border-brand-action/20 pointer-events-none" />
                      <span className="absolute bottom-4 left-4 w-4 h-4 border-b border-l border-brand-action/20 pointer-events-none" />
                      <span className="absolute bottom-4 right-4 w-4 h-4 border-b border-r border-brand-action/20 pointer-events-none" />

                      <div className="flex flex-col gap-6 flex-1">
                        <div className="w-12 h-12 bg-brand-action/10 flex items-center justify-center">
                          <MapPin className="w-5 h-5 text-brand-action" />
                        </div>

                        <div className="flex-1">
                          <h3 className="font-montserrat text-[0.55rem] uppercase tracking-[0.3em] text-brand-ink/30 font-semibold mb-3">
                            {t("address") || "Address"}
                          </h3>
                          <p className="text-sm text-brand-ink/60 leading-relaxed font-montserrat">
                            {displayAddress}
                          </p>
                        </div>

                        {googleMapsDirectionsUrl && (
                          <a
                            href={googleMapsDirectionsUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 text-[0.6rem] uppercase tracking-[0.2em] text-brand-action hover:text-brand-ink font-semibold transition-all duration-400 group mt-auto"
                          >
                            <span>{t("directions") || "Get Directions"}</span>
                            <ChevronRight className="w-3 h-3 transition-transform duration-400 group-hover:translate-x-1" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Map */}
                  <div className="lg:col-span-8" data-map-container>
                    <div className="relative overflow-hidden shadow-xl bg-white">
                      <span className="absolute top-4 left-4 w-5 h-5 border-t border-l border-white/40 z-20 pointer-events-none" />
                      <span className="absolute top-4 right-4 w-5 h-5 border-t border-r border-white/40 z-20 pointer-events-none" />
                      <span className="absolute bottom-4 left-4 w-5 h-5 border-b border-l border-white/40 z-20 pointer-events-none" />
                      <span className="absolute bottom-4 right-4 w-5 h-5 border-b border-r border-white/40 z-20 pointer-events-none" />

                      <div className="flex items-center justify-between px-6 py-4 bg-white border-b border-brand-ink/5">
                        <div className="flex items-center gap-2.5">
                          <MapPin className="w-4 h-4 text-brand-action" />
                          <span className="text-sm font-semibold text-brand-ink font-montserrat tracking-wide">
                            {hotelName}
                          </span>
                        </div>
                        {googleMapsSearchUrl && (
                          <a
                            href={googleMapsSearchUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1.5 text-[0.55rem] uppercase tracking-[0.15em] text-brand-action hover:text-brand-action/70 font-semibold transition-all duration-400 group"
                          >
                            <Globe className="w-3 h-3" />
                            {t("googleMaps")}
                          </a>
                        )}
                      </div>
                      <div className="h-[400px] md:h-[500px] relative overflow-hidden">
                        <GooglePlaceMap
                          title={hotelName}
                          query={mapPlaceQuery}
                          fallbackQuery={mapAddressQuery}
                          position={position}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {whatsappNumber && (
        <a
          href={`https://wa.me/${whatsappNumber.replace(/[^0-9]/g, "")}`}
          target="_blank"
          rel="noreferrer"
          className="fixed bottom-24 right-6 z-40 w-14 h-14 flex items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg hover:bg-emerald-600 hover:scale-110 active:scale-95 transition-all duration-300"
          aria-label="WhatsApp"
        >
          <FaWhatsapp className="w-7 h-7" />
        </a>
      )}
    </>
  );
};

export default RiadDetailPage;
