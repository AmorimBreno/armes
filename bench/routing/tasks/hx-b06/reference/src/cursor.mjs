import { createHash } from "node:crypto";

export function queryHash(q) {
  const canon = { sort: q.sort.map((s) => (s.dir < 0 ? "-" : "") + s.field), filters: Object.fromEntries(Object.entries(q.filters).sort(([a], [b]) => (a < b ? -1 : 1))) };
  return createHash("sha256").update(JSON.stringify(canon)).digest("hex").slice(0, 16);
}

export function encodeCursor(item, q) {
  const k = {};
  for (const { field } of q.sort) k[field] = item[field];
  return Buffer.from(JSON.stringify({ h: queryHash(q), id: item.id, k })).toString("base64url");
}

// devolve {item} (item sintético com os campos de ordenação) ou {error}
export function decodeCursor(raw, q) {
  let o;
  try {
    o = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
  } catch {
    return { error: "bad" };
  }
  if (!o || typeof o !== "object" || typeof o.id !== "string" || typeof o.h !== "string" || !o.k || typeof o.k !== "object") return { error: "bad" };
  if (o.h !== queryHash(q)) return { error: "mismatch" };
  for (const { field } of q.sort) {
    const v = o.k[field];
    const ok = field === "name" || field === "createdAt" ? typeof v === "string" : v === null || typeof v === "number";
    if (!ok) return { error: "bad" };
  }
  return { item: { ...o.k, id: o.id } };
}
