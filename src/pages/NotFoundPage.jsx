import React from 'react';
import { Link, useLanguage } from '@/contexts/LanguageContext';
import { Button } from '@/components/ui/button';

const UI = {
  fr: ['Page introuvable', 'Cette page a peut-être été déplacée ou supprimée.', 'Retour à l’accueil'],
  en: ['Page not found', 'This page might have been moved or deleted.', 'Go back home'],
  es: ['Página no encontrada', 'Puede que esta página se haya movido o eliminado.', 'Volver al inicio'],
};

const NotFoundPage = () => {
  const { currentLanguage } = useLanguage();
  const [title, description, back] = UI[currentLanguage];
  return (
    <>
      <div className="flex flex-col items-center justify-center min-h-[calc(100vh-160px)] bg-white text-center px-4">
        <span className="text-8xl font-bold text-brand-action">404</span>
        <h1 className="text-3xl font-bold text-brand-ink mt-4 mb-2">{title}</h1>
        <p className="text-lg text-brand-ink/80 mb-8 max-w-md">
          {description}
        </p>
        <Button asChild size="lg" className="btn-action">
          <Link to="/">{back}</Link>
        </Button>
      </div>
    </>
  );
};

export default NotFoundPage;
