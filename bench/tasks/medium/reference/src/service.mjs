import { HttpError } from "./errors.mjs";
import { validateTask, parseQuery } from "./validate.mjs";
const TRANSITIONS = { todo: ["doing"], doing: ["done", "todo"], done: ["todo"] };
const num = (id) => +id.slice(1);
export function listTasks(store, owner, query) {
  const o = parseQuery(query);
  let items = store.byOwner(owner).filter((t) => (!o.status || t.status === o.status) && (!o.tag || t.tags.includes(o.tag)) && (o.priority == null || t.priority === o.priority) && (!o.q || (t.title + "\n" + t.description).toLowerCase().includes(o.q)));
  const { field, desc } = o.sort, dir = desc ? -1 : 1;
  items.sort((a, b) => {
    let x = a[field], y = b[field];
    if (field === "dueDate") { if (x == null && y == null) return num(a.id) - num(b.id); if (x == null) return 1; if (y == null) return -1; }
    const c = x < y ? -1 : x > y ? 1 : 0;
    return c ? c * dir : num(a.id) - num(b.id);
  });
  const total = items.length;
  return { items: items.slice((o.page - 1) * o.limit, o.page * o.limit), page: o.page, limit: o.limit, total };
}
export function createTask(store, owner, body) {
  const v = validateTask(body, { partial: false });
  return store.create({ title: v.title, description: v.description ?? "", priority: v.priority ?? 3, tags: v.tags ?? [], dueDate: v.dueDate ?? null, owner });
}
export function getTask(store, owner, id) { const t = store.get(id, owner); if (!t) throw new HttpError(404, "not_found", "tarefa não encontrada"); return t; }
export function patchTask(store, owner, id, body) {
  const t = getTask(store, owner, id);
  if (Object.hasOwn(body, "status")) throw new HttpError(400, "validation", "dados inválidos", { status: "não pode ser alterado aqui" });
  return store.update(t, validateTask(body, { partial: true }));
}
export function transition(store, owner, id, body) {
  const t = getTask(store, owner, id);
  if (!["todo", "doing", "done"].includes(body.to)) throw new HttpError(400, "validation", "dados inválidos", { to: "todo, doing ou done" });
  if (!TRANSITIONS[t.status].includes(body.to)) throw new HttpError(409, "invalid_transition", `${t.status} → ${body.to} não permitido`);
  return store.update(t, { status: body.to, completedAt: body.to === "done" ? new Date().toISOString() : null });
}
export function stats(store, owner, today) {
  const r = { total: 0, byStatus: { todo: 0, doing: 0, done: 0 }, byTag: {}, overdue: 0 };
  for (const t of store.byOwner(owner)) {
    r.total++; r.byStatus[t.status]++;
    for (const g of t.tags) r.byTag[g] = (r.byTag[g] ?? 0) + 1;
    if (t.status !== "done" && t.dueDate && t.dueDate < today) r.overdue++;
  }
  return r;
}
