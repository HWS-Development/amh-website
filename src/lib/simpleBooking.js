// Place IDs supplied by SimpleBooking for portal 256.
const PLACE_IDS = Object.freeze({ marrakech: '252', essaouira: '251' });

export function getSimpleBookingPlaceId(destination) {
  return Object.hasOwn(PLACE_IDS, destination) ? PLACE_IDS[destination] : null;
}

export function applySimpleBookingDestination(url, destination) {
  const placeId = getSimpleBookingPlaceId(destination);
  if (placeId) url.searchParams.set('placeId', placeId);
  else url.searchParams.delete('placeId');
}

const PORTAL = 'https://www.simplebooking.it/portal/256';
const DAY = 86_400_000;

export function todayInMorocco(date = new Date()) {
  const fields = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date).map(({ type, value }) => [type, value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

export function validStay(checkin, checkout, today = todayInMorocco(), minimum = 1) {
  const calendarTime = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return NaN;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? +date : NaN;
  };
  return calendarTime(checkin) >= calendarTime(today) && (calendarTime(checkout) - calendarTime(checkin)) / DAY >= minimum;
}

export function createSimpleBookingLink(value, base = PORTAL) {
  const from = new URLSearchParams(value);
  const url = new URL(base);
  for (const key of ['lang', 'cur', 'in', 'out', 'guests']) {
    const selected = from.get(key);
    if (selected) url.searchParams.set(key, selected);
  }
  applySimpleBookingDestination(url, from.get('city')?.toLowerCase());
  return url.href;
}

export function withBookingLanguage(value, locale) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    if ((url.hostname === 'simplebooking.it' || url.hostname === 'www.simplebooking.it') && url.searchParams.has('lang')) {
      url.protocol = 'https:';
      url.searchParams.set('lang', ['fr', 'en', 'es'].includes(locale) ? locale.toUpperCase() : 'FR');
    }
    return url.href;
  } catch { return null; }
}
