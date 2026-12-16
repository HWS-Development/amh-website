import React, { useRef, useState, useEffect, useMemo } from "react";

import { Link, useLanguage } from "@/contexts/LanguageContext";
import BookingStrip from "@/components/BookingStrip";
import { useMghDestinations } from "@/lib/mghApi";
import { getTranslated } from "@/lib/utils";
import { homeHeroImages, heroPortraitMedia, responsiveSources } from "@/lib/criticalMedia";
import { useSiteReducedMotion } from "@/lib/useSiteReducedMotion";
import { protectBookingBadgeSpace } from '@/lib/bookingBadge';

/* ═══════════════════════════════════════════════════════════ HERO ══════ */
const HeroSection = () => {
  const { t, currentLanguage } = useLanguage();
  const { data: destinations = [] } = useMghDestinations();

  const sectionRef  = useRef(null);
  const bookingFields = useRef(null);
  const [frames, setFrames] = useState({ active: 0, previous: null, pending: null });
  const [paused, setPaused] = useState(false);
  const [rotationOff, setRotationOff] = useState(false);
  const reduce = useSiteReducedMotion();
  // Keep first-screen booking controls clear without moving the badge out of
  // its dedicated dock unnecessarily.
  useEffect(() => protectBookingBadgeSpace(bookingFields.current, { clearance: 16 }), []);

  const slides = useMemo(() => destinations
    .filter((destination) => destination.hero_image_urls?.[0])
    .map((destination) => ({
      key: destination.slug,
      image: destination.hero_image_urls[0],
      title: getTranslated(destination.subtitle_tr ?? destination.subtitle, currentLanguage),
      dest: getTranslated(destination.name_tr ?? destination.name, currentLanguage),
    })), [destinations, currentLanguage]);

  const activeIdx = frames.active;
  const current = slides[activeIdx] || slides[0];
  const requestFrame = (index) => setFrames((frame) => index === frame.active ? frame : { ...frame, pending: index });

  useEffect(() => {
    if (frames.previous === null) return;
    const timer = setTimeout(() => setFrames((frame) => ({ ...frame, previous: null })), reduce ? 0 : 1120);
    return () => clearTimeout(timer);
  }, [frames.previous, reduce]);

  useEffect(() => {
    const area = sectionRef.current;
    if (rotationOff || paused || reduce || navigator.connection?.saveData || slides.length < 2 || frames.pending !== null) return;
    // Keep later slides out of the critical waterfall and pause out of view.
    const timer = setTimeout(() => {
      if (document.visibilityState === 'visible' && area?.getBoundingClientRect().bottom > 0) requestFrame((activeIdx + 1) % slides.length);
    }, 6200);
    return () => clearTimeout(timer);
  }, [activeIdx, slides.length, reduce, paused, rotationOff, frames.pending]);

  return (
    <section
      ref={sectionRef}
      className="amh-home-hero relative w-full overflow-hidden"
      onPointerEnter={(event) => { if (event.pointerType === 'mouse') setPaused(true); }}
      onPointerLeave={() => setPaused(false)}
      style={{
        background: "#0a0804",
        fontFamily: "'Montserrat', sans-serif",
      }}
    >
      {/* ════════════ FULL-BLEED MAIN IMAGE ═════════════════════════════ */}
      <div className="absolute inset-0">
        {[...new Set([frames.previous, activeIdx, frames.pending])].filter((index) => index !== null && slides[index]).map((index) => {
          const slide = slides[index];
          const variants = homeHeroImages(slide.key);
          const fallback = variants?.desktop.at(-1);
          const first = index === 0 && activeIdx === 0;
          return <picture key={slide.key} className={`hero-photo-layer ${index === activeIdx ? 'is-active' : ''}`} aria-hidden={index !== activeIdx || undefined}>
            {variants?.avif?.length > 0 && <source type="image/avif" media={heroPortraitMedia} srcSet={responsiveSources(variants.avif)} sizes="100vw" />}
            {variants?.mobile.length > 0 && <source media={heroPortraitMedia} srcSet={responsiveSources(variants.mobile)} sizes="100vw" />}
            <img
              src={fallback?.src || slide.image}
              srcSet={variants && responsiveSources(variants.desktop) || undefined}
              sizes="100vw"
              width={fallback?.width}
              height={fallback?.height}
              alt={index === activeIdx ? slide.dest : ''}
              className={`absolute inset-0 w-full h-full object-cover ${index === activeIdx ? 'hero-kenburns' : ''}`}
              style={{ filter: 'contrast(1.2) brightness(1.0) saturate(1.05)' }}
              draggable={false}
              loading="eager"
              fetchpriority={first ? 'high' : 'low'}
               decoding={first ? undefined : 'async'}
              onLoad={() => setFrames((frame) => frame.pending === index ? { active: index, previous: frame.active, pending: null } : frame)}
              onError={() => setFrames((frame) => frame.pending === index ? { ...frame, pending: null } : frame)}
            />
          </picture>;
        })}

        {/* Subtle dark overlays for readability */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ background: "linear-gradient(180deg, rgba(10,8,4,0.25) 0%, rgba(10,8,4,0.05) 35%, rgba(10,8,4,0.18) 100%)", zIndex: 2 }}
        />
        <div
          className="absolute inset-x-0 bottom-0 pointer-events-none"
          style={{ height: "48%", background: "linear-gradient(to top, rgba(10,8,4,0.42) 0%, transparent 100%)", zIndex: 3 }}
        />
      </div>

      {/* ════════════ GOLDEN CORNER ACCENTS ══════════════════════════════ */}
      {[
        { style: { top: 0, left: 0, borderTop: "1px solid rgba(196,128,74,0.45)", borderLeft: "1px solid rgba(196,128,74,0.45)" } },
        { style: { bottom: 0, right: 0, borderBottom: "1px solid rgba(196,128,74,0.2)", borderRight: "1px solid rgba(196,128,74,0.2)" } },
      ].map((c, i) => (
        <div
          key={i}
          className="absolute pointer-events-none"
          style={{ width: 52, height: 52, zIndex: 10, ...c.style }}
        />
      ))}

      {/* ════════════ CONTENT LAYER ══════════════════════════════════════ */}
      <div className="relative z-10 h-full flex flex-col hero-content">

        {/* ── Top bar ── */}
        <div className="hero-topline hidden items-center justify-end md:flex">
          <nav className="flex items-center gap-6">
            {[[t('allProperties'), '/all-riads'], [t('destinations'), '/destinations'], [t('experiences'), '/experiences']].map(([label, to]) => (
              <Link to={to}
                key={label}
                className="transition-colors duration-300"
                style={{ fontSize: 10, letterSpacing: "0.24em", textTransform: "uppercase", color: "rgba(245,237,224,0.55)", background: "none", border: "none", cursor: "pointer" }}
                onMouseEnter={(e) => (e.target.style.color = "#f5ede0")}
                onMouseLeave={(e) => (e.target.style.color = "rgba(245,237,224,0.55)")}
              >
                {label}
              </Link>
            ))}
            <Link to="/contact"
              style={{
                fontSize: 10, letterSpacing: "0.2em", textTransform: "uppercase",
                color: "#c4804a", border: "0.5px solid rgba(196,128,74,0.5)",
                padding: "7px 18px", background: "none", cursor: "pointer",
                transition: "all 0.3s",
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(196,128,74,0.1)"; e.currentTarget.style.borderColor = "#c4804a"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "none"; e.currentTarget.style.borderColor = "rgba(196,128,74,0.5)"; }}
            >
              {t('contact')}
            </Link>
          </nav>
        </div>

        {/* ── CENTERED Headline ── */}
        <div className="hero-copy flex-1 flex items-center justify-center text-center">
          <div style={{ width: "100%", maxWidth: "100%" }}>
            {/* Eyebrow — brand-action pill */}
            <div className="hero-eyebrow-row flex justify-center">
              <span
                style={{
                  display: "inline-block",
                  background: "#bf673e",
                  color: "#fff",
                  fontFamily: "'Montserrat', sans-serif",
                  fontWeight: 700,
                  fontSize: 9.5,
                  letterSpacing: "0.38em",
                  textTransform: "uppercase",
                  padding: "5px 16px",
                  lineHeight: 1.4,
                }}
              >
                {t("heroEyebrow") || "Royaume du Maroc"}
              </span>
            </div>

            {/* Keep the same headline and let it wrap before it can clip. */}
            <h1
              className="hero-title"
              style={{
                fontFamily: "'Montserrat', sans-serif",
                fontWeight: 800,
                fontSize: "clamp(20px, 3.4vw, 44px)",
                lineHeight: 1.1,
                letterSpacing: "0.012em",
                textTransform: "uppercase",
                color: "#fff",
                margin: 0,
                textShadow: "0 2px 22px rgba(0,0,0,0.45)",
              }}
            >
              {t("heroTitle")}
            </h1>

            {/* Fixed subtitle — no background box */}
            <div className="hero-description-row flex justify-center">
              <p
                className="hero-subtitle"
                style={{
                  display: "inline-block",
                  background: "transparent",
                  color: "#fff",
                  fontFamily: "'Montserrat', sans-serif",
                  fontWeight: 600,
                  fontSize: "clamp(11px, 1.05vw, 14px)",
                  letterSpacing: "0.025em",
                  lineHeight: 1.4,
                  margin: 0,
                  textShadow: "0 2px 12px rgba(0,0,0,0.6)",
                }}
              >
                {t("heroSubtitle")}
              </p>
            </div>
          </div>
        </div>

        {/* ── Bottom-left: experience + slide indicators (padded to clear FAB + booking strip) ── */}
        <div className="hero-bottom">

          {/* ── EXPERIENCE block (bottom-left, above progress) — desktop only ── */}
          <div className="hidden md:block" style={{ marginBottom: 10, maxWidth: 620 }}>
              <div
                key={activeIdx}
                className="relative inline-flex items-center gap-3"
              >
                <span
                  aria-hidden
                  style={{ width: 32, height: 2, background: "#c4804a", flexShrink: 0 }}
                />
                <div className="flex flex-col leading-tight">
                  <span
                    style={{
                      fontSize: 10,
                      letterSpacing: "0.4em",
                      textTransform: "uppercase",
                      color: "#c4804a",
                      fontWeight: 800,
                      marginBottom: 6,
                      textShadow: "0 1px 10px rgba(0,0,0,0.5)",
                    }}
                  >
                    {t("destination")} · {current?.dest}
                  </span>
                  <span
                    style={{
                      fontFamily: "'Montserrat', sans-serif",
                      fontWeight: 700,
                      fontSize: 20,
                      lineHeight: 1.25,
                      color: "#f5ede0",
                      letterSpacing: "0.005em",
                      textShadow: "0 1px 14px rgba(0,0,0,0.55)",
                    }}
                  >
                    {current?.title}
                  </span>
                </div>
              </div>
          </div>

          {/* Slide indicators + counter */}
          {slides.length > 0 && <div className="hero-slides flex items-center gap-2">
            {slides.map((s, i) => (
              <button type="button"
                key={s.key}
                className="hero-photo-switch"
                style={{ '--indicator-color': i === activeIdx ? '#c4804a' : 'rgba(245,237,224,0.45)' }}
                onClick={() => { setRotationOff(true); requestFrame(i); }}
                aria-label={`${t('destination')} : ${s.dest}`}
                aria-pressed={i === activeIdx}
              />
            ))}
            <span style={{ marginLeft: 10, fontSize: 9, letterSpacing: "0.3em", color: "rgba(245,237,224,0.4)" }}>
              <strong style={{ color: "#c4804a" }}>{activeIdx + 1}</strong> / {slides.length}
            </span>
          </div>}
        </div>
      </div>

      {/* ════════════ FULL-WIDTH BOOKING STRIP + DISCOVER MORE ═════════ */}
      <div className="hero-booking absolute inset-x-0 bottom-0 z-20">
        <div className="amh-booking-band px-5 sm:px-8 md:px-14 lg:px-20 py-7 sm:py-8 md:py-10 lg:py-12 bg-gradient-to-t from-black/60 via-black/35 to-transparent backdrop-blur-[2px]">
          <div className="max-w-7xl w-full mx-auto">
            <div ref={bookingFields} className="hero-booking-fields"><BookingStrip /></div>

            {/* Discover-more indicator — just below the booking bar */}
            <div className="hero-discover-dock">
            <a
              href="#discover"
              onClick={(e) => {
                e.preventDefault();
                const next = document.getElementById('discover');
                if (next?.scrollIntoView) next.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
              }}
              className="hero-discover mt-6 md:mt-8 flex flex-col items-center justify-center gap-2 text-white/85 hover:text-white transition-colors group"
              aria-label={t("discoverMore") || "Discover more"}
            >
              <span className="font-montserrat text-[0.6rem] sm:text-[0.68rem] md:text-[0.72rem] uppercase tracking-[0.3em] sm:tracking-[0.32em] font-semibold">
                {t("discoverMore") || "Discover more"}
              </span>
              <svg
                width="36"
                height="20"
                viewBox="0 0 36 20"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="hero-discover-zig"
                aria-hidden
              >
                <polyline
                  points="2,4 9,11 18,4 27,11 34,4"
                  stroke="#c4804a"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
                <polyline
                  points="6,12 18,18 30,12"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                  opacity="0.7"
                />
              </svg>
            </a>
            </div>
          </div>
        </div>
      </div>

      {/* ════════════ SCROLL HINT (legacy desktop side cue, kept hidden — new "Discover more" CTA below booking strip replaces it) ════ */}
      <div
        className="hero-scroll-hint absolute left-8 bottom-5 hidden items-center gap-2 pointer-events-none"
        style={{ zIndex: 20 }}
      >
        <div
          style={{
            width: 1, height: 32,
            background: "linear-gradient(to bottom, #c4804a, transparent)",
            animation: "hero-scroll-pulse 2.6s ease-in-out 2s infinite",
          }}
        />
        <span style={{ fontSize: 8, letterSpacing: "0.32em", textTransform: "uppercase", color: "rgba(245,237,224,0.38)" }}>
          {t("scrollToDiscover")}
        </span>
      </div>

      {/* ════════════ GLOBAL KEYFRAMES ══════════════════════════════════ */}
      <style dangerouslySetInnerHTML={{ __html: `
        .amh-home-hero { height: min(100svh, 920px); min-height: 640px; }
        .hero-content { padding-inline: 32px; }
        .hero-topline { padding-top: 24px; }
        .hero-eyebrow-row { margin-bottom: 22px; }
        .hero-description-row { margin-top: 18px; }
        .hero-title { text-wrap: balance; }
        .hero-subtitle { padding: 10px 26px; }
        .hero-discover-dock { display: contents; }
        .hero-bottom { padding-bottom: 420px; }
        .hero-photo-layer { position: absolute; inset: 0; opacity: 0; transition: opacity 1.1s ease-in-out; }
        .hero-photo-layer.is-active { opacity: 1; z-index: 1; }
        .hero-photo-switch { position: relative; display: grid; place-items: center; inline-size: 44px; block-size: 18px; }
        .hero-photo-switch::before { content: ''; height: 1.5px; width: 18px; background: var(--indicator-color); transition: width .4s ease; }
        .hero-photo-switch[aria-pressed='true']::before { width: 36px; }
        @media (min-width: 1024px) and (min-height: 650px) {
          .amh-home-hero { height: 100vh; height: 100svh; min-height: 0; }
          .amh-home-hero .hero-content { height: 90vh; height: 90svh; }
          .amh-booking-band { display: flex; align-items: center; height: 10vh; height: 10svh; padding-block: 0; }
          .amh-booking-band .hero-discover { position: absolute; top: -48px; left: 50%; transform: translateX(-50%); margin-top: 0; }
          .amh-home-hero .hero-bottom { padding-bottom: 80px !important; }
        }
        @media (max-height: 520px) and (orientation: landscape) {
          .amh-home-hero { height: auto; min-height: max(390px, 100svh); }
          .amh-home-hero .hero-content { min-height: 390px; }
          .amh-home-hero .hero-bottom { padding-bottom: 124px !important; }
          .amh-booking-band { padding-block: 12px; }
          .amh-booking-band .hero-discover { margin-block-start: 10px; }
        }

        /* The portrait hero and short landscape stay in normal flow, so a
           longer translated title can never run behind the booking form. */
        @media (max-width: 767px), (max-width: 1023px) and (max-height: 520px) and (orientation: landscape) {
          .amh-home-hero {
            display: flex; flex-direction: column; height: auto; min-height: min(100svh, 920px);
            --amh-hero-header: 53px;
          }
          .amh-home-hero .hero-content {
            height: auto; min-height: 0; flex: 1 0 auto;
            padding-block-start: calc(var(--amh-hero-header) + clamp(14px, 3.2svh, 28px));
          }
          .hero-topline { padding-top: 0; }
          .hero-copy { padding-block: 12px 0; }
          .hero-eyebrow-row { margin-bottom: 14px; }
          .hero-description-row { margin-top: 12px; }
          .hero-subtitle { padding: 0 12px; }
          .amh-home-hero .hero-bottom { padding: 0 !important; }
          .hero-slides { gap: 0; }
          .hero-photo-switch { flex: 0 0 44px; block-size: 44px; }
          .amh-home-hero .hero-booking { position: relative; inset: auto; }
          .amh-home-hero .amh-booking-band { padding-block: 12px 0; }
          .hero-discover-dock {
            display: grid; place-items: center;
            min-height: calc(var(--amh-badge-size) + var(--amh-badge-bottom) + var(--amh-badge-clearance));
          }
          .amh-home-hero .amh-booking-band .hero-discover { width: fit-content; min-height: 44px; margin: 0; text-align: center; }
        }
        @media (max-width: 767px) and (max-height: 760px) {
          .hero-booking-fields .amh-booking-fields-grid { gap: 8px; }
          .hero-booking-fields [data-booking-field] { height: 52px; }
        }
        @media (max-width: 767px) {
          .amh-home-hero .hero-content { padding-block-start: calc(var(--amh-hero-header) + clamp(36px, 6.5svh, 54px)); }
        }
        @media (max-width: 360px) {
          .hero-content { padding-inline: 24px; }
          .hero-discover-dock { padding-inline-start: 20px; }
        }
        @media (min-width: 768px) and (max-width: 1023px) and (max-height: 520px) and (orientation: landscape) {
          .amh-home-hero { --amh-hero-header: 65px; }
          .hero-discover-dock { min-height: 76px; }
          .hero-booking-fields { margin-inline-start: calc(var(--amh-badge-inline) + var(--amh-badge-size) + var(--amh-badge-clearance) - 56px); }
        }
        @media (min-width: 1024px) {
          .amh-home-hero .hero-bottom {
            padding-inline-start: max(124px, calc(var(--amh-badge-inline) + var(--amh-badge-size) + var(--amh-badge-clearance) + 2px - 32px));
          }
          .hero-booking-fields {
            margin-inline-start: max(0px, calc(var(--amh-badge-inline) + var(--amh-badge-size) + var(--amh-badge-clearance) + 2px - max(5rem, (100vw - 80rem) / 2)));
          }
        }

        @keyframes hero-kenburns {
          0%   { transform: scale(1.03) translate3d(0, 0, 0); }
          100% { transform: scale(1.09) translate3d(-0.6%, -0.5%, 0); }
        }
        .hero-kenburns { animation: hero-kenburns 8s ease-out forwards; }

        @keyframes hero-orbit {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
        @keyframes hero-pulse {
          0%, 100% { opacity: 0.5; transform: scale(0.95); }
          50%      { opacity: 1;   transform: scale(1.05); }
        }
        @keyframes hero-scroll-pulse {
          0%, 100% { opacity: 0.3; transform: scaleY(0.65); }
          50%      { opacity: 1;   transform: scaleY(1); }
        }

        /* Bouncing zigzag chevron for the "Discover more" CTA */
        @keyframes hero-discover-bounce {
          0%, 100% { transform: translateY(0); }
          50%      { transform: translateY(6px); }
        }
        .hero-discover-zig { animation: hero-discover-bounce 1.8s ease-in-out infinite; }
        .hero-discover:hover .hero-discover-zig { animation-duration: 0.9s; }

        /* Reserve left space on desktop so FloatingBookButton (96px, left-5/6)
           doesn't overlap the experience block + booking strip. */
        @media (min-width: 768px) {
          .hero-bottom { padding-left: 124px; padding-bottom: 240px; }
        }

        @media (prefers-reduced-motion: reduce) {
          .hero-kenburns, .hero-discover-zig { animation: none; }
          .hero-photo-layer, .hero-photo-switch::before { transition: none; }
        }
        @media (max-width: 767px) {
          .amh-home-hero .hero-kenburns { animation: none; }
        }
      ` }} />
    </section>
  );
};

export default HeroSection;
