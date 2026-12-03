const keyOf = (id) => `user:${id}`;

export function createUserRepo({ db, cache, bus }) {
  const tails = new Map(); // id -> cauda da fila de atualizações

  function getUser(id) {
    return cache.get(keyOf(id), () => db.get(id));
  }

  async function apply(id, patch) {
    const current = await db.get(id);
    if (!current) throw new Error("not_found");
    const next = { ...current, ...patch, id: current.id, version: current.version + 1 };
    try {
      await db.put(id, next);
    } finally {
      cache.invalidate(keyOf(id));
    }
    await bus.emit("user.updated", { id, user: next });
    return next;
  }

  function updateUser(id, patch) {
    const prev = tails.get(id) ?? Promise.resolve();
    const run = prev.then(() => apply(id, patch));
    const tail = run.then(() => {}, () => {});
    tails.set(id, tail);
    tail.then(() => {
      if (tails.get(id) === tail) tails.delete(id);
    });
    return run;
  }

  return { getUser, updateUser };
}
