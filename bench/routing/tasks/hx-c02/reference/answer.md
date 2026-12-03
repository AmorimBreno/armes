status=429

The client gets a 429 from the rate limiter (`src/middleware/rate-limit.mjs`), not a 401 from auth.

Why: `server.mjs` registers logger, cors, auth in that order, which suggests auth runs before rate limiting. But `installPlugins` adds the `limits` plugin (`plugins/limits.mjs`), which registers `rateLimit` with `phase: "early", priority: 10`. `Pipeline.ordered()` in `framework/pipeline.mjs` sorts by phase first (early < normal < late), then by priority, and only then by registration order. So the rate limiter runs before logger, cors and auth.

Consequences:
- auth never runs, so the expired token is never looked at (the 401 would only happen if the limiter let the request through).
- the limiter returns without calling `next()`, so cors never runs: the response has no `access-control-allow-origin`. The logger also never wraps the request, so there is no `x-handled` header. Only `retry-after` is set.
- the route handler is not reached, so the `audited` Proxy decorator never fires: nothing is written to the audit log.

trustProxy: it is false by default, so the key is `req.socketIp` (10.0.0.5, the load balancer shared by everybody). With `trustProxy` on, the key would be the first X-Forwarded-For entry (203.0.113.9), a fresh counter for this client, so it would not be limited and the request would proceed to auth, which would then return 401.
