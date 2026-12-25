/**
 * Plain query strings for the router, whose own format would quote `?category=2024`.
 * Every value stays the text in the address; each route's schema gives it a type.
 */
export function parseSearch(query: string): Record<string, string | string[]> {
  const params = new URLSearchParams(query);
  const result: Record<string, string | string[]> = {};
  for (const key of new Set(params.keys())) {
    const values = params.getAll(key);
    result[key] = values.length > 1 ? values : (values[0] ?? '');
  }
  return result;
}

type Value = string | number | boolean;

export function stringifySearch(search: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search))
    for (const item of [value].flat() as (Value | undefined | null)[])
      if (item !== undefined && item !== null && item !== '') params.append(key, String(item));
  const query = params.toString();
  return query ? `?${query}` : '';
}
