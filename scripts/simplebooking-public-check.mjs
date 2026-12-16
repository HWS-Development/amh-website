import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createSimpleBookingLink, todayInMorocco } from '../src/lib/simpleBooking.js';

// Read-only: opens six external availability pages. Never clicks a rate,
// books a stay, sends a form, or accepts third-party analytics.
const browser = await chromium.launch();
const day = 86400000;
const today = Date.parse(`${todayInMorocco()}T00:00:00Z`);
const title = { fr: 'Vérifier la disponibilité', en: 'Check availability', es: 'Consultar disponibilidad' };
try {
  const checks = [];
  for (const locale of ['fr', 'en', 'es']) {
    for (const [i, city] of ['marrakech', 'essaouira'].entries()) {
      const offset = i * 8 + 24;
      const start = today + offset * day;
      const end = start + (i + 2) * day;
      const adults = i + 2;
      const date = (value) => new Date(value).toISOString().slice(0, 10);
      const link = createSimpleBookingLink({ city, lang: locale.toUpperCase(), cur: 'EUR', in: date(start), out: date(end), guests: Array(adults).fill('A').join(',') });
      const page = await browser.newPage({ locale });
      try {
        const response = await page.goto(link, { waitUntil: 'domcontentloaded', timeout: 18000 });
        assert.equal(response.status(), 200);
        await page.getByText(new RegExp(`${adults}\\s+(?:Adultes?|Adultos?|Adults?)`, 'i')).first().waitFor({ state: 'visible', timeout: 16000 });
        const visible = await page.locator('body').innerText();
        assert.match(visible, new RegExp(city, 'i'));
        // A provider can set html[lang] from the URL but still display
        // English controls. Verify visible localized labels instead.
        const displayedLocale = /^[\t ]*(?:Español|Llegada|Entrada|Consultar disponibilidad|Comprobar disponibilidad|Verificar disponibilidad)[\t ]*$/im.test(visible) ? 'es'
          : visible.includes(title.fr) && /^Arrivée$/m.test(visible) ? 'fr'
            : visible.includes(title.en) && /^Check-in$/m.test(visible) ? 'en' : null;
        assert(displayedLocale, `${locale}/${city}: language of the provider interface not recognized`);
        const time = (value) => String(new Date(value).getUTCDate());
        const month = (value) => new Intl.DateTimeFormat(displayedLocale, { month: 'short', timeZone: 'UTC' }).format(value).replace(/[.]/g, '');
        const dateVisible = (value) => new RegExp(`(?:${time(value)}\\s+(?:de\\s+)?${month(value)}|${month(value)}\\.?\\s+${time(value)})`, 'i').test(visible);
        assert(dateVisible(start), 'Date arrivée visible dans le moteur');
        assert(dateVisible(end), 'Date départ visible dans le moteur');
        const cityHeading = visible.split('\n').some((label) => label.trim().toLowerCase() === city);
        assert(cityHeading, 'Destination affichée comme sélection, pas seulement mentionnée dans les résultats');
        checks.push({ locale, displayedLocale, localeMatches: locale === displayedLocale, city, checkin: date(start), checkout: date(end), adults, status: response.status() });
      } finally { await page.close(); }
    }
  }
  console.log(JSON.stringify(checks, null, 2));
  if (checks.some(({ localeMatches }) => !localeMatches)) {
    console.error('Simple Booking : les sélections arrivent, mais la langue affichée ne correspond pas toujours à la langue demandée.');
    process.exitCode = 1;
  }
} finally { await browser.close(); }
