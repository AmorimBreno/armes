const keyOf = (id) => `user:${id}`;

export function createUserRepo({ db, cache, bus }) {
  function getUser(id) {
    return cache.get(keyOf(id), () => db.get(id));
  }

  async function updateUser(id, patch) {
    cache.invalidate(keyOf(id));
    const current = await db.get(id);
    if (!current) throw new Error("not_found");
    const next = { ...current, ...patch, id: current.id, version: current.version + 1 };
    await db.put(id, next);
    await bus.emit("user.updated", { id, user: next });
    return next;
  }

  return { getUser, updateUser };
}
