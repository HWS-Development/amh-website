const GA4_DESTINATION = 'G-BS4V21E0H6';

export function trackBookingHandoff({ surface, locale, destination }, host = typeof window !== 'undefined' ? window : null) {
  if (!host?.hwsConsent?.allowed('analytics') || typeof host.gtag !== 'function') return false;
  try {
    host.gtag('event', 'booking_handoff', { send_to: GA4_DESTINATION, surface, locale,
      ...(destination ? { destination } : {}), transport_type: 'beacon' });
    return true;
  } catch { return false; }
}
