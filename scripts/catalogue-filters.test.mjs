import assert from 'node:assert/strict';
import test from 'node:test';
import { activeCatalogueFilters, emptyCatalogueFilters, withoutCatalogueFilter } from '../src/lib/catalogueFilters.js';

test('the summary lists all active facets and search, including the neighborhood', () => {
  const filters = { city_id: 'marrakech', neighborhood_id: 'kasbah', property_type_id: 'riad', amenity_ids: ['wifi', 'pool', 'pool'], service_ids: ['transfer'], rating: 4.5 };
  const options = { cities: [{ id: 'marrakech', label: 'Marrakech' }], neighborhoods: [{ id: 'kasbah', label: 'Kasbah' }], propertyTypes: [{ id: 'riad', label: 'Riad' }],
    amenities: [{ id: 'wifi', label: 'Wi-Fi' }, { id: 'pool', label: 'Piscine' }], services: [{ id: 'transfer', label: 'Transfert' }] };
  const chips = activeCatalogueFilters(filters, options, { search: ' jardin ', locale: 'fr', t: (_key, values) => values.rating || values.query });
  assert.deepEqual(chips.map(({ label }) => label), ['Marrakech', 'Kasbah', 'Riad', 'Wi-Fi', 'Piscine', 'Transfert', '4,5', 'jardin']);
  assert.deepEqual(withoutCatalogueFilter(filters, chips[1]), { ...filters, neighborhood_id: null });
  assert.deepEqual(withoutCatalogueFilter(filters, chips[0]), { ...filters, city_id: null, neighborhood_id: null });
  assert.deepEqual(withoutCatalogueFilter(filters, chips[4]).amenity_ids, ['wifi']);
  assert.deepEqual(activeCatalogueFilters(emptyCatalogueFilters(), options, { locale: 'fr', t: () => '' }), []);
});
