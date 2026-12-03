import { badRequest } from "./errors.mjs";

const KNOWN = new Set(["limit", "offset", "cursor", "sort", "status", "tag", "tagAny", "minPrice", "maxPrice", "q", "createdAfter", "createdBefore", "owner"]);
const SORTABLE = new Set(["price", "rating", "createdAt", "name"]);
const STATUSES = new Set(["active", "archived", "draft"]);
const last = (v) => (Array.isArray(v) ? v[v.length - 1] : v);
const list = (v) => (Array.isArray(v) ? v : [v]).flatMap((s) => String(s).split(","));
const uniqSorted = (a) => [...new Set(a)].sort();

function day(v) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const t = Date.parse(v + "T00:00:00Z");
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== v) return null;
  return t;
}

export function parseQuery(query = {}) {
  for (const k of Object.keys(query)) if (!KNOWN.has(k)) return { error: badRequest(k) };
  const has = (k) => query[k] !== undefined;
  let limit = 20;
  if (has("limit")) {
    const v = last(query.limit);
    if (!/^\d+$/.test(v) || +v < 1 || +v > 100) return { error: badRequest("limit") };
    limit = +v;
  }
  let offset = null;
  if (has("offset")) {
    const v = last(query.offset);
    if (!/^\d+$/.test(v)) return { error: badRequest("offset") };
    offset = +v;
  }
  let cursor = null;
  if (has("cursor")) {
    cursor = last(query.cursor);
    if (typeof cursor !== "string" || !cursor || offset !== null) return { error: badRequest("cursor") };
  }
  let sort = [{ field: "createdAt", dir: -1 }];
  if (has("sort")) {
    const raw = last(query.sort);
    if (typeof raw !== "string" || !raw) return { error: badRequest("sort") };
    sort = [];
    for (const part of raw.split(",")) {
      const dir = part.startsWith("-") ? -1 : 1;
      const field = part.replace(/^-/, "");
      if (!SORTABLE.has(field) || sort.some((s) => s.field === field)) return { error: badRequest("sort") };
      sort.push({ field, dir });
    }
  }
  const f = {};
  if (has("status")) {
    const v = uniqSorted(list(query.status));
    if (v.some((s) => !STATUSES.has(s))) return { error: badRequest("status") };
    f.status = v;
  }
  if (has("tag")) f.tag = uniqSorted(list(query.tag).filter(Boolean));
  if (has("tagAny")) f.tagAny = uniqSorted(list(query.tagAny).filter(Boolean));
  for (const k of ["minPrice", "maxPrice"]) {
    if (!has(k)) continue;
    const raw = last(query[k]);
    const n = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
    if (!Number.isFinite(n)) return { error: badRequest(k) };
    f[k] = n;
  }
  if (has("q")) f.q = String(last(query.q));
  for (const k of ["createdAfter", "createdBefore"]) {
    if (!has(k)) continue;
    const t = day(last(query[k]));
    if (t === null) return { error: badRequest(k) };
    f[k] = last(query[k]);
  }
  if (has("owner")) f.owner = String(last(query.owner));
  return { limit, offset, cursor, sort, filters: f };
}
