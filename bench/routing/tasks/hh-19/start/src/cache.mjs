import { once } from "./util.mjs";

export function createLoader(load, { ttl = Infinity, now = Date.now } = {}) {
  const cache = new Map();
  const inflight = new Map();

  function get(key, cb) {
    const hit = cache.get(key);
    if (hit) {
      if (now() - hit.at < ttl) {
        queueMicrotask(() => cb(null, hit.value));
        return;
      }
      cache.delete(key);
    }
    const pending = inflight.get(key);
    if (pending) {
      pending.waiters.push(cb);
      return;
    }
    const entry = { waiters: [cb] };
    inflight.set(key, entry);
    const finish = once((err, value) => {
      if (inflight.get(key) === entry) {
        inflight.delete(key);
        if (!err) cache.set(key, { value, at: now() });
      }
      for (const w of entry.waiters) w(err, value);
    });
    try {
      load(key, finish);
    } catch (e) {
      finish(e);
    }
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
