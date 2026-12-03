import { normalize } from "./text.mjs";

export function applyFilters(items, f) {
  const q = f.q ? normalize(f.q) : "";
  const after = f.createdAfter ? Date.parse(f.createdAfter + "T00:00:00Z") : null;
  const before = f.createdBefore ? Date.parse(f.createdBefore + "T00:00:00Z") : null;
  return items.filter((it) => {
    if (f.status && f.status.length && !f.status.includes(it.status)) return false;
    if (f.tag && !f.tag.every((t) => it.tags.includes(t))) return false;
    if (f.tagAny && f.tagAny.length && !f.tagAny.some((t) => it.tags.includes(t))) return false;
    if (f.minPrice !== undefined || f.maxPrice !== undefined) {
      if (it.price === null) return false;
      if (f.minPrice !== undefined && it.price < f.minPrice) return false;
      if (f.maxPrice !== undefined && it.price > f.maxPrice) return false;
    }
    if (q && !normalize(it.name).includes(q)) return false;
    const t = Date.parse(it.createdAt);
    if (after !== null && t < after) return false;
    if (before !== null && t >= before) return false;
    if (f.owner !== undefined && it.owner !== f.owner) return false;
    return true;
  });
}
