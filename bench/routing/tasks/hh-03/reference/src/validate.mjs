import { badRequest } from "./errors.mjs";
import { requireRole } from "./auth.mjs";

export function text(body, field, { max = 80 } = {}) {
  const v = body?.[field];
  if (typeof v !== "string") throw badRequest(field);
  const t = v.trim();
  if (t.length === 0 || t.length > max) throw badRequest(field);
  return t;
}

export function oneOf(value, allowed, field) {
  if (!allowed.includes(value)) throw badRequest(field);
  return value;
}

export const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function trashedMode(query, user) {
  const raw = query?.trashed;
  if (raw === undefined) return "exclude";
  const mode = oneOf(raw, ["exclude", "include", "only"], "trashed");
  if (mode !== "exclude") requireRole(user, "member");
  return mode;
}

export const natural = (a, b) => a.localeCompare(b, "en", { numeric: true });

export function trashFields(d) {
  const out = { deletedAt: d.at, deletedBy: d.by, deleteCause: d.cause };
  if (d.with) out.deletedWith = d.with;
  return out;
}

export function visible(item, mode) {
  if (mode === "include") return true;
  return mode === "only" ? !!item.deleted : !item.deleted;
}
