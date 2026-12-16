// The consent UI does not wait for React, the catalogue, or page hydration.
import { ready, showPreferences } from '@hws/cookie-consent';
import './consent-tracking.js';

// Delegation keeps this link working before React hydration and after SPA
// navigation. The consent dialog itself still lives outside the React root.
document.addEventListener('click', (event) => {
  if (!event.target.closest?.('[data-amh-cookie-settings]') || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  ready.then(() => showPreferences());
});

ready.then(() => {
  if (document.querySelector('[data-amh-cookie-settings]')) {
    document.querySelector('body > [data-hws-cookie-footer]')?.setAttribute('hidden', '');
  }
  document.documentElement.dataset.amhConsentReady = 'true';
  window.dispatchEvent(new Event('amh:consent-ready'));
});
