beta=v1 acme=v1

Call path: `checkout/gate.mjs` calls `isEnabled("new_checkout", ctx)` imported from `flags/index.mjs`. That barrel does `export { evaluateCached as isEnabled } from "./cached.mjs"`, so the function used is the cached one, not `evaluate.mjs` directly (and `legacy.mjs`, which also exports an `isEnabled`, is not used by anything).

Override loading (`overrides/index.mjs`): names are normalized (`new_checkout`, `NEW-CHECKOUT` and `new-checkout` all become `new-checkout`), base.json is loaded first and the prod.json layer is applied on top for env=prod. Final values for `new-checkout`: acme = true (base false, replaced by prod true), beta = false (base true, replaced by prod false).

1. beta/u-1: cache miss, `evaluate` returns the beta override false, cached under key `new-checkout@prod`. Result v1.
2. acme/u-2: `evaluateCached` builds the key from the flag name and `ctx.env` only; it does not include tenant or userId. It finds the cached false from beta and returns it without calling evaluate. Result v1, even though evaluate alone would give true for acme.

So the poisoned cache is shared across tenants and users; whoever evaluates first in a process decides for everyone. Fix: include tenant and userId (or the tenant at least, plus bucket input) in the cache key.
