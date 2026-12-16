import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { protectBookingBadgeSpace } from '@/lib/bookingBadge';

export default function ActiveCatalogueFilters({ selected, onRemove, onReset }) {
  const { t } = useLanguage();
  const summary = useRef(null);
  const active = selected.length > 0;
  useEffect(() => active ? protectBookingBadgeSpace(summary.current) : undefined, [active]);
  if (!active) return null;
  return (
    <div ref={summary} data-active-filters role="group" aria-label={t('filtersActivePlural')} className="mt-3 flex flex-wrap items-center gap-2">
      {selected.map((filter) => (
        <button key={`${filter.field}:${filter.value}`} type="button" data-active-filter={filter.field}
          data-catalogue-city={filter.field === 'city_id' ? filter.value : undefined}
          aria-label={filter.field === 'city_id' ? t('removeCityFilter') : t('removeActiveFilter', { label: filter.label })}
          onClick={() => onRemove(filter)}
          className="inline-flex min-h-11 max-w-full items-center gap-2 bg-brand-action/10 px-3 py-2 text-left font-montserrat text-[0.65rem] font-semibold text-brand-ink hover:bg-brand-action/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action">
          <span className="min-w-0 break-words">{filter.label}</span>
          <X aria-hidden className="h-3.5 w-3.5 shrink-0 text-brand-action" />
        </button>
      ))}
      <button type="button" onClick={onReset}
        className="inline-flex min-h-11 items-center px-3 font-montserrat text-[0.65rem] font-semibold uppercase tracking-[0.1em] text-brand-ink/75 transition-colors hover:text-brand-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action">
        {t('resetAll')}
      </button>
    </div>
  );
}
