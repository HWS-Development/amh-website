export function emptyCatalogueFilters() {
  return { city_id: null, neighborhood_id: null, property_type_id: null, amenity_ids: [], service_ids: [], rating: null };
}

export function activeCatalogueFilters(filters, options, { search = '', locale, t }) {
  const selected = [];
  const labelFor = (group, value) => options[group]?.find((item) => String(item.id) === String(value))?.label || String(value);
  for (const [field, group] of [['city_id', 'cities'], ['neighborhood_id', 'neighborhoods'], ['property_type_id', 'propertyTypes']]) {
    if (filters[field]) selected.push({ field, value: filters[field], label: labelFor(group, filters[field]) });
  }
  for (const [field, group] of [['amenity_ids', 'amenities'], ['service_ids', 'services']]) {
    for (const value of new Set(filters[field] || [])) selected.push({ field, value, label: labelFor(group, value) });
  }
  if (filters.rating) selected.push({ field: 'rating', value: filters.rating, label: t('activeRatingFilter', { rating: new Intl.NumberFormat(locale).format(filters.rating) }) });
  if (search.trim()) selected.push({ field: 'search', value: search.trim(), label: t('activeSearchFilter', { query: search.trim() }) });
  return selected;
}

export function withoutCatalogueFilter(filters, { field, value }) {
  if (field === 'city_id') return { ...filters, city_id: null, neighborhood_id: null };
  if (field === 'amenity_ids' || field === 'service_ids') {
    return { ...filters, [field]: (filters[field] || []).filter((item) => item !== value) };
  }
  return { ...filters, [field]: null };
}
