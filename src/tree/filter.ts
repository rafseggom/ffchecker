export function normalizeFilterQuery(query: string): string {
  return query.trim();
}

/** Case-insensitive partial (substring) match on a flag key. */
export function matchesFlagQuery(key: string, query: string): boolean {
  const needle = normalizeFilterQuery(query).toLowerCase();
  return needle === '' || key.toLowerCase().includes(needle);
}
