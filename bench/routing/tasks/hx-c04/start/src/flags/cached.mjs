import { evaluate } from "./evaluate.mjs";
import { normalizeFlag } from "../lib/normalize.mjs";

const cache = new Map();

export function clearCache() { cache.clear(); }

export function evaluateCached(flag, ctx) {
  const key = normalizeFlag(flag) + "@" + ctx.env;
  if (!cache.has(key)) cache.set(key, evaluate(flag, ctx));
  return cache.get(key);
}
