Our async cache (`src/cache.mjs`, built on the LRU in `src/lru.mjs`) is returning wrong data in production, but only under concurrency. Symptoms we've seen in the last weeks:

1. After we call `invalidate(key)` while a load for that key is still in flight, the OLD value (from the load that started before the invalidation) ends up in the cache a moment later, and sometimes a SECOND load for the same key starts even though one is already running.
2. Entries sometimes expire too early: with `ttlMs: 1000`, a value for a slow load (800 ms) is gone 200 ms after it arrived.
3. When we `set()` a key that's already cached and the cache is full, the wrong entry gets evicted.
4. After callers abort (AbortSignal) a request, a later `get` for the same key fails with an AbortError instead of starting a fresh load.

The semantics are in README.md. The unit tests in test/ all pass, which is the annoying part. I need the real root causes fixed (I suspect it's not a single line in a single file), without changing the public API.
