import { useLanguage } from "@/contexts/LanguageContext";
import OptimizedImage from "@/components/ui/OptimizedImage";
import { heroPortraitMedia, homeHeroImages, responsiveSources } from '@/lib/criticalMedia';

const DestinationHeader = ({ name, subtitle, heroImage, slug }) => {
  const { t } = useLanguage();
  const variants = homeHeroImages(slug);
  const desktop = variants?.desktop.at(-1);

  return (
    <section
      className="relative h-[100svh] min-h-[600px] md:min-h-[700px] flex items-center justify-center overflow-hidden px-6 pt-24 pb-28"
    >
      {desktop ? <picture data-perf-destination-hero className="contents">
        {variants.avif?.length > 0 && <source type="image/avif" media={heroPortraitMedia} srcSet={responsiveSources(variants.avif)} sizes="100vw" />}
        {variants.mobile.length > 0 && <source media={heroPortraitMedia} srcSet={responsiveSources(variants.mobile)} sizes="100vw" />}
        <img src={desktop.src} srcSet={responsiveSources(variants.desktop)} sizes="100vw" width={desktop.width} height={desktop.height}
          alt={name} className="absolute inset-0 w-full h-full object-cover" loading="eager" fetchpriority="high" />
      </picture> : heroImage && (
        <OptimizedImage
          src={heroImage}
          alt={name}
          sizes="100vw"
          loading="eager"
          fetchPriority="high"
          className="absolute inset-0 w-full h-full object-cover"
        />
      )}
      <div
        style={{ opacity: 0.3 }}
        className="absolute inset-0 bg-gradient-to-t from-brand-ink/80 via-brand-ink/40 to-brand-ink/35"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-brand-ink/40 pointer-events-none" />

      <div
        className="relative z-10 text-center max-w-4xl mx-auto flex flex-col items-center justify-center"
      >
        <span className="block font-montserrat uppercase tracking-[0.35em] text-[0.65rem] text-white/90 mb-5 drop-shadow-md">
          {t("destinations") || "Destinations"}
        </span>
        <h1 className="font-display text-white text-[clamp(3rem,6vw,6rem)] leading-none tracking-tight font-medium drop-shadow-lg">
          {name}
        </h1>
        {subtitle && (
          <p className="mt-5 font-montserrat text-white/90 text-[clamp(0.78rem,1.1vw,1rem)] leading-relaxed uppercase tracking-[0.24em] font-medium max-w-2xl mx-auto drop-shadow-md">
            {subtitle}
          </p>
        )}
        <div className="mt-6 flex justify-center">
          <span className="block w-10 h-[2px] bg-brand-action" />
        </div>
      </div>

      <div className="absolute bottom-6 md:bottom-8 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-2 text-white/75">
        <span className="font-montserrat text-[0.5rem] uppercase tracking-[0.35em]">
          {t("scroll") || "Scroll"}
        </span>
        <span className="block w-px h-8 bg-gradient-to-b from-white/40 to-transparent" />
      </div>
    </section>
  );
};

export default DestinationHeader;
