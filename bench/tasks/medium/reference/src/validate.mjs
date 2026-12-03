import { HttpError } from "./errors.mjs";
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + "T00:00:00Z")) && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s;
export function validateTask(b, { partial }) {
  const f = {}, out = {};
  const has = (k) => Object.hasOwn(b, k);
  if (has("title") || !partial) {
    if (typeof b.title !== "string" || !b.title.trim()) f.title = "obrigatório";
    else if (b.title.trim().length > 100) f.title = "máximo 100 caracteres";
    else out.title = b.title.trim();
  }
  if (has("description")) { if (typeof b.description !== "string") f.description = "deve ser string"; else out.description = b.description; }
  if (has("priority")) { if (!Number.isInteger(b.priority) || b.priority < 1 || b.priority > 5) f.priority = "inteiro de 1 a 5"; else out.priority = b.priority; }
  if (has("tags")) {
    if (!Array.isArray(b.tags) || b.tags.some((t) => typeof t !== "string" || !t.trim())) f.tags = "array de strings não vazias";
    else { const t = [...new Set(b.tags.map((x) => x.trim().toLowerCase()))]; if (t.length > 10) f.tags = "máximo 10"; else out.tags = t; }
  }
  if (has("dueDate")) { if (b.dueDate !== null && !isDate(b.dueDate)) f.dueDate = "YYYY-MM-DD válida ou null"; else out.dueDate = b.dueDate; }
  if (Object.keys(f).length) throw new HttpError(400, "validation", "dados inválidos", f);
  return out;
}
export function parseQuery(q) {
  const f = {}, o = { status: q.get("status"), tag: q.get("tag")?.toLowerCase(), q: q.get("q")?.toLowerCase() };
  if (o.status != null && !["todo", "doing", "done"].includes(o.status)) f.status = "inválido";
  const int = (k, def, min, max) => { const v = q.get(k); if (v == null) return def; if (!/^-?\d+$/.test(v) || +v < min || +v > max) { f[k] = `inteiro de ${min} a ${max}`; return def; } return +v; };
  o.priority = q.has("priority") ? int("priority", null, 1, 5) : null;
  o.page = int("page", 1, 1, 1e9); o.limit = int("limit", 10, 1, 50);
  const s = q.get("sort") ?? "createdAt"; const field = s.replace(/^-/, "");
  if (!["priority", "dueDate", "createdAt"].includes(field)) f.sort = "inválido";
  o.sort = { field, desc: s.startsWith("-") };
  if (Object.keys(f).length) throw new HttpError(400, "validation", "parâmetros inválidos", f);
  return o;
}
