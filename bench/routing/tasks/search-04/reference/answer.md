In production (no env vars) a session lasts 12 hours = 43200 seconds.

`src/config/production.mjs` sets `session.ttlMinutes: 720`. `src/config/load.mjs` merges it over `defaults.mjs` (`ttlSeconds: 3600`) and then `normalize()` converts `ttlMinutes * 60` into `ttlSeconds`, overriding the 3600. `SESSION_TTL_SECONDS` would override it afterwards but isn't set. The README ("one hour") is outdated; `TOKEN_TTL` (900) in auth/token.mjs and the 86400 prefs cookie are unrelated.
