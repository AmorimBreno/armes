import { notFound, conflict, forbidden } from "./errors.mjs";
import { requireRole, canManageProject } from "./auth.mjs";
import { text, sameName, trashFields, visible, natural } from "./validate.mjs";
import { nextId } from "./store.mjs";

export function createProjectService({ store, clock, audit }) {
  function view(p) {
    let taskCount = 0, openCount = 0;
    for (const t of store.tasks.values()) {
      if (t.projectId !== p.id || t.deleted) continue;
      taskCount++;
      if (t.status === "open") openCount++;
    }
    const out = { id: p.id, name: p.name, ownerId: p.ownerId, createdAt: p.createdAt, taskCount, openCount };
    if (p.deleted) Object.assign(out, trashFields(p.deleted));
    return out;
  }

  function find(id, mode = "exclude") {
    const p = store.projects.get(id);
    if (!p || !visible(p, mode)) throw notFound("project");
    return p;
  }

  function ensureUniqueName(name, exceptId) {
    for (const q of store.projects.values()) {
      if (!q.deleted && q.id !== exceptId && sameName(q.name, name)) throw conflict("duplicate_name", { name });
    }
  }

  return {
    find,
    view,
    create(user, body) {
      requireRole(user, "member");
      const name = text(body, "name");
      ensureUniqueName(name);
      const p = { id: nextId(store, "p"), name, ownerId: user.id, createdAt: clock.iso(), deleted: null };
      store.projects.set(p.id, p);
      audit.log(user, "project.create", "project", p.id, { name });
      return view(p);
    },
    get(user, id, mode = "exclude") {
      return view(find(id, mode));
    },
    list(user, mode = "exclude") {
      return [...store.projects.values()]
        .filter((p) => visible(p, mode))
        .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : natural(a.id, b.id)))
        .map(view);
    },
    rename(user, id, body) {
      const p = find(id, "include");
      if (!canManageProject(user, p)) throw forbidden();
      if (p.deleted) throw conflict("project_trashed", { id });
      const name = text(body, "name");
      ensureUniqueName(name, id);
      const old = p.name;
      p.name = name;
      audit.log(user, "project.rename", "project", id, { from: old, to: name });
      return view(p);
    },
    remove(user, id) {
      const p = find(id);
      if (!canManageProject(user, p)) throw forbidden();
      const at = clock.iso();
      const cascade = [...store.tasks.values()].filter((t) => t.projectId === id && !t.deleted).sort((a, b) => natural(a.id, b.id));
      p.deleted = { at, ms: clock.now(), by: user.id, cause: "direct", with: null };
      for (const t of cascade) t.deleted = { at, ms: clock.now(), by: user.id, cause: "cascade", with: id };
      audit.log(user, "project.delete", "project", id, { cascaded: cascade.length });
      for (const t of cascade) audit.log(user, "task.delete", "task", t.id, { cause: "cascade", projectId: id });
    },
    restore(user, id) {
      requireRole(user, "admin");
      const p = find(id, "only");
      ensureUniqueName(p.name, id);
      const back = [...store.tasks.values()].filter((t) => t.projectId === id && t.deleted && t.deleted.cause === "cascade" && t.deleted.with === id).sort((a, b) => natural(a.id, b.id));
      p.deleted = null;
      for (const t of back) t.deleted = null;
      audit.log(user, "project.restore", "project", id, { restored: back.length });
      for (const t of back) audit.log(user, "task.restore", "task", t.id, { cause: "cascade", projectId: id });
      return view(p);
    },
  };
}
