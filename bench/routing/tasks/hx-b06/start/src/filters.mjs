import { normalize } from "./text.mjs";

export function applyFilters(items, filters) {
  return items.filter((it) => {
    if (filters.status && it.status !== filters.status) return false;
    if (filters.q && !normalize(it.name).includes(normalize(filters.q))) return false;
    return true;
  });
}
