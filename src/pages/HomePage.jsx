import React, { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import HeroSection from '@/components/HeroSection';
import { usePublicSite } from '@/contexts/LanguageContext';

const loadBelowFold = () => import('./HomeBelowFold.jsx');
let ServerBelowFold;
export function setServerHomeBelowFold(component) { ServerBelowFold = component; }

export default function HomePage() {
  const area = useRef(null);
  const pending = useRef(null);
  const queued = useRef(null);
  const [firstMarkup] = useState(() => ServerBelowFold ? null : document.querySelector('[data-collection-activation]')?.innerHTML ?? null);
  const [ClientCollection, setClientCollection] = useState(null);
  const [failed, setFailed] = useState(false);
  const { site, t, currentLanguage } = usePublicSite();

  const activate = useCallback(() => {
    if (pending.current) return;
    pending.current = Promise.all([loadBelowFold(), site.loadListings?.()]);
    pending.current.then(([module]) => startTransition(() => setClientCollection(() => module.default)), () => setFailed(true));
  }, [site]);

  useEffect(() => {
    if (!('IntersectionObserver' in window) || location.hash) {
      activate();
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        activate();
      }
    // The hero is exactly one viewport on many phones. A positive margin
    // would load the entire below-fold feature during the initial paint.
    }, { rootMargin: '0px 0px -100px' });
    observer.observe(area.current);
    return () => observer.disconnect();
  }, [activate]);

  useEffect(() => {
    if (!ClientCollection || queued.current === null) return;
    const control = area.current?.querySelectorAll('button')[queued.current];
    queued.current = null;
    if (control && !control.disabled) control.click();
  }, [ClientCollection]);

  const capture = (event) => {
    if (ClientCollection || ServerBelowFold || failed) return;
    const button = event.target.closest?.('button');
    if (!button || button.disabled) return; // ordinary links still navigate as SSR links
    queued.current = Array.from(area.current.querySelectorAll('button')).indexOf(button);
    activate();
  };

  // Keep the trusted SSR subtree visible as static HTML until it can be
  // enhanced. Do not leave it in an unhydrated Suspense boundary: a visitor's
  // first booking interaction must be independent of the lower catalogue.
  const Collection = ServerBelowFold || ClientCollection;

  return <div>
    <HeroSection />
    {Collection ? <div ref={area} data-collection-activation><Collection /></div>
      : firstMarkup !== null && !failed
        ? <div ref={area} data-collection-activation onClickCapture={capture} dangerouslySetInnerHTML={{ __html: firstMarkup }} />
        : <div ref={area} data-collection-activation className="section-padding content-wrapper" role="status">
          {failed ? <a href={location.href} className="underline">{{ fr: 'Recharger la collection', en: 'Reload the collection', es: 'Recargar la colección' }[currentLanguage]}</a> : t('loading')}
        </div>}
  </div>;
}
