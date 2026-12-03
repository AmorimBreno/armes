import { createClock } from "./clock.mjs";
import { createStore } from "./store.mjs";
import { createAudit } from "./audit.mjs";
import { createProjectService } from "./projects.mjs";
import { createTaskService } from "./tasks.mjs";
import { createTrashService } from "./trash.mjs";
import { requireRole } from "./auth.mjs";
import { trashedMode } from "./validate.mjs";
import { AppError, notFound } from "./errors.mjs";

export function createApp({ clock = createClock(), retentionDays = 30 } = {}) {
  const store = createStore();
  const audit = createAudit({ store, clock });
  const projects = createProjectService({ store, clock, audit });
  const tasks = createTaskService({ store, clock, audit, projects });
  const trash = createTrashService({ store, clock, audit, retentionDays });

  const routes = [
    ["POST", /^\/projects$/, ({ user, body }) => [201, projects.create(user, body)]],
    ["GET", /^\/projects$/, ({ user, query }) => [200, { items: projects.list(user, trashedMode(query, user)) }]],
    ["GET", /^\/projects\/([^/]+)$/, ({ user, query }, id) => [200, projects.get(user, id, trashedMode(query, user))]],
    ["PATCH", /^\/projects\/([^/]+)$/, ({ user, body }, id) => [200, projects.rename(user, id, body)]],
    ["DELETE", /^\/projects\/([^/]+)$/, ({ user }, id) => (projects.remove(user, id), [204, null])],
    ["POST", /^\/projects\/([^/]+)\/restore$/, ({ user }, id) => [200, projects.restore(user, id)]],
    ["POST", /^\/projects\/([^/]+)\/tasks$/, ({ user, body }, id) => [201, tasks.create(user, id, body)]],
    ["GET", /^\/projects\/([^/]+)\/tasks$/, ({ user, query }, id) => [200, { items: tasks.listByProject(user, id, query, trashedMode(query, user)) }]],
    ["GET", /^\/tasks\/([^/]+)$/, ({ user, query }, id) => [200, tasks.get(user, id, trashedMode(query, user))]],
    ["PATCH", /^\/tasks\/([^/]+)$/, ({ user, body }, id) => [200, tasks.update(user, id, body)]],
    ["DELETE", /^\/tasks\/([^/]+)$/, ({ user }, id) => (tasks.remove(user, id), [204, null])],
    ["POST", /^\/tasks\/([^/]+)\/restore$/, ({ user }, id) => [200, tasks.restore(user, id)]],
    ["GET", /^\/trash$/, ({ user }) => [200, { items: trash.list(user) }]],
    ["POST", /^\/trash\/purge$/, ({ user }) => [200, trash.purge(user)]],
    ["GET", /^\/audit$/, ({ user, query }) => (requireRole(user, "admin"), [200, { items: audit.list(query) }])],
  ];

  function handle(req) {
    const { method, path } = req;
    try {
      if (!req.user) throw new AppError(401, "unauthorized");
      for (const [m, re, fn] of routes) {
        if (m !== method) continue;
        const match = re.exec(path);
        if (!match) continue;
        const [status, body] = fn({ user: req.user, body: req.body ?? {}, query: req.query ?? {} }, ...match.slice(1));
        return { status, body };
      }
      throw notFound("route");
    } catch (e) {
      if (e instanceof AppError) return { status: e.status, body: { error: e.code, ...e.details } };
      throw e;
    }
  }

  return { handle, store, clock };
}
