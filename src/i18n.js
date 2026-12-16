import { translations } from './locales/translations';

const pluralRules = Object.fromEntries(Object.keys(translations).map((locale) => [locale, new Intl.PluralRules(locale)]));

// Read the existing dictionaries directly. No locale detection, backend or
// i18n framework has to start before the visitor can interact with the page.
export function createSiteI18n(locale) {
  const primary = translations[locale]?.translation;
  const fallback = translations.fr.translation;
  const lookup = (dict, key) => {
    if (Object.hasOwn(dict || {}, key)) return dict[key];
    return key.split('.').reduce((value, segment) => Object.hasOwn(value || {}, segment) ? value[segment] : undefined, dict);
  };
  return { t(key, options = {}) {
    if (typeof options === 'string') options = { defaultValue: options };
    const suffix = typeof options.count === 'number' ? pluralRules[locale]?.select(options.count) : undefined;
    const translated = (suffix && lookup(primary, `${key}_${suffix}`)) || lookup(primary, key)
      || (suffix && lookup(fallback, `${key}_${pluralRules.fr.select(options.count)}`)) || lookup(fallback, key) || options.defaultValue || key;
    return typeof translated === 'string' ? translated.replace(/{{\s*([\w-]+)\s*}}/g,
      (token, name) => Object.hasOwn(options, name) ? String(options[name] ?? '') : token) : options.defaultValue || key;
  } };
}
