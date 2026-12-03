import { createClock } from "./clock.mjs";
import { createStore } from "./store.mjs";
import { createAudit } from "./audit.mjs";
import { createProjectService } from "./projects.mjs";
import { createTaskService } from "./tasks.mjs";
import { requireRole } from "./auth.mjs";
import { AppError, notFound } from "./errors.mjs";

export function createApp({ clock = createClock() } = {}) {
  const store = createStore();
  const audit = createAudit({ store, clock });
  const projects = createProjectService({ store, clock, audit });
  const tasks = createTaskService({ store, clock, audit, projects });

  const routes = [
    ["POST", /^\/projects$/, ({ user, body }) => [201, projects.create(user, body)]],
    ["GET", /^\/projects$/, ({ user }) => [200, { items: projects.list(user) }]],
    ["GET", /^\/projects\/([^/]+)$/, ({ user }, id) => [200, projects.get(user, id)]],
    ["PATCH", /^\/projects\/([^/]+)$/, ({ user, body }, id) => [200, projects.rename(user, id, body)]],
    ["DELETE", /^\/projects\/([^/]+)$/, ({ user }, id) => (projects.remove(user, id), [204, null])],
    ["POST", /^\/projects\/([^/]+)\/tasks$/, ({ user, body }, id) => [201, tasks.create(user, id, body)]],
    ["GET", /^\/projects\/([^/]+)\/tasks$/, ({ user, query }, id) => [200, { items: tasks.listByProject(user, id, query) }]],
    ["GET", /^\/tasks\/([^/]+)$/, ({ user }, id) => [200, tasks.get(user, id)]],
    ["PATCH", /^\/tasks\/([^/]+)$/, ({ user, body }, id) => [200, tasks.update(user, id, body)]],
    ["DELETE", /^\/tasks\/([^/]+)$/, ({ user }, id) => (tasks.remove(user, id), [204, null])],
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
