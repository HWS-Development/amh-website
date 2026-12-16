const pad = (number) => String(number).padStart(2, '0');
const shortMonth = Object.fromEntries(['fr', 'en', 'es'].map((locale) => [locale, new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, { day: '2-digit', month: 'short' })]));

// Convert the calendar's local date, not an instant in UTC.
export function bookingDate(date) {
  return date instanceof Date && Number.isFinite(+date)
    ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    : undefined;
}

export function numericBookingDate(date) {
  return bookingDate(date)?.split('-').reverse().join('/');
}

export const shortBookingDate = (date, locale) => shortMonth[locale]?.format(date) || numericBookingDate(date);
