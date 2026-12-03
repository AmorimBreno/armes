import { parseQuery } from "./query.mjs";
import { applyFilters } from "./filters.mjs";
import { sortItems, compareItems } from "./sort.mjs";
import { encodeCursor, decodeCursor } from "./cursor.mjs";
import { badRequest } from "./errors.mjs";

export function createApi(store) {
  return {
    list(query) {
      const q = parseQuery(query);
      if (q.error) return q.error;
      let start = q.offset ?? 0;
      let cur = null;
      if (q.cursor !== null) {
        cur = decodeCursor(q.cursor, q);
        if (cur.error === "bad") return badRequest("cursor");
        if (cur.error === "mismatch") return { status: 400, body: { error: "cursor_mismatch", field: "cursor" } };
      }
      const sorted = sortItems(applyFilters(store.all(), q.filters), q.sort);
      if (cur) {
        start = sorted.findIndex((it) => compareItems(it, cur.item, q.sort) > 0);
        if (start < 0) start = sorted.length;
      }
      const page = sorted.slice(start, start + q.limit);
      const hasMore = start + q.limit < sorted.length;
      return { status: 200, body: { items: page, total: sorted.length, nextCursor: hasMore ? encodeCursor(page[page.length - 1], q) : null } };
    },
    get(id) {
      const it = store.all().find((i) => i.id === id);
      return it ? { status: 200, body: it } : { status: 404, body: { error: "not_found" } };
    },
  };
}
