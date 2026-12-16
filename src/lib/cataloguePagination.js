export const CATALOGUE_PAGE_SIZE = 12;

export function cataloguePageHref(pathname, search, page) {
  const params = new URLSearchParams(search);
  if (page > 1) params.set('page', String(page));
  else params.delete('page');
  return `${pathname}${params.size ? `?${params}` : ''}`;
}
