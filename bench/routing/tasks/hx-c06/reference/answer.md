# Problems

1. `src/client.mjs`, `makeClientOptions`: `{ ...DEFAULTS, ...overrides }` is a shallow copy, so `opts.headers` is the very same object as `DEFAULTS.headers`. `opts.headers["x-tenant"] = tenant` mutates the shared default, so the tenant header leaks into every later request in the process (including requests with no tenant, and concurrent requests of other tenants). Fix: copy the nested object (`headers: { ...DEFAULTS.headers, ...overrides.headers }`) before setting the header.

2. `src/retry.mjs`, `chargeWithRetry`: the idempotency key is generated inside the retry loop, so every attempt carries a different key. `payments.mjs` dedupes only by identical `Idempotency-Key`, so a retry after a timeout or 5xx that actually went through creates a second charge (double charge). Fix: generate the key once before the loop and reuse it on each attempt.

3. `src/downloads.mjs`, `readExport`: `join(EXPORT_DIR, name)` with a user-supplied `name` allows path traversal (`../../etc/passwd`). Fix: resolve the path and check it stays inside `EXPORT_DIR`, or restrict `name` to a basename.

4. `src/webhook.mjs`, `handleWebhook`: `JSON.parse(rawBody)` is not guarded; a malformed body throws and becomes a 500 instead of a 400. Fix: wrap in try/catch and return 400.

5. `src/orders.mjs`, `listOrders`: `slice(0, n + 1)` returns one more item than `limit` (off-by-one); the cap of 100 can become 101. Fix: `slice(0, n)`.

# Looks wrong but is fine

- The module-level `handlers` Map in `webhook.mjs` looks like shared state between requests, but it is only populated at import time via `onEvent` and then only read, so it is not request state.
- `Math.random()` in `newRequestId` is fine: it's a correlation id for logs, not a security token.
