export function createLoader(load, { ttl = Infinity, now = Date.now } = {}) {
  const cache = new Map();
  const inflight = new Map();

  async function get(key) {
    const hit = cache.get(key);
    if (hit) {
      if (now() - hit.at < ttl) return hit.value;
      cache.delete(key);
    }
    const pending = inflight.get(key);
    if (pending) return pending.promise;
    const entry = {};
    inflight.set(key, entry);
    entry.promise = (async () => {
      try {
        const value = await load(key);
        if (inflight.get(key) === entry) {
          inflight.delete(key);
          cache.set(key, { value, at: now() });
        }
        return value;
      } catch (err) {
        if (inflight.get(key) === entry) inflight.delete(key);
        throw err;
      }
    })();
    return entry.promise;
  }

  function invalidate(key) {
    cache.delete(key);
    inflight.delete(key);
  }

  function clear() {
    cache.clear();
    inflight.clear();
  }

  return { get, invalidate, clear };
}
