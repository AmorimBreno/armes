import { Lru } from "./lru.mjs";

export function createCache({ ttlMs = 60_000, maxEntries = 500, now = Date.now } = {}) {
  const entries = new Lru(maxEntries);
  const inflight = new Map(); // key -> record {promise}; o registro é o "token" do carregamento
  const counters = { hits: 0, misses: 0, loads: 0, joined: 0 };

  function peek(key) {
    const entry = entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= now()) {
      entries.delete(key);
      return undefined;
    }
    return entry;
  }

  async function run(key, loader, record) {
    counters.loads++;
    try {
      const value = await loader(key);
      if (inflight.get(key) === record) {
        entries.set(key, { value, expiresAt: now() + ttlMs });
      }
      return value;
    } finally {
      if (inflight.get(key) === record) inflight.delete(key);
    }
  }

  function get(key, loader) {
    const hit = peek(key);
    if (hit) {
      counters.hits++;
      return Promise.resolve(hit.value);
    }
    counters.misses++;
    const pending = inflight.get(key);
    if (pending) {
      counters.joined++;
      return pending.promise;
    }
    const record = { promise: null };
    inflight.set(key, record);
    record.promise = run(key, loader, record);
    return record.promise;
  }

  function invalidate(key) {
    entries.delete(key);
    inflight.delete(key);
  }

  function invalidatePrefix(prefix) {
    for (const key of entries.keys()) {
      if (key.startsWith(prefix)) entries.delete(key);
    }
    for (const key of [...inflight.keys()]) {
      if (key.startsWith(prefix)) inflight.delete(key);
    }
  }

  function clear() {
    entries.clear();
    inflight.clear();
  }

  return {
    get,
    invalidate,
    invalidatePrefix,
    clear,
    stats: () => ({ ...counters }),
    size: () => entries.size,
  };
}
