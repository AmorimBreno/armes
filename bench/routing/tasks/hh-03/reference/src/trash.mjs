import { requireRole } from "./auth.mjs";
import { natural } from "./validate.mjs";

export function createTrashService({ store, clock, audit, retentionDays }) {
  return {
    list(user) {
      requireRole(user, "member");
      const items = [];
      for (const p of store.projects.values()) {
        if (p.deleted) items.push({ type: "project", id: p.id, label: p.name, deletedAt: p.deleted.at, deletedBy: p.deleted.by, deleteCause: p.deleted.cause, ms: p.deleted.ms });
      }
      for (const t of store.tasks.values()) {
        if (t.deleted && t.deleted.cause === "direct") items.push({ type: "task", id: t.id, label: t.title, deletedAt: t.deleted.at, deletedBy: t.deleted.by, deleteCause: "direct", ms: t.deleted.ms });
      }
      items.sort((a, b) => b.ms - a.ms || natural(a.id, b.id));
      return items.map(({ ms, ...rest }) => rest);
    },
    purge(user) {
      requireRole(user, "admin");
      const cutoff = clock.now() - retentionDays * 86_400_000;
      const old = (x) => x.deleted && x.deleted.ms <= cutoff;
      const projectIds = new Set([...store.projects.values()].filter(old).map((p) => p.id));
      const taskIds = [...store.tasks.values()]
        .filter((t) => projectIds.has(t.projectId) || (t.deleted && t.deleted.cause === "direct" && old(t)))
        .map((t) => t.id);
      for (const id of taskIds) store.tasks.delete(id);
      for (const id of projectIds) store.projects.delete(id);
      const result = { purgedProjects: projectIds.size, purgedTasks: taskIds.length };
      audit.log(user, "trash.purge", "trash", "-", { ...result });
      return result;
    },
  };
}
