// Banco em memória usado em dev/testes. `data` = { tenants: { [tenant]: { users: { [id]: {id, name} }, plans: { [userId]: plan } } } }
export function createDb({ data, delay = () => 1 }) {
  const stats = { userQueries: 0, planQueries: 0, userLog: [], planLog: [] };
  const wait = () => new Promise((r) => setTimeout(r, delay()));

  return {
    stats,
    async hasTenant(tenant) {
      return Object.hasOwn(data.tenants, tenant);
    },
    async getUsers(tenant, ids) {
      if (typeof tenant !== "string") throw new Error("getUsers: tenant required");
      stats.userQueries++;
      stats.userLog.push({ tenant, ids: [...ids] });
      await wait();
      const t = data.tenants[tenant];
      return ids.map((id) => (t && t.users[id] ? { ...t.users[id] } : null));
    },
    async getPlan(tenant, userId) {
      if (typeof tenant !== "string") throw new Error("getPlan: tenant required");
      stats.planQueries++;
      stats.planLog.push({ tenant, userId });
      await wait();
      const t = data.tenants[tenant];
      return (t && t.plans[userId]) || "free";
    },
  };
}
