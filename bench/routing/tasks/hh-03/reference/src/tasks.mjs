import { notFound, conflict } from "./errors.mjs";
import { requireRole } from "./auth.mjs";
import { text, oneOf, sameName, trashFields, visible, natural } from "./validate.mjs";
import { nextId } from "./store.mjs";

export function createTaskService({ store, clock, audit, projects }) {
  const view = (t) => {
    const out = { id: t.id, projectId: t.projectId, title: t.title, status: t.status, createdAt: t.createdAt, updatedAt: t.updatedAt };
    if (t.deleted) Object.assign(out, trashFields(t.deleted));
    return out;
  };

  function find(id, mode = "exclude") {
    const t = store.tasks.get(id);
    if (!t || !visible(t, mode)) throw notFound("task");
    return t;
  }

  function ensureUniqueTitle(projectId, title, exceptId) {
    for (const q of store.tasks.values()) {
      if (!q.deleted && q.projectId === projectId && q.id !== exceptId && sameName(q.title, title)) throw conflict("duplicate_title", { title });
    }
  }

  return {
    find,
    view,
    create(user, projectId, body) {
      requireRole(user, "member");
      const project = projects.find(projectId, "include");
      if (project.deleted) throw conflict("project_trashed", { id: projectId });
      const title = text(body, "title", { max: 120 });
      ensureUniqueTitle(projectId, title);
      const now = clock.iso();
      const t = { id: nextId(store, "t"), projectId, title, status: "open", createdAt: now, updatedAt: now, deleted: null };
      store.tasks.set(t.id, t);
      audit.log(user, "task.create", "task", t.id, { projectId });
      return view(t);
    },
    listByProject(user, projectId, query = {}, mode = "exclude") {
      projects.find(projectId, mode === "exclude" ? "exclude" : "include");
      const status = query.status === undefined ? undefined : oneOf(query.status, ["open", "done"], "status");
      return [...store.tasks.values()]
        .filter((t) => t.projectId === projectId && visible(t, mode) && (!status || t.status === status))
        .sort((a, b) => natural(a.id, b.id))
        .map(view);
    },
    get(user, id, mode = "exclude") {
      return view(find(id, mode));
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
      const t = find(id);
      t.deleted = { at: clock.iso(), ms: clock.now(), by: user.id, cause: "direct", with: null };
      audit.log(user, "task.delete", "task", id, {});
    },
    restore(user, id) {
      requireRole(user, "admin");
      const t = find(id, "only");
      const project = store.projects.get(t.projectId);
      if (project && project.deleted) throw conflict("project_trashed", { id: t.projectId });
      ensureUniqueTitle(t.projectId, t.title, id);
      t.deleted = null;
      audit.log(user, "task.restore", "task", id, {});
      return view(t);
    },
  };
}
