import React from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server.js';
import { QueryClientProvider } from '@tanstack/react-query';
import { Helmet } from 'react-helmet';
import App from './App.jsx';
import { LanguageProvider } from './contexts/LanguageContext.jsx';
import HomeBelowFold from './pages/HomeBelowFold.jsx';
import { setServerHomeBelowFold } from './pages/HomePage.jsx';
import editorial from './lib/mgh-catalog.local.json';
import { setEditorialCatalog } from './lib/mghApi.js';
export { createPublication, publicPayload, compactListings, browserSnapshot as navigationSnapshot, usesListing } from './seo/publication.js';
export { metadataFor, safeJson } from './seo/metadata.js';
export { SITE_ORIGIN } from './seo/site.js';
export { editorial, setEditorialCatalog };
const eager = import.meta.glob('./pages/*.jsx', { eager: true });
const modules = Object.fromEntries(Object.entries(eager).map(([key, value]) => [`.${key}`, value]));
setServerHomeBelowFold(HomeBelowFold);
setEditorialCatalog(editorial);

export function renderPage(path, { query, site, catalogs }) {
  const body = renderToString(<QueryClientProvider client={query}>
    <StaticRouter location={path} future={{ v7_relativeSplatPath: true }}>
      <LanguageProvider site={site} catalogs={catalogs}><App eager={modules} /></LanguageProvider>
    </StaticRouter>
  </QueryClientProvider>);
  const head = Helmet.renderStatic();
  return { body, head: [head.title, head.meta, head.link, head.script].map((part) => part.toString()).join('\n'), lang: head.htmlAttributes.toComponent().lang };
}
