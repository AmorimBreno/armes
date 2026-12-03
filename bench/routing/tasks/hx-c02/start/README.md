# admin-api

Small HTTP-ish framework + admin API (no real sockets; `app.handle(req)` returns a response object).

Middleware pipeline: logger -> cors -> auth -> rate limit -> router. See `src/server.mjs`.
