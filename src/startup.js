import './index.css';

const root = document.getElementById('root');
let started = false;
let firstTap;
let ready;
let deadline;

function stopBuffering() {
  root.removeEventListener('click', bufferButton, true);
  root.removeEventListener('pointerdown', start, true);
  root.removeEventListener('focusin', start, true);
  ready?.disconnect();
}

function start(event) {
  if (started) return;
  started = true;
  clearTimeout(deadline);
  const url = root.dataset.site;
  // Fetch the navigation snapshot alongside the app, not after it evaluates.
  // A failed speculative fetch is retried by the existing enhancement path.
  const urgent = firstTap || event?.isTrusted;
  const snapshot = url ? fetch(url, { credentials: 'same-origin', priority: urgent ? 'high' : 'auto' }).catch(() => null) : null;
  import('./main.jsx').then(({ enhance }) => enhance(snapshot)).catch((error) => {
    stopBuffering();
    console.error('AMH: le HTML initial reste disponible ; activation interactive impossible.', error.message);
  });
}

function bufferButton(event) {
  const button = event.target.closest?.('button:not(:disabled)');
  if (root.dataset.enhanced || !button) return;
  // Links, scrolling and normal browser behavior remain native. Keep an
  // actual early tap (including keyboard activation) for the React handler.
  event.preventDefault();
  event.stopPropagation();
  firstTap = button;
  start();
}

if (root.dataset.site && root.hasChildNodes()) {
  root.addEventListener('click', bufferButton, true);
  root.addEventListener('pointerdown', start, { capture: true, once: true });
  root.addEventListener('focusin', start, { capture: true, once: true });
  ready = new MutationObserver(() => {
    if (root.dataset.enhanced !== 'true') return;
    stopBuffering();
    if (firstTap?.isConnected && !firstTap.disabled) firstTap.click();
    firstTap = null;
  });
  ready.observe(root, { attributes: true, attributeFilter: ['data-enhanced'] });
  if (document.visibilityState === 'visible') {
    // Give the already useful HTML and its first image/font a rendering
    // opportunity before competing for the network and the main thread.
    // Never wait through a stalled font or image, and any real input above
    // starts the app immediately instead of waiting for the visual resources.
    deadline = setTimeout(start, 450);
    requestAnimationFrame(() => {
      if (started) return;
      const hero = root.querySelector('main img[fetchpriority="high"]');
      const consent = document.documentElement.dataset.amhConsentReady === 'true' ? null
        : new Promise((resolve) => window.addEventListener('amh:consent-ready', resolve, { once: true }));
      Promise.allSettled([hero?.decode?.(), document.fonts?.ready, consent]).then(() => requestAnimationFrame(() => requestAnimationFrame(start)));
    });
  } else start();
} else {
  // Vite's development shell has no prerendered content to paint.
  start();
}
