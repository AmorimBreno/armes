import { createCache } from "./cache.mjs";
import { createBus } from "./bus.mjs";
import { createUserRepo } from "./userRepo.mjs";

export function createUserService({ db, ttlMs = 60_000, maxEntries = 500, now = Date.now } = {}) {
  const cache = createCache({ ttlMs, maxEntries, now });
  const bus = createBus();
  const repo = createUserRepo({ db, cache, bus });

  bus.on("user.updated", ({ id }) => {
    cache.invalidate(`profile:${id}`);
  });

  function getProfile(id) {
    return cache.get(`profile:${id}`, async () => {
      const user = await repo.getUser(id);
      if (!user) return null;
      const settings = await db.getSettings(id);
      return { ...user, settings };
    });
  }

  return {
    cache,
    repo,
    bus,
    getUser: repo.getUser,
    updateUser: repo.updateUser,
    getProfile,
  };
}
