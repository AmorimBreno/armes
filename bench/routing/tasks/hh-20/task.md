We're getting support tickets from our multi-tenant API (the code in `src/`, entry point `createApp(...).handle(req)`): customers say they occasionally see data that belongs to another tenant: wrong plan, someone else's name, feature flags they never enabled, and the audit trail attributing actions to the wrong tenant. It only happens in production under concurrent traffic, and nobody has managed to reproduce it with a single request at a time; the tests in `test/` pass.

Please find the causes and fix them. Constraints from the team:

- do NOT "fix" it by serializing requests, turning off the batching of user lookups, or dropping the plan cache. Same-tenant requests that arrive together must still be served with one batched user query per tenant, and plan lookups must still be cached and de-duplicated per tenant and user;
- keep the public shapes (`createApp({ db, overrides })`, `app.handle(req)`, `app.audit.entries()`, the response bodies) as they are;
- add regression tests in `test/` that fail on the current code and pass after your fix.
