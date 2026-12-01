// Search equivalence only, never an identity key. Keep decimal points, slashes,
// plus signs and suffixes so distinct variant notation is not erased.
export const normalizeModelQuery = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('en').replace(/[\s\-\u2010-\u2015\u2212]+/gu, '');
export const matchesModel = (product, query) => {
  const needle = normalizeModelQuery(query);
  return !needle || normalizeModelQuery(product.brand + ' ' + product.model).includes(needle);
};
