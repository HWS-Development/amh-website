// The badge never toggles visibility. Find the nearest safe vertical position
// to its CSS anchor, and keep that anchor as the reference on every update.
export function findBookingBadgeTop(anchor, bounds, obstacles) {
  const clamp = (value) => Math.max(bounds.top, Math.min(value, bounds.bottom - anchor.height));
  const preferred = clamp(anchor.top);
  const blocked = obstacles.filter(({ left, right, clearance }) =>
    anchor.left < right + clearance && anchor.right > left - clearance);
  const options = [preferred, ...blocked.flatMap(({ top, bottom, clearance }) => [
    clamp(top - clearance - anchor.height), clamp(bottom + clearance),
  ])];
  const clear = (top) => blocked.every((rect) =>
    top + anchor.height <= rect.top - rect.clearance || top >= rect.bottom + rect.clearance);
  return options.filter(clear).sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred) || a - b)[0] ?? preferred;
}

const controllers = new WeakMap();

function trackBadge(badge) {
  const obstacles = new Map();
  const viewport = window.visualViewport;
  let frame = 0;
  let previous;
  const update = () => {
    frame = 0;
    const style = getComputedStyle(badge);
    const width = Number.parseFloat(style.width);
    const height = Number.parseFloat(style.height);
    const left = Number.parseFloat(style.left);
    const top = document.documentElement.clientHeight - Number.parseFloat(style.bottom) - height;
    if (![width, height, left, top].every(Number.isFinite)) return;
    const visibleTop = viewport?.offsetTop || 0;
    const visibleBottom = visibleTop + (viewport?.height || document.documentElement.clientHeight);
    const bounds = { top: visibleTop + 10, bottom: visibleBottom - 10 };
    const clearance = Number.parseFloat(style.getPropertyValue('--amh-badge-clearance')) || 22;
    const onScreen = [];
    // Only the explicitly registered controls are read, once per frame. Do not
    // use the shifted badge itself to detect the next collision.
    for (const [element, margin] of obstacles) {
      if (!element.isConnected) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width && rect.height && rect.top < bounds.bottom && rect.bottom > bounds.top) {
        onScreen.push({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, clearance: margin ?? clearance });
      }
    }
    const next = findBookingBadgeTop({ top, left, right: left + width, height }, bounds, onScreen) - top;
    const value = Math.abs(next) < 0.5 ? 0 : Math.round(next * 100) / 100;
    if (value !== previous) badge.style.setProperty('--amh-badge-shift', `${value}px`);
    previous = value;
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
  const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
  sizes?.observe(badge);
  window.addEventListener('scroll', schedule, { capture: true, passive: true });
  window.addEventListener('resize', schedule);
  viewport?.addEventListener('resize', schedule);
  viewport?.addEventListener('scroll', schedule);
  // Changes to the consent display and to overlays using the dedicated badge
  // rail may change the protected layout without scrolling the document.
  const state = new MutationObserver(schedule);
  state.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

  return {
    add(element, margin) {
      obstacles.set(element, margin);
      sizes?.observe(element);
      schedule();
      return () => {
        obstacles.delete(element);
        sizes?.unobserve(element);
        if (obstacles.size) { schedule(); return; }
        sizes?.disconnect();
        state.disconnect();
        cancelAnimationFrame(frame);
        window.removeEventListener('scroll', schedule, true);
        window.removeEventListener('resize', schedule);
        viewport?.removeEventListener('resize', schedule);
        viewport?.removeEventListener('scroll', schedule);
        badge.style.removeProperty('--amh-badge-shift');
        controllers.delete(badge);
      };
    },
  };
}

export function protectBookingBadgeSpace(element, { clearance } = {}) {
  if (!element) return;
  const badge = (element.closest('#root') || document.getElementById('root'))?.querySelector('[data-floating-book]');
  if (!badge) return;
  if (!controllers.has(badge)) controllers.set(badge, trackBadge(badge));
  return controllers.get(badge).add(element, clearance);
}
