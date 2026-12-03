export function createRepo(initial = []) {
  const users = new Map(initial.map((u) => [u.id, { ...u }]));
  const sorted = () => [...users.values()].sort((a, b) => a.createdAt - b.createdAt || a.id - b.id);
  return {
    insert(user) {
      users.set(user.id, { ...user });
    },
    remove(id) {
      return users.delete(id);
    },
    all() {
      return sorted();
    },
    after(pos, limit) {
      const rows = pos ? sorted().filter((u) => u.createdAt > pos.createdAt || (u.createdAt === pos.createdAt && u.id > pos.id)) : sorted();
      return rows.slice(0, limit);
    },
  };
}
