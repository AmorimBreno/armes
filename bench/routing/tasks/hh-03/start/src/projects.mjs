import { notFound, conflict, forbidden } from "./errors.mjs";
import { requireRole, canManageProject } from "./auth.mjs";
import { text, sameName } from "./validate.mjs";
import { nextId } from "./store.mjs";

export function createProjectService({ store, clock, audit }) {
  function view(p) {
    let taskCount = 0, openCount = 0;
    for (const t of store.tasks.values()) {
      if (t.projectId !== p.id) continue;
      taskCount++;
      if (t.status === "open") openCount++;
    }
    return { id: p.id, name: p.name, ownerId: p.ownerId, createdAt: p.createdAt, taskCount, openCount };
  }

  function find(id) {
    const p = store.projects.get(id);
    if (!p) throw notFound("project");
    return p;
  }

  function ensureUniqueName(name, exceptId) {
    for (const q of store.projects.values()) {
      if (q.id !== exceptId && sameName(q.name, name)) throw conflict("duplicate_name", { name });
    }
  }

  return {
    find,
    view,
    create(user, body) {
      requireRole(user, "member");
      const name = text(body, "name");
      ensureUniqueName(name);
      const p = { id: nextId(store, "p"), name, ownerId: user.id, createdAt: clock.iso() };
      store.projects.set(p.id, p);
      audit.log(user, "project.create", "project", p.id, { name });
      return view(p);
    },
    get(user, id) {
      return view(find(id));
    },
    list(user) {
      return [...store.projects.values()].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id.localeCompare(b.id, "en", { numeric: true }))).map(view);
    },
    rename(user, id, body) {
      const p = find(id);
      if (!canManageProject(user, p)) throw forbidden();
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
      for (const t of [...store.tasks.values()]) if (t.projectId === id) store.tasks.delete(t.id);
      store.projects.delete(id);
      audit.log(user, "project.delete", "project", id, {});
    },
  };
}
