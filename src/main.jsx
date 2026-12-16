import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import App from '@/App';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { createClientPublication, createPublication, publicPayload } from '@/seo/publication';
import { loadPage } from '@/seo/page-modules';
import { setEditorialCatalog } from '@/lib/mghApi';

const root = document.getElementById('root');
if (import.meta.env.DEV) import('./consent-entry.js');

export async function enhance(snapshot) {
  const url = root.dataset.site || '/__amh-catalog.json';
  const preload = root.dataset.renderKind ? loadPage(root.dataset.renderKind) : null;
  const response = await snapshot || await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`Publication introuvable (${response.status})`);
  const data = await response.json();
  let publication;
  if (import.meta.env.DEV && !root.dataset.site) {
    setEditorialCatalog(data.editorial);
    publication = createPublication(publicPayload(data));
  } else {
    publication = createClientPublication(data);
  }
  const { query, site, catalogs } = publication;
  const current = site.resolve(location.pathname);
  await Promise.all([preload || loadPage(current?.group.type), site.loadPageData?.(current)]);
  const tree = <QueryClientProvider client={query}><BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <LanguageProvider site={site} catalogs={catalogs}><App /></LanguageProvider>
  </BrowserRouter></QueryClientProvider>;
  const isIndexView = !Array.from(new URLSearchParams(location.search).keys()).some((key) => ['page', 'view', 'city', 'cities', 'quartier', 'neighborhood', 'search', 'rating', 'amenities', 'services', 'property_type'].includes(key));
  const matchesSearch = root.dataset.renderSearch ? root.dataset.renderSearch === location.search : isIndexView;
  if (root.dataset.renderPath === current?.path && Boolean(current) && root.hasChildNodes() && matchesSearch) ReactDOM.hydrateRoot(root, tree);
  else ReactDOM.createRoot(root).render(tree);
}
