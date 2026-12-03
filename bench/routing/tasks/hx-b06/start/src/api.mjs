import { parseQuery } from "./query.mjs";
import { applyFilters } from "./filters.mjs";
import { sortItems } from "./sort.mjs";

export function createApi(store) {
  return {
    list(query) {
      const q = parseQuery(query);
      if (q.error) return q.error;
      const matching = applyFilters(store.all(), q.filters);
      const sorted = sortItems(matching, q.sort);
      const page = sorted.slice(q.offset, q.offset + q.limit);
      const hasMore = q.offset + q.limit < sorted.length;
      return { status: 200, body: { items: page, total: sorted.length, nextCursor: hasMore ? String(q.offset + q.limit) : null } };
    },
    get(id) {
      const it = store.all().find((i) => i.id === id);
      return it ? { status: 200, body: it } : { status: 404, body: { error: "not_found" } };
    },
  };
}
