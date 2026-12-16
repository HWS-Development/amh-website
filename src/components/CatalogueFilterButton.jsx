import { Filter } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

export default function CatalogueFilterButton({ count, open, onOpen }) {
  const { t } = useLanguage();
  return (
    <button type="button" data-catalogue-filter-button aria-haspopup="dialog" aria-expanded={open}
      onClick={onOpen}
      className={`relative flex min-h-14 items-center justify-center overflow-hidden px-3 py-2.5 text-center font-montserrat text-[0.7rem] font-bold uppercase leading-snug tracking-[0.09em] shadow-lg transition-colors motion-safe:active:scale-95 sm:px-5 sm:text-xs lg:text-sm ${
        count > 0 ? 'bg-brand-action text-[#12100e]' : 'bg-brand-ink text-white hover:bg-brand-action hover:text-[#12100e]'
      }`}>
      <span data-filter-button-group className="inline-flex min-w-0 items-center justify-center gap-2">
        <Filter aria-hidden="true" className="h-[18px] w-[18px] shrink-0" />
        <span data-filter-button-label className="min-w-0 text-balance">{t('filtersOpen')}</span>
        {count > 0 && <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-white px-1 text-[0.65rem] font-extrabold text-brand-ink tracking-normal">{count}</span>}
      </span>
    </button>
  );
}
