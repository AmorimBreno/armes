export function createRepo(initial = []) {
  const users = new Map(initial.map((u) => [u.id, { ...u }]));
  return {
    insert(user) {
      users.set(user.id, { ...user });
    },
    remove(id) {
      return users.delete(id);
    },
    all() {
      return [...users.values()].sort((a, b) => a.createdAt - b.createdAt || a.id - b.id);
    },
  };
}
