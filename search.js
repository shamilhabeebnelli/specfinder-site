// Search equivalence only, never an identity key. Spaces, hyphens and case are ignored.
// A query matches when its joined text appears anywhere in the brand, model or id,
// or when every space-separated fragment appears anywhere (any order).
export const normalizeModelQuery = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('en').replace(/[\s\-\u2010-\u2015\u2212]+/gu, '');
export const queryTokens = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('en').split(/[\s\-\u2010-\u2015\u2212]+/gu).filter(Boolean);
export const matchesModel = (product, query) => {
  const needle = normalizeModelQuery(query);
  if (!needle) return true;
  const hay = normalizeModelQuery(product.brand + ' ' + product.model + ' ' + (product.id ?? ''));
  return hay.includes(needle) || queryTokens(query).every(t => hay.includes(t));
};
