import { badRequest } from "./errors.mjs";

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
