import { notFound, conflict } from "./errors.mjs";
import { requireRole } from "./auth.mjs";
import { text, oneOf, sameName } from "./validate.mjs";
import { nextId } from "./store.mjs";

export function createTaskService({ store, clock, audit, projects }) {
  const view = (t) => ({ id: t.id, projectId: t.projectId, title: t.title, status: t.status, createdAt: t.createdAt, updatedAt: t.updatedAt });

  function find(id) {
    const t = store.tasks.get(id);
    if (!t) throw notFound("task");
    return t;
  }

  function ensureUniqueTitle(projectId, title, exceptId) {
    for (const q of store.tasks.values()) {
      if (q.projectId === projectId && q.id !== exceptId && sameName(q.title, title)) throw conflict("duplicate_title", { title });
    }
  }

  return {
    find,
    view,
    create(user, projectId, body) {
      requireRole(user, "member");
      projects.find(projectId);
      const title = text(body, "title", { max: 120 });
      ensureUniqueTitle(projectId, title);
      const now = clock.iso();
      const t = { id: nextId(store, "t"), projectId, title, status: "open", createdAt: now, updatedAt: now };
      store.tasks.set(t.id, t);
      audit.log(user, "task.create", "task", t.id, { projectId });
      return view(t);
    },
    listByProject(user, projectId, query = {}) {
      projects.find(projectId);
      const status = query.status === undefined ? undefined : oneOf(query.status, ["open", "done"], "status");
      return [...store.tasks.values()]
        .filter((t) => t.projectId === projectId && (!status || t.status === status))
        .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }))
        .map(view);
    },
    get(user, id) {
      return view(find(id));
    },
    update(user, id, body) {
      requireRole(user, "member");
      const t = find(id);
      if (body?.title !== undefined) {
        const title = text(body, "title", { max: 120 });
        ensureUniqueTitle(t.projectId, title, id);
        t.title = title;
      }
      if (body?.status !== undefined) t.status = oneOf(body.status, ["open", "done"], "status");
      t.updatedAt = clock.iso();
      audit.log(user, "task.update", "task", id, {});
      return view(t);
    },
    remove(user, id) {
      requireRole(user, "member");
      find(id);
      store.tasks.delete(id);
      audit.log(user, "task.delete", "task", id, {});
    },
  };
}
