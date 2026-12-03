import { badRequest } from "./errors.mjs";

const KNOWN = new Set(["limit", "offset", "sort", "status", "q"]);
const SORTABLE = new Set(["price", "rating", "createdAt", "name"]);
const STATUSES = new Set(["active", "archived", "draft"]);
const one = (v) => (Array.isArray(v) ? v[v.length - 1] : v);

export function parseQuery(query = {}) {
  for (const k of Object.keys(query)) if (!KNOWN.has(k)) return { error: badRequest(k) };
  let limit = 20;
  if (query.limit !== undefined) {
    const v = one(query.limit);
    if (!/^\d+$/.test(v) || +v < 1 || +v > 100) return { error: badRequest("limit") };
    limit = +v;
  }
  let offset = 0;
  if (query.offset !== undefined) {
    const v = one(query.offset);
    if (!/^\d+$/.test(v)) return { error: badRequest("offset") };
    offset = +v;
  }
  let sort = { field: "createdAt", dir: -1 };
  if (query.sort !== undefined) {
    const raw = one(query.sort);
    const dir = raw.startsWith("-") ? -1 : 1;
    const field = raw.replace(/^-/, "");
    if (!SORTABLE.has(field)) return { error: badRequest("sort") };
    sort = { field, dir };
  }
  const filters = {};
  if (query.status !== undefined) {
    const v = one(query.status);
    if (!STATUSES.has(v)) return { error: badRequest("status") };
    filters.status = v;
  }
  if (query.q !== undefined) filters.q = one(query.q);
  return { limit, offset, sort, filters };
}
