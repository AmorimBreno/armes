export function createHandlers({ users, getPlan, configs, audit }) {
  return {
    async me(ctx, userId) {
      const user = await users.load(userId);
      if (!user) return { status: 404, body: { error: "user_not_found" } };
      const plan = await getPlan(userId);
      const cfg = configs.tenantConfig(ctx.tenant);
      audit.record(`me:${userId}`);
      return {
        status: 200,
        body: { tenant: ctx.tenant, user: { id: user.id, name: user.name }, plan, features: { ...cfg.features }, limits: { ...cfg.limits } },
      };
    },

    async config(ctx) {
      const cfg = configs.tenantConfig(ctx.tenant);
      audit.record("config");
      return { status: 200, body: { tenant: ctx.tenant, ...structuredClone(cfg) } };
    },
  };
}
