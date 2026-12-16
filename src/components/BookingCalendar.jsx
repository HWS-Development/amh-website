import React from 'react';
import enGB from 'date-fns/locale/en-GB/index.js';
import fr from 'date-fns/locale/fr/index.js';
import es from 'date-fns/locale/es/index.js';
import { Calendar } from '@/components/ui/calendar';

const locales = { fr, en: enGB, es };
export default function BookingCalendar({ language, ...props }) {
  return <Calendar {...props} locale={locales[language]} />;
}
