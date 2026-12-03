const isThenable = (v) => v != null && typeof v.then === "function";

export function memoize(fn, opts = {}) {
  const { key = (...args) => JSON.stringify(args), ttl = Infinity, max = Infinity, now = Date.now } = opts;
  const cache = new Map();

  function memoized(...args) {
    const k = key(...args);
    const hit = cache.get(k);
    if (hit) {
      if (now() - hit.at <= ttl) return hit.value;
      cache.delete(k);
    }
    const value = fn(...args);
    cache.set(k, { value, at: now() });
    if (cache.size > max) cache.delete(cache.keys().next().value);
    return value;
  }

  memoized.clear = () => cache.clear();
  Object.defineProperty(memoized, "size", { get: () => cache.size });
  return memoized;
}

export { isThenable };
