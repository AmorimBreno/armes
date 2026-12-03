import { bucket } from "./hash.mjs";

export function isEnabled(config, flagName, ctx = {}) {
  const flag = config.flags[flagName];
  if (!flag || !flag.enabled) return false;
  const { userId, groups = [] } = ctx;
  const users = flag.overrides?.users;
  if (userId !== undefined && users && Object.hasOwn(users, userId)) return users[userId];
  const g = flag.overrides?.groups;
  if (g) {
    const hits = groups.filter((x) => Object.hasOwn(g, x)).map((x) => g[x]);
    if (hits.includes(false)) return false;
    if (hits.includes(true)) return true;
  }
  if (flag.rollout === undefined || flag.rollout >= 100) return true;
  if (userId === undefined) return false;
  return bucket(flagName, userId) < flag.rollout;
}
