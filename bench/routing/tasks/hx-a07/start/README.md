# async cache

`new AsyncCache({ max = 100, ttlMs = Infinity, now = Date.now })` — LRU + TTL, with in-flight de-duplication. `src/cache.mjs` uses `src/lru.mjs`.

- `get(key, loader, { signal } = {})` -> Promise. `loader(signal)` returns a value or a Promise; `signal` is an AbortSignal owned by the cache.
  - Fresh hit (`now() < expiresAt`): resolves from cache, marks the entry most-recently-used, loader not called.
  - Miss while a load for `key` is in flight: joins that load (the loader is called once per flight).
  - Miss otherwise: starts the loader. When it resolves, the value is cached with `expiresAt = now() + ttlMs` where `now()` is read when the load COMPLETES;
    all joined callers resolve with it. If it rejects, every joined caller rejects with that error, nothing is cached, and the next `get` starts a new load.
  - An expired entry counts as a miss and is removed.
- `set(key, value)` stores immediately (most-recently-used, `expiresAt = now() + ttlMs`) and detaches any in-flight load for that key (see `invalidate`).
- `invalidate(key)` removes the cached entry AND detaches the in-flight load for `key`: callers already waiting still get that load's result,
  but its result is NOT cached, and a `get` after the invalidation starts a NEW load instead of joining the detached one. Returns `true` if something was removed/detached.
  `clear()` does the same for every key.
- `peek(key)` -> cached value if fresh, else `undefined`; no LRU bump.  `size` -> number of non-expired cached entries (in-flight loads are not counted).
- Capacity: before inserting an entry, expired entries are purged; then if more than `max` entries remain the least-recently-used ones are evicted.
- Abort: `get` with an already-aborted signal rejects immediately (with `signal.reason`) and neither starts nor joins a load.
  If the signal aborts later, only THAT caller rejects (with `signal.reason`); other callers of the same load are unaffected.
  When no caller is left waiting on a load, the cache aborts the loader's signal and detaches the load (a later `get` starts a fresh one);
  whatever that loader eventually returns or throws is ignored (never cached, never an unhandled rejection).
