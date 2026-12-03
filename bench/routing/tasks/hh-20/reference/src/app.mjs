import { runWithTenant, currentTenant } from "./context.mjs";
import { createConfigStore } from "./config.mjs";
import { createBatchLoader } from "./loader.mjs";
import { memoizeAsync } from "./memo.mjs";
import { createAudit } from "./audit.mjs";
import { createHandlers } from "./handlers.mjs";

export function createApp({ db, overrides = {} }) {
  const audit = createAudit();
  const configs = createConfigStore(overrides);
  const users = createBatchLoader((ids, tenant) => db.getUsers(tenant, ids), { partition: currentTenant });
  const getPlan = memoizeAsync((userId) => db.getPlan(currentTenant(), userId), (userId) => JSON.stringify([currentTenant(), userId]));
  const handlers = createHandlers({ users, getPlan, configs, audit });

  async function handle(req) {
    const tenant = req.headers && req.headers["x-tenant"];
    if (!tenant) return { status: 400, body: { error: "missing_tenant" } };
    if (!(await db.hasTenant(tenant))) return { status: 404, body: { error: "unknown_tenant" } };
    return runWithTenant(tenant, async () => {
      const ctx = { tenant };
      let m;
      if (req.method === "GET" && (m = /^\/me\/([^/]+)$/.exec(req.path))) return handlers.me(ctx, m[1]);
      if (req.method === "GET" && req.path === "/config") return handlers.config(ctx);
      return { status: 404, body: { error: "not_found" } };
    }, req.headers["x-request-id"] || null);
  }

  return { handle, audit };
}
